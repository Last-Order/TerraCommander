import type { i18n as I18nInstance } from 'i18next';
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  entryKey,
  type Capabilities,
  type Entry,
  type EntryRef,
  type Space,
  type StorageLabel,
} from '@shared/storage';
import type { StorageConnectionSummary } from '@shared/storage-browser';
import type { DirectoryCache } from '../directory/state/directory-cache';
import type { DirectoryEffectsStore } from '../directory/state/directory-effects';
import {
  createDirectoryListingStore,
  type DirectoryListingStore,
} from '../directory/state/directory-listing-store';

const maxWarmTabs = 8;
const maxWarmEntries = 40_000;

export interface DirectoryLocation {
  ref: EntryRef;
  name: StorageLabel;
  capabilities?: Capabilities | undefined;
}

export interface TabDirectoryLocation {
  space: Space;
  trail: readonly DirectoryLocation[];
}

export interface DirectoryTab {
  readonly id: string;
  location: TabDirectoryLocation | null;
  /** Incremented only when the tab's directory view lifecycle must reset (navigation, locator rename, or invalidation). */
  navigationRevision: number;
}

export interface OpenTabOptions {
  inNewTab?: boolean;
  activate?: boolean;
}

export interface DirectoryTabsState {
  tabs: readonly DirectoryTab[];
  activeTabId: string | null;
  activeListingStore: DirectoryListingStore | null;
  openSpace: (space: Space, options?: OpenTabOptions) => string;
  openDirectory: (entry: Entry, options?: OpenTabOptions) => string | null;
  openEmptyTab: () => string;
  duplicateTab: (tabId: string) => string | null;
  navigateToTrailIndex: (index: number) => void;
  navigateUp: () => void;
  activateTab: (tabId: string) => void;
  activateTabByIndex: (index: number) => void;
  activateAdjacentTab: (delta: 1 | -1) => void;
  closeTab: (tabId: string) => void;
  closeOtherTabs: (tabId: string) => void;
  closeTabsToRight: (tabId: string) => void;
  closeConnectionTabs: (connectionId: string) => void;
  reconcileConnections: (connections: readonly StorageConnectionSummary[]) => void;
}

export interface DirectoryTabsStoreOptions {
  cache: DirectoryCache;
  directoryEffects: DirectoryEffectsStore;
  i18n: I18nInstance;
  onAuthRequired: () => void;
}

export interface DirectoryTabsStore extends StoreApi<DirectoryTabsState> {
  connect: () => () => void;
  getScrollTop: (tabId: string) => number;
  setScrollTop: (tabId: string, scrollTop: number) => void;
}

interface TabRuntime {
  parentKey: string;
  connectionVersion: number;
  store: DirectoryListingStore;
  disconnect: (() => void) | null;
  lastAccessedAt: number;
}

interface CommitOptions {
  resetScrollIds?: ReadonlySet<string>;
  forceRecreateIds?: ReadonlySet<string>;
  warmIds?: ReadonlySet<string>;
}

function toDirectoryLocation(entry: Entry): DirectoryLocation {
  return {
    ref: entry.ref,
    name: entry.name,
    capabilities: entry.capabilities,
  };
}

function createSpaceLocation(space: Space): TabDirectoryLocation {
  return {
    space,
    trail: [{ ref: space.root, name: space.name }],
  };
}

function currentLocationOf(location: TabDirectoryLocation): DirectoryLocation {
  return location.trail.at(-1) ?? { ref: location.space.root, name: location.space.name };
}

function sameStorageLabel(left: StorageLabel, right: StorageLabel): boolean {
  if (left === right) return true;
  if (typeof left === 'string' || typeof right === 'string') return false;
  return left.messageKey === right.messageKey;
}

function sameSpaceMetadata(left: Space, right: Space): boolean {
  return (
    left.id === right.id &&
    left.connectionId === right.connectionId &&
    sameStorageLabel(left.name, right.name) &&
    entryKey(left.root) === entryKey(right.root) &&
    left.semantics?.allowsDuplicateNames === right.semantics?.allowsDuplicateNames &&
    left.semantics?.caseSensitive === right.semantics?.caseSensitive
  );
}

function selectFallbackTabId(
  previousTabs: readonly DirectoryTab[],
  previousActiveTabId: string | null,
  removedIds: ReadonlySet<string>,
): string | null {
  if (previousActiveTabId === null || !removedIds.has(previousActiveTabId)) {
    return previousActiveTabId;
  }
  const previousIndex = previousTabs.findIndex((tab) => tab.id === previousActiveTabId);
  for (let index = previousIndex + 1; index < previousTabs.length; index += 1) {
    const candidate = previousTabs[index];
    if (candidate && !removedIds.has(candidate.id)) return candidate.id;
  }
  for (let index = previousIndex - 1; index >= 0; index -= 1) {
    const candidate = previousTabs[index];
    if (candidate && !removedIds.has(candidate.id)) return candidate.id;
  }
  return null;
}

function applyDirectoryRenameToTab(
  tab: DirectoryTab,
  previousKey: string,
  previousLocator: string,
  entry: Entry,
): { tab: DirectoryTab; resetView: boolean } | null {
  if (!tab.location) return null;
  const index = tab.location.trail.findIndex(({ ref }) => entryKey(ref) === previousKey);
  if (index < 0) return null;

  const updatedTrail = [...tab.location.trail];
  updatedTrail[index] = toDirectoryLocation(entry);

  if (previousLocator === entry.ref.locator) {
    return {
      tab: {
        ...tab,
        location: {
          space: tab.location.space,
          trail: updatedTrail,
        },
      },
      resetView: false,
    };
  }

  return {
    tab: {
      ...tab,
      location: {
        space: tab.location.space,
        trail: updatedTrail.slice(0, index + 1),
      },
      navigationRevision: tab.navigationRevision + 1,
    },
    resetView: true,
  };
}

function reconcileTabsWithConnections(
  tabs: readonly DirectoryTab[],
  connections: readonly StorageConnectionSummary[],
): {
  nextTabs: DirectoryTab[];
  removedIds: Set<string>;
  resetViewIds: Set<string>;
  changed: boolean;
} {
  const connectionsById = new Map(connections.map((connection) => [connection.id, connection]));
  const removedIds = new Set<string>();
  const resetViewIds = new Set<string>();
  const nextTabs: DirectoryTab[] = [];
  let changed = false;

  for (const tab of tabs) {
    if (!tab.location) {
      nextTabs.push(tab);
      continue;
    }

    const { space, trail } = tab.location;
    const connection = connectionsById.get(space.connectionId);
    if (!connection) {
      removedIds.add(tab.id);
      changed = true;
      continue;
    }

    const matchedSpace = connection.spaces.find((candidate) => candidate.id === space.id);
    if (!matchedSpace) {
      if (!connection.needsAuthorization) {
        removedIds.add(tab.id);
        changed = true;
      } else {
        nextTabs.push(tab);
      }
      continue;
    }

    if (sameSpaceMetadata(space, matchedSpace)) {
      nextTabs.push(tab);
      continue;
    }

    changed = true;
    const rootChanged = entryKey(space.root) !== entryKey(matchedSpace.root);
    if (rootChanged) {
      resetViewIds.add(tab.id);
      nextTabs.push({
        ...tab,
        location: createSpaceLocation(matchedSpace),
        navigationRevision: tab.navigationRevision + 1,
      });
      continue;
    }

    const nextTrail = [...trail];
    if (nextTrail[0]) {
      nextTrail[0] = {
        ...nextTrail[0],
        ref: matchedSpace.root,
        name: matchedSpace.name,
      };
    }
    nextTabs.push({
      ...tab,
      location: {
        space: matchedSpace,
        trail: nextTrail,
      },
    });
  }

  return { nextTabs, removedIds, resetViewIds, changed };
}

export function createDirectoryTabsStore({
  cache,
  directoryEffects,
  i18n,
  onAuthRequired,
}: DirectoryTabsStoreOptions): DirectoryTabsStore {
  let connected = false;
  let nextTabSequence = 0;
  let accessClock = 0;

  const runtimes = new Map<string, TabRuntime>();
  const scrollTops = new Map<string, number>();

  const nextTabId = () => {
    nextTabSequence += 1;
    return `tab-${nextTabSequence}`;
  };

  const nextAccessTick = () => {
    accessClock += 1;
    return accessClock;
  };

  const connectRuntime = (runtime: TabRuntime) => {
    if (!connected || runtime.disconnect !== null) return;
    runtime.disconnect = runtime.store.connect();
  };

  const disposeRuntime = (tabId: string) => {
    const runtime = runtimes.get(tabId);
    if (!runtime) return;
    runtimes.delete(tabId);
    runtime.disconnect?.();
  };

  const createRuntime = (
    tabId: string,
    location: TabDirectoryLocation,
    active: boolean,
  ): TabRuntime => {
    const current = currentLocationOf(location);
    const connectionVersion = cache.version(location.space.connectionId);

    const listingStore = createDirectoryListingStore({
      parent: current.ref,
      cacheable: location.trail.length === 1,
      version: connectionVersion,
      active,
      cache,
      directoryEffects,
      i18n,
      onAuthRequired,
    });

    const runtime: TabRuntime = {
      parentKey: entryKey(current.ref),
      connectionVersion,
      store: listingStore,
      disconnect: null,
      lastAccessedAt: nextAccessTick(),
    };
    connectRuntime(runtime);
    runtimes.set(tabId, runtime);
    return runtime;
  };

  const ensureRuntime = (tab: DirectoryTab, active: boolean): DirectoryListingStore | null => {
    if (!tab.location) {
      disposeRuntime(tab.id);
      return null;
    }

    const current = currentLocationOf(tab.location);
    const parentKey = entryKey(current.ref);
    const connectionVersion = cache.version(tab.location.space.connectionId);
    const existing = runtimes.get(tab.id);

    if (
      existing &&
      existing.parentKey === parentKey &&
      existing.connectionVersion === connectionVersion
    ) {
      connectRuntime(existing);
      existing.lastAccessedAt = nextAccessTick();
      existing.store.setActive(active);
      return existing.store;
    }

    if (existing) {
      disposeRuntime(tab.id);
    }

    return createRuntime(tab.id, tab.location, active).store;
  };

  const evictWarmRuntimes = (activeTabId: string | null) => {
    let totalEntries = 0;
    for (const runtime of runtimes.values()) {
      totalEntries += runtime.store.getState().entries.size;
    }
    if (runtimes.size <= maxWarmTabs && totalEntries <= maxWarmEntries) return;

    const candidates: Array<{ tabId: string; runtime: TabRuntime }> = [];
    for (const [tabId, runtime] of runtimes) {
      if (tabId !== activeTabId) {
        candidates.push({ tabId, runtime });
      }
    }
    candidates.sort((left, right) => left.runtime.lastAccessedAt - right.runtime.lastAccessedAt);

    for (const { tabId, runtime } of candidates) {
      if (runtimes.size <= maxWarmTabs && totalEntries <= maxWarmEntries) break;
      totalEntries -= runtime.store.getState().entries.size;
      disposeRuntime(tabId);
    }
  };

  const deactivateTab = (tabId: string | null) => {
    if (tabId === null) return;
    const runtime = runtimes.get(tabId);
    if (!runtime) return;
    runtime.store.setActive(false);
    runtime.lastAccessedAt = nextAccessTick();
  };

  const commit = (
    nextTabs: readonly DirectoryTab[],
    nextActiveTabId: string | null,
    options?: CommitOptions,
  ) => {
    const previousState = store.getState();
    const nextTabsById = new Map(nextTabs.map((tab) => [tab.id, tab]));

    for (const tabId of [...runtimes.keys()]) {
      if (!nextTabsById.has(tabId)) disposeRuntime(tabId);
    }
    for (const tabId of [...scrollTops.keys()]) {
      if (!nextTabsById.has(tabId)) scrollTops.delete(tabId);
    }

    if (options?.resetScrollIds) {
      for (const tabId of options.resetScrollIds) {
        scrollTops.delete(tabId);
      }
    }

    if (options?.forceRecreateIds) {
      for (const tabId of options.forceRecreateIds) {
        disposeRuntime(tabId);
      }
    }

    // Drop any runtime whose location or connection version no longer matches its tab.
    for (const [tabId, runtime] of [...runtimes]) {
      const tab = nextTabsById.get(tabId);
      if (!tab?.location) {
        disposeRuntime(tabId);
        continue;
      }
      const current = currentLocationOf(tab.location);
      if (
        runtime.parentKey !== entryKey(current.ref) ||
        runtime.connectionVersion !== cache.version(tab.location.space.connectionId)
      ) {
        disposeRuntime(tabId);
      }
    }

    if (previousState.activeTabId !== null && previousState.activeTabId !== nextActiveTabId) {
      deactivateTab(previousState.activeTabId);
    }

    const nextActiveTab =
      nextActiveTabId !== null ? (nextTabsById.get(nextActiveTabId) ?? null) : null;
    const nextActiveListingStore = nextActiveTab ? ensureRuntime(nextActiveTab, true) : null;

    if (options?.warmIds) {
      for (const tabId of options.warmIds) {
        if (tabId === nextActiveTabId) continue;
        const tab = nextTabsById.get(tabId);
        if (tab?.location) ensureRuntime(tab, false);
      }
    }

    if (
      nextTabs !== previousState.tabs ||
      nextActiveTabId !== previousState.activeTabId ||
      nextActiveListingStore !== previousState.activeListingStore
    ) {
      store.setState({
        tabs: nextTabs,
        activeTabId: nextActiveTabId,
        activeListingStore: nextActiveListingStore,
      });
    }

    evictWarmRuntimes(nextActiveTabId);
  };

  const removeTabs = (idsToRemove: ReadonlySet<string>) => {
    if (idsToRemove.size === 0) return;
    const state = store.getState();
    const nextTabs = state.tabs.filter((tab) => !idsToRemove.has(tab.id));
    if (nextTabs.length === state.tabs.length) return;
    const nextActiveTabId = selectFallbackTabId(state.tabs, state.activeTabId, idsToRemove);
    commit(nextTabs, nextActiveTabId);
  };

  const updateActiveTabLocation = (nextLocation: TabDirectoryLocation) => {
    const state = store.getState();
    if (state.activeTabId === null) return;
    const activeIndex = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
    if (activeIndex < 0) return;

    const currentTab = state.tabs[activeIndex]!;
    const updatedTab: DirectoryTab = {
      ...currentTab,
      location: nextLocation,
      navigationRevision: currentTab.navigationRevision + 1,
    };
    const nextTabs = [...state.tabs];
    nextTabs[activeIndex] = updatedTab;

    const resetIds = new Set([updatedTab.id]);
    commit(nextTabs, updatedTab.id, {
      resetScrollIds: resetIds,
      forceRecreateIds: resetIds,
    });
  };

  const insertTab = (
    location: TabDirectoryLocation | null,
    insertIndex: number,
    activate: boolean,
  ): string => {
    const state = store.getState();
    const tab: DirectoryTab = {
      id: nextTabId(),
      location,
      navigationRevision: 1,
    };
    const nextTabs = [...state.tabs];
    nextTabs.splice(insertIndex, 0, tab);

    const shouldActivate = activate || state.activeTabId === null;
    const nextActiveTabId = shouldActivate ? tab.id : state.activeTabId;
    commit(
      nextTabs,
      nextActiveTabId,
      !shouldActivate && location ? { warmIds: new Set([tab.id]) } : undefined,
    );
    return tab.id;
  };

  const store = createStore<DirectoryTabsState>((_set, get) => ({
    tabs: [],
    activeTabId: null,
    activeListingStore: null,

    openSpace: (space, options) => {
      const state = get();
      const location = createSpaceLocation(space);
      if (options?.inNewTab || state.activeTabId === null) {
        return insertTab(location, state.tabs.length, options?.activate ?? true);
      }
      updateActiveTabLocation(location);
      return state.activeTabId;
    },

    openDirectory: (entry, options) => {
      if (entry.kind !== 'directory') return null;
      const state = get();
      if (state.activeTabId === null) return null;
      const activeIndex = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
      const activeTab = activeIndex >= 0 ? state.tabs[activeIndex] : undefined;
      if (!activeTab?.location) return null;

      const nextLocation: TabDirectoryLocation = {
        space: activeTab.location.space,
        trail: [...activeTab.location.trail, toDirectoryLocation(entry)],
      };

      if (options?.inNewTab) {
        return insertTab(nextLocation, activeIndex + 1, options.activate ?? true);
      }

      updateActiveTabLocation(nextLocation);
      return activeTab.id;
    },

    openEmptyTab: () => {
      const state = get();
      return insertTab(null, state.tabs.length, true);
    },

    duplicateTab: (tabId) => {
      const state = get();
      const index = state.tabs.findIndex((tab) => tab.id === tabId);
      const source = index >= 0 ? state.tabs[index] : undefined;
      if (!source) return null;

      const clonedLocation: TabDirectoryLocation | null = source.location
        ? {
            space: source.location.space,
            trail: [...source.location.trail],
          }
        : null;
      return insertTab(clonedLocation, index + 1, true);
    },

    navigateToTrailIndex: (index) => {
      const state = get();
      const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
      if (!activeTab?.location) return;
      if (index < 0 || index >= activeTab.location.trail.length - 1) return;

      updateActiveTabLocation({
        space: activeTab.location.space,
        trail: activeTab.location.trail.slice(0, index + 1),
      });
    },

    navigateUp: () => {
      const state = get();
      const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
      if (!activeTab?.location || activeTab.location.trail.length <= 1) return;
      updateActiveTabLocation({
        space: activeTab.location.space,
        trail: activeTab.location.trail.slice(0, -1),
      });
    },

    activateTab: (tabId) => {
      const state = get();
      if (state.activeTabId === tabId) return;
      if (!state.tabs.some((tab) => tab.id === tabId)) return;
      commit(state.tabs, tabId);
    },

    activateTabByIndex: (index) => {
      const { tabs, activateTab } = get();
      const target = tabs[index];
      if (target) activateTab(target.id);
    },

    activateAdjacentTab: (delta) => {
      const { tabs, activeTabId, activateTab } = get();
      if (tabs.length < 2 || activeTabId === null) return;
      const currentIndex = tabs.findIndex((tab) => tab.id === activeTabId);
      if (currentIndex < 0) return;
      const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
      const target = tabs[nextIndex];
      if (target) activateTab(target.id);
    },

    closeTab: (tabId) => {
      removeTabs(new Set([tabId]));
    },

    closeOtherTabs: (tabId) => {
      const { tabs } = get();
      if (!tabs.some((tab) => tab.id === tabId)) return;
      const toRemove = new Set<string>();
      for (const tab of tabs) {
        if (tab.id !== tabId) toRemove.add(tab.id);
      }
      removeTabs(toRemove);
    },

    closeTabsToRight: (tabId) => {
      const { tabs } = get();
      const index = tabs.findIndex((tab) => tab.id === tabId);
      if (index < 0 || index >= tabs.length - 1) return;
      const toRemove = new Set<string>();
      for (let current = index + 1; current < tabs.length; current += 1) {
        const candidate = tabs[current];
        if (candidate) toRemove.add(candidate.id);
      }
      removeTabs(toRemove);
    },

    closeConnectionTabs: (connectionId) => {
      const { tabs } = get();
      const toRemove = new Set<string>();
      for (const tab of tabs) {
        if (tab.location?.space.connectionId === connectionId) {
          toRemove.add(tab.id);
        }
      }
      removeTabs(toRemove);
    },

    reconcileConnections: (connections) => {
      const state = get();
      if (state.tabs.length === 0) return;

      const { nextTabs, removedIds, resetViewIds, changed } = reconcileTabsWithConnections(
        state.tabs,
        connections,
      );
      if (!changed) return;

      const nextActiveTabId = selectFallbackTabId(state.tabs, state.activeTabId, removedIds);
      commit(
        nextTabs,
        nextActiveTabId,
        resetViewIds.size > 0
          ? { resetScrollIds: resetViewIds, forceRecreateIds: resetViewIds }
          : undefined,
      );
    },
  }));

  const handleRename = (previous: EntryRef, entry: Entry) => {
    if (entry.kind !== 'directory') return;
    const state = store.getState();
    const previousKey = entryKey(previous);
    const resetViewIds = new Set<string>();
    let changed = false;

    const nextTabs = state.tabs.map((tab) => {
      const updated = applyDirectoryRenameToTab(tab, previousKey, previous.locator, entry);
      if (!updated) return tab;
      changed = true;
      if (updated.resetView) resetViewIds.add(tab.id);
      return updated.tab;
    });

    if (!changed) return;
    commit(
      nextTabs,
      state.activeTabId,
      resetViewIds.size > 0
        ? { resetScrollIds: resetViewIds, forceRecreateIds: resetViewIds }
        : undefined,
    );
  };

  const handleCacheInvalidation = () => {
    const state = store.getState();
    let activeStale = false;
    let hasStaleRuntime = false;

    for (const tab of state.tabs) {
      if (!tab.location) continue;
      const runtime = runtimes.get(tab.id);
      if (!runtime) continue;
      if (runtime.connectionVersion === cache.version(tab.location.space.connectionId)) continue;
      hasStaleRuntime = true;
      if (tab.id === state.activeTabId) activeStale = true;
    }

    if (!hasStaleRuntime) return;

    const nextTabs = activeStale
      ? state.tabs.map((tab) =>
          tab.id === state.activeTabId
            ? { ...tab, navigationRevision: tab.navigationRevision + 1 }
            : tab,
        )
      : state.tabs;
    commit(nextTabs, state.activeTabId);
  };

  const connect = (): (() => void) => {
    connected = true;

    const unsubscribeRenames = cache.subscribeRenames(({ previous, entry }) => {
      handleRename(previous, entry);
    });
    const unsubscribeCache = cache.subscribe(handleCacheInvalidation);

    for (const runtime of runtimes.values()) {
      connectRuntime(runtime);
    }

    // Reconnect or rehydrate existing tabs if connect() is called again (e.g. Strict Mode remount).
    const state = store.getState();
    commit(state.tabs, state.activeTabId);

    return () => {
      connected = false;
      unsubscribeRenames();
      unsubscribeCache();
      for (const tabId of [...runtimes.keys()]) {
        disposeRuntime(tabId);
      }
    };
  };

  const getScrollTop = (tabId: string): number => scrollTops.get(tabId) ?? 0;

  const setScrollTop = (tabId: string, scrollTop: number): void => {
    if (scrollTop <= 0) {
      scrollTops.delete(tabId);
    } else {
      scrollTops.set(tabId, scrollTop);
    }
  };

  return Object.assign(store, {
    connect,
    getScrollTop,
    setScrollTop,
  });
}
