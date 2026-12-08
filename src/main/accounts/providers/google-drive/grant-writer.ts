import { randomUUID } from 'node:crypto';
import { AccountError } from '@main/accounts/core/errors';
import { waitForAccountOperation } from '@main/accounts/core/operations';
import type { OperationContext } from '@main/common/operation-context';
import { dayjs, now, nowIso } from '@shared/date';
import type { GoogleAccountRepository } from './account-repository';
import type { GoogleDriveCredentials } from './credentials';
import type { GoogleAccountRecord, SavedCredentials } from './models';
import type { GoogleClientConfiguration } from './oauth/client-configuration';
import type { GoogleAuthorizationGrant, GoogleSdkGateway } from './oauth/google-sdk-gateway';

interface GrantWriterOptions {
  repository: GoogleAccountRepository;
  credentials: GoogleDriveCredentials;
  gateway: GoogleSdkGateway;
}

interface AccountCandidate {
  grant: GoogleAuthorizationGrant;
  existing: GoogleAccountRecord | undefined;
  reuseRefreshToken: boolean;
  clientConfiguration?: GoogleClientConfiguration | undefined;
  credentialProfileId?: string | undefined;
}

/** A candidate is published only after its API check, encryption, and atomic save succeed. */
export class AccountGrantWriter {
  constructor(private readonly options: GrantWriterOptions) {}

  async save(candidate: AccountCandidate, ctx: OperationContext): Promise<GoogleAccountRecord> {
    const { grant, existing, reuseRefreshToken, clientConfiguration, credentialProfileId } =
      candidate;
    const clientId = clientConfiguration?.clientId ?? this.options.gateway.clientId;
    if (!clientId) throw new AccountError('ClientConfigurationInvalid');
    const resolvedCredentialProfileId = credentialProfileId ?? existing?.credentialProfileId;
    const id = existing?.id ?? randomUUID();
    const credentialRef = existing?.credentialRef ?? randomUUID();
    let refreshToken = grant.refreshToken;
    let refreshExpiresAt = grant.refreshExpiresAt;
    if (!refreshToken && existing && reuseRefreshToken) {
      const saved = (await this.options.credentials.decrypt(existing, ctx)).credentials;
      refreshToken = saved.refreshToken;
      refreshExpiresAt = saved.refreshExpiresAt;
    }
    const currentTime = now();
    if (
      !refreshToken ||
      (refreshExpiresAt !== undefined && !dayjs(refreshExpiresAt).isAfter(currentTime))
    ) {
      throw new AccountError('AuthRequired');
    }
    if (!grant.accessToken || !dayjs(grant.expiresAt).isAfter(currentTime)) {
      throw new AccountError('InvalidResponse');
    }

    const profile = await waitForAccountOperation(
      clientConfiguration
        ? this.options.gateway.check(grant.accessToken, ctx, clientConfiguration)
        : this.options.gateway.check(grant.accessToken, ctx),
      ctx.signal,
    );
    const credentials: SavedCredentials = {
      version: 1,
      subject: grant.subject,
      oauthClientId: clientId,
      credentialRef,
      refreshToken,
      refreshExpiresAt,
    };
    const encrypted = await this.options.credentials.encrypt(
      {
        id,
        subject: grant.subject,
        oauthClientId: clientId,
        ...(resolvedCredentialProfileId
          ? { credentialProfileId: resolvedCredentialProfileId }
          : {}),
        credentialRef,
      },
      credentials,
      ctx,
    );
    const timestamp = nowIso();
    const record: GoogleAccountRecord = {
      id,
      subject: credentials.subject,
      oauthClientId: clientId,
      ...(resolvedCredentialProfileId ? { credentialProfileId: resolvedCredentialProfileId } : {}),
      credentialRef,
      email: profile.email ?? grant.email ?? existing?.email,
      displayName: profile.displayName ?? existing?.displayName,
      grantedScopes: [...grant.grantedScopes],
      encryptedCredentials: encrypted,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
      revision: (existing?.revision ?? 0) + 1,
    };
    await this.options.repository.save(record, existing?.revision, ctx);
    return record;
  }
}
