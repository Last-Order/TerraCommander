import { z } from 'zod';
import { DecisionError } from '@main/decisions/core/errors';
import type { DecisionProfileAttributes, DecisionProviderDescriptor } from '@shared/decisions';

const attributesSchema = z.strictObject({});

/** SDK-free descriptor: reading provider metadata never loads the Vercel AI SDK or Google provider. */
export const googleAiStudioDescriptor: DecisionProviderDescriptor = {
  id: 'google-ai-studio',
  credentialType: 'google-ai-studio-api-key',
  fields: [
    {
      key: 'apiKey',
      kind: 'secret',
      required: true,
      secret: true,
    },
  ],
};

export function validateGoogleAiStudioAttributes(input: unknown): DecisionProfileAttributes {
  const parsed = attributesSchema.safeParse(input);
  if (!parsed.success) throw new DecisionError('InvalidArgument');
  return parsed.data;
}
