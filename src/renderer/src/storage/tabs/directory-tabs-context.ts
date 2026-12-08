import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { DirectoryTabsState, DirectoryTabsStore } from './directory-tabs-store';

export const DirectoryTabsContext = createContext<DirectoryTabsStore | null>(null);

export function useDirectoryTabsStore(): DirectoryTabsStore {
  const store = useContext(DirectoryTabsContext);
  if (!store) throw new Error('DirectoryTabsContext is not configured.');
  return store;
}

export function useDirectoryTabs<T>(selector: (state: DirectoryTabsState) => T): T {
  return useStore(useDirectoryTabsStore(), selector);
}
