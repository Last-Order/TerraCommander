import { Button, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import { DownloadDirectoryInput } from '@renderer/downloads/DownloadDirectoryInput';
import { useSetting } from '@renderer/settings/useSetting';
import { errorKey, type StorageErrorKey } from '@renderer/storage/storage-client';
import { useStorageWorkspace } from '@renderer/storage/storage-workspace-context';
import { useStorageTaskQueue } from '@renderer/storage/tasks/storage-task-queue-context';
import type { Entry } from '@shared/storage';
import { useCurrentDirectory } from '../current-directory-context';
import { TransferOverwriteModal } from './TransferOverwriteModal';

const entryDownloadErrorNotification = 'entry-download-error';

interface PendingOverwriteConfirmation {
  confirmationId: string;
  conflicts?: readonly string[] | undefined;
}

export function EntryDownloadModal({
  entries,
  onClose,
}: {
  entries: readonly Entry[];
  onClose: () => void;
}) {
  const { t } = useTranslation(['storage', 'common', 'errors']);
  const { onAuthRequired } = useStorageWorkspace();
  const queue = useStorageTaskQueue();
  const { ref: parent, path: directoryPath } = useCurrentDirectory();
  const [draftDirectory, setDraftDirectory] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [directoryInvalid, setDirectoryInvalid] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<PendingOverwriteConfirmation | null>(null);
  const pendingConfirmationId = useRef<string | null>(null);
  const active = useRef(true);
  const submitting = useRef(false);

  function reportError(code: StorageErrorKey) {
    if (code === 'invalidDownloadDirectory') {
      setDirectoryInvalid(true);
    } else {
      notifications.show({
        id: entryDownloadErrorNotification,
        color: 'red',
        message: t(`errors:${code}`),
      });
    }
  }

  const { data: defaultDirectory } = useSetting('downloads.directory', {
    onError: (failure) => {
      if (draftDirectory === null) {
        reportError(errorKey(failure));
      }
    },
  });
  const directory = draftDirectory ?? defaultDirectory ?? '';

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      const confirmationId = pendingConfirmationId.current;
      pendingConfirmationId.current = null;
      if (confirmationId) {
        void queue.cancelTransferConfirmation(confirmationId).catch(() => {
          console.error('Download preparation release failed.');
        });
      }
    };
  }, [queue]);

  async function submit() {
    if (submitting.current || !directory) return;
    submitting.current = true;
    setBusy(true);
    setDirectoryInvalid(false);
    try {
      const response = await queue.transferToLocalDirectory({
        sourceParent: parent,
        sourceDirectoryPath: directoryPath,
        entries,
        directory,
      });
      if (!active.current) {
        if (response.status === 'conflict') {
          void queue.cancelTransferConfirmation(response.confirmationId).catch(() => {
            console.error('Download preparation release failed.');
          });
        }
        return;
      }
      if (response.status === 'rejected') {
        reportError(response.reason === 'permission-denied' ? 'permissionDenied' : 'unsupported');
        return;
      }
      if (response.status === 'conflict') {
        pendingConfirmationId.current = response.confirmationId;
        setPendingConflict({
          confirmationId: response.confirmationId,
          conflicts: response.conflicts,
        });
        return;
      }
      onClose();
    } catch (failure) {
      if (!active.current) return;
      const code = errorKey(failure);
      setPendingConflict(null);
      reportError(code);
      if (code === 'authRequired') onAuthRequired();
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function confirmOverwrite() {
    if (submitting.current || !pendingConflict) return;
    submitting.current = true;
    setBusy(true);
    setDirectoryInvalid(false);
    const confirmationId = pendingConflict.confirmationId;
    pendingConfirmationId.current = null;
    try {
      await queue.confirmTransfer(confirmationId);
      if (active.current) onClose();
    } catch (failure) {
      if (!active.current) return;
      const code = errorKey(failure);
      setPendingConflict(null);
      reportError(code);
      if (code === 'authRequired') onAuthRequired();
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function cancelOverwrite() {
    const confirmationId = pendingConfirmationId.current;
    pendingConfirmationId.current = null;
    setPendingConflict(null);
    if (!confirmationId) return;
    setBusy(true);
    try {
      await queue.cancelTransferConfirmation(confirmationId);
    } catch (failure) {
      if (active.current) reportError(errorKey(failure));
    } finally {
      if (active.current) setBusy(false);
    }
  }

  const singleFile = entries.length === 1 && entries[0]?.kind === 'file';
  const blocked = busy || pendingConflict !== null;
  return (
    <>
      <AppDialog
        opened
        variant="panel"
        title={t('downloadEntry')}
        onClose={() => {
          if (!blocked) onClose();
        }}
        closeOnClickOutside={!blocked}
        closeOnEscape={!blocked}
        trapFocus={pendingConflict === null}
        returnFocus={pendingConflict === null}
        inert={pendingConflict !== null}
        closeButtonProps={{ disabled: blocked }}
      >
        <AppDialogContent
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          footer={
            <>
              <Button variant="default" disabled={blocked} onClick={onClose}>
                {t('common:cancel')}
              </Button>
              <Button type="submit" loading={busy} disabled={blocked || !directory}>
                {t('startDownload')}
              </Button>
            </>
          }
        >
          <Stack gap="sm">
            {!singleFile && (
              <Text size="sm">
                {t('downloadSelection', {
                  files: entries.filter((selected) => selected.kind === 'file').length,
                  folders: entries.filter((selected) => selected.kind === 'directory').length,
                })}
              </Text>
            )}
            <DownloadDirectoryInput
              label={t('downloadDirectory')}
              value={directory}
              disabled={blocked}
              error={directoryInvalid ? t('errors:invalidDownloadDirectory') : undefined}
              onChange={(value) => {
                setDraftDirectory(value);
                setDirectoryInvalid(false);
              }}
            />
          </Stack>
        </AppDialogContent>
      </AppDialog>
      {pendingConflict && (
        <TransferOverwriteModal
          busy={busy}
          conflicts={pendingConflict.conflicts}
          onConfirm={() => {
            void confirmOverwrite();
          }}
          onCancel={() => {
            void cancelOverwrite();
          }}
        />
      )}
    </>
  );
}
