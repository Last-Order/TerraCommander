import {
  ClientAuthentication,
  CodeChallengeMethod,
  gaxios,
  OAuth2Client,
} from 'google-auth-library';
import { z } from 'zod';
import { assertNotCancelled, AccountError } from '@main/accounts/core/errors';
import { parseAccountData } from '@main/accounts/core/models';
import type { OperationContext } from '@main/common/operation-context';
import { now } from '@shared/date';
import { GOOGLE_DRIVE_SCOPES } from '../models';
import type { GoogleClientConfiguration } from './client-configuration';
import { googleRequestError } from './google-errors';

export interface GoogleTokenSet {
  accessToken: string;
  expiresAt: number;
  refreshToken?: string | undefined;
  refreshExpiresAt?: number | undefined;
  grantedScopes?: string[] | undefined;
}

export interface GoogleAccountProfile {
  email?: string | undefined;
  displayName?: string | undefined;
}

export interface GoogleAuthorizationGrant extends GoogleTokenSet {
  subject: string;
  email?: string | undefined;
  grantedScopes: string[];
}

export interface GoogleAuthorizationRequest {
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  loginHint?: string | undefined;
}

export interface GoogleCodeExchange {
  redirectUri: string;
  code: string;
  codeVerifier: string;
  nonce: string;
}

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expiry_date: z.number().finite().positive(),
  refresh_token: z.string().min(1).nullish(),
  refresh_token_expires_in: z.number().positive().optional(),
  scope: z.string().optional(),
  id_token: z.string().optional(),
  token_type: z.string().optional(),
});
const identitySchema = z.object({
  sub: z.string().min(1).max(255),
  nonce: z.string().optional(),
  azp: z.string().optional(),
  email: z.string().optional(),
});
const profileSchema = z.object({
  user: z.object({ emailAddress: z.string().optional(), displayName: z.string().optional() }),
});

/** SDK calls and the Drive probe share the same transport policy, never SDK request replay. */
export class GoogleSdkGateway {
  readonly clientId: string | undefined;

  constructor(private readonly configuration: GoogleClientConfiguration | undefined) {
    this.clientId = configuration?.clientId;
  }

  authorizationUrl(
    request: GoogleAuthorizationRequest,
    configuration?: GoogleClientConfiguration,
  ): string {
    const { client } = this.client({}, configuration);
    return client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'select_account consent',
      scope: [...GOOGLE_DRIVE_SCOPES],
      redirect_uri: request.redirectUri,
      state: request.state,
      nonce: request.nonce,
      code_challenge: request.codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
      ...(request.loginHint ? { login_hint: request.loginHint } : {}),
    });
  }

  async exchange(
    request: GoogleCodeExchange,
    ctx: OperationContext,
    configuration?: GoogleClientConfiguration,
  ): Promise<GoogleAuthorizationGrant> {
    const { client, clientId } = this.client(ctx, configuration);
    try {
      const response = await client.getToken({
        code: request.code,
        codeVerifier: request.codeVerifier,
        redirect_uri: request.redirectUri,
      });
      const raw = parseAccountData(tokenResponseSchema, response.tokens, 'InvalidResponse');
      if (!raw.id_token) throw new AccountError('InvalidResponse');
      const identity = await this.verifyIdentity(client, raw.id_token, clientId, ctx);
      if (identity.nonce !== request.nonce) throw new AccountError('IdentityMismatch');
      const tokens = this.tokens(raw);
      // Missing scope metadata must not be replaced by the scopes we asked for.
      if (!tokens.grantedScopes) throw new AccountError('InsufficientScope');
      assertNotCancelled(ctx.signal);
      return {
        ...tokens,
        subject: identity.sub,
        email: identity.email,
        grantedScopes: tokens.grantedScopes,
      };
    } catch (error) {
      throw googleRequestError(error, ctx.signal);
    }
  }

  async refresh(
    refreshToken: string,
    subject: string,
    ctx: OperationContext,
    configuration?: GoogleClientConfiguration,
  ): Promise<GoogleTokenSet> {
    const { client, clientId } = this.client(ctx, configuration);
    client.setCredentials({ refresh_token: refreshToken });
    let receivedTokens: unknown;
    // The SDK overwrites refresh_token after emitting this event. Copy the response
    // now so a rotated token is not silently lost; persistence is awaited by our caller.
    client.on('tokens', (tokens) => {
      receivedTokens = structuredClone(tokens);
    });
    try {
      await client.refreshAccessToken();
      const raw = parseAccountData(tokenResponseSchema, receivedTokens, 'InvalidResponse');
      if (raw.id_token) {
        const identity = await this.verifyIdentity(client, raw.id_token, clientId, ctx);
        if (identity.sub !== subject) throw new AccountError('IdentityMismatch');
      }
      assertNotCancelled(ctx.signal);
      return this.tokens(raw);
    } catch (error) {
      throw googleRequestError(error, ctx.signal);
    }
  }

  async check(
    accessToken: string,
    ctx: OperationContext,
    configuration?: GoogleClientConfiguration,
  ): Promise<GoogleAccountProfile> {
    try {
      const { client } = this.client(ctx, configuration);
      const response = await client.transporter.request<unknown>({
        url: 'https://www.googleapis.com/drive/v3/about',
        params: { fields: 'user(displayName,emailAddress)' },
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const profile = parseAccountData(profileSchema, response.data, 'InvalidResponse').user;
      assertNotCancelled(ctx.signal);
      return { email: profile.emailAddress, displayName: profile.displayName };
    } catch (error) {
      throw googleRequestError(error, ctx.signal);
    }
  }

  private client(
    ctx: OperationContext,
    override?: GoogleClientConfiguration,
  ): { client: OAuth2Client; clientId: string } {
    assertNotCancelled(ctx.signal);
    const active = override ?? this.configuration;
    if (!active) throw new AccountError('ClientConfigurationInvalid');
    const client = new OAuth2Client({
      clientId: active.clientId,
      ...(active.clientSecret ? { clientSecret: active.clientSecret } : {}),
      clientAuthentication: active.clientSecret
        ? ClientAuthentication.ClientSecretPost
        : ClientAuthentication.None,
      transporter: new gaxios.Gaxios(),
    });
    client.transporter.interceptors.request.add({
      resolved: async (options) => {
        // SDK methods explicitly enable retries, so defaults alone cannot disable code replay.
        options.retry = false;
        options.timeout = 30_000;
        options.maxRedirects = 0;
        options.redirect = 'error';
        if (ctx.signal) options.signal = ctx.signal;
        return options;
      },
    });
    return { client, clientId: active.clientId };
  }

  private async verifyIdentity(
    client: OAuth2Client,
    idToken: string,
    expectedClientId: string,
    ctx: OperationContext,
  ) {
    let ticket;
    try {
      ticket = await client.verifyIdToken({ idToken, audience: expectedClientId });
    } catch (error) {
      assertNotCancelled(ctx.signal);
      if (error instanceof gaxios.GaxiosError || error instanceof AccountError) throw error;
      throw new AccountError('IdentityMismatch', error);
    }
    const identity = parseAccountData(identitySchema, ticket.getPayload(), 'IdentityMismatch');
    if (identity.azp && identity.azp !== expectedClientId) {
      throw new AccountError('IdentityMismatch');
    }
    assertNotCancelled(ctx.signal);
    return identity;
  }

  private tokens(raw: z.infer<typeof tokenResponseSchema>): GoogleTokenSet {
    if (raw.token_type && raw.token_type.toLowerCase() !== 'bearer') {
      throw new AccountError('InvalidResponse');
    }
    return {
      accessToken: raw.access_token,
      expiresAt: raw.expiry_date,
      refreshToken: raw.refresh_token ?? undefined,
      refreshExpiresAt:
        raw.refresh_token_expires_in === undefined
          ? undefined
          : now().add(raw.refresh_token_expires_in, 'second').valueOf(),
      grantedScopes: raw.scope?.split(/\s+/).filter(Boolean),
    };
  }
}
