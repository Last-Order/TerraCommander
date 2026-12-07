import { Button, TextInput } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import { useStorageTaskQueue } from '@renderer/storage/tasks/storage-task-queue-context';
import { useCurrentDirectory } from '../current-directory-context';

interface CreateDirectoryModalProps {
  onClose: () => void;
}

export function CreateDirectoryModal({ onClose }: CreateDirectoryModalProps) {
  const { t } = useTranslation(['storage', 'common']);
  const queue = useStorageTaskQueue();
  const { ref: parent, path: directoryPath } = useCurrentDirectory();
  const [name, setName] = useState('');
  const submitted = useRef(false);
  const active = useRef(true);
  const valid = name.trim().length > 0 && !name.includes('\0');

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const create = async () => {
    if (submitted.current || !valid) return;
    submitted.current = true;
    try {
      const admitted = await queue.enqueueCreateDirectory({ parent, name, directoryPath });
      if (!active.current) return;
      if (admitted) onClose();
      else submitted.current = false;
    } catch {
      submitted.current = false;
    }
  };

  return (
    <AppDialog opened variant="compact" title={t('newFolder')} onClose={onClose}>
      <AppDialogContent
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
        footer={
          <>
            <Button variant="default" onClick={onClose}>
              {t('common:cancel')}
            </Button>
            <Button type="submit" disabled={!valid}>
              {t('common:create')}
            </Button>
          </>
        }
      >
        <TextInput
          data-autofocus
          label={t('folderName')}
          value={name}
          maxLength={32_768}
          error={!valid && name.length > 0 ? t('invalidEntryName') : undefined}
          onChange={(event) => {
            setName(event.currentTarget.value);
          }}
        />
      </AppDialogContent>
    </AppDialog>
  );
}
