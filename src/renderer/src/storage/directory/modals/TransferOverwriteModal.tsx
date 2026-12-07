import { Button, getDefaultZIndex, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { AppDialog, AppDialogContent } from '@renderer/components/AppDialog';
import classes from './TransferOverwriteModal.module.css';

export function TransferOverwriteModal({
  busy,
  conflicts,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  busy: boolean;
  conflicts?: readonly string[] | undefined;
  confirmLabel?: string | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation(['storage', 'common']);
  return (
    <AppDialog
      opened
      variant="compact"
      zIndex={getDefaultZIndex('modal') + 1}
      title={t('confirmDownloadOverwrite')}
      onClose={() => {
        if (!busy) onCancel();
      }}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
      closeButtonProps={{ disabled: busy }}
    >
      <AppDialogContent
        footer={
          <>
            <Button data-autofocus variant="default" disabled={busy} onClick={onCancel}>
              {t('common:cancel')}
            </Button>
            <Button color="red" loading={busy} onClick={onConfirm}>
              {confirmLabel ?? t('overwriteAndDownload')}
            </Button>
          </>
        }
      >
        <Stack gap="sm">
          <Text size="sm">{t(conflicts ? 'downloadItemsExist' : 'downloadFileExists')}</Text>
          {conflicts && (
            <Text size="sm" c="dimmed" className={classes.conflicts}>
              {conflicts.join('、')}
            </Text>
          )}
        </Stack>
      </AppDialogContent>
    </AppDialog>
  );
}
