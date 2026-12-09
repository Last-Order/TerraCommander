import { ActionIcon, Badge, Button, Group, Radio, Skeleton, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Pencil, PlugZap, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import type { DecisionProfilesSnapshot, DecisionProfileSummary } from '@shared/decisions';
import { errorKey, resultOf } from '../storage/storage-client';
import {
  DECISION_CATALOG_KEY,
  DECISION_PROFILES_KEY,
  decisionModelName,
  decisionProviderLabel,
} from './decision-labels';
import { DecisionProfileForm } from './DecisionProfileForm';
import classes from './DecisionSettingsSection.module.css';

const decisionSettingsNotification = 'decision-settings-notification';

type EditorState = { mode: 'create' } | { mode: 'edit'; profile: DecisionProfileSummary };

export function DecisionSettingsSection() {
  const { t } = useTranslation(['decisions', 'common', 'errors']);
  const {
    data: snapshot,
    isLoading,
    error,
    mutate,
  } = useSWR(DECISION_PROFILES_KEY, () => resultOf(window.desktop.decisions.getProfiles()));
  const { data: catalog } = useSWR(DECISION_CATALOG_KEY, () =>
    resultOf(window.desktop.decisions.getCatalog()),
  );

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [deleting, setDeleting] = useState<DecisionProfileSummary | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);

  const profiles = snapshot?.profiles ?? [];
  const activeProfileId = snapshot?.activeProfileId ?? null;
  const hasModels = (catalog?.models.length ?? 0) > 0;
  const existingNames = profiles.map((item) => item.name);

  function showError(failure: unknown) {
    notifications.show({
      id: decisionSettingsNotification,
      color: 'red',
      message: t(`errors:${errorKey(failure)}`),
    });
  }

  async function handleSetActive(id: string) {
    setActivatingId(id);
    try {
      const next = await resultOf(window.desktop.decisions.setActiveProfile(id));
      await mutate(next, { revalidate: false });
    } catch (failure) {
      showError(failure);
    } finally {
      setActivatingId(null);
    }
  }

  async function handleTest(profile: DecisionProfileSummary) {
    setTestingId(profile.id);
    try {
      await resultOf(window.desktop.decisions.testProfile(profile.id));
      notifications.show({
        id: decisionSettingsNotification,
        color: 'teal',
        message: t('testSuccess', { name: profile.name }),
      });
    } catch (failure) {
      showError(failure);
    } finally {
      setTestingId(null);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusyDelete(true);
    try {
      const next = await resultOf(window.desktop.decisions.removeProfile(deleting.id));
      await mutate(next, { revalidate: false });
      setDeleting(null);
      notifications.show({
        id: decisionSettingsNotification,
        color: 'teal',
        message: t('deletedNotice'),
      });
    } catch (failure) {
      showError(failure);
    } finally {
      setBusyDelete(false);
    }
  }

  function handleSaved(next: DecisionProfilesSnapshot) {
    void mutate(next, { revalidate: false });
    setEditor(null);
    notifications.show({
      id: decisionSettingsNotification,
      color: 'teal',
      message: t('savedNotice'),
    });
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
          disabled={!hasModels}
          onClick={() => setEditor({ mode: 'create' })}
        >
          {t('add')}
        </Button>
      </div>

      {isLoading && (
        <Stack gap="xs" aria-label={t('loading')}>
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

      {!isLoading && !error && profiles.length === 0 && (
        <div className={classes.empty}>
          <span className={classes.emptyIcon} aria-hidden="true">
            <Sparkles size={18} strokeWidth={1.5} />
          </span>
          <Text size="sm" c="dimmed">
            {t('empty')}
          </Text>
          <Button
            size="compact-sm"
            variant="light"
            leftSection={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
            disabled={!hasModels}
            onClick={() => setEditor({ mode: 'create' })}
          >
            {t('addFirst')}
          </Button>
        </div>
      )}

      {!isLoading && !error && profiles.length > 0 && (
        <ul className={classes.list} role="radiogroup" aria-label={t('title')}>
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            const hint = Object.values(profile.secretHints)[0];
            const isTesting = testingId === profile.id;
            const isActivating = activatingId === profile.id;

            return (
              <li
                key={profile.id}
                className={classes.row}
                data-active={isActive || undefined}
                data-pending={isActivating || undefined}
              >
                <label
                  className={classes.choice}
                  htmlFor={`decision-profile-${profile.id}`}
                  title={isActive ? undefined : t('useModel')}
                  data-disabled={activatingId !== null || undefined}
                >
                  <Radio
                    id={`decision-profile-${profile.id}`}
                    size="xs"
                    className={classes.radio}
                    name="decision-active-profile"
                    value={profile.id}
                    checked={isActive}
                    disabled={activatingId !== null}
                    onChange={() => void handleSetActive(profile.id)}
                  />
                  <div className={classes.meta}>
                    <div className={classes.titleLine}>
                      <Text size="sm" fw={500} className={classes.name} title={profile.name}>
                        {profile.name}
                      </Text>
                      {isActive && (
                        <Badge
                          size="xs"
                          variant="light"
                          radius="sm"
                          className={classes.activeBadge}
                        >
                          {t('active')}
                        </Badge>
                      )}
                    </div>
                    <div className={classes.subtitle}>
                      <span className={classes.provider}>{decisionModelName(profile.model)}</span>
                      <span className={classes.separator} aria-hidden="true">
                        ·
                      </span>
                      <span className={classes.provider}>
                        {decisionProviderLabel(profile.provider)}
                      </span>
                      {hint && (
                        <>
                          <span className={classes.separator} aria-hidden="true">
                            ·
                          </span>
                          <span className={classes.code} title={hint}>
                            {hint}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </label>

                <Group gap={2} wrap="nowrap" className={classes.actions}>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    loading={isTesting}
                    disabled={testingId !== null && !isTesting}
                    aria-label={t('testConnection')}
                    title={t('testConnection')}
                    onClick={() => void handleTest(profile)}
                  >
                    <PlugZap size={15} strokeWidth={1.6} aria-hidden="true" />
                  </ActionIcon>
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
      )}

      {editor && catalog && hasModels && (
        <AppDialog
          opened
          variant="panel"
          onClose={() => setEditor(null)}
          title={editor.mode === 'edit' ? t('editTitle') : t('addTitle')}
        >
          <DecisionProfileForm
            catalog={catalog}
            existingNames={existingNames}
            editing={editor.mode === 'edit' ? editor.profile : undefined}
            onCancel={() => setEditor(null)}
            onSaved={handleSaved}
          />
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
                  {t('common:cancel')}
                </Button>
                <Button color="red" loading={busyDelete} onClick={() => void confirmDelete()}>
                  {t('common:delete')}
                </Button>
              </>
            }
          >
            <Text size="sm">{t('deleteConfirm', { name: deleting.name })}</Text>
          </AppDialogContent>
        </AppDialog>
      )}
    </Stack>
  );
}
