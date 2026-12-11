import { ActionIcon, Menu } from '@mantine/core';
import { ArrowUp, Ellipsis, FileUp, FolderPlus, FolderUp, RefreshCw, Upload } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DirectoryBlankMenuDropdown,
  type DirectoryBlankActions,
} from './actions/DirectoryContextMenu';
import type { DirectoryUpload } from './actions/useDirectoryUpload';
import { useCurrentDirectory } from './current-directory-context';
import classes from './DirectoryListing.module.css';

type DirectoryToolbarUpload = Pick<DirectoryUpload, 'disabled' | 'uploadFile' | 'uploadFolder'>;

interface DirectoryToolbarProps {
  actions: DirectoryBlankActions;
  upload: DirectoryToolbarUpload;
  moreButton: RefObject<HTMLButtonElement | null>;
  onNavigateUp?: (() => void) | undefined;
  children: ReactNode;
}

const TOOLBAR_BUTTON_SIZE = 28;
const TOOLBAR_ICON_SIZE = 15;

export function DirectoryToolbar({
  actions,
  upload,
  moreButton,
  onNavigateUp,
  children,
}: DirectoryToolbarProps) {
  const { t } = useTranslation('storage');
  const { canCreateDirectory, canUpload } = useCurrentDirectory();

  return (
    <header className={classes.directoryHeader}>
      <div className={classes.directoryNav}>
        <ActionIcon
          size={TOOLBAR_BUTTON_SIZE}
          type="button"
          variant="subtle"
          color="gray"
          aria-label={t('navigateUp')}
          title={t('navigateUp')}
          aria-keyshortcuts="Alt+ArrowUp Backspace"
          disabled={onNavigateUp === undefined}
          onClick={onNavigateUp}
        >
          <ArrowUp size={TOOLBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />
        </ActionIcon>
        <ActionIcon
          size={TOOLBAR_BUTTON_SIZE}
          type="button"
          variant="subtle"
          color="gray"
          aria-label={t('refreshDirectory')}
          title={t('refreshDirectory')}
          aria-keyshortcuts="F5"
          disabled={actions.refreshDisabled}
          onClick={actions.onRefresh}
        >
          <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
        </ActionIcon>
      </div>
      {children}
      <div className={classes.directoryActions}>
        {canCreateDirectory && (
          <ActionIcon
            size={TOOLBAR_BUTTON_SIZE}
            type="button"
            variant="subtle"
            color="gray"
            aria-label={t('newFolder')}
            title={t('newFolder')}
            aria-keyshortcuts="Control+Shift+N"
            disabled={!actions.createDirectoryEnabled}
            onClick={actions.onCreateDirectory}
          >
            <FolderPlus size={TOOLBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />
          </ActionIcon>
        )}
        {canUpload && <UploadButton upload={upload} />}
        <MoreButton buttonRef={moreButton} actions={actions} />
      </div>
    </header>
  );
}

interface MoreButtonProps {
  buttonRef: RefObject<HTMLButtonElement | null>;
  actions: DirectoryBlankActions;
}

function MoreButton({ buttonRef, actions }: MoreButtonProps) {
  const { t } = useTranslation('storage');
  const disabled =
    !actions.createDirectoryEnabled &&
    !actions.canPaste &&
    !actions.aiSelectEnabled &&
    actions.refreshDisabled;

  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon
          ref={buttonRef}
          size={TOOLBAR_BUTTON_SIZE}
          type="button"
          variant="subtle"
          color="gray"
          aria-label={t('moreActions')}
          title={t('moreActions')}
          disabled={disabled}
        >
          <Ellipsis size={TOOLBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />
        </ActionIcon>
      </Menu.Target>
      <DirectoryBlankMenuDropdown actions={actions} />
    </Menu>
  );
}

function UploadButton({ upload }: { upload: DirectoryToolbarUpload }) {
  const { t } = useTranslation('storage');
  const { canUploadFolder } = useCurrentDirectory();

  if (!canUploadFolder) {
    return (
      <ActionIcon
        size={TOOLBAR_BUTTON_SIZE}
        type="button"
        variant="subtle"
        color="gray"
        aria-label={t('uploadFile')}
        title={t('uploadFile')}
        disabled={upload.disabled}
        onClick={() => void upload.uploadFile()}
      >
        <Upload size={TOOLBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />
      </ActionIcon>
    );
  }

  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon
          size={TOOLBAR_BUTTON_SIZE}
          type="button"
          variant="subtle"
          color="gray"
          aria-label={t('upload')}
          title={t('upload')}
          disabled={upload.disabled}
        >
          <Upload size={TOOLBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          disabled={upload.disabled}
          leftSection={<FileUp size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={() => void upload.uploadFile()}
        >
          {t('uploadFile')}
        </Menu.Item>
        <Menu.Item
          disabled={upload.disabled}
          leftSection={<FolderUp size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={() => void upload.uploadFolder()}
        >
          {t('uploadFolder')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
