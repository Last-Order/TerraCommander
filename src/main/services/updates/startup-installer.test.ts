import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  applyPendingStartupUpdate,
  computeFileSha512,
  type SpawnDetached,
} from './startup-installer';
import { UpdatePreferences } from './update-preferences';

const mockPaths = vi.hoisted(() => ({ userData: '' }));

vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.0.0',
    getPath: () => mockPaths.userData,
    isPackaged: true,
  },
}));

describe('applyPendingStartupUpdate', () => {
  it('returns false immediately when no pending startup update exists', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-startup-none-'));
    mockPaths.userData = temp.path;
    const preferences = new UpdatePreferences('1.0.0');
    const spawnDetached = vi.fn<SpawnDetached>();

    const applied = await applyPendingStartupUpdate({
      preferences,
      currentVersion: '1.0.0',
      capability: 'auto-install',
      platform: 'win32',
      spawnDetached,
    });

    expect(applied).toBe(false);
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it('clears stale pending updates when already running the same or newer version', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-startup-stale-'));
    mockPaths.userData = temp.path;
    const installerPath = join(temp.path, 'TerraCommander-1.1.0-win-x64-setup.exe');
    await writeFile(installerPath, 'installer-bytes');
    const sha512 = await computeFileSha512(installerPath);

    const preferences = new UpdatePreferences('1.1.0');
    preferences.setPendingStartupUpdate({
      version: '1.1.0',
      tag: 'v1.1.0',
      installerPath,
      sha512,
    });
    const spawnDetached = vi.fn<SpawnDetached>();

    const applied = await applyPendingStartupUpdate({
      preferences,
      currentVersion: '1.1.0',
      capability: 'auto-install',
      platform: 'win32',
      spawnDetached,
    });

    expect(applied).toBe(false);
    expect(preferences.getPendingStartupUpdate()).toBeUndefined();
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it('skips installation and clears marker when checksum does not match', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-startup-badhash-'));
    mockPaths.userData = temp.path;
    const installerPath = join(temp.path, 'TerraCommander-1.1.0-win-x64-setup.exe');
    await writeFile(installerPath, 'tampered-bytes');

    const preferences = new UpdatePreferences('1.0.0');
    preferences.setPendingStartupUpdate({
      version: '1.1.0',
      tag: 'v1.1.0',
      installerPath,
      sha512: 'wrong-digest==',
    });
    const spawnDetached = vi.fn<SpawnDetached>();

    const applied = await applyPendingStartupUpdate({
      preferences,
      currentVersion: '1.0.0',
      capability: 'auto-install',
      platform: 'win32',
      spawnDetached,
    });

    expect(applied).toBe(false);
    expect(preferences.getPendingStartupUpdate()).toBeUndefined();
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it('verifies SHA-512, clears pending marker first, and launches Windows silent NSIS installer', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-startup-win-'));
    mockPaths.userData = temp.path;
    const installerPath = join(temp.path, 'TerraCommander-1.1.0-win-x64-setup.exe');
    await writeFile(installerPath, 'valid-nsis-installer-payload');
    const sha512 = await computeFileSha512(installerPath);

    const preferences = new UpdatePreferences('1.0.0');
    preferences.setPendingStartupUpdate({
      version: '1.1.0',
      tag: 'v1.1.0',
      installerPath,
      sha512,
    });

    let pendingDuringSpawn: unknown = 'not-checked';
    const spawnDetached = vi.fn<SpawnDetached>(async () => {
      pendingDuringSpawn = preferences.getPendingStartupUpdate();
    });

    const applied = await applyPendingStartupUpdate({
      preferences,
      currentVersion: '1.0.0',
      capability: 'auto-install',
      platform: 'win32',
      resourcesPath: temp.path,
      spawnDetached,
    });

    expect(applied).toBe(true);
    expect(pendingDuringSpawn).toBeUndefined();
    expect(preferences.getPendingStartupUpdate()).toBeUndefined();
    expect(spawnDetached).toHaveBeenCalledWith(
      installerPath,
      ['--updated', '/S', '--force-run'],
      {},
    );
  });
});
