import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { DirectoryListingState, DirectoryListingStore } from './directory-listing-store';

export const DirectoryListingContext = createContext<DirectoryListingStore | null>(null);

export function useDirectoryListingStore(): DirectoryListingStore {
  const store = useContext(DirectoryListingContext);
  if (!store) throw new Error('DirectoryListingContext is not configured.');
  return store;
}

export function useDirectoryListing<T>(selector: (state: DirectoryListingState) => T): T {
  const store = useDirectoryListingStore();
  return useStore(store, selector);
}
