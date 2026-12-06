import { StorageAccess, type StorageLogger } from '@main/storage';
import type { AccountRuntime } from '../application-services';
import { TransferService } from '../transfers/transfer-service';
import { LocalPathBridge } from './local-path-bridge';
import { StorageBrowser } from './storage-browser';
import { StorageConnectionManager } from './storage-connections';
import { StorageEntryOperations } from './storage-entry-operations';
import type { StoragePreferences } from './storage-preferences';
import type { StorageProviderIntegration } from './storage-provider';
import { StorageSpaceCatalog } from './storage-spaces';

export interface StorageServicesOptions {
  preferences: StoragePreferences;
  getAccounts: (signal?: AbortSignal) => Promise<AccountRuntime>;
  logger: StorageLogger;
  providers: readonly StorageProviderIntegration[];
}

export interface StorageServices {
  readonly browser: StorageBrowser;
  readonly operations: StorageEntryOperations;
  readonly transfers: TransferService;
  readonly localPathBridge: LocalPathBridge;
  dispose(): Promise<void>;
}

export function createStorageServices({
  preferences,
  getAccounts,
  logger,
  providers,
}: StorageServicesOptions): StorageServices {
  const connections = new StorageConnectionManager(getAccounts, logger, providers);
  const storage = new StorageAccess(connections.registry);
  const spaces = new StorageSpaceCatalog(preferences, storage, connections);

  const operations = new StorageEntryOperations({
    storage,
    connections,
    spaces,
  });
  const transfers = new TransferService(operations);
  const localPathBridge = new LocalPathBridge({
    spaces,
    operations,
  });
  const browser = new StorageBrowser({
    connections,
    storage,
    spaces,
    operations,
  });

  let disposal: Promise<void> | undefined;
  return {
    browser,
    operations,
    transfers,
    localPathBridge,
    dispose() {
      disposal ??= (async () => {
        browser.dispose();
        await transfers.dispose();
        await connections.dispose();
      })();
      return disposal;
    },
  };
}
