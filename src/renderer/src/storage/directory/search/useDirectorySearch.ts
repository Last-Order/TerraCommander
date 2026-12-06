import { useMemo, useRef, useState } from 'react';
import { useKeyboardShortcuts } from '@renderer/shortcuts/useKeyboardShortcuts';
import type { DirectoryRow } from '../directory-types';
import { matchDirectoryRows } from './directory-search';

interface DirectorySearchState {
  opened: boolean;
  query: string;
  locator: string | null;
  caseSensitive: boolean;
  useRegex: boolean;
}

export interface UseDirectorySearchOptions {
  rows: readonly DirectoryRow[];
  onOpen?: () => void;
  onClose?: () => void;
  onMatch: (locator: string | null) => void;
  onSelectAll: (locators: readonly string[], primaryLocator: string | null) => void;
}

function resolveActiveMatchIndex(matches: readonly string[], locator: string | null): number {
  if (matches.length === 0) return -1;
  const matched = locator === null ? -1 : matches.indexOf(locator);
  return matched !== -1 ? matched : 0;
}

function resolveNextMatchIndex(
  matches: readonly string[],
  locator: string | null,
  direction: -1 | 1,
): number {
  const current = locator === null ? -1 : matches.indexOf(locator);
  if (current === -1) {
    return direction === 1 ? 0 : matches.length - 1;
  }
  return (current + direction + matches.length) % matches.length;
}

export function useDirectorySearch({
  rows,
  onOpen,
  onClose,
  onMatch,
  onSelectAll,
}: UseDirectorySearchOptions) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState<DirectorySearchState>({
    opened: false,
    query: '',
    locator: null,
    caseSensitive: false,
    useRegex: false,
  });

  const { matches, invalidPattern } = useMemo(
    () =>
      matchDirectoryRows(rows, search.query, {
        caseSensitive: search.caseSensitive,
        useRegex: search.useRegex,
      }),
    [rows, search.query, search.caseSensitive, search.useRegex],
  );

  const index = resolveActiveMatchIndex(matches, search.locator);
  const activeLocator = index >= 0 ? (matches[index] ?? null) : null;

  const applySearch = (
    next: Pick<DirectorySearchState, 'query' | 'caseSensitive' | 'useRegex'>,
    preferredLocator: string | null,
  ) => {
    const { matches: nextMatches } = matchDirectoryRows(rows, next.query, {
      caseSensitive: next.caseSensitive,
      useRegex: next.useRegex,
    });
    const nextIndex = resolveActiveMatchIndex(nextMatches, preferredLocator);
    const nextLocator = nextIndex >= 0 ? (nextMatches[nextIndex] ?? null) : null;

    setSearch({
      opened: true,
      query: next.query,
      caseSensitive: next.caseSensitive,
      useRegex: next.useRegex,
      locator: nextLocator,
    });

    if (next.query.length > 0) {
      onMatch(nextLocator);
    }
  };

  const open = () => {
    onOpen?.();
    setSearch((previous) =>
      previous.opened ? previous : { ...previous, opened: true, query: '', locator: null },
    );
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  };

  const close = () => {
    if (!search.opened) return;
    setSearch((previous) => ({ ...previous, opened: false }));
    onClose?.();
  };

  const changeQuery = (query: string) => {
    applySearch({ query, caseSensitive: search.caseSensitive, useRegex: search.useRegex }, null);
  };

  const toggleCaseSensitive = () => {
    if (!search.opened) return;
    applySearch(
      { query: search.query, caseSensitive: !search.caseSensitive, useRegex: search.useRegex },
      activeLocator,
    );
  };

  const toggleRegex = () => {
    if (!search.opened) return;
    applySearch(
      { query: search.query, caseSensitive: search.caseSensitive, useRegex: !search.useRegex },
      activeLocator,
    );
  };

  const navigate = (direction: -1 | 1) => {
    if (!search.opened || matches.length === 0) return;
    const nextIndex = resolveNextMatchIndex(matches, search.locator, direction);
    const nextLocator = matches[nextIndex] ?? null;
    setSearch((previous) =>
      previous.locator === nextLocator ? previous : { ...previous, locator: nextLocator },
    );
    onMatch(nextLocator);
  };

  const selectAll = () => {
    if (!search.opened || matches.length === 0) return;
    onSelectAll(matches, activeLocator);
  };

  useKeyboardShortcuts([
    { key: 'f', ctrlKey: true, allowInEditable: true, onTrigger: open },
    ...(search.opened
      ? [
          { key: 'Escape', allowInEditable: true, onTrigger: close },
          { key: 'c', altKey: true, allowInEditable: true, onTrigger: toggleCaseSensitive },
          { key: 'r', altKey: true, allowInEditable: true, onTrigger: toggleRegex },
        ]
      : []),
  ]);

  return {
    opened: search.opened,
    inputRef,
    query: search.query,
    caseSensitive: search.caseSensitive,
    useRegex: search.useRegex,
    invalidPattern,
    index,
    total: matches.length,
    open,
    close,
    changeQuery,
    toggleCaseSensitive,
    toggleRegex,
    navigate,
    selectAll,
  };
}

export type DirectorySearchController = ReturnType<typeof useDirectorySearch>;
