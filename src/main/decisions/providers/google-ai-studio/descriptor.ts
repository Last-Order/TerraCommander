import { z } from 'zod';
import { DecisionError } from '@main/decisions/core/errors';
import type { DecisionModelBinding } from '@main/decisions/core/ports';
import type { DecisionFieldDescriptor, DecisionProfileAttributes } from '@shared/decisions';

const attributesSchema = z.strictObject({});

/** SDK-free registration metadata: reading provider catalog never loads the Vercel AI SDK. */
export const googleAiStudioMetadata = {
  id: 'google-ai-studio' as const,
  credentialType: 'google-ai-studio-api-key' as const,
  attributeFields: [] as readonly DecisionFieldDescriptor[],
  models: [
    {
      modelId: 'gemini-decision-1',
      upstreamModelId: 'gemini-decision-1',
      maxItemsPerRequest: 1000,
      maxContextTokens: 262_144,
      supportsGlobalComparison: true,
    },
  ] as readonly DecisionModelBinding[],
};

export function validateGoogleAiStudioAttributes(input: unknown): DecisionProfileAttributes {
  const parsed = attributesSchema.safeParse(input);
  if (!parsed.success) throw new DecisionError('InvalidArgument');
  return parsed.data;
}
