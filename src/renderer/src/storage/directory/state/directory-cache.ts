import { entryKey, type Entry, type EntryRef } from '@shared/storage';

export type DirectoryEntries = ReadonlyMap<string, Entry>;

export interface EntryRenamed {
  parent: EntryRef;
  previous: EntryRef;
  entry: Entry;
}

export interface EntryRemoved {
  parent: EntryRef;
  ref: EntryRef;
}

export interface EntryAdded {
  parent: EntryRef;
  entry: Entry;
}

export type DirectoryEntryChange =
  | ({ kind: 'renamed' } & EntryRenamed)
  | ({ kind: 'removed' } & EntryRemoved)
  | ({ kind: 'added' } & EntryAdded);

export type DirectoryBatchChange =
  | DirectoryEntryChange
  | { kind: 'invalidate-connection'; connectionId: string };

export interface DirectoryChangeBatch {
  parent: EntryRef;
  changes: readonly DirectoryEntryChange[];
  previousEntries: DirectoryEntries | undefined;
  nextEntries: DirectoryEntries | undefined;
}

function replaceRenamedEntryInPlace(
  entries: DirectoryEntries,
  previousLocator: string,
  renamed: Entry,
): Map<string, Entry> {
  const next = new Map<string, Entry>();
  for (const [key, entry] of entries) {
    if (key === previousLocator) {
      next.set(renamed.ref.locator, renamed);
    } else {
      next.set(key, entry);
    }
  }
  return next;
}

export function applyDirectoryEntryChanges(
  entries: DirectoryEntries,
  changes: readonly DirectoryEntryChange[],
): DirectoryEntries {
  if (changes.length === 0) return entries;

  let updated: Map<string, Entry> | undefined;
  const ensureMutable = () => {
    updated ??= new Map(entries);
    return updated;
  };

  for (const change of changes) {
    switch (change.kind) {
      case 'added':
        ensureMutable().set(change.entry.ref.locator, change.entry);
        break;
      case 'removed': {
        const current = updated ?? entries;
        if (current.has(change.ref.locator)) {
          ensureMutable().delete(change.ref.locator);
        }
        break;
      }
      case 'renamed': {
        const current = updated ?? entries;
        if (!current.has(change.previous.locator)) break;
        if (change.previous.locator === change.entry.ref.locator) {
          ensureMutable().set(change.entry.ref.locator, change.entry);
        } else {
          updated = replaceRenamedEntryInPlace(current, change.previous.locator, change.entry);
        }
        break;
      }
    }
  }

  return updated ?? entries;
}

const maxDirectories = 16;
const maxEntries = 20_000;

export class DirectoryCache {
  private readonly directories = new Map<
    string,
    { connectionId: string; entries: DirectoryEntries }
  >();
  private readonly versions = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private readonly directoryListeners = new Map<
    string,
    Set<(batch: DirectoryChangeBatch) => void>
  >();
  private readonly renameListeners = new Set<(change: EntryRenamed) => void>();
  private entryCount = 0;

  peek(ref: EntryRef): DirectoryEntries | undefined {
    return this.directories.get(entryKey(ref))?.entries;
  }

  get(ref: EntryRef): DirectoryEntries | undefined {
    const key = entryKey(ref);
    const directory = this.directories.get(key);
    if (directory) {
      this.directories.delete(key);
      this.directories.set(key, directory);
    }
    return directory?.entries;
  }

  save(ref: EntryRef, entries: DirectoryEntries): void {
    const key = entryKey(ref);
    this.delete(key);
    if (entries.size > maxEntries) return;

    this.directories.set(key, { connectionId: ref.connectionId, entries });
    this.entryCount += entries.size;
    for (const oldest of this.directories.keys()) {
      if (this.directories.size <= maxDirectories && this.entryCount <= maxEntries) break;
      this.delete(oldest);
    }
  }

  version(connectionId: string): number {
    return this.versions.get(connectionId) ?? 0;
  }

  applyChanges(changes: readonly DirectoryBatchChange[]): void {
    if (changes.length === 0) return;

    let grouped = new Map<string, { parent: EntryRef; changes: DirectoryEntryChange[] }>();

    const flushGrouped = () => {
      if (grouped.size === 0) return;
      const batches = grouped;
      grouped = new Map();

      const notifications: Array<{ dirKey: string; batch: DirectoryChangeBatch }> = [];
      const renames: EntryRenamed[] = [];

      for (const [dirKey, group] of batches) {
        const previousEntries = this.peek(group.parent);
        let nextEntries: DirectoryEntries | undefined;
        if (previousEntries) {
          nextEntries = applyDirectoryEntryChanges(previousEntries, group.changes);
          if (nextEntries !== previousEntries) {
            this.save(group.parent, nextEntries);
          }
        }
        notifications.push({
          dirKey,
          batch: {
            parent: group.parent,
            changes: group.changes,
            previousEntries,
            nextEntries,
          },
        });
        for (const change of group.changes) {
          if (change.kind === 'renamed') {
            renames.push({
              parent: change.parent,
              previous: change.previous,
              entry: change.entry,
            });
          }
        }
      }

      for (const { dirKey, batch } of notifications) {
        const listeners = this.directoryListeners.get(dirKey);
        if (listeners) {
          for (const listener of [...listeners]) listener(batch);
        }
      }
      for (const rename of renames) {
        for (const listener of [...this.renameListeners]) listener(rename);
      }
    };

    for (const change of changes) {
      if (change.kind === 'invalidate-connection') {
        flushGrouped();
        this.invalidateConnection(change.connectionId);
        continue;
      }
      const dirKey = entryKey(change.parent);
      let group = grouped.get(dirKey);
      if (!group) {
        group = { parent: change.parent, changes: [] };
        grouped.set(dirKey, group);
      }
      group.changes.push(change);
    }

    flushGrouped();
  }

  subscribeDirectoryChanges(
    parent: EntryRef,
    listener: (batch: DirectoryChangeBatch) => void,
  ): () => void {
    const key = entryKey(parent);
    let listeners = this.directoryListeners.get(key);
    if (!listeners) {
      listeners = new Set();
      this.directoryListeners.set(key, listeners);
    }
    listeners.add(listener);
    return () => {
      const active = this.directoryListeners.get(key);
      if (!active) return;
      active.delete(listener);
      if (active.size === 0) this.directoryListeners.delete(key);
    };
  }

  subscribeRenames(listener: (change: EntryRenamed) => void): () => void {
    this.renameListeners.add(listener);
    return () => {
      this.renameListeners.delete(listener);
    };
  }

  invalidateConnection(connectionId: string): void {
    this.versions.set(connectionId, this.version(connectionId) + 1);
    for (const [key, directory] of this.directories) {
      if (directory.connectionId === connectionId) this.delete(key);
    }
    for (const listener of [...this.listeners]) listener();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private delete(key: string): void {
    const directory = this.directories.get(key);
    if (directory) {
      this.entryCount -= directory.entries.size;
      this.directories.delete(key);
    }
  }
}
