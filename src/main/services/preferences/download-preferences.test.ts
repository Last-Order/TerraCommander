import { mkdir, mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userData: '',
  downloads: 'system-downloads',
  realpathOverride: undefined as ((path: string) => Promise<string>) | undefined,
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => (name === 'userData' ? mocks.userData : mocks.downloads),
  },
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    realpath: (...args: Parameters<typeof actual.realpath>) =>
      mocks.realpathOverride ? mocks.realpathOverride(String(args[0])) : actual.realpath(...args),
  };
});

import { deferred } from '@main/testing/deferred';
import { DownloadPreferences } from './download-preferences';

afterEach(() => {
  mocks.realpathOverride = undefined;
  mocks.downloads = 'system-downloads';
});

it('persists a validated directory and preserves it when the system default changes', async () => {
  await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-download-profile-'));
  await using temporary = await mkdtempDisposable(join(tmpdir(), 'terra-download-settings-'));
  mocks.userData = profile.path;
  mocks.downloads = 'system-downloads';

  const preferences = new DownloadPreferences();
  expect(preferences.get().directory).toBe('system-downloads');
  const custom = await preferences.set(temporary.path);
  mocks.downloads = 'new-system-default';
  expect(new DownloadPreferences().get().directory).toBe(custom.directory);
  await expect(preferences.set('relative')).rejects.toMatchObject({
    code: 'InvalidDownloadDirectory',
  });
  expect(preferences.get()).toEqual(custom);
});

it('prevents an older path validation from overwriting the latest setting', async () => {
  await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-download-profile-'));
  await using temporary = await mkdtempDisposable(join(tmpdir(), 'terra-download-race-'));
  const firstDir = join(temporary.path, 'first');
  const secondDir = join(temporary.path, 'second');
  await mkdir(firstDir);
  await mkdir(secondDir);
  mocks.userData = profile.path;

  const first = deferred<string>();
  const second = deferred<string>();
  const preferences = new DownloadPreferences();
  mocks.realpathOverride = (path) => (path === firstDir ? first.promise : second.promise);

  const older = preferences.set(firstDir);
  const newer = preferences.set(secondDir);
  second.resolve(secondDir);
  await newer;
  first.resolve(firstDir);
  await older;
  expect(preferences.get().directory).toBe(secondDir);
});
