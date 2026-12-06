import { constants } from 'node:fs';
import { access, lstat, realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { app } from 'electron';
import Store from 'electron-store';
import { StorageError } from '@main/storage/core/errors';
import type { DownloadErrorCode, DownloadSettings } from '@shared/downloads';

export class DownloadPreferenceError extends Error {
  constructor(readonly code: DownloadErrorCode | 'PersistenceFailed') {
    super(code);
  }
}

async function validateDownloadDirectory(input: string): Promise<string> {
  if (!input || input.includes('\0') || !isAbsolute(input)) {
    throw new DownloadPreferenceError('InvalidDownloadDirectory');
  }
  try {
    const path = await realpath(input);
    if (!(await lstat(path)).isDirectory()) {
      throw new DownloadPreferenceError('InvalidDownloadDirectory');
    }
    await access(path, constants.W_OK);
    return path;
  } catch (error) {
    if (error instanceof DownloadPreferenceError) throw error;
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EINVAL') {
      throw new DownloadPreferenceError('InvalidDownloadDirectory');
    }
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
      throw new StorageError('PermissionDenied', { cause: error });
    }
    throw new StorageError('OutcomeUnknown', { cause: error });
  }
}

export class DownloadPreferences {
  private readonly store: Store<{ directory: string }>;
  private readonly systemDirectory: string;
  private revision = 0;

  constructor() {
    this.store = new Store<{ directory: string }>({
      cwd: app.getPath('userData'),
      name: 'downloads',
      clearInvalidConfig: false,
    });
    this.systemDirectory = app.getPath('downloads');
  }

  get(): DownloadSettings {
    const saved = this.store.get('directory') as unknown;
    if (saved !== undefined && saved !== null && typeof saved !== 'string') {
      throw new DownloadPreferenceError('PersistenceFailed');
    }
    return {
      directory: typeof saved === 'string' ? saved : this.systemDirectory,
    };
  }

  async set(directory: string): Promise<DownloadSettings> {
    const revision = ++this.revision;
    const value = await validateDownloadDirectory(directory);
    if (revision !== this.revision) return this.get();
    try {
      this.store.set('directory', value);
    } catch {
      throw new DownloadPreferenceError('PersistenceFailed');
    }
    return this.get();
  }
}
