import { useCallback, useSyncExternalStore } from 'react';
import { useStorageWorkspace } from '@renderer/storage/storage-workspace-context';
import type { Entry, EntryRef } from '@shared/storage';

const noopUnsubscribe = () => {};

export function useEntryBusy(ref: EntryRef | undefined): boolean {
  const { directoryEffects } = useStorageWorkspace();
  const connectionId = ref?.connectionId;
  const spaceId = ref?.spaceId;
  const locator = ref?.locator;
  const subscribe = useCallback(
    (listener: () => void) => {
      if (connectionId === undefined || spaceId === undefined || locator === undefined) {
        return noopUnsubscribe;
      }
      return directoryEffects.subscribeEntry({ connectionId, spaceId, locator }, listener);
    },
    [directoryEffects, connectionId, spaceId, locator],
  );
  return useSyncExternalStore(subscribe, () => (ref ? directoryEffects.isBusy(ref) : false));
}

export function useSelectionBusy(entries: readonly Entry[]): boolean {
  const { directoryEffects } = useStorageWorkspace();
  return useSyncExternalStore(directoryEffects.subscribeBusy, () =>
    directoryEffects.hasBusyEntries(entries),
  );
}
