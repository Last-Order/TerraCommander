import { basename } from 'node:path';
import { app, shell } from 'electron';
import log from 'electron-log/main';
import type { AppUpdater, ProgressInfo, UpdateDownloadedEvent, UpdateInfo } from 'electron-updater';
import { AccountError } from '@main/accounts/core/errors';
import {
  buildReleaseTagUrl,
  compareSemver,
  formatReleaseTag,
  GITHUB_RELEASES_URL,
  isPrereleaseVersion,
  parseSemver,
  type ReleaseHistory,
  type UpdateCapability,
  type UpdateErrorCode,
  type UpdateEvent,
  type UpdatePreferencesSettings,
  type UpdateSnapshot,
  type UpdateVersionInfo,
} from '@shared/updates';
import { ReleaseHistoryStore } from './release-history';
import { detectUpdateCapability } from './update-capabilities';
import type { UpdatePreferences } from './update-preferences';

const STARTUP_CHECK_DELAY_MS = 30_000;
const PERIODIC_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MANUAL_CHECK_TIMEOUT_MS = 10_000;
const RELEASE_TAG_PATTERN = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

interface ManualCheckResult {
  version: string;
  tag: string;
  publishedAt?: string;
}

function normalizeDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : undefined;
}

function normalizeReleaseNotes(notes: UpdateInfo['releaseNotes']): string | null {
  if (typeof notes === 'string') return notes;
  if (Array.isArray(notes)) {
    const joined = notes
      .map((item) => item.note)
      .filter((note): note is string => typeof note === 'string' && note.trim().length > 0)
      .join('\n\n');
    return joined || null;
  }
  return null;
}

function toVersionInfo(info: {
  version: string;
  releaseDate?: string | undefined;
}): UpdateVersionInfo {
  const tag = formatReleaseTag(info.version);
  const publishedAt = normalizeDate(info.releaseDate);
  return {
    version: info.version,
    tag,
    ...(publishedAt ? { publishedAt } : {}),
    releaseUrl: buildReleaseTagUrl(tag),
  };
}

function resolveDownloadedChecksum(
  info: UpdateDownloadedEvent,
): { sha512: string; isAdminRightsRequired?: boolean } | null {
  if (typeof info.downloadedFile !== 'string' || info.downloadedFile.length === 0) return null;
  const targetName = basename(info.downloadedFile);
  const files = Array.isArray(info.files) ? info.files : [];
  const matched =
    files.find((file) => basename(file.url) === targetName) ??
    (files.length === 1 ? files[0] : undefined);
  const sha512 = matched?.sha512 ?? info.sha512;
  if (typeof sha512 !== 'string' || sha512.length === 0) return null;
  return {
    sha512,
    ...(matched?.isAdminRightsRequired !== undefined
      ? { isAdminRightsRequired: matched.isAdminRightsRequired }
      : {}),
  };
}

function isNoPublishedReleaseError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes('ERR_UPDATER_LATEST_VERSION_NOT_FOUND') ||
    message.includes('Unable to find latest version on GitHub') ||
    message.includes('No published versions on GitHub')
  );
}

/** Parses GitHub releases.atom XML to find the highest matching published tag without hitting api.github.com. */
export function parseLatestReleaseFromAtom(
  atomXml: string,
  includePrereleases: boolean,
): ManualCheckResult | null {
  const entryMatches = atomXml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi);
  let best: ManualCheckResult | null = null;

  for (const match of entryMatches) {
    const block = match[0];
    const hrefMatch = /\/releases\/tag\/([^"'<\s]+)/i.exec(block);
    if (!hrefMatch?.[1]) continue;
    let decodedTag: string;
    try {
      decodedTag = decodeURIComponent(hrefMatch[1]);
    } catch {
      continue;
    }
    const version = decodedTag.replace(/^v/i, '');
    if (!parseSemver(version)) continue;
    if (!includePrereleases && isPrereleaseVersion(version)) continue;

    const updatedMatch = /<updated>([^<]+)<\/updated>/i.exec(block);
    const publishedAt = normalizeDate(updatedMatch?.[1]);
    const candidate: ManualCheckResult = {
      version,
      tag: formatReleaseTag(version),
      ...(publishedAt ? { publishedAt } : {}),
    };

    if (!best || compareSemver(candidate.version, best.version) > 0) {
      best = candidate;
    }
  }

  return best;
}

async function fetchLatestGitHubRelease(
  includePrereleases: boolean,
  fetchImpl: typeof fetch,
): Promise<ManualCheckResult | null> {
  if (!includePrereleases) {
    const response = await fetchImpl(`${GITHUB_RELEASES_URL}/latest`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(MANUAL_CHECK_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') ?? '';
      const tagMatch = /\/releases\/tag\/([^/?#]+)/i.exec(location);
      if (tagMatch?.[1]) {
        const tag = decodeURIComponent(tagMatch[1]);
        const version = tag.replace(/^v/i, '');
        if (parseSemver(version)) {
          return { version, tag: formatReleaseTag(version) };
        }
      }
    }
    if (!response.ok) {
      throw new Error(`Unexpected GitHub release redirect status: ${response.status}`);
    }
  }

  const atomResponse = await fetchImpl(`${GITHUB_RELEASES_URL}.atom`, {
    headers: { Accept: 'application/atom+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(MANUAL_CHECK_TIMEOUT_MS),
  });
  if (atomResponse.status === 404) return null;
  if (!atomResponse.ok) {
    throw new Error(`Unexpected GitHub releases atom status: ${atomResponse.status}`);
  }
  const xml = await atomResponse.text();
  return parseLatestReleaseFromAtom(xml, includePrereleases);
}

async function loadDefaultAutoUpdater(): Promise<AppUpdater> {
  const mod = (await import('electron-updater')) as typeof import('electron-updater') & {
    default?: { autoUpdater?: AppUpdater };
  };
  const updater = mod.default?.autoUpdater ?? mod.autoUpdater;
  if (!updater) {
    throw new Error('Could not initialize electron-updater.');
  }
  return updater;
}

export interface UpdateServiceOptions {
  preferences: UpdatePreferences;
  prepareForQuit: () => Promise<void>;
  capability?: UpdateCapability;
  currentVersion?: string;
  historyStore?: ReleaseHistoryStore;
  loadUpdater?: () => Promise<AppUpdater>;
  fetchImpl?: typeof fetch;
  openExternal?: (url: string) => Promise<void>;
  startupDelayMs?: number;
  checkIntervalMs?: number;
}

/** Coordinates background update checks, silent staging, restart handoff, and release history. */
export class UpdateService {
  private readonly preferences: UpdatePreferences;
  private readonly prepareForQuit: () => Promise<void>;
  private readonly capability: UpdateCapability;
  private readonly currentVersion: string;
  private readonly historyStore: ReleaseHistoryStore;
  private readonly loadUpdater: () => Promise<AppUpdater>;
  private readonly fetchImpl: typeof fetch;
  private readonly openExternal: (url: string) => Promise<void>;
  private readonly startupDelayMs: number;
  private readonly checkIntervalMs: number;
  private readonly listeners = new Set<(event: UpdateEvent) => void>();
  private readonly unsubscribePreferences: () => void;

  private updater: AppUpdater | null = null;
  private updaterInitPromise: Promise<AppUpdater> | null = null;
  private detachUpdaterListeners: (() => void) | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private periodicTimer: ReturnType<typeof setInterval> | null = null;
  private readonly fetchedHistoryTags = new Set<string>();
  private activeInteractive = false;
  private disposed = false;
  private snapshot: UpdateSnapshot;

  constructor(options: UpdateServiceOptions) {
    this.preferences = options.preferences;
    this.prepareForQuit = options.prepareForQuit;
    this.currentVersion = options.currentVersion ?? app.getVersion();
    this.capability =
      options.capability ??
      detectUpdateCapability({
        isPackaged: app.isPackaged,
        platform: process.platform,
        env: process.env,
        macSigned: typeof __MAC_UPDATE_SIGNED__ === 'boolean' ? __MAC_UPDATE_SIGNED__ : false,
      });
    this.historyStore = options.historyStore ?? new ReleaseHistoryStore();
    this.loadUpdater = options.loadUpdater ?? loadDefaultAutoUpdater;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.openExternal = options.openExternal ?? ((url) => shell.openExternal(url));
    this.startupDelayMs = options.startupDelayMs ?? STARTUP_CHECK_DELAY_MS;
    this.checkIntervalMs = options.checkIntervalMs ?? PERIODIC_CHECK_INTERVAL_MS;

    const initialPreferences = this.preferences.get();
    this.snapshot = {
      capability: this.capability,
      currentVersion: this.currentVersion,
      phase: 'idle',
      ...(initialPreferences.dismissedVersion
        ? { dismissedVersion: initialPreferences.dismissedVersion }
        : {}),
    };

    this.unsubscribePreferences = this.preferences.subscribe((settings) => {
      this.applyPreferences(settings);
    });
  }

  getSnapshot(): UpdateSnapshot {
    return this.snapshot;
  }

  getReleaseHistory(): ReleaseHistory {
    return this.historyStore.getHistory();
  }

  subscribe(listener: (event: UpdateEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  startBackgroundChecks(): void {
    if (this.disposed || this.capability === 'unsupported') return;
    if (this.startupTimer || this.periodicTimer) return;

    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      void this.runCheck(false);
    }, this.startupDelayMs);
    this.startupTimer.unref?.();

    this.periodicTimer = setInterval(() => {
      void this.runCheck(false);
    }, this.checkIntervalMs);
    this.periodicTimer.unref?.();
  }

  async checkForUpdates(): Promise<UpdateSnapshot> {
    return this.runCheck(true);
  }

  async downloadUpdate(): Promise<UpdateSnapshot> {
    if (this.disposed || this.capability !== 'auto-install') return this.snapshot;
    if (
      this.snapshot.phase === 'downloading' ||
      this.snapshot.phase === 'ready' ||
      this.snapshot.phase === 'restarting'
    ) {
      return this.snapshot;
    }
    if (!this.snapshot.availableVersion) {
      return this.runCheck(true);
    }

    this.activeInteractive = true;
    this.updateSnapshot({
      ...this.snapshot,
      phase: 'downloading',
      progress: { percent: 0, transferredBytes: 0, totalBytes: 0, bytesPerSecond: 0 },
      error: undefined,
      errorInteractive: undefined,
    });

    try {
      const updater = await this.ensureUpdater();
      await updater.downloadUpdate();
    } catch (error) {
      this.handleFailure(error, 'DownloadFailed');
    }
    return this.snapshot;
  }

  async restartAndInstall(): Promise<void> {
    if (this.disposed || this.capability !== 'auto-install' || this.snapshot.phase !== 'ready') {
      return;
    }
    const updater = this.updater;
    if (!updater) return;

    this.updateSnapshot({
      ...this.snapshot,
      phase: 'restarting',
      error: undefined,
      errorInteractive: undefined,
    });

    try {
      this.preferences.setPendingStartupUpdate(undefined);
      await this.prepareForQuit();
      updater.quitAndInstall(true, true);
    } catch (error) {
      log.error('Could not restart to apply the downloaded update', error);
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'ready',
        error: 'InstallFailed',
        errorInteractive: true,
      });
    }
  }

  dismissUpdateNotice(version: string): UpdateSnapshot {
    const saved = this.preferences.setDismissedVersion(version);
    this.updateSnapshot({
      ...this.snapshot,
      ...(saved.dismissedVersion ? { dismissedVersion: saved.dismissedVersion } : {}),
    });
    return this.snapshot;
  }

  async openReleasePage(tag?: string): Promise<void> {
    let url = GITHUB_RELEASES_URL;
    if (tag !== undefined) {
      if (!RELEASE_TAG_PATTERN.test(tag)) {
        throw new Error('Invalid release tag');
      }
      url = buildReleaseTagUrl(tag);
    }
    try {
      await this.openExternal(url);
    } catch (error) {
      throw new AccountError('BrowserUnavailable', error);
    }
  }

  notifyOpenAbout(): void {
    this.emit({ type: 'open-about' });
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
    this.unsubscribePreferences();
    this.detachUpdaterListeners?.();
    this.detachUpdaterListeners = null;
    this.listeners.clear();
  }

  private async runCheck(interactive: boolean): Promise<UpdateSnapshot> {
    if (this.disposed || this.capability === 'unsupported') return this.snapshot;
    if (
      this.snapshot.phase === 'checking' ||
      this.snapshot.phase === 'downloading' ||
      this.snapshot.phase === 'ready' ||
      this.snapshot.phase === 'restarting'
    ) {
      return this.snapshot;
    }

    this.activeInteractive = interactive;
    this.updateSnapshot({
      ...this.snapshot,
      phase: 'checking',
      progress: undefined,
      error: undefined,
      errorInteractive: undefined,
    });

    if (this.capability === 'manual-download') {
      await this.runManualCheck();
      return this.snapshot;
    }

    try {
      const updater = await this.ensureUpdater();
      this.syncUpdaterSettings(updater, this.preferences.get());
      await updater.checkForUpdates();
    } catch (error) {
      this.handleFailure(error, 'CheckFailed');
    }
    return this.snapshot;
  }

  private async runManualCheck(): Promise<void> {
    try {
      const latest = await fetchLatestGitHubRelease(
        this.preferences.get().includePrereleases,
        this.fetchImpl,
      );
      if (this.disposed) return;
      const checkedAt = new Date().toISOString();
      if (!latest || compareSemver(latest.version, this.currentVersion) <= 0) {
        this.updateSnapshot({
          ...this.snapshot,
          phase: 'up-to-date',
          lastCheckedAt: checkedAt,
          availableVersion: undefined,
          error: undefined,
          errorInteractive: undefined,
        });
        return;
      }

      const info = toVersionInfo({ version: latest.version, releaseDate: latest.publishedAt });
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'available',
        lastCheckedAt: checkedAt,
        availableVersion: info,
        error: undefined,
        errorInteractive: undefined,
      });
      void this.refreshReleaseHistory(info.tag, {
        version: info.version,
        ...(info.publishedAt ? { publishedAt: info.publishedAt } : {}),
      });
    } catch (error) {
      this.handleFailure(error, 'CheckFailed');
    }
  }

  private async ensureUpdater(): Promise<AppUpdater> {
    if (this.updater) return this.updater;
    if (!this.updaterInitPromise) {
      this.updaterInitPromise = this.loadUpdater().then((updater) => {
        if (this.disposed) return updater;
        updater.logger = log;
        updater.allowDowngrade = false;
        updater.autoInstallOnAppQuit = false;
        this.syncUpdaterSettings(updater, this.preferences.get());
        this.attachUpdaterListeners(updater);
        this.updater = updater;
        return updater;
      });
    }
    return this.updaterInitPromise;
  }

  private syncUpdaterSettings(updater: AppUpdater, settings: UpdatePreferencesSettings): void {
    updater.autoDownload = this.capability === 'auto-install' && settings.autoDownload;
    updater.allowPrerelease = settings.includePrereleases;
  }

  private applyPreferences(settings: UpdatePreferencesSettings): void {
    if (this.disposed) return;
    if (this.updater) {
      this.syncUpdaterSettings(this.updater, settings);
    }
    this.updateSnapshot({
      ...this.snapshot,
      ...(settings.dismissedVersion
        ? { dismissedVersion: settings.dismissedVersion }
        : { dismissedVersion: undefined }),
    });
  }

  private attachUpdaterListeners(updater: AppUpdater): void {
    const onChecking = () => {
      if (this.disposed) return;
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'checking',
        error: undefined,
        errorInteractive: undefined,
      });
    };

    const onAvailable = (info: UpdateInfo) => {
      if (this.disposed) return;
      const versionInfo = toVersionInfo(info);
      const checkedAt = new Date().toISOString();
      const willAutoDownload =
        this.capability === 'auto-install' && this.preferences.get().autoDownload;

      this.updateSnapshot({
        ...this.snapshot,
        phase: willAutoDownload ? 'downloading' : 'available',
        lastCheckedAt: checkedAt,
        availableVersion: versionInfo,
        progress: willAutoDownload
          ? { percent: 0, transferredBytes: 0, totalBytes: 0, bytesPerSecond: 0 }
          : undefined,
        error: undefined,
        errorInteractive: undefined,
      });

      const releaseNotes = normalizeReleaseNotes(info.releaseNotes);
      void this.refreshReleaseHistory(versionInfo.tag, {
        version: versionInfo.version,
        ...(versionInfo.publishedAt ? { publishedAt: versionInfo.publishedAt } : {}),
        ...(releaseNotes ? { releaseNotes } : {}),
      });
    };

    const onNotAvailable = () => {
      if (this.disposed) return;
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'up-to-date',
        lastCheckedAt: new Date().toISOString(),
        availableVersion: undefined,
        progress: undefined,
        error: undefined,
        errorInteractive: undefined,
      });
    };

    const onProgress = (progress: ProgressInfo) => {
      if (
        this.disposed ||
        this.snapshot.phase === 'ready' ||
        this.snapshot.phase === 'restarting'
      ) {
        return;
      }
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'downloading',
        progress: {
          percent: Math.max(0, Math.min(100, progress.percent)),
          transferredBytes: progress.transferred,
          totalBytes: progress.total,
          bytesPerSecond: progress.bytesPerSecond,
        },
      });
    };

    const onDownloaded = (info: UpdateDownloadedEvent) => {
      if (this.disposed) return;
      const versionInfo = toVersionInfo(info);
      if (
        this.capability === 'auto-install' &&
        compareSemver(versionInfo.version, this.currentVersion) > 0
      ) {
        const checksum = resolveDownloadedChecksum(info);
        if (checksum) {
          this.preferences.setPendingStartupUpdate({
            version: versionInfo.version,
            tag: versionInfo.tag,
            installerPath: info.downloadedFile,
            sha512: checksum.sha512,
            ...(checksum.isAdminRightsRequired !== undefined
              ? { isAdminRightsRequired: checksum.isAdminRightsRequired }
              : {}),
          });
        }
      }
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'ready',
        lastCheckedAt: this.snapshot.lastCheckedAt ?? new Date().toISOString(),
        availableVersion: versionInfo,
        downloadedVersion: versionInfo,
        progress: undefined,
        error: undefined,
        errorInteractive: undefined,
      });

      const releaseNotes = normalizeReleaseNotes(info.releaseNotes);
      void this.refreshReleaseHistory(versionInfo.tag, {
        version: versionInfo.version,
        ...(versionInfo.publishedAt ? { publishedAt: versionInfo.publishedAt } : {}),
        ...(releaseNotes ? { releaseNotes } : {}),
      });
    };

    const onError = (error: Error) => {
      if (this.disposed) return;
      let fallbackCode: UpdateErrorCode = 'CheckFailed';
      if (this.snapshot.phase === 'downloading') fallbackCode = 'DownloadFailed';
      else if (this.snapshot.phase === 'restarting') fallbackCode = 'InstallFailed';
      this.handleFailure(error, fallbackCode);
    };

    updater.on('checking-for-update', onChecking);
    updater.on('update-available', onAvailable);
    updater.on('update-not-available', onNotAvailable);
    updater.on('download-progress', onProgress);
    updater.on('update-downloaded', onDownloaded);
    updater.on('error', onError);

    this.detachUpdaterListeners = () => {
      updater.removeListener('checking-for-update', onChecking);
      updater.removeListener('update-available', onAvailable);
      updater.removeListener('update-not-available', onNotAvailable);
      updater.removeListener('download-progress', onProgress);
      updater.removeListener('update-downloaded', onDownloaded);
      updater.removeListener('error', onError);
    };
  }

  private handleFailure(error: unknown, code: UpdateErrorCode): void {
    if (this.disposed) return;
    if (code === 'CheckFailed' && isNoPublishedReleaseError(error)) {
      this.updateSnapshot({
        ...this.snapshot,
        phase: 'up-to-date',
        lastCheckedAt: new Date().toISOString(),
        availableVersion: undefined,
        progress: undefined,
        error: undefined,
        errorInteractive: undefined,
      });
      return;
    }

    log.warn('Application update operation failed', {
      code,
      reason: error instanceof Error ? error.message : String(error),
    });

    if (this.snapshot.phase === 'ready') return;

    this.updateSnapshot({
      ...this.snapshot,
      phase: 'error',
      progress: undefined,
      error: code,
      errorInteractive: this.activeInteractive,
    });
  }

  private async refreshReleaseHistory(
    tag: string,
    fallback: { version: string; publishedAt?: string; releaseNotes?: string },
  ): Promise<void> {
    if (this.fetchedHistoryTags.has(tag)) return;
    this.fetchedHistoryTags.add(tag);
    const history = await this.historyStore.fetchForTag(tag, fallback);
    if (!this.disposed) {
      this.emit({ type: 'release-history', history });
    }
  }

  private updateSnapshot(next: {
    capability: UpdateCapability;
    currentVersion: string;
    phase: UpdateSnapshot['phase'];
    lastCheckedAt?: string | undefined;
    availableVersion?: UpdateVersionInfo | undefined;
    downloadedVersion?: UpdateVersionInfo | undefined;
    progress?: UpdateSnapshot['progress'] | undefined;
    error?: UpdateErrorCode | undefined;
    errorInteractive?: boolean | undefined;
    dismissedVersion?: string | undefined;
  }): void {
    this.snapshot = {
      capability: next.capability,
      currentVersion: next.currentVersion,
      phase: next.phase,
      ...(next.lastCheckedAt !== undefined ? { lastCheckedAt: next.lastCheckedAt } : {}),
      ...(next.availableVersion !== undefined ? { availableVersion: next.availableVersion } : {}),
      ...(next.downloadedVersion !== undefined
        ? { downloadedVersion: next.downloadedVersion }
        : {}),
      ...(next.progress !== undefined ? { progress: next.progress } : {}),
      ...(next.error !== undefined ? { error: next.error } : {}),
      ...(next.errorInteractive !== undefined ? { errorInteractive: next.errorInteractive } : {}),
      ...(next.dismissedVersion !== undefined ? { dismissedVersion: next.dismissedVersion } : {}),
    };
    this.emit({ type: 'snapshot', snapshot: this.snapshot });
  }

  private emit(event: UpdateEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch (error) {
        log.warn('Update listener failed', {
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
}
