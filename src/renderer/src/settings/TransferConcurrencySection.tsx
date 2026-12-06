import { Button, NumberInput, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { maxTransferConcurrency, minTransferConcurrency } from '@shared/tasks';
import { errorKey } from '../storage/storage-client';
import { useDebouncedSetting } from './useSetting';
import classes from './SettingsDialog.module.css';

const transferConcurrencyErrorNotification = 'settings-transfer-concurrency-error';

function isValidConcurrency(value: string | number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= minTransferConcurrency &&
    value <= maxTransferConcurrency
  );
}

function clampConcurrency(value: number): number {
  return Math.min(maxTransferConcurrency, Math.max(minTransferConcurrency, Math.trunc(value)));
}

export function TransferConcurrencySection() {
  const { t, i18n } = useTranslation(['settings', 'common', 'errors']);
  const [draft, setDraft] = useState<string | number | null>(null);

  const {
    savedValue: savedLimit,
    loaded,
    loadFailed,
    scheduleSave,
    cancelPending,
    flush,
    discardPending,
    retry,
  } = useDebouncedSetting('transfers.concurrencyLimit', {
    onError: (failure) => {
      notifications.show({
        id: transferConcurrencyErrorNotification,
        color: 'red',
        message: i18n.t(errorKey(failure), { ns: 'errors' }),
      });
    },
    onSaved: () => {
      setDraft(null);
    },
  });

  const value = draft ?? savedLimit ?? '';

  function handleChange(next: string | number) {
    setDraft(next);
    if (isValidConcurrency(next)) {
      scheduleSave(next);
    } else {
      cancelPending();
    }
  }

  function handleBlur() {
    if (savedLimit === undefined) return;
    if (isValidConcurrency(value)) {
      flush();
      return;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      const clamped = clampConcurrency(value);
      setDraft(clamped);
      scheduleSave(clamped, true);
      return;
    }
    discardPending();
    setDraft(null);
  }

  return (
    <Stack gap="xs">
      <NumberInput
        classNames={{ root: classes.setting }}
        label={t('transferConcurrency')}
        value={value}
        min={minTransferConcurrency}
        max={maxTransferConcurrency}
        step={1}
        allowDecimal={false}
        allowNegative={false}
        clampBehavior="blur"
        disabled={!loaded}
        onChange={handleChange}
        onBlur={handleBlur}
      />
      <Text size="sm" c="dimmed">
        {t('transferConcurrencyHint', {
          min: minTransferConcurrency,
          max: maxTransferConcurrency,
        })}
      </Text>
      {loadFailed && (
        <Button variant="subtle" onClick={retry}>
          {t('common:retry')}
        </Button>
      )}
    </Stack>
  );
}
