import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIRECTORY_NAME_MIN_WIDTH, resizeDirectoryColumns } from './directory-columns';

const storageKey = 'terra-commander:directory-column-widths';
const defaultWidths = { modifiedAt: 208, size: 112 };

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

async function loadFreshColumns(storage = createMemoryStorage()) {
  vi.resetModules();
  vi.stubGlobal('window', { localStorage: storage });
  const module = await import('./directory-columns');
  return { ...module, storage };
}

describe('directory-columns', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rounds fractional widths and falls back to defaults for non-finite widths', async () => {
    const { useDirectoryColumnWidthsStore } = await loadFreshColumns();
    useDirectoryColumnWidthsStore.getState().setWidths({ modifiedAt: 210.6, size: 112 });
    expect(useDirectoryColumnWidthsStore.getState().widths).toEqual({ modifiedAt: 211, size: 112 });

    useDirectoryColumnWidthsStore
      .getState()
      .setWidths({ modifiedAt: Number.NaN, size: Number.POSITIVE_INFINITY });
    expect(useDirectoryColumnWidthsStore.getState().widths).toEqual(defaultWidths);
  });

  it('resizes the modifiedAt column within its min/max and protects the name column min width', () => {
    expect(resizeDirectoryColumns(defaultWidths, 'modifiedAt', -50, 1000)).toEqual({
      modifiedAt: 258,
      size: 112,
    });
    expect(resizeDirectoryColumns(defaultWidths, 'modifiedAt', 50, 1000)).toEqual({
      modifiedAt: 158,
      size: 112,
    });

    // Clamped at max and min
    expect(resizeDirectoryColumns(defaultWidths, 'modifiedAt', -500, 1000)).toEqual({
      modifiedAt: 360,
      size: 112,
    });
    expect(resizeDirectoryColumns(defaultWidths, 'modifiedAt', 500, 1000)).toEqual({
      modifiedAt: 120,
      size: 112,
    });

    // Narrow table: cannot shrink name column below DIRECTORY_NAME_MIN_WIDTH
    const narrowTableWidth =
      DIRECTORY_NAME_MIN_WIDTH + 20 + defaultWidths.modifiedAt + defaultWidths.size;
    expect(resizeDirectoryColumns(defaultWidths, 'modifiedAt', -100, narrowTableWidth)).toEqual({
      modifiedAt: defaultWidths.modifiedAt + 20,
      size: defaultWidths.size,
    });
  });

  it('resizes the size column while adjusting modifiedAt and overflowing into name when needed', () => {
    // Drag left: widens size, narrows modifiedAt, keeps name fixed
    expect(resizeDirectoryColumns(defaultWidths, 'size', -40, 1000)).toEqual({
      modifiedAt: 168,
      size: 152,
    });

    // Drag right: narrows size down to minWidth, widens modifiedAt
    expect(resizeDirectoryColumns(defaultWidths, 'size', 100, 1000)).toEqual({
      modifiedAt: 240,
      size: 80,
    });

    // Drag left past modifiedAt minWidth: modifiedAt clamps at min, size continues to grow up to max
    expect(resizeDirectoryColumns(defaultWidths, 'size', -200, 1000)).toEqual({
      modifiedAt: 120,
      size: 240,
    });

    // Narrow table: size cannot grow past remaining room above name + modifiedAt minimums
    const narrowStart = { modifiedAt: 150, size: defaultWidths.size };
    const narrowTableWidth = DIRECTORY_NAME_MIN_WIDTH + narrowStart.modifiedAt + narrowStart.size;
    expect(resizeDirectoryColumns(narrowStart, 'size', -200, narrowTableWidth)).toEqual({
      modifiedAt: 120,
      size: narrowStart.size + 30,
    });
  });

  it('persists, clamps, and safely parses stored column widths', async () => {
    const storage = createMemoryStorage();
    const initial = await loadFreshColumns(storage);
    expect(initial.useDirectoryColumnWidthsStore.getState().widths).toEqual(defaultWidths);

    initial.saveDirectoryColumnWidths({ modifiedAt: 260, size: 140 });
    expect(
      (await loadFreshColumns(storage)).useDirectoryColumnWidthsStore.getState().widths,
    ).toEqual({ modifiedAt: 260, size: 140 });

    // Out-of-range stored values are clamped
    storage.setItem(storageKey, '{"modifiedAt":999,"size":10}');
    expect(
      (await loadFreshColumns(storage)).useDirectoryColumnWidthsStore.getState().widths,
    ).toEqual({ modifiedAt: 360, size: 80 });

    // Partial stored values fall back per-column
    storage.setItem(storageKey, '{"modifiedAt":250}');
    expect(
      (await loadFreshColumns(storage)).useDirectoryColumnWidthsStore.getState().widths,
    ).toEqual({ modifiedAt: 250, size: 112 });

    // Malformed values fall back to defaults
    for (const invalid of ['', 'not-json', 'null', '123']) {
      storage.setItem(storageKey, invalid);
      expect(
        (await loadFreshColumns(storage)).useDirectoryColumnWidthsStore.getState().widths,
      ).toEqual(defaultWidths);
    }
  });
});
