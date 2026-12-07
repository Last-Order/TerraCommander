import { EventEmitter } from 'node:events';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppUpdater } from 'electron-updater';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GITHUB_RELEASES_URL, type ReleaseHistory, type UpdateEvent } from '@shared/updates';
import { ReleaseHistoryStore } from './release-history';
import { UpdatePreferences } from './update-preferences';
import { parseLatestReleaseFromAtom, UpdateService } from './update-service';

const mockPaths = vi.hoisted(() => ({ userData: '' }));

vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.0.0-beta.1',
    getPath: () => mockPaths.userData,
    isPackaged: true,
  },
  shell: { openExternal: vi.fn(async () => {}) },
}));

class FakeUpdater extends EventEmitter {
  logger: unknown;
  allowDowngrade = false;
  allowPrerelease = false;
  autoDownload = true;
  autoInstallOnAppQuit = true;
  checkForUpdates = vi.fn(async () => null);
  downloadUpdate = vi.fn(async () => []);
  quitAndInstall = vi.fn();
}

const sampleBundled: ReleaseHistory = {
  schemaVersion: 1,
  releases: [
    {
      version: '1.0.0-beta.1',
      tag: 'v1.0.0-beta.1',
      publishedAt: '2026-11-01',
      prerelease: true,
      sections: [{ kind: 'added', heading: 'Added', items: ['Initial beta'] }],
      releaseUrl: `${GITHUB_RELEASES_URL}/tag/v1.0.0-beta.1`,
    },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe('parseLatestReleaseFromAtom', () => {
  const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
    <feed>
      <entry>
        <link href="https://github.com/Last-Order/TerraCommander/releases/tag/v1.1.0-beta.1" />
        <updated>2026-12-08T01:00:00Z</updated>
      </entry>
      <entry>
        <link href="https://github.com/Last-Order/TerraCommander/releases/tag/v1.0.0" />
        <updated>2026-12-01T01:00:00Z</updated>
      </entry>
    </feed>`;

  it('respects the includePrereleases filter', () => {
    expect(parseLatestReleaseFromAtom(atomXml, true)).toEqual({
      version: '1.1.0-beta.1',
      tag: 'v1.1.0-beta.1',
      publishedAt: '2026-12-08',
    });
    expect(parseLatestReleaseFromAtom(atomXml, false)).toEqual({
      version: '1.0.0',
      tag: 'v1.0.0',
      publishedAt: '2026-12-01',
    });
  });
});

describe('UpdateService', () => {
  it('stages silent background updates and coordinates quitAndInstall with prepareForQuit', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-updater-auto-'));
    mockPaths.userData = temp.path;
    const preferences = new UpdatePreferences('1.0.0-beta.1');
    const updater = new FakeUpdater();
    const prepareForQuit = vi.fn(async () => {});
    const events: UpdateEvent[] = [];

    const remoteHistory: ReleaseHistory = {
      schemaVersion: 1,
      releases: [
        {
          version: '1.0.0-beta.2',
          tag: 'v1.0.0-beta.2',
          publishedAt: '2026-12-08',
          prerelease: true,
          sections: [{ kind: 'added', heading: 'Added', items: ['Auto updates'] }],
          releaseUrl: `${GITHUB_RELEASES_URL}/tag/v1.0.0-beta.2`,
        },
      ],
    };

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response(JSON.stringify(remoteHistory), { status: 200 }));

    const historyStore = new ReleaseHistoryStore({
      bundled: sampleBundled,
      cachePath: join(temp.path, 'update-cache', 'release-history.json'),
      fetchImpl,
    });

    const service = new UpdateService({
      preferences,
      prepareForQuit,
      capability: 'auto-install',
      currentVersion: '1.0.0-beta.1',
      historyStore,
      loadUpdater: async () => updater as unknown as AppUpdater,
    });

    service.subscribe((event) => events.push(event));

    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('checking-for-update');
      updater.emit('update-available', {
        version: '1.0.0-beta.2',
        releaseDate: '2026-12-08T00:00:00.000Z',
      });
      updater.emit('download-progress', {
        percent: 55.4,
        transferred: 5_540_000,
        total: 10_000_000,
        bytesPerSecond: 1_000_000,
      });
      updater.emit('update-downloaded', {
        version: '1.0.0-beta.2',
        releaseDate: '2026-12-08T00:00:00.000Z',
        downloadedFile: 'D:\\cache\\pending\\TerraCommander-1.0.0-beta.2-win-x64-setup.exe',
        files: [
          {
            url: 'TerraCommander-1.0.0-beta.2-win-x64-setup.exe',
            sha512: 'fake-sha512-digest==',
          },
        ],
      });
      return null;
    });

    const snapshot = await service.checkForUpdates();
    expect(updater.autoDownload).toBe(true);
    expect(updater.allowPrerelease).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(false);
    expect(preferences.getPendingStartupUpdate()).toEqual({
      version: '1.0.0-beta.2',
      tag: 'v1.0.0-beta.2',
      installerPath: 'D:\\cache\\pending\\TerraCommander-1.0.0-beta.2-win-x64-setup.exe',
      sha512: 'fake-sha512-digest==',
    });
    expect(snapshot).toMatchObject({
      capability: 'auto-install',
      phase: 'ready',
      downloadedVersion: {
        version: '1.0.0-beta.2',
        tag: 'v1.0.0-beta.2',
        publishedAt: '2026-12-08',
      },
    });

    await vi.waitFor(() => {
      expect(service.getReleaseHistory().releases[0]?.version).toBe('1.0.0-beta.2');
    });

    service.dismissUpdateNotice('1.0.0-beta.2');
    expect(service.getSnapshot().dismissedVersion).toBe('1.0.0-beta.2');

    await service.restartAndInstall();
    expect(preferences.getPendingStartupUpdate()).toBeUndefined();
    expect(prepareForQuit).toHaveBeenCalledTimes(1);
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
    expect(events.some((event) => event.type === 'release-history')).toBe(true);

    await service.dispose();
  });

  it('treats missing stable GitHub release errors as up-to-date', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-updater-none-'));
    mockPaths.userData = temp.path;
    const preferences = new UpdatePreferences('1.0.0-beta.1');
    preferences.setIncludePrereleases(false);
    const updater = new FakeUpdater();
    updater.checkForUpdates.mockRejectedValueOnce(
      new Error('Unable to find latest version on GitHub (ERR_UPDATER_LATEST_VERSION_NOT_FOUND)'),
    );

    const service = new UpdateService({
      preferences,
      prepareForQuit: async () => {},
      capability: 'auto-install',
      currentVersion: '1.0.0-beta.1',
      historyStore: new ReleaseHistoryStore({
        bundled: sampleBundled,
        cachePath: join(temp.path, 'cache.json'),
      }),
      loadUpdater: async () => updater as unknown as AppUpdater,
    });

    const snapshot = await service.checkForUpdates();
    expect(snapshot.phase).toBe('up-to-date');
    expect(snapshot.error).toBeUndefined();
    await service.dispose();
  });

  it('checks GitHub Releases directly in manual-download mode without invoking electron-updater', async () => {
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-updater-manual-'));
    mockPaths.userData = temp.path;
    const preferences = new UpdatePreferences('1.0.0');
    const loadUpdater = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      let url: string;
      if (typeof input === 'string') url = input;
      else if (input instanceof URL) url = input.href;
      else url = input.url;
      if (url === `${GITHUB_RELEASES_URL}/latest`) {
        return new Response(null, {
          status: 302,
          headers: { location: `${GITHUB_RELEASES_URL}/tag/v1.1.0` },
        });
      }
      return new Response(null, { status: 404 });
    });

    const openExternal = vi.fn(async () => {});
    const service = new UpdateService({
      preferences,
      prepareForQuit: async () => {},
      capability: 'manual-download',
      currentVersion: '1.0.0',
      historyStore: new ReleaseHistoryStore({
        bundled: sampleBundled,
        cachePath: join(temp.path, 'cache.json'),
        fetchImpl,
      }),
      loadUpdater,
      fetchImpl,
      openExternal,
    });

    const snapshot = await service.checkForUpdates();
    expect(loadUpdater).not.toHaveBeenCalled();
    expect(snapshot).toMatchObject({
      capability: 'manual-download',
      phase: 'available',
      availableVersion: {
        version: '1.1.0',
        tag: 'v1.1.0',
        releaseUrl: `${GITHUB_RELEASES_URL}/tag/v1.1.0`,
      },
    });

    await service.openReleasePage('v1.1.0');
    expect(openExternal).toHaveBeenCalledWith(`${GITHUB_RELEASES_URL}/tag/v1.1.0`);
    await expect(service.openReleasePage('https://evil.example')).rejects.toThrow(
      'Invalid release tag',
    );
    await service.dispose();
  });

  it('schedules delayed startup and periodic background checks and cleans up timers on dispose', async () => {
    vi.useFakeTimers();
    await using temp = await mkdtempDisposable(join(tmpdir(), 'terra-updater-timers-'));
    mockPaths.userData = temp.path;
    const preferences = new UpdatePreferences('1.0.0');
    const updater = new FakeUpdater();
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-not-available', { version: '1.0.0' });
      return null;
    });

    const service = new UpdateService({
      preferences,
      prepareForQuit: async () => {},
      capability: 'auto-install',
      currentVersion: '1.0.0',
      historyStore: new ReleaseHistoryStore({
        bundled: sampleBundled,
        cachePath: join(temp.path, 'cache.json'),
      }),
      loadUpdater: async () => updater as unknown as AppUpdater,
      startupDelayMs: 30_000,
      checkIntervalMs: 3_600_000,
    });

    service.startBackgroundChecks();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(30_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);

    await service.dispose();
    await vi.advanceTimersByTimeAsync(7_200_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });
});
