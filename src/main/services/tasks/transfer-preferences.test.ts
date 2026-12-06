import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Store from 'electron-store';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userData: '',
  warn: vi.fn(),
}));

vi.mock('electron', () => ({
  app: { getPath: () => mocks.userData },
}));

vi.mock('electron-log/main', () => ({
  default: { warn: mocks.warn },
}));

import {
  defaultTransferConcurrency,
  maxTransferConcurrency,
  minTransferConcurrency,
} from '@shared/tasks';
import { TransferPreferences } from './transfer-preferences';

describe('transfer preferences', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mocks.warn.mockReset();
  });

  it('defaults to the built-in concurrency limit and ignores invalid stored values', async () => {
    for (const stored of [undefined, 0, maxTransferConcurrency + 1, '8']) {
      await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-transfer-invalid-'));
      mocks.userData = profile.path;
      if (stored !== undefined) {
        await writeFile(
          join(profile.path, 'transfers.json'),
          JSON.stringify({ concurrencyLimit: stored }),
          'utf8',
        );
      }
      expect(new TransferPreferences().get()).toEqual({
        concurrencyLimit: defaultTransferConcurrency,
      });
    }
  });

  it('persists valid limits, notifies subscribers, and preserves state on write failure', async () => {
    await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-transfer-write-'));
    mocks.userData = profile.path;
    await writeFile(
      join(profile.path, 'transfers.json'),
      JSON.stringify({ concurrencyLimit: 4 }),
      'utf8',
    );
    const preferences = new TransferPreferences();
    expect(preferences.get()).toEqual({ concurrencyLimit: 4 });

    const listener = vi.fn();
    const unsubscribe = preferences.subscribe(listener);

    expect(preferences.setConcurrencyLimit(minTransferConcurrency)).toEqual({
      concurrencyLimit: minTransferConcurrency,
    });
    expect(preferences.setConcurrencyLimit(maxTransferConcurrency)).toEqual({
      concurrencyLimit: maxTransferConcurrency,
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith({ concurrencyLimit: maxTransferConcurrency });

    expect(() => preferences.setConcurrencyLimit(0)).toThrow(RangeError);
    expect(() => preferences.setConcurrencyLimit(maxTransferConcurrency + 1)).toThrow(RangeError);
    expect(() => preferences.setConcurrencyLimit(2.5)).toThrow(RangeError);

    vi.spyOn(Store.prototype, 'set').mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    expect(() => preferences.setConcurrencyLimit(6)).toThrow(
      expect.objectContaining({ code: 'PersistenceFailed' }),
    );
    expect(preferences.get()).toEqual({ concurrencyLimit: maxTransferConcurrency });
    expect(mocks.warn).toHaveBeenCalledTimes(1);

    unsubscribe();
    preferences.setConcurrencyLimit(12);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('restores a saved limit across desktop store restarts', async () => {
    await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-transfer-settings-'));
    mocks.userData = profile.path;
    const initial = new TransferPreferences();
    expect(initial.get()).toEqual({ concurrencyLimit: defaultTransferConcurrency });
    expect(initial.setConcurrencyLimit(16)).toEqual({ concurrencyLimit: 16 });

    const restarted = new TransferPreferences();
    expect(restarted.get()).toEqual({ concurrencyLimit: 16 });
  });
});
