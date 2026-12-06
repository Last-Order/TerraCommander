import type { Entry } from '@shared/storage';
import { useDirectoryListing } from './directory-listing-context';

export function useSelectedEntries(): readonly Entry[] {
  return useDirectoryListing((state) => state.selectedEntries);
}
