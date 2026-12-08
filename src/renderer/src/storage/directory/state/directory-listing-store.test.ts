import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRendererI18n } from '@renderer/i18n/create-renderer-i18n';
import type { Entry, EntryRef } from '@shared/storage';
import type { BrowserResult, StorageBrowserApi } from '@shared/storage-browser';
import { DirectoryCache } from './directory-cache';
import { DirectoryEffectsStore } from './directory-effects';
import { createDirectoryListingStore } from './directory-listing-store';
import * as directoryRows from './directory-rows';
import { useDirectorySortStore } from './directory-sort';

const parent: EntryRef = { connectionId: 'local', spaceId: 'root', locator: '.' };

function createEntry(locator: string, name = locator, size?: number): Entry {
  return {
    ref: { connectionId: 'local', spaceId: 'root', locator },
    name,
    kind: 'file',
    size,
    capabilities: {},
  };
}

function createEntries(items: readonly Entry[]): Map<string, Entry> {
  return new Map(items.map((entry) => [entry.ref.locator, entry]));
}

function stubStorageApi(
  listDirectory: (
    parentRef: EntryRef,
    cursor?: string,
  ) => Promise<BrowserResult<{ entries: Entry[]; nextCursor?: string }>>,
) {
  const listDirectoryMock = vi.fn(listDirectory);
  const api = { listDirectory: listDirectoryMock } as unknown as StorageBrowserApi;
  vi.stubGlobal('window', { desktop: { storage: api } });
  return listDirectoryMock;
}

describe('createDirectoryListingStore', () => {
  beforeEach(() => {
    useDirectorySortStore.setState({ sort: { field: 'name', direction: 'ascending' } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hydrates cached entries synchronously on creation without an effect pass', async () => {
    const cache = new DirectoryCache();
    cache.save(parent, createEntries([createEntry('b'), createEntry('a')]));
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    expect(store.getState().phase).toBe('ready');
    expect(store.getState().rows.map((row) => row.entry.ref.locator)).toEqual(['a', 'b']);
    expect(Array.from(store.getState().getRowIndexByLocator().entries())).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
  });

  it('loads paginated entries, keeps selection while refreshing, and prunes removed entries on ready', async () => {
    let resolvePage2!: (value: BrowserResult<{ entries: Entry[]; nextCursor?: string }>) => void;
    let call = 0;
    const listDirectory = stubStorageApi((_parent, cursor) => {
      call += 1;
      if (call === 1 && cursor === undefined) {
        return Promise.resolve({
          ok: true,
          value: { entries: [createEntry('a', 'a', 100), createEntry('b', 'b', 200)] },
        });
      }
      if (call === 2 && cursor === undefined) {
        return Promise.resolve({
          ok: true,
          value: { entries: [createEntry('a', 'a', 100)], nextCursor: 'page-2' },
        });
      }
      return new Promise((resolve) => {
        resolvePage2 = resolve;
      });
    });

    const cache = new DirectoryCache();
    const i18n = await createRendererI18n('en');
    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    const disconnect = store.connect();
    await vi.waitFor(() => expect(store.getState().phase).toBe('ready'));
    expect(listDirectory).toHaveBeenCalledTimes(1);
    expect(cache.peek(parent)?.size).toBe(2);

    store.getState().selectOnly('a');
    store.getState().selectEntry('b', { toggle: true, range: false });
    expect([...store.getState().selectedLocators]).toEqual(['a', 'b']);
    expect(store.getState().activeLocator).toBe('b');
    expect(store.getState().selectionSummary).toEqual({
      count: 2,
      sizeBytes: 300,
      estimated: false,
    });

    // Refreshing keeps existing selection intact until the new listing finishes.
    store.getState().refresh();
    expect(store.getState().phase).toBe('refreshing');
    expect([...store.getState().selectedLocators]).toEqual(['a', 'b']);
    expect(store.getState().activeLocator).toBe('b');

    await vi.waitFor(() => expect(resolvePage2).toBeTypeOf('function'));
    resolvePage2({ ok: true, value: { entries: [createEntry('c', 'c', 50)] } });
    await vi.waitFor(() => expect(store.getState().phase).toBe('ready'));

    expect(store.getState().rows.map((row) => row.entry.ref.locator)).toEqual(['a', 'c']);
    expect([...store.getState().selectedLocators]).toEqual(['a']);
    expect(store.getState().anchorLocator).toBeNull();
    expect(store.getState().activeLocator).toBeNull();
    expect(store.getState().selectionSummary).toEqual({
      count: 1,
      sizeBytes: 100,
      estimated: false,
    });

    disconnect();
  });

  it('migrates selection atomically on directory rename changes and reacts to optimistic renames, sort, and locale without refetching', async () => {
    const listDirectory = stubStorageApi(() =>
      Promise.resolve({ ok: true, value: { entries: [] } }),
    );
    const cache = new DirectoryCache();
    const initial = createEntries([createEntry('a', 'alpha', 10), createEntry('b', 'beta', 20)]);
    cache.save(parent, initial);
    const directoryEffects = new DirectoryEffectsStore();
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects,
      i18n,
      onAuthRequired: vi.fn(),
    });

    const disconnect = store.connect();
    await Promise.resolve();
    expect(listDirectory).not.toHaveBeenCalled();

    store.getState().selectOnly('a');
    expect(store.getState().selectedEntries.map((entry) => entry.name)).toEqual(['alpha']);

    // Optimistic rename updates projected rows in place.
    directoryEffects.apply({
      busyEntries: [],
      renames: [{ parent, entry: createEntry('a').ref, name: 'zeta' }],
    });
    expect(store.getState().rows.map((row) => row.name)).toEqual(['beta', 'zeta']);

    // Committed rename with a new locator migrates selection atomically without pruning it.
    directoryEffects.apply({ busyEntries: [], renames: [] });
    cache.applyChanges([
      {
        kind: 'renamed',
        parent,
        previous: createEntry('a').ref,
        entry: createEntry('z', 'zeta', 10),
      },
    ]);
    expect([...store.getState().selectedLocators]).toEqual(['z']);
    expect(store.getState().activeLocator).toBe('z');
    expect(store.getState().selectedEntries.map((entry) => entry.name)).toEqual(['zeta']);
    expect(store.getState().selectionSummary).toEqual({
      count: 1,
      sizeBytes: 10,
      estimated: false,
    });

    // Sort and language updates rebuild rows without re-fetching IPC.
    useDirectorySortStore.getState().toggleSort('name');
    expect(store.getState().rows.map((row) => row.name)).toEqual(['zeta', 'beta']);

    await i18n.changeLanguage('zh-CN');
    expect(listDirectory).not.toHaveBeenCalled();

    disconnect();
  });

  it('defers IPC across immediate disconnect and reconnect (Strict Mode safe)', async () => {
    const listDirectory = stubStorageApi(() =>
      Promise.resolve({ ok: true, value: { entries: [createEntry('a')] } }),
    );
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: false,
      version: 0,
      cache: new DirectoryCache(),
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    const disconnectFirst = store.connect();
    disconnectFirst();
    const disconnectSecond = store.connect();

    await vi.waitFor(() => expect(store.getState().phase).toBe('ready'));
    expect(listDirectory).toHaveBeenCalledTimes(1);

    disconnectSecond();
  });

  it('dispatches normalized viewport requests to active subscribers', async () => {
    const cache = new DirectoryCache();
    cache.save(parent, createEntries([createEntry('a'), createEntry('b')]));
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    const received: unknown[] = [];
    const unsubscribe = store.subscribeViewportRequests((command) => {
      received.push(command);
    });

    store.getState().requestViewport({ locator: 'a', align: 'center', focus: false });
    store.getState().requestViewport({ locator: 'b' });
    expect(received).toEqual([
      { locator: 'a', align: 'center', focus: false },
      { locator: 'b', align: 'auto', focus: false },
    ]);

    unsubscribe();
    store.getState().requestViewport({ locator: 'a', align: 'auto', focus: true });
    expect(received).toHaveLength(2);
  });

  it('selects multiple entries with an optional primary locator', async () => {
    const cache = new DirectoryCache();
    cache.save(parent, createEntries([createEntry('a'), createEntry('b'), createEntry('c')]));
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    store.getState().selectMany(['a', 'c'], 'c');
    expect([...store.getState().selectedLocators]).toEqual(['a', 'c']);
    expect(store.getState().anchorLocator).toBe('c');
    expect(store.getState().activeLocator).toBe('c');

    store.getState().selectMany([]);
    expect(store.getState().selectedLocators.size).toBe(0);
    expect(store.getState().anchorLocator).toBeNull();
    expect(store.getState().activeLocator).toBeNull();
  });

  it('builds and caches the locator index lazily only when requested', async () => {
    const indexSpy = vi.spyOn(directoryRows, 'indexDirectoryRows');
    const cache = new DirectoryCache();
    cache.save(parent, createEntries([createEntry('a'), createEntry('b')]));
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    const disconnect = store.connect();
    cache.applyChanges([{ kind: 'added', parent, entry: createEntry('c') }]);
    expect(indexSpy).not.toHaveBeenCalled();

    const first = store.getState().getRowIndexByLocator();
    const second = store.getState().getRowIndexByLocator();
    expect(first).toBe(second);
    expect(indexSpy).toHaveBeenCalledTimes(1);

    useDirectorySortStore.getState().toggleSort('name');
    expect(indexSpy).toHaveBeenCalledTimes(1);

    const third = store.getState().getRowIndexByLocator();
    expect(third).not.toBe(first);
    expect(Array.from(third.entries())).toEqual([
      ['c', 0],
      ['b', 1],
      ['a', 2],
    ]);
    expect(indexSpy).toHaveBeenCalledTimes(2);

    disconnect();
  });

  it('defers row projection while inactive and catches up in a single pass when reactivated', async () => {
    const buildRowsSpy = vi.spyOn(directoryRows, 'buildDirectoryRows');
    const cache = new DirectoryCache();
    cache.save(
      parent,
      createEntries([createEntry('a', 'alpha', 10), createEntry('b', 'beta', 20)]),
    );
    const directoryEffects = new DirectoryEffectsStore();
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      active: false,
      cache,
      directoryEffects,
      i18n,
      onAuthRequired: vi.fn(),
    });

    // Inactive hydration skips initial row projection.
    expect(store.getState().phase).toBe('ready');
    expect(store.getState().entries.size).toBe(2);
    expect(store.getState().rows).toEqual([]);
    expect(buildRowsSpy).not.toHaveBeenCalled();

    const disconnect = store.connect();
    await Promise.resolve();
    expect(buildRowsSpy).not.toHaveBeenCalled();

    // Directory changes, optimistic renames, sort, and language updates stay deferred while inactive.
    store.getState().selectOnly('a');
    cache.applyChanges([
      { kind: 'added', parent, entry: createEntry('c', 'gamma', 30) },
      {
        kind: 'renamed',
        parent,
        previous: createEntry('a').ref,
        entry: createEntry('z', 'zeta', 10),
      },
    ]);
    directoryEffects.apply({
      busyEntries: [],
      renames: [{ parent, entry: createEntry('b').ref, name: 'omega' }],
    });
    useDirectorySortStore.getState().toggleSort('name');
    await i18n.changeLanguage('zh-CN');

    expect(buildRowsSpy).not.toHaveBeenCalled();
    expect(store.getState().entries.size).toBe(3);
    expect([...store.getState().selectedLocators]).toEqual(['z']);
    expect(store.getState().selectionSummary).toEqual({
      count: 1,
      sizeBytes: 10,
      estimated: false,
    });

    // Activating runs a single projection with the latest entries, optimistic renames, sort, and locale.
    store.setActive(true);
    expect(buildRowsSpy).toHaveBeenCalledTimes(1);
    expect(store.getState().rows.map((row) => row.name)).toEqual(['zeta', 'omega', 'gamma']);

    // Toggling sort away and back while inactive skips redundant work on reactivation.
    store.setActive(false);
    useDirectorySortStore.getState().toggleSort('name');
    useDirectorySortStore.getState().toggleSort('name');
    expect(buildRowsSpy).toHaveBeenCalledTimes(1);

    store.setActive(true);
    expect(buildRowsSpy).toHaveBeenCalledTimes(1);

    disconnect();
  });

  it('clears projected rows on reactivation when all entries were removed while inactive', async () => {
    const cache = new DirectoryCache();
    cache.save(parent, createEntries([createEntry('a', 'alpha', 10)]));
    const i18n = await createRendererI18n('en');

    const store = createDirectoryListingStore({
      parent,
      cacheable: true,
      version: 0,
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    const disconnect = store.connect();
    expect(store.getState().rows).toHaveLength(1);

    store.setActive(false);
    cache.applyChanges([{ kind: 'removed', parent, ref: createEntry('a').ref }]);
    expect(store.getState().entries.size).toBe(0);
    expect(store.getState().rows).toHaveLength(1);

    store.setActive(true);
    expect(store.getState().rows).toEqual([]);
    expect(store.getState().getRowIndexByLocator().size).toBe(0);

    disconnect();
  });
});
