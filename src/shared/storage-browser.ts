import type { AccountErrorCode, AccountSetupRequest } from './accounts';
import type { CredentialErrorCode, CredentialType } from './credentials';
import type { DecisionErrorCode } from './decisions';
import type { DownloadErrorCode } from './downloads';
import type { EntryPage, EntryRef, Space, StorageErrorCode, StorageLabel } from './storage';

export const storageProviders = ['local', 'google-drive'] as const;
export type StorageProvider = (typeof storageProviders)[number];
export type StorageProviderAuthMode = 'none' | 'browser' | 'credentials';

export interface StorageProviderSetupInfo {
  readonly provider: StorageProvider;
  readonly credentialTypes: readonly CredentialType[];
  readonly builtInClientDisplayId?: string | undefined;
}

export interface StorageConnectionSummary {
  id: string;
  provider: StorageProvider;
  name: StorageLabel;
  detail?: StorageLabel | undefined;
  needsAuthorization: boolean;
  removable: boolean;
  spaces: Space[];
}

export interface SpaceChoice {
  space: Space;
  available: boolean;
}

export type BrowserErrorCode =
  | AccountErrorCode
  | CredentialErrorCode
  | DecisionErrorCode
  | StorageErrorCode
  | DownloadErrorCode;
export type BrowserErrorKey = Uncapitalize<BrowserErrorCode>;
export type BrowserResult<T> = { ok: true; value: T } | { ok: false; code: BrowserErrorCode };

export function browserErrorKey(code: BrowserErrorCode): BrowserErrorKey {
  return `${code[0]!.toLowerCase()}${code.slice(1)}` as BrowserErrorKey;
}

export interface StorageBrowserApi {
  listConnections(): Promise<BrowserResult<StorageConnectionSummary[]>>;
  listSpaces(connectionId: string, refresh?: boolean): Promise<BrowserResult<SpaceChoice[]>>;
  saveSpaces(connectionId: string, spaceIds: string[]): Promise<BrowserResult<void>>;
  getProviderSetupInfo(provider: StorageProvider): Promise<BrowserResult<StorageProviderSetupInfo>>;
  addConnection(
    provider: StorageProvider,
    setup?: AccountSetupRequest,
  ): Promise<BrowserResult<StorageConnectionSummary>>;
  removeConnection(connectionId: string): Promise<BrowserResult<void>>;
  reauthorize(connectionId: string): Promise<BrowserResult<void>>;
  cancelAuthorization(): Promise<BrowserResult<void>>;
  listDirectory(parent: EntryRef, cursor?: string): Promise<BrowserResult<EntryPage>>;
  measureDirectorySize(id: string, folders: EntryRef[]): Promise<BrowserResult<number | null>>;
  cancelDirectoryMeasurement(id: string): Promise<BrowserResult<void>>;
}
