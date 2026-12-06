import { z } from 'zod';
import { parseAccountData } from '@main/accounts/core/models';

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
