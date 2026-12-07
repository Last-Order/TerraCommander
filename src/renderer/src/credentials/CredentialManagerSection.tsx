import { ActionIcon, Button, Group, Skeleton, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import type {
  CredentialProfileSummary,
  CredentialType,
  CredentialTypeDescriptor,
} from '@shared/credentials';
import type { StorageProvider } from '@shared/storage-browser';
import {
  formatStorageTypeName,
  storageProviderOption,
  storageProviderOrder,
  StorageTypePicker,
} from '../storage/connections/StorageTypePicker';
import { errorKey, resultOf } from '../storage/storage-client';
import { formatStorageLabel } from '../storage/storage-labels';
import {
  CREDENTIALS_LIST_KEY,
  CREDENTIAL_TYPES_KEY,
  credentialTypeLabel,
  credentialTypeOptionLabel,
} from './credential-labels';
import { CredentialForm } from './CredentialForm';
import { CredentialTypePicker } from './CredentialTypePicker';
import classes from './CredentialManagerSection.module.css';

const managerNotification = 'credential-manager-notification';

function primaryAttributePreview(profile: CredentialProfileSummary): string | undefined {
  const first = Object.values(profile.attributes).find(
    (value) => typeof value === 'string' && value.length > 0,
  );
  return typeof first === 'string' ? first : undefined;
}

type CredentialGroup =
  | {
      key: string;
      kind: 'provider';
      provider: StorageProvider;
      profiles: CredentialProfileSummary[];
    }
  | {
      key: string;
      kind: 'type';
      type: CredentialType;
      profiles: CredentialProfileSummary[];
    };

function groupCredentialProfiles(
  profiles: readonly CredentialProfileSummary[],
  types: readonly CredentialTypeDescriptor[] | undefined,
): CredentialGroup[] {
  const descriptorByType = new Map(types?.map((item) => [item.type, item]));
  const groups = new Map<string, CredentialGroup>();

  for (const profile of profiles) {
    const descriptor = descriptorByType.get(profile.type);
    const singleProvider = descriptor?.providers.length === 1 ? descriptor.providers[0] : undefined;
    const key = singleProvider ? `provider:${singleProvider}` : `type:${profile.type}`;
    const existing = groups.get(key);
    if (existing) {
      existing.profiles.push(profile);
    } else if (singleProvider) {
      groups.set(key, {
        key,
        kind: 'provider',
        provider: singleProvider,
        profiles: [profile],
      });
    } else {
      groups.set(key, {
        key,
        kind: 'type',
        type: profile.type,
        profiles: [profile],
      });
    }
  }

  return Array.from(groups.values()).toSorted((a, b) => {
    if (a.kind === 'provider' && b.kind === 'provider') {
      return storageProviderOrder(a.provider) - storageProviderOrder(b.provider);
    }
    if (a.kind === 'provider') return -1;
    if (b.kind === 'provider') return 1;
    return 0;
  });
}

type EditorState =
  | { mode: 'choose-provider' }
  | { mode: 'choose-type'; provider: StorageProvider; types: readonly CredentialTypeDescriptor[] }
  | {
      mode: 'create';
      provider: StorageProvider;
      descriptor: CredentialTypeDescriptor;
      availableTypes: readonly CredentialTypeDescriptor[];
    }
  | { mode: 'edit'; profile: CredentialProfileSummary };

export function CredentialManagerSection() {
  const { t } = useTranslation(['credentials', 'common', 'errors']);
  const { t: tStorage } = useTranslation('storage');
  const {
    data: profiles,
    isLoading,
    error,
    mutate,
  } = useSWR(CREDENTIALS_LIST_KEY, () => resultOf(window.desktop.credentials.list()));
  const { data: types } = useSWR(CREDENTIAL_TYPES_KEY, () =>
    resultOf(window.desktop.credentials.listTypes()),
  );
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [deleting, setDeleting] = useState<CredentialProfileSummary | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const credentialProviders = useMemo(
    () => Array.from(new Set(types?.flatMap((item) => item.providers) ?? [])),
    [types],
  );
  const groupedProfiles = useMemo(
    () => (profiles ? groupCredentialProfiles(profiles, types) : []),
    [profiles, types],
  );

  function selectProvider(provider: StorageProvider) {
    if (!types) return;
    const matched = types.filter((item) => item.providers.includes(provider));
    if (matched.length === 1 && matched[0]) {
      setEditor({
        mode: 'create',
        provider,
        descriptor: matched[0],
        availableTypes: matched,
      });
      return;
    }
    if (matched.length > 1) {
      setEditor({ mode: 'choose-type', provider, types: matched });
    }
  }

  async function confirmDelete() {
    if (!deleting || deleting.usedBy.length > 0) return;
    setBusyDelete(true);
    try {
      await resultOf(window.desktop.credentials.remove(deleting.id));
      await mutate();
      setDeleting(null);
      notifications.show({
        id: managerNotification,
        color: 'teal',
        message: t('deletedNotice'),
      });
    } catch (failure) {
      notifications.show({
        id: managerNotification,
        color: 'red',
        message: t(`errors:${errorKey(failure)}`),
      });
    } finally {
      setBusyDelete(false);
    }
  }

  let editorDescriptor: CredentialTypeDescriptor | undefined;
  if (editor?.mode === 'create') {
    editorDescriptor = editor.descriptor;
  } else if (editor?.mode === 'edit') {
    editorDescriptor = types?.find((item) => item.type === editor.profile.type);
  }

  return (
    <Stack gap="md" className={classes.section}>
      <div className={classes.header}>
        <div>
          <Text fw={600} size="sm">
            {t('title')}
          </Text>
          <Text size="xs" c="dimmed" mt={2}>
            {t('description')}
          </Text>
        </div>
        <Button
          size="compact-sm"
          leftSection={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
          disabled={credentialProviders.length === 0}
          onClick={() => setEditor({ mode: 'choose-provider' })}
        >
          {t('add')}
        </Button>
      </div>

      {isLoading && (
        <Stack gap="xs" aria-label={t('loading')}>
          <Skeleton height="1rem" width="6rem" radius="sm" />
          <Skeleton height="3.5rem" radius="md" />
        </Stack>
      )}

      {error && !isLoading && (
        <Stack gap="xs" align="flex-start" role="alert">
          <Text size="sm" c="red">
            {t(`errors:${errorKey(error)}`)}
          </Text>
          <Button size="compact-sm" variant="subtle" onClick={() => void mutate()}>
            {t('common:retry')}
          </Button>
        </Stack>
      )}

      {!isLoading && !error && profiles && profiles.length === 0 && (
        <div className={classes.empty}>
          <Text size="sm" c="dimmed">
            {t('empty')}
          </Text>
        </div>
      )}

      {!isLoading && !error && groupedProfiles.length > 0 && (
        <div className={classes.groups}>
          {groupedProfiles.map((group) => {
            const providerOption =
              group.kind === 'provider' ? storageProviderOption(group.provider) : undefined;
            const GroupIcon = providerOption?.icon ?? KeyRound;
            let groupTitle: string;
            if (providerOption) {
              groupTitle = formatStorageTypeName(providerOption, tStorage);
            } else if (group.kind === 'type') {
              groupTitle = credentialTypeLabel(group.type, t);
            } else {
              groupTitle = group.provider;
            }
            const titleId = `credential-group-${group.key}`;

            return (
              <section key={group.key} className={classes.group} aria-labelledby={titleId}>
                <h3 id={titleId} className={classes.groupTitle}>
                  <GroupIcon
                    size={14}
                    strokeWidth={1.75}
                    className={classes.groupIcon}
                    aria-hidden="true"
                  />
                  <span>{groupTitle}</span>
                </h3>
                <ul className={classes.groupList}>
                  {group.profiles.map((profile) => {
                    const preview = primaryAttributePreview(profile);
                    const subtype =
                      group.kind === 'provider'
                        ? credentialTypeOptionLabel(profile.type, t)
                        : undefined;
                    const usageCount = profile.usedBy.length;
                    let usageText: string = t('unused');
                    if (usageCount === 1) usageText = t('usedByCount', { count: 1 });
                    else if (usageCount > 1)
                      usageText = t('usedByCountPlural', { count: usageCount });
                    const usageTitle =
                      usageCount > 0
                        ? profile.usedBy
                            .map((usage) => formatStorageLabel(usage.name, tStorage))
                            .join('\n')
                        : undefined;

                    return (
                      <li key={profile.id} className={classes.row}>
                        <div className={classes.meta}>
                          <Text size="sm" fw={500} className={classes.name} title={profile.name}>
                            {profile.name}
                          </Text>
                          {(subtype || preview) && (
                            <div className={classes.subtitle}>
                              {subtype && <span className={classes.subtype}>{subtype}</span>}
                              {subtype && preview && (
                                <span className={classes.separator} aria-hidden="true">
                                  ·
                                </span>
                              )}
                              {preview && (
                                <span className={classes.detail} title={preview}>
                                  {preview}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <span
                          className={classes.usage}
                          data-in-use={usageCount > 0 ? 'true' : undefined}
                          title={usageTitle}
                        >
                          {usageCount > 0 && (
                            <span className={classes.usageDot} aria-hidden="true" />
                          )}
                          <span>{usageText}</span>
                        </span>
                        <Group gap={4} wrap="nowrap" className={classes.actions}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={t('common:edit')}
                            title={t('common:edit')}
                            onClick={() => setEditor({ mode: 'edit', profile })}
                          >
                            <Pencil size={15} strokeWidth={1.6} aria-hidden="true" />
                          </ActionIcon>
                          <ActionIcon
                            variant="subtle"
                            color="red"
                            aria-label={t('common:delete')}
                            title={t('common:delete')}
                            onClick={() => setDeleting(profile)}
                          >
                            <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                          </ActionIcon>
                        </Group>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {editor && types && (
        <AppDialog
          opened
          variant={editor.mode === 'edit' ? 'panel' : 'wizard'}
          onClose={() => setEditor(null)}
          title={editor.mode === 'edit' ? t('editTitle') : t('add')}
        >
          {editor.mode === 'choose-provider' && (
            <AppDialogContent
              footer={
                <Button variant="default" onClick={() => setEditor(null)}>
                  {t('common:cancel')}
                </Button>
              }
            >
              <StorageTypePicker
                providers={credentialProviders}
                onSelect={(option) => selectProvider(option.id)}
              />
            </AppDialogContent>
          )}
          {editor.mode === 'choose-type' && (
            <AppDialogContent
              footer={
                <>
                  <Button
                    variant="subtle"
                    color="gray"
                    onClick={() => setEditor({ mode: 'choose-provider' })}
                  >
                    {t('common:back')}
                  </Button>
                  <Button variant="default" onClick={() => setEditor(null)}>
                    {t('common:cancel')}
                  </Button>
                </>
              }
            >
              <CredentialTypePicker
                types={editor.types}
                onSelect={(descriptor) =>
                  setEditor({
                    mode: 'create',
                    provider: editor.provider,
                    descriptor,
                    availableTypes: editor.types,
                  })
                }
              />
            </AppDialogContent>
          )}
          {(editor.mode === 'create' || editor.mode === 'edit') && editorDescriptor && (
            <CredentialForm
              descriptor={editorDescriptor}
              editing={editor.mode === 'edit' ? editor.profile : undefined}
              onBack={
                editor.mode === 'create'
                  ? () =>
                      setEditor(
                        editor.availableTypes.length > 1
                          ? {
                              mode: 'choose-type',
                              provider: editor.provider,
                              types: editor.availableTypes,
                            }
                          : { mode: 'choose-provider' },
                      )
                  : undefined
              }
              onCancel={() => setEditor(null)}
              onSaved={() => {
                void mutate();
                setEditor(null);
                notifications.show({
                  id: managerNotification,
                  color: 'teal',
                  message: t('savedNotice'),
                });
              }}
            />
          )}
        </AppDialog>
      )}

      {deleting && (
        <AppDialog
          opened
          variant="compact"
          onClose={() => {
            if (!busyDelete) setDeleting(null);
          }}
          title={t('deleteTitle')}
        >
          <AppDialogContent
            footer={
              <>
                <Button variant="default" disabled={busyDelete} onClick={() => setDeleting(null)}>
                  {deleting.usedBy.length > 0 ? t('common:close') : t('common:cancel')}
                </Button>
                {deleting.usedBy.length === 0 && (
                  <Button color="red" loading={busyDelete} onClick={() => void confirmDelete()}>
                    {t('common:delete')}
                  </Button>
                )}
              </>
            }
          >
            {deleting.usedBy.length > 0 ? (
              <div>
                <Text size="sm">{t('deleteInUse', { name: deleting.name })}</Text>
                <ul className={classes.usageList}>
                  {deleting.usedBy.map((usage) => (
                    <li key={usage.connectionId}>
                      <Text size="sm" fw={500}>
                        {formatStorageLabel(usage.name, tStorage)}
                      </Text>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Text size="sm">{t('deleteConfirm', { name: deleting.name })}</Text>
            )}
          </AppDialogContent>
        </AppDialog>
      )}
    </Stack>
  );
}
