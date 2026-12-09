import { Button, Checkbox, Skeleton, Stack, Switch, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSetting } from '@renderer/settings/useSetting';
import { errorKey, resultOf } from '@renderer/storage/storage-client';
import { decisionContextFields, type DecisionContextField } from '@shared/decisions';
import { decisionContextFieldLabel } from './decision-labels';
import classes from './DecisionBehaviorSection.module.css';

const decisionBehaviorNotification = 'decision-behavior-notification';

export function DecisionBehaviorSection() {
  const { t } = useTranslation(['decisions', 'common', 'errors']);
  const {
    data: contextFields,
    error: fieldsError,
    isLoading: fieldsLoading,
    mutate: mutateFields,
  } = useSetting('decisions.contextFields');
  const {
    data: confirmBeforeSelect,
    error: confirmError,
    isLoading: confirmLoading,
    mutate: mutateConfirm,
  } = useSetting('decisions.confirmBeforeSelect');

  const [savingFields, setSavingFields] = useState(false);
  const [savingConfirm, setSavingConfirm] = useState(false);
  const confirmSwitchId = useId();

  const isLoading = fieldsLoading || confirmLoading;
  const loadError = fieldsError ?? confirmError;
  const ready = contextFields !== undefined && confirmBeforeSelect !== undefined;

  function showError(failure: unknown) {
    notifications.show({
      id: decisionBehaviorNotification,
      color: 'red',
      message: t(`errors:${errorKey(failure)}`),
    });
  }

  async function toggleField(field: DecisionContextField, checked: boolean) {
    if (!contextFields) return;
    const selected = new Set(contextFields);
    if (checked) {
      selected.add(field);
    } else {
      selected.delete(field);
    }
    const next = decisionContextFields.filter((item) => selected.has(item));

    setSavingFields(true);
    void mutateFields(next, { revalidate: false });
    try {
      const saved = await resultOf(window.desktop.settings.set('decisions.contextFields', next));
      await mutateFields(saved, { revalidate: false });
    } catch (failure) {
      showError(failure);
      await mutateFields();
    } finally {
      setSavingFields(false);
    }
  }

  async function toggleConfirm(checked: boolean) {
    setSavingConfirm(true);
    void mutateConfirm(checked, { revalidate: false });
    try {
      const saved = await resultOf(
        window.desktop.settings.set('decisions.confirmBeforeSelect', checked),
      );
      await mutateConfirm(saved, { revalidate: false });
    } catch (failure) {
      showError(failure);
      await mutateConfirm();
    } finally {
      setSavingConfirm(false);
    }
  }

  function retry() {
    void mutateFields();
    void mutateConfirm();
  }

  return (
    <Stack gap="md" className={classes.section}>
      <div>
        <Text fw={600} size="sm">
          {t('behaviorTitle')}
        </Text>
        <Text size="xs" c="dimmed" mt={2}>
          {t('behaviorDescription')}
        </Text>
      </div>

      {isLoading && !ready && <Skeleton height="9rem" radius="md" />}

      {loadError && !ready && !isLoading && (
        <Stack gap="xs" align="flex-start" role="alert">
          <Text size="sm" c="red">
            {t(`errors:${errorKey(loadError)}`)}
          </Text>
          <Button size="compact-sm" variant="subtle" onClick={retry}>
            {t('common:retry')}
          </Button>
        </Stack>
      )}

      {ready && (
        <div className={classes.card}>
          <div className={classes.group}>
            <div>
              <Text size="sm" fw={500}>
                {t('contextFieldsTitle')}
              </Text>
              <Text size="xs" c="dimmed" mt={2}>
                {t('contextFieldsDescription')}
              </Text>
            </div>
            <div className={classes.fieldGrid}>
              <Checkbox size="sm" checked disabled label={t('contextFieldNameRequired')} />
              {decisionContextFields.map((field) => (
                <Checkbox
                  key={field}
                  size="sm"
                  checked={contextFields.includes(field)}
                  disabled={savingFields}
                  label={decisionContextFieldLabel(field, t)}
                  onChange={(event) => void toggleField(field, event.currentTarget.checked)}
                />
              ))}
            </div>
          </div>

          <div className={classes.group}>
            <label className={classes.switchRow} htmlFor={confirmSwitchId}>
              <div className={classes.switchCopy}>
                <Text size="sm" fw={500}>
                  {t('confirmBeforeSelectTitle')}
                </Text>
                <Text size="xs" c="dimmed" mt={2}>
                  {t('confirmBeforeSelectDescription')}
                </Text>
              </div>
              <Switch
                id={confirmSwitchId}
                className={classes.switchControl}
                size="sm"
                checked={confirmBeforeSelect}
                disabled={savingConfirm}
                onChange={(event) => void toggleConfirm(event.currentTarget.checked)}
              />
            </label>
          </div>
        </div>
      )}
    </Stack>
  );
}
