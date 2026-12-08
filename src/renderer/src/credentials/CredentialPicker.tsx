import { Badge, Button, Skeleton, Stack, Text } from '@mantine/core';
import { Check, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { AppDialogContent } from '@renderer/components/AppDialog';
import type { CredentialProfileSummary, CredentialTypeDescriptor } from '@shared/credentials';
import type { StorageProvider, StorageProviderSetupInfo } from '@shared/storage-browser';
import { errorKey, resultOf } from '../storage/storage-client';
import {
  CREDENTIALS_LIST_KEY,
  CREDENTIAL_TYPES_KEY,
  credentialTypeLabel,
} from './credential-labels';
import { CredentialForm } from './CredentialForm';
import { CredentialTypePicker } from './CredentialTypePicker';
import classes from './CredentialPicker.module.css';

export const BUILT_IN_CREDENTIAL_CHOICE = '__builtin__';

interface CredentialPickerProps {
  provider: StorageProvider;
  disabled?: boolean;
  hint?: ReactNode | undefined;
  footer?: ((selectedId: string | null) => ReactNode) | undefined;
  onBack?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
}

function primaryAttribute(profile: CredentialProfileSummary): string | undefined {
  const first = Object.values(profile.attributes).find(
    (value) => typeof value === 'string' && value.length > 0,
  );
  return typeof first === 'string' ? first : undefined;
}

export function CredentialPicker({
  provider,
  disabled = false,
  hint,
  footer,
  onBack,
  onCancel,
}: CredentialPickerProps) {
  const { t } = useTranslation(['credentials', 'common', 'errors']);
  const {
    data: setupInfo,
    isLoading: loadingSetup,
    error: setupError,
  } = useSWR<StorageProviderSetupInfo>(`storage/provider-setup/${provider}`, () =>
    resultOf(window.desktop.storage.getProviderSetupInfo(provider)),
  );
  const {
    data: allProfiles,
    isLoading: loadingProfiles,
    error: profilesError,
    mutate: mutateProfiles,
  } = useSWR(CREDENTIALS_LIST_KEY, () => resultOf(window.desktop.credentials.list()));
  const { data: allTypes, isLoading: loadingTypes } = useSWR(CREDENTIAL_TYPES_KEY, () =>
    resultOf(window.desktop.credentials.listTypes()),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [chosenCreateDescriptor, setChosenCreateDescriptor] =
    useState<CredentialTypeDescriptor | null>(null);

  const compatibleTypes = useMemo(() => {
    if (!setupInfo || !allTypes) return [];
    const allowed = new Set(setupInfo.credentialTypes);
    return allTypes.filter((item) => allowed.has(item.type));
  }, [setupInfo, allTypes]);

  const compatibleProfiles = useMemo(() => {
    if (!setupInfo || !allProfiles) return [];
    const allowed = new Set(setupInfo.credentialTypes);
    return allProfiles.filter((item) => allowed.has(item.type));
  }, [setupInfo, allProfiles]);

  const hasBuiltIn = Boolean(setupInfo?.builtInClientDisplayId);
  const loading = loadingSetup || loadingProfiles || loadingTypes;
  const error = setupError ?? profilesError;
  const hasAnyChoice = compatibleProfiles.length > 0 || hasBuiltIn;
  const showCreateForm = !loading && !error && (creating || !hasAnyChoice);

  const validIds = new Set(compatibleProfiles.map((item) => item.id));
  if (hasBuiltIn) validIds.add(BUILT_IN_CREDENTIAL_CHOICE);
  const defaultId = compatibleProfiles[0]?.id ?? (hasBuiltIn ? BUILT_IN_CREDENTIAL_CHOICE : null);
  let effectiveSelectedId: string | null = null;
  if (!loading && !error && !showCreateForm) {
    effectiveSelectedId = selectedId && validIds.has(selectedId) ? selectedId : defaultId;
  }

  if (loading) {
    return (
      <AppDialogContent footer={footer?.(null)}>
        <Stack gap="xs" aria-label={t('loading')}>
          <Skeleton height="3rem" radius="md" />
          <Skeleton height="3rem" radius="md" />
        </Stack>
      </AppDialogContent>
    );
  }

  if (error) {
    return (
      <AppDialogContent footer={footer?.(null)}>
        <Text size="sm" c="red" role="alert">
          {t(`errors:${errorKey(error)}`)}
        </Text>
      </AppDialogContent>
    );
  }

  if (showCreateForm) {
    const activeDescriptor =
      compatibleTypes.length === 1 ? compatibleTypes[0] : chosenCreateDescriptor;
    const handleBack = hasAnyChoice
      ? () => {
          setChosenCreateDescriptor(null);
          setCreating(false);
        }
      : onBack;

    if (!activeDescriptor) {
      return (
        <AppDialogContent
          footer={
            <>
              {handleBack && (
                <Button variant="subtle" color="gray" onClick={handleBack}>
                  {t('common:back')}
                </Button>
              )}
              {onCancel && (
                <Button variant="default" onClick={onCancel}>
                  {t('common:cancel')}
                </Button>
              )}
            </>
          }
        >
          <Stack gap="sm">
            {!hasAnyChoice && (
              <Text size="sm" c="dimmed">
                {t('noCompatibleHint')}
              </Text>
            )}
            <CredentialTypePicker
              types={compatibleTypes}
              onSelect={(descriptor) => setChosenCreateDescriptor(descriptor)}
            />
          </Stack>
        </AppDialogContent>
      );
    }

    return (
      <CredentialForm
        descriptor={activeDescriptor}
        lead={
          !hasAnyChoice ? (
            <Text size="sm" c="dimmed">
              {t('noCompatibleHint')}
            </Text>
          ) : undefined
        }
        submitLabel={t('common:save')}
        onBack={compatibleTypes.length > 1 ? () => setChosenCreateDescriptor(null) : handleBack}
        onCancel={onCancel}
        onSaved={(created) => {
          void mutateProfiles(
            (previous) =>
              previous
                ? [...previous.filter((item) => item.id !== created.id), created]
                : [created],
            { revalidate: true },
          );
          setSelectedId(created.id);
          setChosenCreateDescriptor(null);
          setCreating(false);
        }}
      />
    );
  }

  return (
    <AppDialogContent footer={footer?.(effectiveSelectedId)}>
      <Stack gap="md">
        <Stack gap="xs">
          <div className={classes.headerRow}>
            <Text size="sm" fw={500}>
              {t('selectPrompt')}
            </Text>
            <Button
              size="compact-xs"
              variant="subtle"
              leftSection={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
              disabled={disabled}
              onClick={() => setCreating(true)}
            >
              {t('addNew')}
            </Button>
          </div>
          <ul className={classes.list} aria-label={t('selectPrompt')}>
            {compatibleProfiles.map((profile) => {
              const isSelected = effectiveSelectedId === profile.id;
              const detail = primaryAttribute(profile);
              return (
                <li key={profile.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    data-selected={isSelected ? 'true' : 'false'}
                    className={classes.option}
                    disabled={disabled}
                    onClick={() => setSelectedId(profile.id)}
                  >
                    <span className={classes.optionText}>
                      <Text size="sm" fw={500}>
                        {profile.name}
                      </Text>
                      <Text size="xs" c="dimmed" className={classes.detail} title={detail}>
                        {detail ?? credentialTypeLabel(profile.type, t)}
                      </Text>
                    </span>
                    {isSelected && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
            {hasBuiltIn && setupInfo?.builtInClientDisplayId && (
              <li>
                <button
                  type="button"
                  aria-pressed={effectiveSelectedId === BUILT_IN_CREDENTIAL_CHOICE}
                  data-selected={
                    effectiveSelectedId === BUILT_IN_CREDENTIAL_CHOICE ? 'true' : 'false'
                  }
                  className={classes.option}
                  disabled={disabled}
                  onClick={() => setSelectedId(BUILT_IN_CREDENTIAL_CHOICE)}
                >
                  <span className={classes.optionText}>
                    <Text size="sm" fw={500}>
                      {t('builtInClient')}{' '}
                      <Badge size="xs" variant="light" ml={4}>
                        {t('builtInClientHint')}
                      </Badge>
                    </Text>
                    <Text
                      size="xs"
                      c="dimmed"
                      className={classes.detail}
                      title={setupInfo.builtInClientDisplayId}
                    >
                      {setupInfo.builtInClientDisplayId}
                    </Text>
                  </span>
                  {effectiveSelectedId === BUILT_IN_CREDENTIAL_CHOICE && (
                    <Check size={16} strokeWidth={2} aria-hidden="true" />
                  )}
                </button>
              </li>
            )}
          </ul>
        </Stack>
        {hint}
      </Stack>
    </AppDialogContent>
  );
}
