import type {
  DecisionModelDescriptor,
  DecisionModelId,
  DecisionProviderId,
} from '@shared/decisions';
import { DecisionError } from './errors';

const models: Record<DecisionModelId, DecisionModelDescriptor> = {
  'gemini-decision-1': {
    id: 'gemini-decision-1',
    providers: ['google-ai-studio'],
    maxItemsPerRequest: 1000,
    maxContextTokens: 262_144,
    supportsGlobalComparison: true,
  },
};

export function listDecisionModelDescriptors(): DecisionModelDescriptor[] {
  return Object.values(models).map((descriptor) => structuredClone(descriptor));
}

export function getDecisionModelDescriptor(
  modelId: DecisionModelId,
  providerId: DecisionProviderId,
): DecisionModelDescriptor {
  const descriptor = models[modelId];
  if (!descriptor || !descriptor.providers.includes(providerId)) {
    throw new DecisionError('InvalidArgument');
  }
  return structuredClone(descriptor);
}
