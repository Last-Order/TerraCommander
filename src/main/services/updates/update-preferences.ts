import { app } from 'electron';
import log from 'electron-log/main';
import Store from 'electron-store';
import { z } from 'zod';
import { AccountError } from '@main/accounts/core/errors';
import { isPrereleaseVersion, parseSemver, type UpdatePreferencesSettings } from '@shared/updates';

export const updateBooleanSettingSchema = z.boolean();
const dismissedVersionSchema = z.string().min(1).max(64);

const pendingStartupUpdateSchema = z.object({
  version: z
    .string()
    .min(1)
    .max(64)
    .refine((value) => parseSemver(value) !== null),
  tag: z.string().min(1).max(72),
  installerPath: z
    .string()
    .min(1)
    .max(32_768)
    .refine((value) => !value.includes('\0')),
  sha512: z.string().min(1).max(256),
  isAdminRightsRequired: z.boolean().optional(),
});

export interface PendingStartupUpdate {
  version: string;
  tag: string;
  installerPath: string;
  sha512: string;
  isAdminRightsRequired?: boolean;
}

interface StoredUpdatePreferences {
  autoDownload?: unknown;
  includePrereleases?: unknown;
  dismissedVersion?: unknown;
  pendingStartupUpdate?: unknown;
}

/** Persists update delivery preferences and notifies subscribers on changes. */
export class UpdatePreferences {
  private readonly store: Store<StoredUpdatePreferences>;
  private autoDownload = true;
  private includePrereleases: boolean;
  private dismissedVersion: string | undefined;
  private pendingStartupUpdate: PendingStartupUpdate | undefined;
  private readonly listeners = new Set<(settings: UpdatePreferencesSettings) => void>();

  constructor(currentVersion: string = app.getVersion()) {
    this.includePrereleases = isPrereleaseVersion(currentVersion);
    this.store = new Store<StoredUpdatePreferences>({
      cwd: app.getPath('userData'),
      name: 'updates',
      clearInvalidConfig: true,
    });

    try {
      const savedAuto = updateBooleanSettingSchema.safeParse(this.store.get('autoDownload'));
      if (savedAuto.success) this.autoDownload = savedAuto.data;

      const savedPrerelease = updateBooleanSettingSchema.safeParse(
        this.store.get('includePrereleases'),
      );
      if (savedPrerelease.success) this.includePrereleases = savedPrerelease.data;

      const savedDismissed = dismissedVersionSchema.safeParse(this.store.get('dismissedVersion'));
      if (savedDismissed.success) this.dismissedVersion = savedDismissed.data;

      const savedPending = pendingStartupUpdateSchema.safeParse(
        this.store.get('pendingStartupUpdate'),
      );
      if (savedPending.success) {
        this.pendingStartupUpdate = {
          version: savedPending.data.version,
          tag: savedPending.data.tag,
          installerPath: savedPending.data.installerPath,
          sha512: savedPending.data.sha512,
          ...(savedPending.data.isAdminRightsRequired !== undefined
            ? { isAdminRightsRequired: savedPending.data.isAdminRightsRequired }
            : {}),
        };
      }
    } catch {
      log.warn('Could not read saved update preferences');
    }
  }

  get(): UpdatePreferencesSettings {
    return {
      autoDownload: this.autoDownload,
      includePrereleases: this.includePrereleases,
      ...(this.dismissedVersion ? { dismissedVersion: this.dismissedVersion } : {}),
    };
  }

  getPendingStartupUpdate(): PendingStartupUpdate | undefined {
    return this.pendingStartupUpdate;
  }

  setPendingStartupUpdate(pending: PendingStartupUpdate | undefined): void {
    if (pending === undefined) {
      try {
        this.store.delete('pendingStartupUpdate');
      } catch {
        log.warn('Could not clear pending startup update');
      }
      this.pendingStartupUpdate = undefined;
      return;
    }

    const parsed = pendingStartupUpdateSchema.safeParse(pending);
    if (!parsed.success) throw new TypeError('Invalid pendingStartupUpdate value.');
    const normalized: PendingStartupUpdate = {
      version: parsed.data.version,
      tag: parsed.data.tag,
      installerPath: parsed.data.installerPath,
      sha512: parsed.data.sha512,
      ...(parsed.data.isAdminRightsRequired !== undefined
        ? { isAdminRightsRequired: parsed.data.isAdminRightsRequired }
        : {}),
    };
    try {
      this.store.set('pendingStartupUpdate', normalized);
    } catch {
      log.warn('Could not save pending startup update');
      return;
    }
    this.pendingStartupUpdate = normalized;
  }

  setAutoDownload(value: boolean): UpdatePreferencesSettings {
    const parsed = updateBooleanSettingSchema.safeParse(value);
    if (!parsed.success) throw new TypeError('Invalid autoDownload preference.');
    try {
      this.store.set('autoDownload', parsed.data);
    } catch (error) {
      log.warn('Could not save autoDownload update preference');
      throw new AccountError('PersistenceFailed', error);
    }
    this.autoDownload = parsed.data;
    return this.notify();
  }

  setIncludePrereleases(value: boolean): UpdatePreferencesSettings {
    const parsed = updateBooleanSettingSchema.safeParse(value);
    if (!parsed.success) throw new TypeError('Invalid includePrereleases preference.');
    try {
      this.store.set('includePrereleases', parsed.data);
    } catch (error) {
      log.warn('Could not save includePrereleases update preference');
      throw new AccountError('PersistenceFailed', error);
    }
    this.includePrereleases = parsed.data;
    return this.notify();
  }

  setDismissedVersion(version: string | undefined): UpdatePreferencesSettings {
    if (version !== undefined) {
      const parsed = dismissedVersionSchema.safeParse(version);
      if (!parsed.success) throw new TypeError('Invalid dismissedVersion value.');
      try {
        this.store.set('dismissedVersion', parsed.data);
      } catch (error) {
        log.warn('Could not save dismissed update version');
        throw new AccountError('PersistenceFailed', error);
      }
      this.dismissedVersion = parsed.data;
    } else {
      try {
        this.store.delete('dismissedVersion');
      } catch (error) {
        log.warn('Could not clear dismissed update version');
        throw new AccountError('PersistenceFailed', error);
      }
      this.dismissedVersion = undefined;
    }
    return this.notify();
  }

  subscribe(listener: (settings: UpdatePreferencesSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): UpdatePreferencesSettings {
    const settings = this.get();
    for (const listener of this.listeners) listener(settings);
    return settings;
  }
}
