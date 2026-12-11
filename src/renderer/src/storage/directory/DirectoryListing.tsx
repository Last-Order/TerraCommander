import { VisuallyHidden } from '@mantine/core';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Entry } from '@shared/storage';
import { DirectoryContextMenu } from './actions/DirectoryContextMenu';
import { DirectoryUploadDropZone } from './actions/DirectoryUploadDropZone';
import { useDirectoryClipboard } from './actions/useDirectoryClipboard';
import { useDirectoryCommands } from './actions/useDirectoryCommands';
import { useDirectoryContextMenu } from './actions/useDirectoryContextMenu';
import { useDirectoryUpload } from './actions/useDirectoryUpload';
import { DirectoryAiSelect } from './ai-select/DirectoryAiSelect';
import { useDirectoryAiSelect } from './ai-select/useDirectoryAiSelect';
import { useCurrentDirectory } from './current-directory-context';
import { DirectoryStatus } from './DirectoryStatus';
import { DirectoryToolbar } from './DirectoryToolbar';
import { DirectoryEntryModals } from './modals/DirectoryEntryModals';
import { useDirectoryEntryModals } from './modals/useDirectoryEntryModals';
import { DirectorySearch } from './search/DirectorySearch';
import { useDirectorySearch } from './search/useDirectorySearch';
import { useDirectoryListing, useDirectoryListingStore } from './state/directory-listing-context';
import { resolveEntryCapabilities } from './state/entry-capabilities';
import { useSelectedEntries } from './state/useSelectedEntries';
import { DirectoryTable } from './table/DirectoryTable';
import classes from './DirectoryListing.module.css';

const nonBlankDirectoryTargetSelector = 'tr[data-index], thead, [data-directory-overlay]';

type DirectoryOverlay = 'none' | 'search' | 'ai-select';

function isDirectoryBlankTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !target.closest(nonBlankDirectoryTargetSelector);
}

interface ListingProps {
  initialScrollTop: number;
  onSaveScrollTop: (scrollTop: number) => void;
  onOpen: (entry: Entry) => void;
  onOpenInNewTab: (entry: Entry, activate: boolean) => void;
  onNavigateUp?: (() => void) | undefined;
  children: ReactNode;
}

export function DirectoryListing({
  initialScrollTop,
  onSaveScrollTop,
  onOpen,
  onOpenInNewTab,
  onNavigateUp,
  children,
}: ListingProps) {
  const { t } = useTranslation('storage');
  const { provider } = useCurrentDirectory();
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [initialScrollOffset] = useState(initialScrollTop);
  const restoredScrollRef = useRef(initialScrollOffset <= 0);

  const listingStore = useDirectoryListingStore();
  const phase = useDirectoryListing((state) => state.phase);
  const entries = useDirectoryListing((state) => state.entries);
  const snapshot = useDirectoryListing((state) => state.snapshot);
  const error = useDirectoryListing((state) => state.error);
  const rows = useDirectoryListing((state) => state.rows);
  const loading = phase === 'loading' || phase === 'refreshing';
  const loadingWithoutEntries = phase === 'loading' && entries.size === 0;
  const canSort = snapshot !== undefined && !loading;
  const hasError = error !== null;

  const selectedEntries = useSelectedEntries();

  const capabilities = useMemo(
    () => resolveEntryCapabilities(selectedEntries, provider),
    [selectedEntries, provider],
  );
  const refresh = useCallback(() => listingStore.getState().refresh(), [listingStore]);
  const selectForContextMenu = useCallback(
    (locator: string) => listingStore.getState().selectForContextMenu(locator),
    [listingStore],
  );
  const selectAll = useCallback(() => listingStore.getState().selectAll(), [listingStore]);

  const menu = useDirectoryContextMenu({
    entries,
    ready: phase === 'ready',
    selectForContextMenu,
  });

  const modals = useDirectoryEntryModals({
    selectedEntries,
    capabilities,
    menuEntry: menu.menuEntry,
    onOpenModal: menu.closeMenu,
  });
  const upload = useDirectoryUpload({ blocked: loading || error !== null });

  const { closeMenu } = menu;
  const selectSearchMatch = useCallback(
    (locator: string | null) => {
      const state = listingStore.getState();
      state.selectOnly(locator);
      closeMenu();
      if (locator !== null) {
        state.requestViewport({ locator, align: 'center', focus: false });
      }
    },
    [listingStore, closeMenu],
  );
  const selectDirectoryMatches = useCallback(
    (locators: readonly string[], primaryLocator: string | null) => {
      const state = listingStore.getState();
      state.selectMany(locators, primaryLocator);
      closeMenu();
      if (primaryLocator !== null) {
        state.requestViewport({ locator: primaryLocator, align: 'auto', focus: false });
      }
    },
    [listingStore, closeMenu],
  );
  const [activeOverlay, setActiveOverlay] = useState<DirectoryOverlay>('none');

  const closeOverlay = useCallback(() => {
    setActiveOverlay('none');
    moreButton.current?.focus();
  }, []);

  const handleAiSelectOpen = useCallback(() => {
    closeMenu();
    setActiveOverlay('ai-select');
  }, [closeMenu]);

  const aiSelectEnabled = phase === 'ready' && rows.length > 0;
  const aiSelect = useDirectoryAiSelect({
    opened: activeOverlay === 'ai-select',
    rows,
    enabled: aiSelectEnabled,
    onOpen: handleAiSelectOpen,
    onClose: closeOverlay,
    onApplySelection: selectDirectoryMatches,
  });

  const { resetActivity: resetAiSelect } = aiSelect;
  const handleSearchOpen = useCallback(() => {
    closeMenu();
    resetAiSelect();
    setActiveOverlay('search');
  }, [closeMenu, resetAiSelect]);

  const search = useDirectorySearch({
    opened: activeOverlay === 'search',
    rows,
    onOpen: handleSearchOpen,
    onClose: closeOverlay,
    onMatch: selectSearchMatch,
    onSelectAll: selectDirectoryMatches,
  });
  const clipboard = useDirectoryClipboard({
    blocked: loadingWithoutEntries || error !== null,
  });
  const commands = useDirectoryCommands({
    phase,
    refresh,
    selectAll,
    selectedEntries,
    capabilities,
    menu,
    modals,
    clipboard,
    searchOpened: search.opened,
    aiSelectEnabled,
    aiSelectOpened: aiSelect.opened,
    onAiSelect: aiSelect.open,
    onNavigateUp,
  });

  const centeredState = (error && entries.size === 0) || (!error && snapshot?.size === 0);

  useLayoutEffect(() => {
    if (!scrollElement || restoredScrollRef.current || snapshot === undefined) return;
    scrollElement.scrollTo({ top: initialScrollOffset, behavior: 'instant' });
    restoredScrollRef.current = true;
  }, [scrollElement, snapshot, initialScrollOffset]);

  const singleDirectory =
    selectedEntries.length === 1 && selectedEntries[0]?.kind === 'directory'
      ? selectedEntries[0]
      : undefined;
  const openSelectedInNewTab = singleDirectory
    ? () => {
        menu.closeMenu();
        onOpenInNewTab(singleDirectory, true);
      }
    : undefined;

  return (
    <>
      <DirectoryToolbar
        actions={commands.blankActions}
        upload={upload}
        moreButton={moreButton}
        onNavigateUp={onNavigateUp}
      >
        {children}
      </DirectoryToolbar>
      {loadingWithoutEntries && (
        <VisuallyHidden>
          <output>{t('loadingDirectory')}</output>
        </VisuallyHidden>
      )}
      <DirectoryUploadDropZone upload={upload}>
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Blank-area click clears selection; this scroll container is not an interactive control. */}
        <div
          ref={setScrollElement}
          className={
            centeredState
              ? `${classes.directoryContents} ${classes.centeredState}`
              : classes.directoryContents
          }
          aria-busy={loadingWithoutEntries}
          onScroll={(event) => {
            if (!restoredScrollRef.current) return;
            onSaveScrollTop(event.currentTarget.scrollTop);
          }}
          onClick={(event) => {
            if (event.ctrlKey || event.shiftKey || event.metaKey) return;
            if (!isDirectoryBlankTarget(event.target)) return;
            listingStore.getState().selectOnly(null);
          }}
          onContextMenu={(event) => {
            if (!isDirectoryBlankTarget(event.target)) return;
            if (loadingWithoutEntries || error !== null) return;
            event.preventDefault();
            menu.showBlankMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <DirectorySearch search={search} />
          <DirectoryAiSelect controller={aiSelect} hasSelection={selectedEntries.length > 0} />
          <DirectoryStatus
            error={entries.size === 0 ? error : null}
            empty={snapshot?.size === 0}
            onRetry={commands.reload}
          />
          {(loadingWithoutEntries || entries.size > 0) && (
            <DirectoryTable
              scrollElement={scrollElement}
              canSort={canSort}
              loadingWithoutEntries={loadingWithoutEntries}
              hasError={hasError}
              interactionBlocked={menu.opened}
              externalDropTargetLocator={upload.dropTargetFolderLocator}
              onContextMenu={menu.showEntryMenu}
              onOpen={onOpen}
              onOpenInNewTab={onOpenInNewTab}
            />
          )}
        </div>
      </DirectoryUploadDropZone>
      <DirectoryContextMenu
        menu={menu.activeMenu}
        selectedEntries={selectedEntries}
        capabilities={capabilities}
        entryActions={{
          onOpenInNewTab: openSelectedInNewTab,
          onCopy: commands.copySelection,
          onCut: commands.cutSelection,
          onDownload: modals.showDownload,
          onRename: modals.showRename,
          onInformation: modals.showInformation,
          onDelete: modals.showDelete,
        }}
        blankActions={commands.blankActions}
        onClose={menu.closeMenu}
      />
      <DirectoryEntryModals
        modal={modals.modal}
        transferConflict={clipboard.pasteConflict ?? upload.transferConflict}
        onClose={modals.closeModal}
      />
    </>
  );
}
