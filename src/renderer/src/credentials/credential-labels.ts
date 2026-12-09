import type { TFunction } from 'i18next';
import type { CredentialFieldDescriptor, CredentialType } from '@shared/credentials';

export const CREDENTIALS_LIST_KEY = 'credentials/list';
export const CREDENTIAL_TYPES_KEY = 'credentials/types';

export function credentialTypeLabel(type: CredentialType, t: TFunction<'credentials'>): string {
  switch (type) {
    case 'google-oauth-client':
      return t('typeGoogleOAuthClient');
    case 'google-ai-studio-api-key':
      return 'Google AI Studio API Key';
  }
}

export function credentialTypeOptionLabel(
  type: CredentialType,
  t: TFunction<'credentials'>,
): string {
  switch (type) {
    case 'google-oauth-client':
      return t('typeGoogleOAuthClientOption');
    case 'google-ai-studio-api-key':
      return 'Google AI Studio API Key';
  }
}

export function credentialTypeDescription(
  type: CredentialType,
  t: TFunction<'credentials'>,
): string {
  switch (type) {
    case 'google-oauth-client':
      return t('typeGoogleOAuthClientDescription');
    case 'google-ai-studio-api-key':
      return 'Google AI Studio API Key';
  }
}

export function credentialFieldLabel(
  field: CredentialFieldDescriptor,
  t: TFunction<'credentials'>,
): string {
  if (field.key === 'clientId') return t('fieldClientId');
  if (field.key === 'clientSecret') {
    return field.required ? t('fieldClientSecret') : t('fieldClientSecretOptional');
  }
  return field.key;
}

export function credentialFieldPlaceholder(
  field: CredentialFieldDescriptor,
  hasSavedSecret: boolean,
  t: TFunction<'credentials'>,
): string | undefined {
  if (field.secret && hasSavedSecret) return t('secretSavedPlaceholder');
  if (field.key === 'clientId') return t('fieldClientIdPlaceholder');
  return undefined;
}
