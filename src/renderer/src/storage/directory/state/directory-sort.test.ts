import { afterEach, describe, expect, it, vi } from 'vitest';

const storageKey = 'terra-commander:directory-sort';
const defaultSort = { field: 'name', direction: 'ascending' } as const;

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

async function loadFreshStore(storage = createMemoryStorage()) {
  vi.resetModules();
  vi.stubGlobal('window', { localStorage: storage });
  const { useDirectorySortStore } = await import('./directory-sort');
  return { store: useDirectorySortStore, storage };
}

describe('directory-sort', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('cycles non-default fields through ascending, descending, and back to default', async () => {
    const { store } = await loadFreshStore();

    store.getState().toggleSort('size');
    expect(store.getState().sort).toEqual({ field: 'size', direction: 'ascending' });

    store.getState().toggleSort('size');
    expect(store.getState().sort).toEqual({ field: 'size', direction: 'descending' });

    store.getState().toggleSort('size');
    expect(store.getState().sort).toEqual(defaultSort);

    store.getState().toggleSort('size');
    store.getState().toggleSort('modifiedAt');
    expect(store.getState().sort).toEqual({ field: 'modifiedAt', direction: 'ascending' });

    store.getState().toggleSort('modifiedAt');
    expect(store.getState().sort).toEqual({ field: 'modifiedAt', direction: 'descending' });

    store.getState().toggleSort('modifiedAt');
    expect(store.getState().sort).toEqual(defaultSort);
  });

  it('toggles the default name column between ascending and descending and resets to ascending on field switch', async () => {
    const { store } = await loadFreshStore();

    store.getState().toggleSort('name');
    expect(store.getState().sort).toEqual({ field: 'name', direction: 'descending' });

    store.getState().toggleSort('name');
    expect(store.getState().sort).toEqual(defaultSort);

    store.getState().toggleSort('name');
    store.getState().toggleSort('size');
    expect(store.getState().sort).toEqual({ field: 'size', direction: 'ascending' });
  });

  it('persists sort state and falls back to default on missing or malformed values', async () => {
    const storage = createMemoryStorage();
    const initial = await loadFreshStore(storage);
    expect(initial.store.getState().sort).toEqual(defaultSort);

    initial.store.getState().toggleSort('size');
    initial.store.getState().toggleSort('size');
    const restored = await loadFreshStore(storage);
    expect(restored.store.getState().sort).toEqual({ field: 'size', direction: 'descending' });

    for (const invalid of [
      '',
      'not-json',
      '{"field":"unknown","direction":"ascending"}',
      '{"field":"name","direction":"up"}',
    ]) {
      storage.setItem(storageKey, invalid);
      const loaded = await loadFreshStore(storage);
      expect(loaded.store.getState().sort).toEqual(defaultSort);
    }
  });
});
