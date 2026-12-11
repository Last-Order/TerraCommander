import type { DecisionContextField } from './decisions';
import type { BrowserResult } from './storage-browser';

export const settingKeys = [
  'downloads.directory',
  'transfers.concurrencyLimit',
  'updates.autoDownload',
  'updates.includePrereleases',
  'decisions.contextFields',
  'decisions.confirmBeforeSelect',
  'decisions.selectionThreshold',
] as const;

export type SettingKey = (typeof settingKeys)[number];

export interface AppSettingsMap {
  'downloads.directory': string;
  'transfers.concurrencyLimit': number;
  'updates.autoDownload': boolean;
  'updates.includePrereleases': boolean;
  'decisions.contextFields': DecisionContextField[];
  'decisions.confirmBeforeSelect': boolean;
  'decisions.selectionThreshold': number;
}

export interface SettingsApi {
  get<K extends SettingKey>(key: K): Promise<BrowserResult<AppSettingsMap[K]>>;
  set<K extends SettingKey>(
    key: K,
    value: AppSettingsMap[K],
  ): Promise<BrowserResult<AppSettingsMap[K]>>;
}
