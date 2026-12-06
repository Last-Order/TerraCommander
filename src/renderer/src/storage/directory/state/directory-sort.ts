import { create } from 'zustand';
import type { DirectorySort } from '../directory-types';

const DIRECTORY_SORT_STORAGE_KEY = 'terra-commander:directory-sort';
const DEFAULT_DIRECTORY_SORT: DirectorySort = {
  field: 'name',
  direction: 'ascending',
};

const validFields = new Set<DirectorySort['field']>(['name', 'modifiedAt', 'size']);
const validDirections = new Set<DirectorySort['direction']>(['ascending', 'descending']);

function toggleDirectorySort(
  previous: DirectorySort,
  field: DirectorySort['field'],
): DirectorySort {
  if (previous.field !== field) {
    return { field, direction: 'ascending' };
  }
  if (previous.direction === 'ascending') {
    return { field, direction: 'descending' };
  }
  return { ...DEFAULT_DIRECTORY_SORT };
}

function parseDirectorySort(raw: string | null): DirectorySort | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { field, direction } = parsed as Record<string, unknown>;
    if (
      typeof field === 'string' &&
      validFields.has(field as DirectorySort['field']) &&
      typeof direction === 'string' &&
      validDirections.has(direction as DirectorySort['direction'])
    ) {
      return {
        field: field as DirectorySort['field'],
        direction: direction as DirectorySort['direction'],
      };
    }
    return null;
  } catch {
    return null;
  }
}

function loadDirectorySort(): DirectorySort {
  try {
    return (
      parseDirectorySort(window.localStorage.getItem(DIRECTORY_SORT_STORAGE_KEY)) ?? {
        ...DEFAULT_DIRECTORY_SORT,
      }
    );
  } catch {
    return { ...DEFAULT_DIRECTORY_SORT };
  }
}

function saveDirectorySort(sort: DirectorySort): void {
  try {
    window.localStorage.setItem(DIRECTORY_SORT_STORAGE_KEY, JSON.stringify(sort));
  } catch {
    // Ignore storage write failures (e.g. quota exceeded or restricted storage).
  }
}

interface DirectorySortState {
  sort: DirectorySort;
  toggleSort: (field: DirectorySort['field']) => void;
}

export const useDirectorySortStore = create<DirectorySortState>((set) => ({
  sort: loadDirectorySort(),
  toggleSort: (field) =>
    set((state) => {
      const next = toggleDirectorySort(state.sort, field);
      saveDirectorySort(next);
      return { sort: next };
    }),
}));
