import {
  inspectLocalTransfer,
  localAdapterFactory,
  localSpaceSemantics,
} from '@main/storage/providers/local/local-adapter';
import {
  isLocalCaseSensitive,
  isValidLocalEntryName,
} from '@main/storage/providers/local/local-platform';
import type { StorageProviderIntegration } from '../storage-provider';

/** Internal singleton connection identifier for the built-in local storage provider. */
export const internalLocalConnectionId = 'local';

function isValidLocalStoredSpace({ locator }: { id: string; locator?: string }): boolean {
  return locator === '.';
}

export function createLocalStorageProvider(): StorageProviderIntegration {
  return {
    provider: 'local',
    authMode: 'none',
    connection: {
      kind: 'built-in',
      connectionDefinition: {
        id: internalLocalConnectionId,
        provider: 'local',
        configuration: {},
      },
      summarize: (spaces) => ({
        id: internalLocalConnectionId,
        provider: 'local',
        name: { messageKey: 'thisPc' },
        detail: { messageKey: 'localFileSystem' },
        needsAuthorization: false,
        removable: false,
        spaces,
      }),
    },
    spaceSemantics: localSpaceSemantics(),
    createAdapterFactory: () => localAdapterFactory(),
    validateStoredSpace: isValidLocalStoredSpace,
    validateEntryName: (name) => isValidLocalEntryName(name),
    canonicalEntryKey: (ref) => {
      const locator = isLocalCaseSensitive() ? ref.locator : ref.locator.toLowerCase();
      return `local:${ref.spaceId}:${locator}`;
    },
    inspectTransfer(target, sources, mode, context) {
      return inspectLocalTransfer(target, sources, mode, context?.signal);
    },
  };
}
