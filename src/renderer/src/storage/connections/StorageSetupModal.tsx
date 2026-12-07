import { Button, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import { CREDENTIALS_LIST_KEY } from '@renderer/credentials/credential-labels';
import {
  BUILT_IN_CREDENTIAL_CHOICE,
  CredentialPicker,
} from '@renderer/credentials/CredentialPicker';
import type { StorageConnectionSummary, StorageProvider } from '@shared/storage-browser';
import { errorKey, resultOf } from '../storage-client';
import { formatStorageLabel } from '../storage-labels';
import { SpacePicker } from './SpacePicker';
import { StorageTypePicker, type StorageTypeOption } from './StorageTypePicker';

const storageSetupErrorNotification = 'storage-setup-error';

export type SetupIntent =
  | { kind: 'add' }
  | { kind: 'manage' | 'reauthorize'; connection: StorageConnectionSummary };

interface SetupProps {
  intent: SetupIntent;
  onClose: () => void;
  onChanged: () => void;
  onAuthorized: (id: string) => void;
}

export function StorageSetupModal({ intent, onClose, onChanged, onAuthorized }: SetupProps) {
  const { t } = useTranslation(['storage', 'common', 'errors']);
  const { mutate } = useSWRConfig();
  const [connection, setConnection] = useState(intent.kind === 'manage' ? intent.connection : null);
  const [selectedProvider, setSelectedProvider] = useState<StorageProvider | null>(
    intent.kind === 'reauthorize' ? intent.connection.provider : null,
  );
  const [selectedCredentialId, setSelectedCredentialId] = useState<string | null>(null);
  const [authorizing, setAuthorizing] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancelRequested = useRef(false);
  const existing = intent.kind === 'reauthorize' ? intent.connection : null;

  function showError(failure: unknown) {
    notifications.show({
      id: storageSetupErrorNotification,
      color: 'red',
      message: t(`errors:${errorKey(failure)}`),
    });
  }

  function dismiss() {
    if (busy) return;
    if (!authorizing) {
      onClose();
      return;
    }
    cancelRequested.current = true;
    void resultOf(window.desktop.storage.cancelAuthorization()).catch((failure: unknown) => {
      cancelRequested.current = false;
      showError(failure);
    });
  }

  async function selectType(option: StorageTypeOption) {
    if (option.authMode === 'none') {
      setBusy(true);
      try {
        const added = await resultOf(window.desktop.storage.addConnection(option.id));
        setConnection(added);
      } catch (failure) {
        showError(failure);
      } finally {
        setBusy(false);
      }
      return;
    }
    setSelectedCredentialId(null);
    setSelectedProvider(option.id);
  }

  async function authorize() {
    cancelRequested.current = false;
    setAuthorizing(true);
    try {
      if (existing) {
        await resultOf(window.desktop.storage.reauthorize(existing.id));
        onAuthorized(existing.id);
        onClose();
      } else if (selectedProvider) {
        const setup =
          selectedCredentialId && selectedCredentialId !== BUILT_IN_CREDENTIAL_CHOICE
            ? { method: 'browser', data: { credentialProfileId: selectedCredentialId } }
            : { method: 'browser' };
        const added = await resultOf(window.desktop.storage.addConnection(selectedProvider, setup));
        void mutate(CREDENTIALS_LIST_KEY);
        onAuthorized(added.id);
        if (cancelRequested.current) onClose();
        else setConnection(added);
      }
    } catch (failure) {
      if (cancelRequested.current) onClose();
      else showError(failure);
    } finally {
      setAuthorizing(false);
    }
  }

  if (existing) {
    return (
      <AppDialog
        opened
        variant="compact"
        onClose={dismiss}
        title={t('reauthorizeGoogleDrive')}
        closeOnClickOutside={!busy && !authorizing}
        closeOnEscape={!busy}
      >
        <AppDialogContent
          footer={
            <>
              <Button variant="default" onClick={dismiss}>
                {authorizing ? t('cancelAuthorization') : t('common:cancel')}
              </Button>
              <Button loading={authorizing} onClick={() => void authorize()}>
                {t('reauthorize')}
              </Button>
            </>
          }
        >
          <Stack gap="sm">
            <Text size="sm">
              {t('reauthorizeConfirmation', { name: formatStorageLabel(existing.name, t) })}
            </Text>
            <Text size="sm" c="dimmed">
              {t('reauthorizeInBrowser', { name: formatStorageLabel(existing.name, t) })}
            </Text>
          </Stack>
        </AppDialogContent>
      </AppDialog>
    );
  }

  let title: string = t('add');
  if (connection) title = t('manageSpaces');
  else if (selectedProvider) title = t('addGoogleDrive');

  let content: ReactNode;
  if (connection) {
    content = (
      <SpacePicker
        connection={connection}
        onBusy={setBusy}
        onCancel={dismiss}
        onChanged={onChanged}
        onSaved={() => {
          onChanged();
          onClose();
        }}
      />
    );
  } else if (selectedProvider) {
    content = (
      <CredentialPicker
        provider={selectedProvider}
        selectedId={selectedCredentialId}
        disabled={authorizing}
        hint={
          <Text size="sm" c="dimmed">
            {t('authorizeHint')}
          </Text>
        }
        footer={
          <>
            {!authorizing && (
              <Button variant="subtle" color="gray" onClick={() => setSelectedProvider(null)}>
                {t('common:back')}
              </Button>
            )}
            <Button variant="default" onClick={dismiss}>
              {authorizing ? t('cancelAuthorization') : t('common:cancel')}
            </Button>
            <Button
              loading={authorizing}
              disabled={!selectedCredentialId}
              onClick={() => void authorize()}
            >
              {t('authorizeInBrowser')}
            </Button>
          </>
        }
        onSelect={setSelectedCredentialId}
        onBack={() => setSelectedProvider(null)}
        onCancel={dismiss}
      />
    );
  } else {
    content = (
      <AppDialogContent
        footer={
          <Button variant="default" disabled={busy} onClick={dismiss}>
            {t('common:cancel')}
          </Button>
        }
      >
        <StorageTypePicker disabled={busy} onSelect={(option) => void selectType(option)} />
      </AppDialogContent>
    );
  }

  return (
    <AppDialog
      opened
      variant={intent.kind === 'add' ? 'wizard' : 'panel'}
      onClose={dismiss}
      title={title}
      closeOnClickOutside={!busy && !authorizing}
      closeOnEscape={!busy}
    >
      {content}
    </AppDialog>
  );
}
