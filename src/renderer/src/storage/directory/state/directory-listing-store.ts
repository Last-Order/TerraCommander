import { notifications } from '@mantine/notifications';
import type { i18n as I18nInstance } from 'i18next';
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  errorKey,
  resultOf,
  StorageBrowserError,
  type StorageErrorKey,
} from '@renderer/storage/storage-client';
import type { Entry, EntryRef } from '@shared/storage';
import type {
  DirectoryRow,
  DirectorySelectionModifiers,
  DirectorySort,
  DirectoryViewportCommand,
  DirectoryViewportRequest,
} from '../directory-types';
import {
  applyDirectoryEntryChanges,
  type DirectoryCache,
  type DirectoryChangeBatch,
  type DirectoryEntries,
} from './directory-cache';
import type { DirectoryEffectsStore } from './directory-effects';
import { buildDirectoryRows, indexDirectoryRows } from './directory-rows';
import {
  createEmptyDirectorySelection,
  migrateRenamedDirectorySelection,
  pruneDirectorySelection,
  selectAllDirectoryEntries,
  selectDirectoryEntry,
  selectDirectoryEntryForContextMenu,
  selectManyDirectoryEntries,
  selectOnlyDirectoryEntry,
  setActiveDirectoryEntry,
  type DirectorySelectionState,
} from './directory-selection';
import { useDirectorySortStore } from './directory-sort';
import {
  sameSelectionSummary,
  summarizeSelection,
  type SelectionSummary,
} from './selection-summary';

const directoryLoadErrorNotification = 'directory-load-error';

export type DirectoryListingPhase = 'loading' | 'ready' | 'refreshing' | 'error';

export interface DirectoryListingStoreOptions {
  parent: EntryRef;
  cacheable: boolean;
  version: number;
  active?: boolean;
  cache: DirectoryCache;
  directoryEffects: DirectoryEffectsStore;
  i18n: I18nInstance;
  onAuthRequired: () => void;
}

export interface DirectoryListingState {
  phase: DirectoryListingPhase;
  entries: DirectoryEntries;
  snapshot: DirectoryEntries | undefined;
  error: StorageErrorKey | null;
  rows: readonly DirectoryRow[];
  selectedLocators: ReadonlySet<string>;
  selectedEntries: readonly Entry[];
  selectionSummary: SelectionSummary | null;
  anchorLocator: string | null;
  activeLocator: string | null;
  getRowIndexByLocator: () => ReadonlyMap<string, number>;
  refresh: () => void;
  selectEntry: (locator: string, modifiers: DirectorySelectionModifiers) => void;
  selectAll: () => void;
  selectMany: (locators: readonly string[], primaryLocator?: string | null) => void;
  selectOnly: (locator: string | null) => void;
  selectForContextMenu: (locator: string) => void;
  setActiveLocator: (locator: string | null) => void;
  requestViewport: (request: DirectoryViewportRequest) => void;
}

export interface DirectoryListingStore extends StoreApi<DirectoryListingState> {
  connect: () => () => void;
  setActive: (active: boolean) => void;
  subscribeViewportRequests: (listener: (command: DirectoryViewportCommand) => void) => () => void;
}

interface ListingSnapshot {
  phase: DirectoryListingPhase;
  entries: DirectoryEntries;
  snapshot: DirectoryEntries | undefined;
  error: StorageErrorKey | null;
}

interface RowProjectionInputs {
  entries: DirectoryEntries;
  optimisticNames: ReadonlyMap<string, string>;
  sort: DirectorySort | null;
  locale: string | undefined;
}

const emptyEntries: DirectoryEntries = new Map();
const emptyRows: readonly DirectoryRow[] = [];
const emptySelectedEntries: readonly Entry[] = [];
const emptyIndexByLocator: ReadonlyMap<string, number> = new Map();
const getEmptyRowIndexByLocator = (): ReadonlyMap<string, number> => emptyIndexByLocator;

function createLazyRowIndex(rows: readonly DirectoryRow[]): () => ReadonlyMap<string, number> {
  if (rows.length === 0) return getEmptyRowIndexByLocator;
  let cached: ReadonlyMap<string, number> | undefined;
  return () => {
    cached ??= indexDirectoryRows(rows);
    return cached;
  };
}

function readSelection(state: DirectoryListingState): DirectorySelectionState {
  return {
    locators: state.selectedLocators,
    anchor: state.anchorLocator,
    active: state.activeLocator,
  };
}

function resolveSelectedEntries(
  entries: DirectoryEntries,
  selectedLocators: ReadonlySet<string>,
  previous: readonly Entry[],
): readonly Entry[] {
  if (selectedLocators.size === 0 || entries.size === 0) return emptySelectedEntries;
  const selected: Entry[] = [];
  for (const locator of selectedLocators) {
    const entry = entries.get(locator);
    if (entry) selected.push(entry);
  }
  if (selected.length === 0) return emptySelectedEntries;
  if (
    selected.length === previous.length &&
    selected.every((entry, index) => entry === previous[index])
  ) {
    return previous;
  }
  return selected;
}

function resolveSelectionSummary(
  selectedEntries: readonly Entry[],
  previous: SelectionSummary | null,
): SelectionSummary | null {
  const next = summarizeSelection(selectedEntries);
  return sameSelectionSummary(previous, next) ? previous : next;
}

function selectionChanged(
  current: DirectorySelectionState,
  next: DirectorySelectionState,
): boolean {
  return (
    next !== current &&
    (next.locators !== current.locators ||
      next.anchor !== current.anchor ||
      next.active !== current.active)
  );
}

function sameSort(left: DirectorySort | null, right: DirectorySort | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  return left.field === right.field && left.direction === right.direction;
}

function sameProjectionInputs(left: RowProjectionInputs, right: RowProjectionInputs): boolean {
  return (
    left.entries === right.entries &&
    left.optimisticNames === right.optimisticNames &&
    sameSort(left.sort, right.sort) &&
    left.locale === right.locale
  );
}

export function createDirectoryListingStore({
  parent,
  cacheable,
  version,
  active = true,
  cache,
  directoryEffects,
  i18n,
  onAuthRequired,
}: DirectoryListingStoreOptions): DirectoryListingStore {
  const initialSelection = createEmptyDirectorySelection();
  const cachedEntries = cacheable ? cache.peek(parent) : undefined;
  const initialEntries = cachedEntries ?? emptyEntries;
  const initialPhase: DirectoryListingPhase = cachedEntries ? 'ready' : 'loading';
  const initialSnapshot = cachedEntries;

  let connected = false;
  let isActive = active;
  let currentRequest: { additions: Map<string, Entry> } | null = null;
  let lastPrunedEntries: DirectoryEntries | undefined =
    initialPhase === 'ready' ? initialEntries : undefined;
  const viewportListeners = new Set<(command: DirectoryViewportCommand) => void>();

  let optimisticNames = directoryEffects.getDirectoryRenames(parent);
  let sort = useDirectorySortStore.getState().sort;
  let locale = i18n.resolvedLanguage;

  const initialInputs: RowProjectionInputs = {
    entries: initialEntries,
    optimisticNames,
    sort: initialSnapshot !== undefined ? sort : null,
    locale,
  };
  let lastProjectionInputs: RowProjectionInputs | null = isActive ? initialInputs : null;
  const initialRows =
    !isActive || initialEntries.size === 0
      ? emptyRows
      : buildDirectoryRows(
          initialInputs.entries,
          initialInputs.optimisticNames,
          initialInputs.sort,
          initialInputs.locale,
        );

  const projectRows = (
    state: DirectoryListingState,
    entries: DirectoryEntries,
    snapshot: DirectoryEntries | undefined,
  ): Pick<DirectoryListingState, 'rows' | 'getRowIndexByLocator'> | null => {
    const nextInputs: RowProjectionInputs = {
      entries,
      optimisticNames,
      sort: snapshot !== undefined ? sort : null,
      locale,
    };
    if (lastProjectionInputs !== null && sameProjectionInputs(lastProjectionInputs, nextInputs)) {
      return null;
    }
    lastProjectionInputs = nextInputs;
    if (entries.size === 0) {
      if (state.rows.length === 0) return null;
      return {
        rows: emptyRows,
        getRowIndexByLocator: getEmptyRowIndexByLocator,
      };
    }
    const rows = buildDirectoryRows(
      nextInputs.entries,
      nextInputs.optimisticNames,
      nextInputs.sort,
      nextInputs.locale,
    );
    return {
      rows,
      getRowIndexByLocator: createLazyRowIndex(rows),
    };
  };

  const buildSelectionPatch = (
    state: DirectoryListingState,
    entries: DirectoryEntries,
    nextSelection: DirectorySelectionState,
  ): Partial<DirectoryListingState> => {
    const currentSelection = readSelection(state);
    const hasSelectionChange = selectionChanged(currentSelection, nextSelection);
    const nextSelectedEntries =
      entries === state.entries && nextSelection.locators === state.selectedLocators
        ? state.selectedEntries
        : resolveSelectedEntries(entries, nextSelection.locators, state.selectedEntries);
    const nextSummary =
      nextSelectedEntries === state.selectedEntries
        ? state.selectionSummary
        : resolveSelectionSummary(nextSelectedEntries, state.selectionSummary);

    return {
      ...(hasSelectionChange
        ? {
            selectedLocators: nextSelection.locators,
            anchorLocator: nextSelection.anchor,
            activeLocator: nextSelection.active,
          }
        : {}),
      ...(nextSelectedEntries !== state.selectedEntries
        ? { selectedEntries: nextSelectedEntries }
        : {}),
      ...(nextSummary !== state.selectionSummary ? { selectionSummary: nextSummary } : {}),
    };
  };

  const applyListing = (
    next: ListingSnapshot,
    renames?: readonly { previousLocator: string; nextLocator: string }[],
  ) => {
    store.setState((state) => {
      let nextSelection = readSelection(state);
      if (renames) {
        for (const rename of renames) {
          nextSelection = migrateRenamedDirectorySelection(
            nextSelection,
            rename.previousLocator,
            rename.nextLocator,
          );
        }
      }
      if (next.phase === 'ready' && lastPrunedEntries !== next.entries) {
        lastPrunedEntries = next.entries;
        nextSelection = pruneDirectorySelection(nextSelection, next.entries);
      }

      const listingChanged =
        state.phase !== next.phase ||
        state.entries !== next.entries ||
        state.snapshot !== next.snapshot ||
        state.error !== next.error;
      const rowsPatch = isActive ? projectRows(state, next.entries, next.snapshot) : null;
      const selectionPatch = buildSelectionPatch(state, next.entries, nextSelection);

      if (!listingChanged && !rowsPatch && Object.keys(selectionPatch).length === 0) {
        return state;
      }

      return {
        ...(listingChanged ? next : {}),
        ...rowsPatch,
        ...selectionPatch,
      };
    });
  };

  const flushProjection = () => {
    optimisticNames = directoryEffects.getDirectoryRenames(parent);
    sort = useDirectorySortStore.getState().sort;
    locale = i18n.resolvedLanguage;
    store.setState((state) => projectRows(state, state.entries, state.snapshot) ?? state);
  };

  const syncProjection = () => {
    if (!isActive) return;
    flushProjection();
  };

  const setActive = (nextActive: boolean) => {
    if (isActive === nextActive) return;
    isActive = nextActive;
    if (isActive) flushProjection();
  };

  const load = async (previous?: DirectoryEntries) => {
    if (!connected || cache.version(parent.connectionId) !== version) return;
    const request = { additions: currentRequest?.additions ?? new Map<string, Entry>() };
    currentRequest = request;
    const isCurrent = () =>
      connected && currentRequest === request && cache.version(parent.connectionId) === version;
    const withAdditions = (listed: DirectoryEntries) => {
      if (!request.additions.size) return listed;
      const updated = new Map(listed);
      for (const [locator, entry] of request.additions) updated.set(locator, entry);
      return updated;
    };

    const startingEntries = previous ?? emptyEntries;
    applyListing({
      phase: previous ? 'refreshing' : 'loading',
      entries: startingEntries,
      snapshot: previous ? startingEntries : undefined,
      error: null,
    });

    const entries = new Map<string, Entry>();
    const seenCursors = new Set<string>();
    let cursor: string | undefined;

    try {
      do {
        const page = await resultOf(window.desktop.storage.listDirectory(parent, cursor));
        if (!isCurrent()) return;

        for (const entry of page.entries) entries.set(entry.ref.locator, entry);
        cursor = page.nextCursor;
        if (cursor === undefined) break;
        if (seenCursors.has(cursor)) throw new StorageBrowserError('OutcomeUnknown');
        seenCursors.add(cursor);

        if (!previous && page.entries.length > 0) {
          applyListing({
            phase: 'loading',
            entries: withAdditions(new Map(entries)),
            snapshot: undefined,
            error: null,
          });
        }
      } while (cursor !== undefined);

      const updated = withAdditions(entries);
      if (cacheable) cache.save(parent, updated);
      applyListing({
        phase: 'ready',
        entries: updated,
        snapshot: updated,
        error: null,
      });
    } catch (failure) {
      if (!isCurrent()) return;
      const error = errorKey(failure);
      const nextEntries = withAdditions(previous ?? entries);
      if (nextEntries.size > 0) {
        notifications.show({
          id: directoryLoadErrorNotification,
          color: 'red',
          message: i18n.t(error, { ns: 'errors' }),
        });
      }
      if (previous && nextEntries.size > 0) {
        applyListing({
          phase: 'ready',
          entries: nextEntries,
          snapshot: nextEntries,
          error: null,
        });
      } else {
        applyListing({
          phase: 'error',
          entries: nextEntries,
          snapshot: previous ? nextEntries : undefined,
          error,
        });
      }
      if (error === 'authRequired') onAuthRequired();
    } finally {
      if (currentRequest === request) currentRequest = null;
    }
  };

  const handleDirectoryChanges = (batch: DirectoryChangeBatch) => {
    const additions = currentRequest?.additions;
    const renames: Array<{ previousLocator: string; nextLocator: string }> = [];
    let hasStructuralChange = false;

    for (const change of batch.changes) {
      switch (change.kind) {
        case 'added':
          additions?.set(change.entry.ref.locator, change.entry);
          break;
        case 'removed':
          hasStructuralChange = true;
          additions?.delete(change.ref.locator);
          break;
        case 'renamed':
          hasStructuralChange = true;
          renames.push({
            previousLocator: change.previous.locator,
            nextLocator: change.entry.ref.locator,
          });
          if (additions?.delete(change.previous.locator)) {
            additions.set(change.entry.ref.locator, change.entry);
          }
          break;
      }
    }

    const resolveEntries = (currentEntries: DirectoryEntries) =>
      batch.nextEntries !== undefined && currentEntries === batch.previousEntries
        ? batch.nextEntries
        : applyDirectoryEntryChanges(currentEntries, batch.changes);

    const currentState = store.getState();
    if (hasStructuralChange && (currentRequest !== null || currentState.snapshot === undefined)) {
      if (renames.length > 0) {
        store.setState((state) => {
          let nextSelection = readSelection(state);
          for (const rename of renames) {
            nextSelection = migrateRenamedDirectorySelection(
              nextSelection,
              rename.previousLocator,
              rename.nextLocator,
            );
          }
          const patch = buildSelectionPatch(state, state.entries, nextSelection);
          return Object.keys(patch).length > 0 ? patch : state;
        });
      }
      void load(resolveEntries(currentState.entries));
      return;
    }

    const nextEntries = resolveEntries(currentState.entries);
    if (hasStructuralChange) {
      applyListing(
        {
          phase: 'ready',
          entries: nextEntries,
          snapshot: nextEntries,
          error: null,
        },
        renames,
      );
      return;
    }

    if (currentState.phase === 'error' && currentState.snapshot) {
      const nextSnapshot =
        currentState.snapshot === currentState.entries
          ? nextEntries
          : resolveEntries(currentState.snapshot);
      applyListing({
        phase: 'error',
        entries: nextEntries,
        snapshot: nextSnapshot,
        error: currentState.error,
      });
      return;
    }

    let nextSnapshot: DirectoryEntries | undefined = nextEntries;
    if (currentState.phase === 'loading') {
      nextSnapshot = undefined;
    } else if (currentState.phase === 'error') {
      nextSnapshot = currentState.snapshot;
    }

    applyListing({
      phase: currentState.phase,
      entries: nextEntries,
      snapshot: nextSnapshot,
      error: currentState.error,
    });
  };

  const applySelectionAction = (
    compute: (
      state: DirectoryListingState,
      current: DirectorySelectionState,
    ) => DirectorySelectionState,
  ) => {
    store.setState((state) => {
      const next = compute(state, readSelection(state));
      const patch = buildSelectionPatch(state, state.entries, next);
      return Object.keys(patch).length > 0 ? patch : state;
    });
  };

  const store = createStore<DirectoryListingState>((_set, get) => ({
    phase: initialPhase,
    entries: initialEntries,
    snapshot: initialSnapshot,
    error: null,
    rows: initialRows,
    selectedLocators: initialSelection.locators,
    selectedEntries: emptySelectedEntries,
    selectionSummary: null,
    anchorLocator: initialSelection.anchor,
    activeLocator: initialSelection.active,
    getRowIndexByLocator: createLazyRowIndex(initialRows),

    refresh: () => {
      const { phase, snapshot } = get();
      if (phase === 'ready' || phase === 'error') void load(snapshot);
    },

    selectEntry: (locator, modifiers) =>
      applySelectionAction((state, current) =>
        selectDirectoryEntry(current, state.rows, state.getRowIndexByLocator(), locator, modifiers),
      ),

    selectAll: () =>
      applySelectionAction((state, current) =>
        selectAllDirectoryEntries(current, state.rows, state.getRowIndexByLocator()),
      ),

    selectMany: (locators, primaryLocator) =>
      applySelectionAction(() => selectManyDirectoryEntries(locators, primaryLocator)),

    selectOnly: (locator) => applySelectionAction(() => selectOnlyDirectoryEntry(locator)),

    selectForContextMenu: (locator) =>
      applySelectionAction((_state, current) =>
        selectDirectoryEntryForContextMenu(current, locator),
      ),

    setActiveLocator: (locator) =>
      applySelectionAction((_state, current) => setActiveDirectoryEntry(current, locator)),

    requestViewport: ({ locator, align = 'auto', focus = false }) => {
      const command: DirectoryViewportCommand = { locator, align, focus };
      for (const listener of viewportListeners) listener(command);
    },
  }));

  const subscribeViewportRequests = (
    listener: (command: DirectoryViewportCommand) => void,
  ): (() => void) => {
    viewportListeners.add(listener);
    return () => {
      viewportListeners.delete(listener);
    };
  };

  const connect = (): (() => void) => {
    let disposed = false;
    connected = true;

    const unsubscribeDirectory = cache.subscribeDirectoryChanges(parent, handleDirectoryChanges);
    const unsubscribeRenames = directoryEffects.subscribeDirectoryRenames(parent, syncProjection);
    const unsubscribeSort = useDirectorySortStore.subscribe(syncProjection);
    i18n.on('languageChanged', syncProjection);

    syncProjection();

    // Defer IPC until React has settled the mount, including the development Strict Mode remount.
    queueMicrotask(() => {
      if (disposed || !connected || cache.version(parent.connectionId) !== version) return;
      const cached = cacheable ? cache.get(parent) : undefined;
      if (cached) {
        applyListing({
          phase: 'ready',
          entries: cached,
          snapshot: cached,
          error: null,
        });
      } else {
        void load();
      }
    });

    return () => {
      disposed = true;
      connected = false;
      currentRequest = null;
      unsubscribeDirectory();
      unsubscribeRenames();
      unsubscribeSort();
      i18n.off('languageChanged', syncProjection);
    };
  };

  return Object.assign(store, { connect, setActive, subscribeViewportRequests });
}
