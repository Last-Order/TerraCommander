import type { TFunction } from 'i18next';
import type {
  DecisionContextField,
  DecisionFieldDescriptor,
  DecisionModelId,
  DecisionProviderId,
} from '@shared/decisions';

export const DECISION_CATALOG_KEY = 'decisions/catalog';
export const DECISION_PROFILES_KEY = 'decisions/profiles';

export function decisionModelName(model: DecisionModelId): string {
  switch (model) {
    case 'gemini-decision-1':
      return 'Gemini Decision 1';
  }
}

export function decisionProviderLabel(provider: DecisionProviderId): string {
  switch (provider) {
    case 'google-ai-studio':
      return 'Google AI Studio';
  }
}

export function suggestDecisionProfileName(
  model: DecisionModelId,
  provider: DecisionProviderId,
  existingNames: readonly string[],
): string {
  const base = `${decisionModelName(model)} · ${decisionProviderLabel(provider)}`;
  const taken = new Set(existingNames.map((item) => item.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let suffix = 2;
  while (taken.has(`${base} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base} ${suffix}`;
}

export function decisionFieldLabel(
  field: DecisionFieldDescriptor,
  t: TFunction<'decisions'>,
): string {
  switch (field.key) {
    case 'apiKey':
      return t('fieldApiKey');
    default:
      return field.key;
  }
}

export function decisionFieldPlaceholder(
  field: DecisionFieldDescriptor,
  hasSavedSecret: boolean,
  t: TFunction<'decisions'>,
): string | undefined {
  if (field.secret && hasSavedSecret) {
    return t('secretSavedPlaceholder');
  }
  switch (field.key) {
    case 'apiKey':
      return t('fieldApiKeyPlaceholder');
    default:
      return undefined;
  }
}

export function decisionContextFieldLabel(
  field: DecisionContextField,
  t: TFunction<'decisions'>,
): string {
  switch (field) {
    case 'kind':
      return t('contextFieldKind');
    case 'size':
      return t('contextFieldSize');
    case 'modifiedAt':
      return t('contextFieldModifiedAt');
    case 'mediaType':
      return t('contextFieldMediaType');
    case 'directoryPath':
      return t('contextFieldDirectoryPath');
  }
}
