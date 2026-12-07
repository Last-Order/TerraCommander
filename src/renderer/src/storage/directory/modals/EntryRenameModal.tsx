import { Button, TextInput } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import { useStorageTaskQueue } from '@renderer/storage/tasks/storage-task-queue-context';
import type { Entry } from '@shared/storage';
import { useCurrentDirectory } from '../current-directory-context';

interface EntryRenameProps {
  entry: Entry;
  onClose: () => void;
}

export function EntryRenameModal({ entry, onClose }: EntryRenameProps) {
  const { t } = useTranslation(['storage', 'common']);
  const queue = useStorageTaskQueue();
  const { ref: parent, path: directoryPath } = useCurrentDirectory();
  const [name, setName] = useState(entry.name);
  const submitted = useRef(false);
  const active = useRef(true);
  const valid = name.trim().length > 0 && !name.includes('\0');

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const rename = async () => {
    if (submitted.current || !valid || name === entry.name) return;
    submitted.current = true;
    try {
      const admitted = await queue.enqueueRename({ parent, entry, name, directoryPath });
      if (!active.current) return;
      if (admitted) onClose();
      else submitted.current = false;
    } catch {
      submitted.current = false;
    }
  };

  return (
    <AppDialog opened variant="compact" title={t('renameEntry')} onClose={onClose}>
      <AppDialogContent
        onSubmit={(event) => {
          event.preventDefault();
          void rename();
        }}
        footer={
          <>
            <Button variant="default" onClick={onClose}>
              {t('common:cancel')}
            </Button>
            <Button type="submit" disabled={!valid || name === entry.name}>
              {t('common:save')}
            </Button>
          </>
        }
      >
        <TextInput
          data-autofocus
          label={t('entryName')}
          value={name}
          maxLength={32_768}
          error={!valid && name.length > 0 ? t('invalidEntryName') : undefined}
          onChange={(event) => {
            setName(event.currentTarget.value);
          }}
          onFocus={(event) => {
            const extension = entry.kind === 'file' ? name.lastIndexOf('.') : -1;
            event.currentTarget.setSelectionRange(0, extension > 0 ? extension : name.length);
          }}
        />
      </AppDialogContent>
    </AppDialog>
  );
}
