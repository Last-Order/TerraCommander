import { execFileSync, spawn, type SpawnOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, unlinkSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { app } from 'electron';
import log from 'electron-log/main';
import type { AppUpdater } from 'electron-updater';
import { compareSemver, type UpdateCapability } from '@shared/updates';
import { detectUpdateCapability } from './update-capabilities';
import type { PendingStartupUpdate, UpdatePreferences } from './update-preferences';

const MAC_STARTUP_INSTALL_TIMEOUT_MS = 15_000;

export function computeFileSha512(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('base64')));
  });
}

export type SpawnDetached = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => Promise<void>;

function defaultSpawnDetached(
  command: string,
  args: readonly string[],
  options: SpawnOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      ...options,
      detached: true,
      stdio: 'ignore',
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

async function loadDefaultAutoUpdater(): Promise<AppUpdater> {
  const mod = (await import('electron-updater')) as typeof import('electron-updater') & {
    default?: { autoUpdater?: AppUpdater };
  };
  const updater = mod.default?.autoUpdater ?? mod.autoUpdater;
  if (!updater) throw new Error('Could not initialize electron-updater.');
  return updater;
}

async function applyWindowsStartupUpdate(
  pending: PendingStartupUpdate,
  resourcesPath: string,
  spawnDetached: SpawnDetached,
): Promise<boolean> {
  const args = ['--updated', '/S', '--force-run'];
  const elevatePath = join(resourcesPath, 'elevate.exe');

  if (pending.isAdminRightsRequired) {
    await spawnDetached(elevatePath, [pending.installerPath, ...args], {});
    return true;
  }

  try {
    await spawnDetached(pending.installerPath, args, {});
    return true;
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if ((code === 'EACCES' || code === 'UNKNOWN') && existsSync(elevatePath)) {
      await spawnDetached(elevatePath, [pending.installerPath, ...args], {});
      return true;
    }
    throw error;
  }
}

async function applyLinuxAppImageStartupUpdate(
  pending: PendingStartupUpdate,
  env: NodeJS.ProcessEnv,
  spawnDetached: SpawnDetached,
): Promise<boolean> {
  const appImageFile = env.APPIMAGE;
  if (!appImageFile || !isAbsolute(appImageFile) || appImageFile.includes('\0')) {
    log.warn('Skipping startup AppImage update because APPIMAGE path is unavailable');
    return false;
  }

  await chmod(pending.installerPath, 0o755);
  const existingBaseName = basename(appImageFile);
  const installerBaseName = basename(pending.installerPath);
  const destination =
    installerBaseName === existingBaseName || !/\d+\.\d+\.\d+/.test(existingBaseName)
      ? appImageFile
      : join(dirname(appImageFile), installerBaseName);

  unlinkSync(appImageFile);
  execFileSync('mv', ['-f', pending.installerPath, destination]);

  await spawnDetached(destination, [], {
    env: {
      ...env,
      APPIMAGE_SILENT_INSTALL: 'true',
    },
  });
  return true;
}

async function applyMacStartupUpdate(
  preferences: UpdatePreferences,
  loadUpdater: () => Promise<AppUpdater>,
): Promise<boolean> {
  const updater = await loadUpdater();
  updater.logger = log;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = false;
  updater.allowDowngrade = false;
  updater.allowPrerelease = preferences.get().includePrereleases;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (applied: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      updater.removeListener('update-downloaded', onDownloaded);
      updater.removeListener('update-not-available', onSkip);
      updater.removeListener('error', onSkip);
      resolve(applied);
    };

    const onDownloaded = () => {
      try {
        updater.quitAndInstall(true, true);
        finish(true);
      } catch {
        finish(false);
      }
    };
    const onSkip = () => finish(false);

    const timer = setTimeout(() => finish(false), MAC_STARTUP_INSTALL_TIMEOUT_MS);
    timer.unref?.();

    updater.once('update-downloaded', onDownloaded);
    updater.once('update-not-available', onSkip);
    updater.once('error', onSkip);

    void updater.checkForUpdates().catch(onSkip);
  });
}

export interface StartupUpdateOptions {
  preferences: UpdatePreferences;
  currentVersion?: string;
  capability?: UpdateCapability;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  resourcesPath?: string;
  spawnDetached?: SpawnDetached;
  loadUpdater?: () => Promise<AppUpdater>;
}

/**
 * Checks for a previously staged update and silently installs & relaunches it before opening the UI.
 * Returns true if the installer was launched and the current process should exit immediately.
 */
export async function applyPendingStartupUpdate(options: StartupUpdateOptions): Promise<boolean> {
  const pending = options.preferences.getPendingStartupUpdate();
  if (!pending) return false;

  const currentVersion = options.currentVersion ?? app.getVersion();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const capability =
    options.capability ??
    detectUpdateCapability({
      isPackaged: app.isPackaged,
      platform,
      env,
      macSigned: typeof __MAC_UPDATE_SIGNED__ === 'boolean' ? __MAC_UPDATE_SIGNED__ : false,
    });

  // Always clear before applying so a failed or canceled installer can never cause a startup loop.
  options.preferences.setPendingStartupUpdate(undefined);

  if (capability !== 'auto-install') return false;
  if (compareSemver(pending.version, currentVersion) <= 0) return false;

  if (!existsSync(pending.installerPath)) {
    log.warn('Pending startup update installer file is missing; continuing normal startup', {
      version: pending.version,
    });
    return false;
  }

  try {
    const actualSha512 = await computeFileSha512(pending.installerPath);
    if (actualSha512 !== pending.sha512) {
      log.warn('Pending startup update checksum mismatch; skipping installation', {
        version: pending.version,
      });
      return false;
    }
  } catch (error) {
    log.warn('Could not verify pending startup update checksum; continuing normal startup', {
      reason: error instanceof Error ? error.message : String(error),
    });
    return false;
  }

  const spawnDetached = options.spawnDetached ?? defaultSpawnDetached;

  try {
    log.info('Applying staged update on startup', { version: pending.version });
    if (platform === 'win32') {
      return await applyWindowsStartupUpdate(
        pending,
        options.resourcesPath ?? process.resourcesPath,
        spawnDetached,
      );
    }
    if (platform === 'linux') {
      return await applyLinuxAppImageStartupUpdate(pending, env, spawnDetached);
    }
    if (platform === 'darwin') {
      return await applyMacStartupUpdate(
        options.preferences,
        options.loadUpdater ?? loadDefaultAutoUpdater,
      );
    }
    return false;
  } catch (error) {
    log.warn('Could not apply pending update on startup; continuing normal startup', {
      version: pending.version,
      reason: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
