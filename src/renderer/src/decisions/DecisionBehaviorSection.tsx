import { Button, Checkbox, Skeleton, Slider, Stack, Switch, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSetting } from '@renderer/settings/useSetting';
import { errorKey, resultOf } from '@renderer/storage/storage-client';
import {
  decisionContextFields,
  decisionSelectionThresholdStep,
  maxDecisionSelectionThreshold,
  minDecisionSelectionThreshold,
  type DecisionContextField,
} from '@shared/decisions';
import { decisionContextFieldLabel } from './decision-labels';
import classes from './DecisionBehaviorSection.module.css';

const decisionBehaviorNotification = 'decision-behavior-notification';

function formatThresholdPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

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
  const {
    data: selectionThreshold,
    error: thresholdError,
    isLoading: thresholdLoading,
    mutate: mutateThreshold,
  } = useSetting('decisions.selectionThreshold');

  const [savingFields, setSavingFields] = useState(false);
  const [savingConfirm, setSavingConfirm] = useState(false);
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [draftThreshold, setDraftThreshold] = useState<number | null>(null);
  const confirmSwitchId = useId();

  const isLoading = fieldsLoading || confirmLoading || thresholdLoading;
  const loadError = fieldsError ?? confirmError ?? thresholdError;
  const ready =
    contextFields !== undefined &&
    confirmBeforeSelect !== undefined &&
    selectionThreshold !== undefined;

  const displayedThreshold = draftThreshold ?? selectionThreshold;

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

  async function saveThreshold(value: number) {
    const normalized = Math.round(value * 100) / 100;
    if (normalized === selectionThreshold) {
      setDraftThreshold(null);
      return;
    }

    setSavingThreshold(true);
    void mutateThreshold(normalized, { revalidate: false });
    try {
      const saved = await resultOf(
        window.desktop.settings.set('decisions.selectionThreshold', normalized),
      );
      await mutateThreshold(saved, { revalidate: false });
      setDraftThreshold(null);
    } catch (failure) {
      showError(failure);
      setDraftThreshold(null);
      await mutateThreshold();
    } finally {
      setSavingThreshold(false);
    }
  }

  function retry() {
    void mutateFields();
    void mutateConfirm();
    void mutateThreshold();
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

      {isLoading && !ready && <Skeleton height="12rem" radius="md" />}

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

      {ready && displayedThreshold !== undefined && (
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
            <div className={classes.thresholdHeader}>
              <div className={classes.thresholdCopy}>
                <Text size="sm" fw={500}>
                  {t('selectionThresholdTitle')}
                </Text>
                <Text size="xs" c="dimmed" mt={2}>
                  {t('selectionThresholdDescription')}
                </Text>
              </div>
              <Text size="sm" fw={600} className={classes.thresholdValue}>
                {formatThresholdPercent(displayedThreshold)}
              </Text>
            </div>
            <div className={classes.thresholdControl}>
              <Slider
                size="sm"
                min={minDecisionSelectionThreshold}
                max={maxDecisionSelectionThreshold}
                step={decisionSelectionThresholdStep}
                value={displayedThreshold}
                disabled={savingThreshold}
                label={formatThresholdPercent}
                aria-label={t('selectionThresholdTitle')}
                onChange={setDraftThreshold}
                onChangeEnd={(value) => void saveThreshold(value)}
              />
              <div className={classes.thresholdScale} aria-hidden="true">
                <span>{t('selectionThresholdBroader')}</span>
                <span>{t('selectionThresholdDefault')}</span>
                <span>{t('selectionThresholdStricter')}</span>
              </div>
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
