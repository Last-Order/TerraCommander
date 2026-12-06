import { notifications } from '@mantine/notifications';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  errorKey,
  resultOf,
  StorageBrowserError,
  type StorageErrorKey,
} from '@renderer/storage/storage-client';
import { useStorageWorkspace } from '@renderer/storage/storage-workspace-context';
import type { Entry } from '@shared/storage';
import { useCurrentDirectory } from '../current-directory-context';
import { applyDirectoryEntryChanges, type DirectoryEntries } from './directory-cache';

const directoryLoadErrorNotification = 'directory-load-error';

export type DirectoryListingPhase = 'loading' | 'ready' | 'refreshing' | 'error';

type ListingState =
  | { phase: Exclude<DirectoryListingPhase, 'error'>; entries: DirectoryEntries }
  | {
      phase: 'error';
      entries: DirectoryEntries;
      snapshot: DirectoryEntries | undefined;
      error: StorageErrorKey;
    };

interface ListingOptions {
  cacheable: boolean;
  version: number;
}

const emptyEntries: DirectoryEntries = new Map();

function listingSnapshot(listing: ListingState): DirectoryEntries | undefined {
  if (listing.phase === 'error') return listing.snapshot;
  if (listing.phase === 'loading') return undefined;
  return listing.entries;
}

export function useDirectoryListing({ cacheable, version }: ListingOptions) {
  const { t } = useTranslation('errors');
  const { directoryCache: cache, onAuthRequired } = useStorageWorkspace();
  const { ref: parent } = useCurrentDirectory();
  const [listing, setListing] = useState<ListingState>(() => {
    const cached = cacheable ? cache.peek(parent) : undefined;
    return cached
      ? { phase: 'ready', entries: cached }
      : { phase: 'loading', entries: emptyEntries };
  });
  const currentRequest = useRef<{ additions: Map<string, Entry> } | null>(null);

  const load = useCallback(
    async (previous?: DirectoryEntries) => {
      if (cache.version(parent.connectionId) !== version) return;
      const request = { additions: currentRequest.current?.additions ?? new Map<string, Entry>() };
      currentRequest.current = request;
      const isCurrent = () =>
        currentRequest.current === request && cache.version(parent.connectionId) === version;
      const withAdditions = (listed: DirectoryEntries) => {
        if (!request.additions.size) return listed;
        const updated = new Map(listed);
        for (const [locator, entry] of request.additions) updated.set(locator, entry);
        return updated;
      };

      setListing({ phase: previous ? 'refreshing' : 'loading', entries: previous ?? emptyEntries });
      const entries = new Map<string, Entry>();
      const seenCursors = new Set<string>();
      let cursor: string | undefined;

      try {
        do {
          const page = await resultOf(window.desktop.storage.listDirectory(parent, cursor));
          if (!isCurrent()) return;

          for (const entry of page.entries) entries.set(entry.ref.locator, entry);
          cursor = page.nextCursor;
          if (cursor === undefined) break;
          if (seenCursors.has(cursor)) throw new StorageBrowserError('OutcomeUnknown');
          seenCursors.add(cursor);

          if (!previous && page.entries.length > 0) {
            setListing({ phase: 'loading', entries: withAdditions(new Map(entries)) });
          }
        } while (cursor !== undefined);

        const updated = withAdditions(entries);
        if (cacheable) cache.save(parent, updated);
        setListing({ phase: 'ready', entries: updated });
      } catch (failure) {
        if (!isCurrent()) return;
        const error = errorKey(failure);
        const nextEntries = withAdditions(previous ?? entries);
        if (nextEntries.size > 0) {
          notifications.show({
            id: directoryLoadErrorNotification,
            color: 'red',
            message: t(error),
          });
        }
        if (previous && nextEntries.size > 0) {
          setListing({ phase: 'ready', entries: nextEntries });
        } else {
          setListing({
            phase: 'error',
            entries: nextEntries,
            snapshot: previous ? nextEntries : undefined,
            error,
          });
        }
        if (error === 'authRequired') onAuthRequired();
      } finally {
        if (currentRequest.current === request) currentRequest.current = null;
      }
    },
    [parent, cache, cacheable, version, onAuthRequired, t],
  );

  useLayoutEffect(() => {
    let mounted = true;
    // Defer IPC until React has settled the mount, including the development Strict Mode remount.
    queueMicrotask(() => {
      if (!mounted || cache.version(parent.connectionId) !== version) return;
      const cached = cacheable ? cache.get(parent) : undefined;
      if (cached) {
        setListing((current) =>
          current.phase === 'ready' && current.entries === cached
            ? current
            : { phase: 'ready', entries: cached },
        );
      } else {
        void load();
      }
    });
    return () => {
      mounted = false;
      currentRequest.current = null;
    };
  }, [parent, cache, cacheable, version, load]);

  const { phase, entries } = listing;
  const snapshot = listingSnapshot(listing);
  const listingRef = useRef(listing);

  useLayoutEffect(() => {
    listingRef.current = listing;
  }, [listing]);

  useLayoutEffect(
    () =>
      cache.subscribeDirectoryChanges(parent, (batch) => {
        const additions = currentRequest.current?.additions;
        let hasStructuralChange = false;
        for (const change of batch.changes) {
          switch (change.kind) {
            case 'added':
              additions?.set(change.entry.ref.locator, change.entry);
              break;
            case 'removed':
              hasStructuralChange = true;
              additions?.delete(change.ref.locator);
              break;
            case 'renamed':
              hasStructuralChange = true;
              if (additions?.delete(change.previous.locator)) {
                additions.set(change.entry.ref.locator, change.entry);
              }
              break;
          }
        }

        const resolveEntries = (currentEntries: DirectoryEntries) =>
          batch.nextEntries !== undefined && currentEntries === batch.previousEntries
            ? batch.nextEntries
            : applyDirectoryEntryChanges(currentEntries, batch.changes);

        if (
          hasStructuralChange &&
          (currentRequest.current !== null || listingSnapshot(listingRef.current) === undefined)
        ) {
          void load(resolveEntries(listingRef.current.entries));
          return;
        }

        setListing((current) => {
          const nextEntries = resolveEntries(current.entries);
          if (hasStructuralChange) {
            if (current.phase === 'ready' && nextEntries === current.entries) return current;
            return { phase: 'ready', entries: nextEntries };
          }
          if (current.phase === 'error' && current.snapshot) {
            const nextSnapshot =
              current.snapshot === current.entries ? nextEntries : resolveEntries(current.snapshot);
            if (nextEntries === current.entries && nextSnapshot === current.snapshot) {
              return current;
            }
            return { ...current, entries: nextEntries, snapshot: nextSnapshot };
          }
          if (nextEntries === current.entries) return current;
          return { ...current, entries: nextEntries };
        });
      }),
    [cache, parent, load],
  );

  return {
    phase,
    entries,
    snapshot,
    error: phase === 'error' ? listing.error : null,
    refresh: () => {
      if (phase === 'ready' || phase === 'error') void load(snapshot);
    },
  };
}
