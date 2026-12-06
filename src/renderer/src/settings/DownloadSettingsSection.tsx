import { Button, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DownloadDirectoryInput } from '../downloads/DownloadDirectoryInput';
import { errorKey } from '../storage/storage-client';
import { useDebouncedSetting } from './useSetting';

const downloadDirectoryErrorNotification = 'settings-download-directory-error';

export function DownloadSettingsSection() {
  const { t, i18n } = useTranslation(['settings', 'common', 'errors']);
  const [draft, setDraft] = useState<string | null>(null);

  const { savedValue, loaded, loadFailed, scheduleSave, flush, retry } = useDebouncedSetting(
    'downloads.directory',
    {
      onError: (failure) => {
        notifications.show({
          id: downloadDirectoryErrorNotification,
          color: 'red',
          message: i18n.t(errorKey(failure), { ns: 'errors' }),
        });
      },
      onSaved: () => {
        setDraft(null);
      },
    },
  );

  const directory = draft ?? savedValue ?? '';

  function changeDirectory(value: string, immediate = false) {
    setDraft(value);
    scheduleSave(value, immediate);
  }

  return (
    <Stack gap="xs">
      <DownloadDirectoryInput
        label={t('downloadDirectory')}
        value={directory}
        disabled={!loaded}
        onChange={(value) => changeDirectory(value)}
        onDirectorySelected={(value) => changeDirectory(value, true)}
        onBlur={flush}
      />
      <Text size="sm" c="dimmed">
        {t('downloadDirectoryHint')}
      </Text>
      {loadFailed && (
        <Button variant="subtle" onClick={retry}>
          {t('common:retry')}
        </Button>
      )}
    </Stack>
  );
}
