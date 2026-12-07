import type { BrowserResult } from './storage-browser';

export const GITHUB_REPOSITORY = 'Last-Order/TerraCommander';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPOSITORY}/releases`;
export const RECENT_RELEASE_DISPLAY_COUNT = 5;
export const RELEASE_HISTORY_CACHE_LIMIT = 8;

export const updateCapabilities = ['auto-install', 'manual-download', 'unsupported'] as const;
export type UpdateCapability = (typeof updateCapabilities)[number];

export const updatePhases = [
  'idle',
  'checking',
  'up-to-date',
  'available',
  'downloading',
  'ready',
  'restarting',
  'error',
] as const;
export type UpdatePhase = (typeof updatePhases)[number];

export type UpdateErrorCode = 'CheckFailed' | 'DownloadFailed' | 'InstallFailed';

export interface UpdateDownloadProgress {
  percent: number;
  transferredBytes: number;
  totalBytes: number;
  bytesPerSecond: number;
}

export interface UpdateVersionInfo {
  version: string;
  tag: string;
  publishedAt?: string;
  releaseUrl: string;
}

export interface UpdatePreferencesSettings {
  autoDownload: boolean;
  includePrereleases: boolean;
  dismissedVersion?: string;
}

export interface UpdateSnapshot {
  capability: UpdateCapability;
  currentVersion: string;
  phase: UpdatePhase;
  lastCheckedAt?: string;
  availableVersion?: UpdateVersionInfo;
  downloadedVersion?: UpdateVersionInfo;
  progress?: UpdateDownloadProgress;
  error?: UpdateErrorCode;
  errorInteractive?: boolean;
  dismissedVersion?: string;
}

export const releaseNoteSectionKinds = [
  'breaking',
  'added',
  'changed',
  'fixed',
  'removed',
  'other',
] as const;
export type ReleaseNoteSectionKind = (typeof releaseNoteSectionKinds)[number];

export interface ReleaseNoteSection {
  kind: ReleaseNoteSectionKind;
  heading: string;
  items: string[];
}

export interface ReleaseNoteEntry {
  version: string;
  tag: string;
  publishedAt?: string;
  prerelease: boolean;
  summary?: string;
  sections: ReleaseNoteSection[];
  releaseUrl: string;
}

export interface ReleaseHistory {
  schemaVersion: 1;
  releases: ReleaseNoteEntry[];
}

export type UpdateEvent =
  | { type: 'snapshot'; snapshot: UpdateSnapshot }
  | { type: 'release-history'; history: ReleaseHistory }
  | { type: 'open-about' };

export interface UpdatesApi {
  getSnapshot(): Promise<BrowserResult<UpdateSnapshot>>;
  getReleaseHistory(): Promise<BrowserResult<ReleaseHistory>>;
  checkForUpdates(): Promise<BrowserResult<UpdateSnapshot>>;
  downloadUpdate(): Promise<BrowserResult<UpdateSnapshot>>;
  restartAndInstall(): Promise<BrowserResult<void>>;
  dismissUpdateNotice(version: string): Promise<BrowserResult<UpdateSnapshot>>;
  openReleasePage(tag?: string): Promise<BrowserResult<void>>;
  onEvent(listener: (event: UpdateEvent) => void): () => void;
}

const SEMVER_PATTERN =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export function parseSemver(version: string): ParsedSemver | null {
  const match = SEMVER_PATTERN.exec(version.trim());
  if (!match) return null;
  const [, major, minor, patch, prerelease = ''] = match;
  return {
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease ? prerelease.split('.') : [],
  };
}

export function isPrereleaseVersion(version: string): boolean {
  const parsed = parseSemver(version);
  return parsed ? parsed.prerelease.length > 0 : false;
}

export function compareSemver(left: string, right: string): number {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return left.localeCompare(right);
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;

  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const idA = a.prerelease[index];
    const idB = b.prerelease[index];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    const numA = /^\d+$/.test(idA) ? Number(idA) : null;
    const numB = /^\d+$/.test(idB) ? Number(idB) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA - numB;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (idA !== idB) {
      return idA < idB ? -1 : 1;
    }
  }
  return 0;
}

export function compareSemverDesc(left: string, right: string): number {
  return compareSemver(right, left);
}

export function formatReleaseTag(version: string): string {
  return version.startsWith('v') ? version : `v${version}`;
}

export function buildReleaseTagUrl(tag: string): string {
  return `${GITHUB_RELEASES_URL}/tag/${encodeURIComponent(tag)}`;
}

export function hasPendingUpdate(snapshot: UpdateSnapshot): boolean {
  return (
    snapshot.phase === 'ready' ||
    (snapshot.phase === 'available' && snapshot.capability === 'manual-download')
  );
}
