import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRendererI18n } from '@renderer/i18n/create-renderer-i18n';
import type { Entry, EntryRef, Space } from '@shared/storage';
import type {
  BrowserResult,
  StorageBrowserApi,
  StorageConnectionSummary,
} from '@shared/storage-browser';
import { DirectoryCache } from '../directory/state/directory-cache';
import { DirectoryEffectsStore } from '../directory/state/directory-effects';
import * as directoryRows from '../directory/state/directory-rows';
import { useDirectorySortStore } from '../directory/state/directory-sort';
import { createDirectoryTabsStore } from './directory-tabs-store';

function createSpace(connectionId: string, spaceId: string, name: string): Space {
  return {
    id: spaceId,
    connectionId,
    name,
    root: { connectionId, spaceId, locator: `${spaceId}:root` },
  };
}

function createDirectoryEntry(space: Space, locator: string, name: string): Entry {
  return {
    ref: { connectionId: space.connectionId, spaceId: space.id, locator },
    name,
    kind: 'directory',
    capabilities: {},
  };
}

function createFileEntry(space: Space, locator: string, name = locator, size = 100): Entry {
  return {
    ref: { connectionId: space.connectionId, spaceId: space.id, locator },
    name,
    kind: 'file',
    size,
    capabilities: {},
  };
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

describe('createDirectoryTabsStore', () => {
  beforeEach(() => {
    useDirectorySortStore.setState({ sort: { field: 'name', direction: 'ascending' } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens spaces, navigates directories, switches tabs without refetching, and defers inactive projections', async () => {
    const spaceA = createSpace('local', 'disk-a', 'Disk A');
    const spaceB = createSpace('local', 'disk-b', 'Disk B');
    const folderA1 = createDirectoryEntry(spaceA, 'disk-a:sub1', 'Projects');
    const fileA1 = createFileEntry(spaceA, 'disk-a:file1', 'notes.txt', 256);
    const fileB1 = createFileEntry(spaceB, 'disk-b:file1', 'report.pdf', 512);

    const listDirectory = stubStorageApi((parent) => {
      if (parent.locator === spaceA.root.locator) {
        return Promise.resolve({ ok: true, value: { entries: [folderA1] } });
      }
      if (parent.locator === folderA1.ref.locator) {
        return Promise.resolve({ ok: true, value: { entries: [fileA1] } });
      }
      if (parent.locator === spaceB.root.locator) {
        return Promise.resolve({ ok: true, value: { entries: [fileB1] } });
      }
      return Promise.resolve({ ok: true, value: { entries: [] } });
    });

    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache: new DirectoryCache(),
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });
    const disconnect = store.connect();

    // Opening the first space creates and activates tab-1.
    const tab1Id = store.getState().openSpace(spaceA);
    expect(store.getState().tabs).toHaveLength(1);
    expect(store.getState().activeTabId).toBe(tab1Id);
    await vi.waitFor(() =>
      expect(store.getState().activeListingStore?.getState().phase).toBe('ready'),
    );

    // Navigate into a nested folder in tab-1 and select an entry.
    store.getState().openDirectory(folderA1);
    expect(store.getState().tabs[0]?.location?.trail.map((item) => item.name)).toEqual([
      'Disk A',
      'Projects',
    ]);
    await vi.waitFor(() =>
      expect(store.getState().activeListingStore?.getState().phase).toBe('ready'),
    );
    const tab1Listing = store.getState().activeListingStore!;
    tab1Listing.getState().selectOnly(fileA1.ref.locator);
    store.setScrollTop(tab1Id, 320);

    // Open spaceB in a new tab.
    const tab2Id = store.getState().openSpace(spaceB, { inNewTab: true });
    expect(store.getState().activeTabId).toBe(tab2Id);
    await vi.waitFor(() =>
      expect(store.getState().activeListingStore?.getState().phase).toBe('ready'),
    );
    expect(listDirectory).toHaveBeenCalledTimes(3);

    // Sort toggle while tab-1 is inactive should only project tab-2, not tab-1.
    const buildRowsSpy = vi.spyOn(directoryRows, 'buildDirectoryRows');
    useDirectorySortStore.getState().toggleSort('name');
    expect(buildRowsSpy).toHaveBeenCalledTimes(1);

    // Switching back to tab-1 reuses its warm store without refetching and preserves selection + scrollTop.
    store.getState().activateTab(tab1Id);
    expect(store.getState().activeListingStore).toBe(tab1Listing);
    expect(listDirectory).toHaveBeenCalledTimes(3);
    expect([...tab1Listing.getState().selectedLocators]).toEqual([fileA1.ref.locator]);
    expect(store.getScrollTop(tab1Id)).toBe(320);
    expect(buildRowsSpy).toHaveBeenCalledTimes(2);

    // Breadcrumb navigation and navigateUp reset scrollTop.
    store.getState().navigateUp();
    expect(store.getScrollTop(tab1Id)).toBe(0);
    expect(store.getState().tabs[0]?.location?.trail).toHaveLength(1);

    disconnect();
  });

  it('supports background tabs, tab duplication, adjacent switching, and closing rules', async () => {
    const spaceA = createSpace('local', 'disk-a', 'Disk A');
    const spaceB = createSpace('local', 'disk-b', 'Disk B');
    const folder = createDirectoryEntry(spaceA, 'disk-a:sub', 'Docs');

    stubStorageApi(() => Promise.resolve({ ok: true, value: { entries: [] } }));
    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache: new DirectoryCache(),
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });
    const disconnect = store.connect();

    const tab1 = store.getState().openSpace(spaceA);
    // Open directory in a background tab right after tab1.
    const bgTab = store.getState().openDirectory(folder, { inNewTab: true, activate: false });
    expect(bgTab).not.toBeNull();
    expect(store.getState().activeTabId).toBe(tab1);
    expect(store.getState().tabs.map((tab) => tab.id)).toEqual([tab1, bgTab]);

    // Open spaceB in a new foreground tab.
    const tab3 = store.getState().openSpace(spaceB, { inNewTab: true });
    expect(store.getState().activeTabId).toBe(tab3);

    // Duplicate tab3 immediately to its right and activate.
    const dupTab = store.getState().duplicateTab(tab3);
    expect(store.getState().tabs.map((tab) => tab.id)).toEqual([tab1, bgTab, tab3, dupTab]);
    expect(store.getState().activeTabId).toBe(dupTab);

    // Adjacent navigation wraps around.
    store.getState().activateAdjacentTab(1);
    expect(store.getState().activeTabId).toBe(tab1);
    store.getState().activateAdjacentTab(-1);
    expect(store.getState().activeTabId).toBe(dupTab);

    // Closing a middle active tab activates the right neighbor first, then left.
    store.getState().activateTab(bgTab!);
    store.getState().closeTab(bgTab!);
    expect(store.getState().activeTabId).toBe(tab3);

    store.getState().closeTabsToRight(tab3);
    expect(store.getState().tabs.map((tab) => tab.id)).toEqual([tab1, tab3]);

    // Closing the rightmost active tab falls back to its left neighbor.
    store.getState().closeTab(tab3);
    expect(store.getState().activeTabId).toBe(tab1);

    // Open an empty tab and close others.
    const emptyTab = store.getState().openEmptyTab();
    expect(store.getState().activeTabId).toBe(emptyTab);
    expect(store.getState().activeListingStore).toBeNull();

    store.getState().closeOtherTabs(emptyTab);
    expect(store.getState().tabs.map((tab) => tab.id)).toEqual([emptyTab]);

    // Closing the final tab returns to no active tab.
    store.getState().closeTab(emptyTab);
    expect(store.getState().tabs).toEqual([]);
    expect(store.getState().activeTabId).toBeNull();
    expect(store.getState().activeListingStore).toBeNull();

    disconnect();
  });

  it('syncs directory renames across active and background tabs, truncating on locator changes', async () => {
    const drive = createSpace('gdrive', 'drive', 'My Drive');
    const local = createSpace('local', 'disk', 'Disk C');
    const driveParent = createDirectoryEntry(drive, 'id-parent', 'Parent');
    const driveChild = createDirectoryEntry(drive, 'id-child', 'Child');
    const localParent = createDirectoryEntry(local, '/Parent', 'Parent');
    const localChild = createDirectoryEntry(local, '/Parent/Child', 'Child');

    const listDirectory = stubStorageApi(() =>
      Promise.resolve({ ok: true, value: { entries: [] } }),
    );
    const cache = new DirectoryCache();
    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });
    const disconnect = store.connect();

    const driveTab = store.getState().openSpace(drive);
    store.getState().openDirectory(driveParent);
    store.getState().openDirectory(driveChild);

    const localTab = store.getState().openSpace(local, { inNewTab: true });
    store.getState().openDirectory(localParent);
    store.getState().openDirectory(localChild);
    const previousLocalListing = store.getState().activeListingStore;
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(2));

    // Switch back to driveTab so localTab is in background.
    store.getState().activateTab(driveTab);

    // Same-locator rename (Google Drive ID preserved) updates breadcrumb without truncating.
    cache.applyChanges([
      {
        kind: 'renamed',
        parent: drive.root,
        previous: driveParent.ref,
        entry: { ...driveParent, name: 'Parent Renamed' },
      },
    ]);
    expect(
      store
        .getState()
        .tabs.find((tab) => tab.id === driveTab)
        ?.location?.trail.map((item) => item.name),
    ).toEqual(['My Drive', 'Parent Renamed', 'Child']);

    // Different-locator rename (local path changed) truncates background tab trail and hibernates its runtime.
    cache.applyChanges([
      {
        kind: 'renamed',
        parent: local.root,
        previous: localParent.ref,
        entry: createDirectoryEntry(local, '/ParentRenamed', 'ParentRenamed'),
      },
    ]);
    expect(
      store
        .getState()
        .tabs.find((tab) => tab.id === localTab)
        ?.location?.trail.map((item) => item.name),
    ).toEqual(['Disk C', 'ParentRenamed']);
    await Promise.resolve();
    expect(listDirectory).toHaveBeenCalledTimes(2);

    // Activating the truncated background tab creates a fresh listing for the renamed directory.
    store.getState().activateTab(localTab);
    expect(store.getState().activeListingStore).not.toBe(previousLocalListing);
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(3));
    expect(listDirectory).toHaveBeenLastCalledWith(
      { connectionId: 'local', spaceId: 'disk', locator: '/ParentRenamed' },
      undefined,
    );

    disconnect();
  });

  it('refreshes active tab and hibernates stale background tabs on connection invalidation', async () => {
    const drive = createSpace('gdrive', 'drive', 'My Drive');
    const subA = createDirectoryEntry(drive, 'folder-a', 'Folder A');
    const subB = createDirectoryEntry(drive, 'folder-b', 'Folder B');

    const listDirectory = stubStorageApi(() =>
      Promise.resolve({ ok: true, value: { entries: [] } }),
    );
    const cache = new DirectoryCache();
    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });
    const disconnect = store.connect();

    const tab1 = store.getState().openSpace(drive);
    store.getState().openDirectory(subA);
    const previousTab1Store = store.getState().activeListingStore;
    const tab2 = store.getState().openSpace(drive, { inNewTab: true });
    store.getState().openDirectory(subB);

    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(2));
    const previousActiveStore = store.getState().activeListingStore;

    cache.invalidateConnection('gdrive');

    // Active tab immediately gets a fresh store and refetches once; background tab hibernates without fetching.
    expect(store.getState().activeListingStore).not.toBe(previousActiveStore);
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(3));

    // Switching to the hibernated background tab lazily creates a new store and fetches with the new connection version.
    store.getState().activateTab(tab1);
    expect(store.getState().activeListingStore).not.toBe(previousTab1Store);
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(4));
    expect(store.getState().activeTabId).toBe(tab1);
    expect(tab2).toBeDefined();

    disconnect();
  });

  it('reconciles connection updates, removes hidden spaces, and preserves tabs needing reauthorization', async () => {
    const localA = createSpace('local', 'a', 'Drive A');
    const localB = createSpace('local', 'b', 'Drive B');
    const gdrive = createSpace('gdrive', 'root', 'My Drive');

    stubStorageApi(() => Promise.resolve({ ok: true, value: { entries: [] } }));
    const cache = new DirectoryCache();
    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache,
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });
    const disconnect = store.connect();

    const tabA = store.getState().openSpace(localA);
    const tabB = store.getState().openSpace(localB, { inNewTab: true });
    const tabBListing = store.getState().activeListingStore!;
    store.setScrollTop(tabB, 240);
    const tabDrive = store.getState().openSpace(gdrive, { inNewTab: true });
    const tabDriveListing = store.getState().activeListingStore!;
    // Make the soon-to-be-removed tab active while another tab's metadata changes in the same reconcile.
    store.getState().activateTab(tabB);

    const updatedConnections: StorageConnectionSummary[] = [
      {
        id: 'local',
        provider: 'local',
        name: { messageKey: 'thisPc' },
        needsAuthorization: false,
        removable: false,
        spaces: [{ ...localA, name: 'Drive A (Renamed)' }],
      },
      {
        id: 'gdrive',
        provider: 'google-drive',
        name: 'user@example.com',
        needsAuthorization: true,
        removable: true,
        spaces: [],
      },
    ];

    store.getState().reconcileConnections(updatedConnections);

    // tabB was hidden so it is closed and disposed; activeTabId moves to tabDrive; tabA gets updated metadata.
    expect(store.getState().tabs.map((tab) => tab.id)).toEqual([tabA, tabDrive]);
    expect(store.getState().activeTabId).toBe(tabDrive);
    expect(store.getState().activeListingStore).toBe(tabDriveListing);
    expect(store.getScrollTop(tabB)).toBe(0);
    cache.applyChanges([
      { kind: 'added', parent: localB.root, entry: createFileEntry(localB, 'localB:new') },
    ]);
    expect(tabBListing.getState().entries.size).toBe(0);
    expect(store.getState().tabs.find((tab) => tab.id === tabA)?.location?.trail[0]?.name).toBe(
      'Drive A (Renamed)',
    );

    // Removing a connection closes all of its tabs.
    store.getState().closeConnectionTabs('gdrive');
    expect(store.getState().tabs.map((tab) => tab.id)).toEqual([tabA]);
    expect(store.getState().activeTabId).toBe(tabA);

    disconnect();
  });

  it('hibernates the least recently used warm tabs beyond the limit and keeps recent ones warm', async () => {
    const spaces = Array.from({ length: 9 }, (_, index) =>
      createSpace('local', `disk-${index}`, `Disk ${index}`),
    );
    const folders = spaces.map((space, index) =>
      createDirectoryEntry(space, `disk-${index}:sub`, `Folder ${index}`),
    );

    const listDirectory = stubStorageApi(() =>
      Promise.resolve({ ok: true, value: { entries: [] } }),
    );

    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache: new DirectoryCache(),
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });
    const disconnect = store.connect();

    const firstTab = store.getState().openSpace(spaces[0]!);
    store.getState().openDirectory(folders[0]!);
    const firstListing = store.getState().activeListingStore;
    await vi.waitFor(() =>
      expect(store.getState().activeListingStore?.getState().phase).toBe('ready'),
    );

    const tabIds = [firstTab];
    let secondListing = null;
    for (let index = 1; index < spaces.length; index += 1) {
      const tabId = store.getState().openSpace(spaces[index]!, { inNewTab: true });
      store.getState().openDirectory(folders[index]!);
      tabIds.push(tabId);
      if (index === 1) {
        secondListing = store.getState().activeListingStore;
      }
      await vi.waitFor(() =>
        expect(store.getState().activeListingStore?.getState().phase).toBe('ready'),
      );
    }

    const callsBeforeSwitch = listDirectory.mock.calls.length;

    // A recent tab within the warm limit is reused without refetching.
    store.getState().activateTab(tabIds[1]!);
    expect(store.getState().activeListingStore).toBe(secondListing);
    await Promise.resolve();
    expect(listDirectory).toHaveBeenCalledTimes(callsBeforeSwitch);

    // The oldest inactive tab exceeded maxWarmTabs (8), so reactivating it recreates its listing store and refetches.
    store.getState().activateTab(firstTab);
    expect(store.getState().activeListingStore).not.toBe(firstListing);
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(callsBeforeSwitch + 1));

    disconnect();
  });

  it('connects tabs opened before connect() and resets runtimes when a space root changes', async () => {
    const spaceA = createSpace('local', 'disk-a', 'Disk A');
    const spaceB = createSpace('local', 'disk-b', 'Disk B');
    const folderA = createDirectoryEntry(spaceA, 'disk-a:sub', 'Sub');
    const fileA = createFileEntry(spaceA, 'disk-a:file', 'readme.txt', 64);

    const listDirectory = stubStorageApi(() =>
      Promise.resolve({ ok: true, value: { entries: [fileA] } }),
    );
    const i18n = await createRendererI18n('en');
    const store = createDirectoryTabsStore({
      cache: new DirectoryCache(),
      directoryEffects: new DirectoryEffectsStore(),
      i18n,
      onAuthRequired: vi.fn(),
    });

    // Open active + background tabs before connect() is invoked.
    const tab1 = store.getState().openSpace(spaceA);
    store.getState().openDirectory(folderA);
    const tab2 = store.getState().openSpace(spaceB, { inNewTab: true, activate: false });
    expect(listDirectory).not.toHaveBeenCalled();

    const disconnect = store.connect();
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(2));
    expect(store.getState().activeListingStore?.getState().phase).toBe('ready');

    const previousTab1Listing = store.getState().activeListingStore;
    const previousRevision = store.getState().tabs[0]!.navigationRevision;
    store.setScrollTop(tab1, 180);

    // Changing space.root resets both tabs to their new roots, recreates active runtime, and hibernates background tab.
    const relocatedSpaceA: Space = {
      ...spaceA,
      root: { connectionId: 'local', spaceId: 'disk-a', locator: 'disk-a:new-root' },
    };
    const relocatedSpaceB: Space = {
      ...spaceB,
      root: { connectionId: 'local', spaceId: 'disk-b', locator: 'disk-b:new-root' },
    };
    store.getState().reconcileConnections([
      {
        id: 'local',
        provider: 'local',
        name: { messageKey: 'thisPc' },
        needsAuthorization: false,
        removable: false,
        spaces: [relocatedSpaceA, relocatedSpaceB],
      },
    ]);

    expect(store.getState().tabs[0]?.location?.trail).toEqual([
      { ref: relocatedSpaceA.root, name: relocatedSpaceA.name },
    ]);
    expect(store.getState().tabs[0]?.navigationRevision).toBe(previousRevision + 1);
    expect(store.getScrollTop(tab1)).toBe(0);
    expect(store.getState().activeListingStore).not.toBe(previousTab1Listing);
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(3));
    expect(listDirectory).toHaveBeenLastCalledWith(relocatedSpaceA.root, undefined);

    // Background tab was hibernated and fetches its new root only when activated.
    store.getState().activateTab(tab2);
    await vi.waitFor(() => expect(listDirectory).toHaveBeenCalledTimes(4));
    expect(listDirectory).toHaveBeenLastCalledWith(relocatedSpaceB.root, undefined);

    disconnect();
  });
});
