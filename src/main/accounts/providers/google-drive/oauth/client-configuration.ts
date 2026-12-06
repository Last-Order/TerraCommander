import { z } from 'zod';
import { AccountError } from '@main/accounts/core/errors';
import { parseAccountData } from '@main/accounts/core/models';
import type { OperationContext } from '@main/common/operation-context';
import { CredentialProfileError, type CredentialProfileService } from '@main/credentials';

export interface GoogleClientConfiguration {
  clientId: string;
  clientSecret?: string | undefined;
}

const clientSchema = z.strictObject({
  clientId: z.string().regex(/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/),
  clientSecret: z.string().min(1).optional(),
});

/** Validate client values selected by the current Vite mode when the provider is first used. */
export function readGoogleClientConfiguration(
  clientId: string | undefined,
  clientSecret?: string,
): GoogleClientConfiguration | undefined {
  if (!clientId) return undefined;
  const candidate = { clientId, ...(clientSecret ? { clientSecret } : {}) };
  return parseAccountData(clientSchema, candidate, 'ClientConfigurationInvalid');
}

export async function resolveGoogleClientConfiguration(
  credentialProfiles: CredentialProfileService | undefined,
  credentialProfileId: string,
  ctx: OperationContext,
): Promise<GoogleClientConfiguration> {
  if (!credentialProfiles) throw new AccountError('ClientConfigurationInvalid');
  try {
    const resolved = await credentialProfiles.resolve(
      credentialProfileId,
      'google-oauth-client',
      ctx,
    );
    const clientId =
      typeof resolved.attributes.clientId === 'string' ? resolved.attributes.clientId : undefined;
    const clientSecret = resolved.secrets.clientSecret;
    const configuration = readGoogleClientConfiguration(clientId, clientSecret);
    if (!configuration) throw new AccountError('ClientConfigurationInvalid');
    return configuration;
  } catch (error) {
    if (error instanceof AccountError) throw error;
    if (error instanceof CredentialProfileError) {
      if (error.code === 'CredentialStoreUnavailable' || error.code === 'Cancelled') {
        throw new AccountError(error.code, error);
      }
      throw new AccountError('ClientConfigurationInvalid', error);
    }
    throw new AccountError('ClientConfigurationInvalid', error);
  }
}
