import { createHash, randomBytes } from 'node:crypto';
import { shell } from 'electron';
import { accountError, assertNotCancelled, AccountError } from '@main/accounts/core/errors';
import { waitForAccountOperation } from '@main/accounts/core/operations';
import type { OperationContext } from '@main/common/operation-context';
import type { AppLanguage } from '@shared/language';
import type { GoogleAuthorizationGrant, GoogleSdkGateway } from './google-sdk-gateway';
import { listenForGoogleCallback } from './loopback-callback';

export class GoogleAuthorizationFlow {
  constructor(
    private readonly gateway: GoogleSdkGateway,
    private readonly getLanguage: () => AppLanguage,
  ) {}

  async authorize(ctx: OperationContext, loginHint?: string): Promise<GoogleAuthorizationGrant> {
    assertNotCancelled(ctx.signal);
    const signal = ctx.signal ?? new AbortController().signal;
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const callback = await listenForGoogleCallback(state, signal, this.getLanguage);

    try {
      assertNotCancelled(signal);
      const url = this.gateway.authorizationUrl({
        redirectUri: callback.redirectUri,
        state,
        nonce,
        codeChallenge: challenge,
        loginHint,
      });
      try {
        await waitForAccountOperation(shell.openExternal(url), signal);
      } catch (error) {
        assertNotCancelled(signal);
        throw new AccountError('BrowserUnavailable', error);
      }
      const code = await waitForAccountOperation(callback.code, signal);
      const grant = await waitForAccountOperation(
        this.gateway.exchange(
          {
            redirectUri: callback.redirectUri,
            code,
            codeVerifier: verifier,
            nonce,
          },
          ctx,
        ),
        signal,
      );
      assertNotCancelled(signal);
      return grant;
    } catch (error) {
      throw accountError(error, signal);
    } finally {
      await callback.close();
    }
  }
}
