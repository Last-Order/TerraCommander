import { notifications } from '@mantine/notifications';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useKeyboardShortcuts } from '@renderer/shortcuts/useKeyboardShortcuts';
import { useStorageWorkspace } from '@renderer/storage/storage-workspace-context';
import type { Entry } from '@shared/storage';
import { useCurrentDirectory } from '../current-directory-context';
import { useDirectoryListingStore } from '../state/directory-listing-context';
import type { DirectoryListingPhase } from '../state/directory-listing-store';
import type { EntryCapabilities } from '../state/entry-capabilities';
import type { DirectoryBlankActions } from './DirectoryContextMenu';

const selectAllLoadingNotification = 'directory-select-all-loading';

interface DirectoryCommandMenu {
  opened: boolean;
  closeMenu: () => void;
}

interface DirectoryCommandModals {
  showCreateDirectory: () => void;
  showRename: () => void;
  showDelete: () => void;
}

interface DirectoryCommandClipboard {
  canPaste: boolean;
  isCutActive: boolean;
  copy: (entries: readonly Entry[]) => void;
  cut: (entries: readonly Entry[]) => void;
  paste: () => Promise<void>;
  clear: () => void;
}

interface DirectoryCommandsOptions {
  phase: DirectoryListingPhase;
  refresh: () => void;
  selectAll: () => void;
  selectedEntries: readonly Entry[];
  capabilities: EntryCapabilities;
  menu: DirectoryCommandMenu;
  modals: DirectoryCommandModals;
  clipboard: DirectoryCommandClipboard;
  searchOpened: boolean;
  aiSelectEnabled: boolean;
  aiSelectOpened: boolean;
  onAiSelect: () => void;
  onNavigateUp?: (() => void) | undefined;
}

export function useDirectoryCommands({
  phase,
  refresh,
  selectAll,
  selectedEntries,
  capabilities,
  menu,
  modals,
  clipboard,
  searchOpened,
  aiSelectEnabled,
  aiSelectOpened,
  onAiSelect,
  onNavigateUp,
}: DirectoryCommandsOptions) {
  const { t } = useTranslation('storage');
  const { directoryEffects } = useStorageWorkspace();
  const { canCreateDirectory } = useCurrentDirectory();
  const listingStore = useDirectoryListingStore();
  const clearLoadingNotice = useRef<(() => void) | null>(null);
  const loading = phase === 'loading' || phase === 'refreshing';
  const hasError = phase === 'error';

  const runAfterClosingMenu = (action: () => void) => () => {
    menu.closeMenu();
    action();
  };

  const reload = runAfterClosingMenu(refresh);

  const showSelectAllLoadingNotice = () => {
    clearLoadingNotice.current?.();
    const unsubscribe = listingStore.subscribe((state) => {
      if (state.phase !== 'ready') return;
      clearLoadingNotice.current?.();
      notifications.hide(selectAllLoadingNotification);
    });
    const cleanup = () => {
      unsubscribe();
      if (clearLoadingNotice.current === cleanup) clearLoadingNotice.current = null;
    };
    clearLoadingNotice.current = cleanup;
    notifications.show({
      id: selectAllLoadingNotification,
      color: 'yellow',
      message: t('selectAllWhileLoading'),
      onClose: cleanup,
    });
  };

  const selectAllEntries = () => {
    if (phase === 'ready') {
      menu.closeMenu();
      selectAll();
    } else if (loading) {
      showSelectAllLoadingNotice();
    }
  };

  const createDirectoryEnabled = canCreateDirectory && !loading && !hasError;
  const openCreateDirectory = () => {
    if (!createDirectoryEnabled) return;
    modals.showCreateDirectory();
  };

  const copySelection = () => {
    if (!capabilities.canCopy) return;
    menu.closeMenu();
    clipboard.copy(selectedEntries);
  };

  const cutSelection = () => {
    if (!capabilities.canCut || directoryEffects.hasBusyEntries(selectedEntries)) return;
    menu.closeMenu();
    clipboard.cut(selectedEntries);
  };

  const pasteSelection = runAfterClosingMenu(() => {
    void clipboard.paste();
  });

  const navigateUp = () => {
    if (!onNavigateUp) return;
    menu.closeMenu();
    onNavigateUp();
  };
  const canNavigateUp = onNavigateUp !== undefined && !menu.opened;

  useKeyboardShortcuts([
    {
      key: 'Backspace',
      onTrigger: navigateUp,
      enabled: canNavigateUp,
    },
    {
      key: 'ArrowUp',
      altKey: true,
      onTrigger: navigateUp,
      enabled: canNavigateUp,
    },
    {
      key: 'n',
      ctrlKey: true,
      shiftKey: true,
      onTrigger: openCreateDirectory,
      enabled: createDirectoryEnabled,
    },
    {
      key: 'c',
      ctrlKey: true,
      onTrigger: copySelection,
      enabled: capabilities.canCopy,
    },
    {
      key: 'x',
      ctrlKey: true,
      onTrigger: cutSelection,
      enabled: capabilities.canCut,
    },
    {
      key: 'v',
      ctrlKey: true,
      onTrigger: pasteSelection,
      enabled: clipboard.canPaste,
    },
    {
      key: 'F2',
      onTrigger: modals.showRename,
      enabled: capabilities.canRename,
    },
    {
      key: 'Delete',
      onTrigger: modals.showDelete,
      enabled: capabilities.canDelete,
    },
    { key: 'F5', onTrigger: reload, enabled: !loading, allowInEditable: true },
    { key: 'a', ctrlKey: true, onTrigger: selectAllEntries, enabled: phase !== 'error' },
    ...(!searchOpened && !aiSelectOpened && clipboard.isCutActive
      ? [{ key: 'Escape', onTrigger: clipboard.clear }]
      : []),
  ]);

  const openAiSelect = runAfterClosingMenu(() => {
    if (!aiSelectEnabled) return;
    onAiSelect();
  });

  const blankActions: DirectoryBlankActions = {
    createDirectoryEnabled,
    canPaste: clipboard.canPaste,
    aiSelectEnabled,
    refreshDisabled: loading,
    onCreateDirectory: openCreateDirectory,
    onPaste: pasteSelection,
    onAiSelect: openAiSelect,
    onRefresh: reload,
  };

  return {
    blankActions,
    reload,
    copySelection,
    cutSelection,
  };
}
