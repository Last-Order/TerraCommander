import { Menu } from '@mantine/core';
import {
  ClipboardPaste,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  Info,
  RefreshCw,
  Scissors,
  Sparkles,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ContextMenu } from '@renderer/components/ContextMenu';
import type { Entry } from '@shared/storage';
import { useCurrentDirectory } from '../current-directory-context';
import type { EntryCapabilities } from '../state/entry-capabilities';
import { useSelectionBusy } from '../state/useDirectoryEffects';
import type { DirectoryContextMenuState } from './useDirectoryContextMenu';

export interface DirectoryBlankActions {
  createDirectoryEnabled: boolean;
  canPaste: boolean;
  aiSelectEnabled: boolean;
  refreshDisabled: boolean;
  onCreateDirectory: () => void;
  onPaste: () => void;
  onAiSelect: () => void;
  onRefresh: () => void;
}

interface DirectoryEntryActions {
  onOpenInNewTab?: (() => void) | undefined;
  onCopy: () => void;
  onCut: () => void;
  onDownload: () => void;
  onRename: () => void;
  onInformation: () => void;
  onDelete: () => void;
}

function DirectoryBlankMenuItems({ actions }: { actions: DirectoryBlankActions }) {
  const { t } = useTranslation('storage');
  const { canCreateDirectory } = useCurrentDirectory();
  const {
    createDirectoryEnabled,
    canPaste,
    aiSelectEnabled,
    refreshDisabled,
    onCreateDirectory,
    onPaste,
    onAiSelect,
    onRefresh,
  } = actions;

  return (
    <>
      {canCreateDirectory && (
        <Menu.Item
          disabled={!createDirectoryEnabled}
          aria-keyshortcuts="Control+Shift+N"
          leftSection={<FolderPlus size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={onCreateDirectory}
        >
          {t('newFolder')}
        </Menu.Item>
      )}
      {canPaste && (
        <Menu.Item
          aria-keyshortcuts="Control+V"
          leftSection={<ClipboardPaste size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={onPaste}
        >
          {t('pasteEntry')}
        </Menu.Item>
      )}
      {(canCreateDirectory || canPaste) && <Menu.Divider />}
      <Menu.Item
        disabled={!aiSelectEnabled}
        aria-keyshortcuts="Control+Shift+F"
        leftSection={<Sparkles size={16} strokeWidth={1.5} aria-hidden="true" />}
        onClick={onAiSelect}
      >
        {t('aiSelectMenuItem')}
      </Menu.Item>
      <Menu.Item
        disabled={refreshDisabled}
        aria-keyshortcuts="F5"
        leftSection={<RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />}
        onClick={onRefresh}
      >
        {t('refreshDirectory')}
      </Menu.Item>
    </>
  );
}

export function DirectoryBlankMenuDropdown({ actions }: { actions: DirectoryBlankActions }) {
  return (
    <Menu.Dropdown>
      <DirectoryBlankMenuItems actions={actions} />
    </Menu.Dropdown>
  );
}

interface DirectoryEntryMenuItemsProps {
  selectedEntries: readonly Entry[];
  capabilities: EntryCapabilities;
  actions: DirectoryEntryActions;
}

function DirectoryEntryMenuItems({
  selectedEntries,
  capabilities,
  actions,
}: DirectoryEntryMenuItemsProps) {
  const { t } = useTranslation('storage');
  const { canCopy, canCut, canDownload, canRename, canDelete } = capabilities;
  const { onOpenInNewTab, onCopy, onCut, onDownload, onRename, onInformation, onDelete } = actions;
  const selectionBusy = useSelectionBusy(selectedEntries);

  return (
    <>
      {onOpenInNewTab && (
        <>
          <Menu.Item
            leftSection={<FolderOpen size={16} strokeWidth={1.5} aria-hidden="true" />}
            onClick={onOpenInNewTab}
          >
            {t('openInNewTab')}
          </Menu.Item>
          <Menu.Divider />
        </>
      )}
      {canCopy && (
        <Menu.Item
          aria-keyshortcuts="Control+C"
          leftSection={<Copy size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={onCopy}
        >
          {t('copyEntry')}
        </Menu.Item>
      )}
      {canCut && (
        <Menu.Item
          disabled={selectionBusy}
          aria-keyshortcuts="Control+X"
          leftSection={<Scissors size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={onCut}
        >
          {t('cutEntry')}
        </Menu.Item>
      )}
      {canDownload && (
        <Menu.Item
          disabled={selectionBusy}
          leftSection={<Download size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={onDownload}
        >
          {t('downloadEntry')}
        </Menu.Item>
      )}
      {canRename && (
        <Menu.Item
          disabled={selectionBusy}
          aria-keyshortcuts="F2"
          leftSection={<SquarePen size={16} strokeWidth={1.5} aria-hidden="true" />}
          onClick={onRename}
        >
          {t('renameEntry')}
        </Menu.Item>
      )}
      <Menu.Item
        leftSection={<Info size={16} strokeWidth={1.5} aria-hidden="true" />}
        onClick={onInformation}
      >
        {t('entryInformation')}
      </Menu.Item>
      {canDelete && (
        <>
          <Menu.Divider />
          <Menu.Item
            color="red"
            disabled={selectionBusy}
            aria-keyshortcuts="Delete"
            leftSection={<Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />}
            onClick={onDelete}
          >
            {t('deleteEntry')}
          </Menu.Item>
        </>
      )}
    </>
  );
}

interface DirectoryContextMenuProps {
  menu: DirectoryContextMenuState | null;
  selectedEntries: readonly Entry[];
  capabilities: EntryCapabilities;
  entryActions: DirectoryEntryActions;
  blankActions: DirectoryBlankActions;
  onClose: () => void;
}

export function DirectoryContextMenu({
  menu,
  selectedEntries,
  capabilities,
  entryActions,
  blankActions,
  onClose,
}: DirectoryContextMenuProps) {
  return (
    <ContextMenu position={menu} anchorKey={menu?.kind} onClose={onClose}>
      {menu?.kind === 'entry' && (
        <DirectoryEntryMenuItems
          selectedEntries={selectedEntries}
          capabilities={capabilities}
          actions={entryActions}
        />
      )}
      {menu?.kind === 'blank' && <DirectoryBlankMenuItems actions={blankActions} />}
    </ContextMenu>
  );
}
