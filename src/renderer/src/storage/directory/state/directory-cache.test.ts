import { expect, it, vi } from 'vitest';
import type { Entry, EntryRef } from '@shared/storage';
import {
  applyDirectoryEntryChanges,
  DirectoryCache,
  type DirectoryChangeBatch,
} from './directory-cache';

function root(spaceId: string): EntryRef {
  return { connectionId: 'connection', spaceId, locator: '.' };
}

function fileEntry(parent: EntryRef, locator: string, name = locator, size?: number): Entry {
  return {
    ref: { ...parent, locator },
    kind: 'file',
    name,
    ...(size !== undefined ? { size } : {}),
    capabilities: {},
  };
}

it('keeps recently opened directory snapshots when the directory limit is reached', () => {
  const cache = new DirectoryCache();
  const entries = new Map<string, Entry>();
  for (let index = 0; index < 16; index++) cache.save(root(String(index)), entries);

  expect(cache.get(root('0'))).toBe(entries);
  cache.save(root('16'), entries);
  expect(cache.peek(root('0'))).toBe(entries);
  expect(cache.peek(root('1'))).toBeUndefined();
  expect(cache.peek(root('16'))).toBe(entries);
});

it('limits the total cached entries and discards a previous snapshot if its replacement is too large', () => {
  const cache = new DirectoryCache();
  const large = root('large');
  const small = root('small');
  const full = new Map<string, Entry>();
  for (let index = 0; index < 20_000; index++) {
    const locator = String(index);
    full.set(locator, fileEntry(large, locator));
  }
  const file = fileEntry(small, 'file');
  const smallListing = new Map([['file', file]]);

  cache.save(small, smallListing);
  cache.save(large, full);
  expect(cache.peek(small)).toBeUndefined();
  expect(cache.peek(large)).toBe(full);

  const oversized = new Map(full).set('file', { ...file, ref: { ...large, locator: 'file' } });
  cache.save(large, oversized);
  cache.save(small, smallListing);
  expect(cache.peek(large)).toBeUndefined();
  expect(cache.peek(small)).toBe(smallListing);
});

it('replaces an existing entry when an added change uses the same locator', () => {
  const cache = new DirectoryCache();
  const dir = root('disk');
  const initial = fileEntry(dir, 'report.txt', 'report.txt', 10);
  const updated: Entry = { ...initial, size: 42 };
  cache.save(dir, new Map([[initial.ref.locator, initial]]));

  cache.applyChanges([{ kind: 'added', parent: dir, entry: updated }]);

  const entries = cache.peek(dir);
  expect(entries?.size).toBe(1);
  expect(entries?.get('report.txt')?.size).toBe(42);
});

it('applies batched entry changes in order, preserves rename position, and skips no-op clones', () => {
  const dir = root('disk');
  const a = fileEntry(dir, 'a');
  const b = fileEntry(dir, 'b');
  const c = fileEntry(dir, 'c');
  const bRenamed = fileEntry(dir, 'b-new', 'b-new');
  const d = fileEntry(dir, 'd');
  const initial = new Map([
    ['a', a],
    ['b', b],
    ['c', c],
  ]);

  expect(
    applyDirectoryEntryChanges(initial, [
      { kind: 'removed', parent: dir, ref: { ...dir, locator: 'missing' } },
      { kind: 'renamed', parent: dir, previous: { ...dir, locator: 'missing' }, entry: bRenamed },
    ]),
  ).toBe(initial);

  const next = applyDirectoryEntryChanges(initial, [
    { kind: 'renamed', parent: dir, previous: b.ref, entry: bRenamed },
    { kind: 'added', parent: dir, entry: d },
    { kind: 'removed', parent: dir, ref: c.ref },
  ]);

  expect([...next.keys()]).toEqual(['a', 'b-new', 'd']);
  expect(next.get('b-new')).toEqual(bRenamed);
  expect(next.get('d')).toEqual(d);
});

it('groups batched changes per directory and notifies only affected subscribers once', () => {
  const cache = new DirectoryCache();
  const target = root('target');
  const source = root('source');
  const unrelated = root('unrelated');
  const existingTarget = fileEntry(target, 'existing');
  const initialTarget = new Map([[existingTarget.ref.locator, existingTarget]]);
  const movedA = fileEntry(source, 'a');
  const movedB = fileEntry(source, 'b');
  const initialSource = new Map([
    [movedA.ref.locator, movedA],
    [movedB.ref.locator, movedB],
  ]);
  const addedA = fileEntry(target, 'a');
  const addedB = fileEntry(target, 'b');
  const renamedA = fileEntry(target, 'a-renamed', 'a-renamed');

  cache.save(target, initialTarget);
  cache.save(source, initialSource);

  const targetBatches: DirectoryChangeBatch[] = [];
  const unrelatedListener = vi.fn();
  const renameListener = vi.fn();
  cache.subscribeDirectoryChanges(target, (batch) => targetBatches.push(batch));
  cache.subscribeDirectoryChanges(unrelated, unrelatedListener);
  cache.subscribeRenames(renameListener);

  cache.applyChanges([
    { kind: 'removed', parent: source, ref: movedA.ref },
    { kind: 'added', parent: target, entry: addedA },
    { kind: 'removed', parent: source, ref: movedB.ref },
    { kind: 'added', parent: target, entry: addedB },
    { kind: 'renamed', parent: target, previous: addedA.ref, entry: renamedA },
  ]);

  expect(unrelatedListener).not.toHaveBeenCalled();
  expect(targetBatches).toHaveLength(1);
  expect(targetBatches[0]?.previousEntries).toBe(initialTarget);
  expect(targetBatches[0]?.nextEntries).toBe(cache.peek(target));
  expect([...(cache.peek(target)?.keys() ?? [])]).toEqual(['existing', 'a-renamed', 'b']);
  expect(cache.peek(source)?.size).toBe(0);
  expect(renameListener).toHaveBeenCalledTimes(1);
  expect(renameListener).toHaveBeenCalledWith({
    parent: target,
    previous: addedA.ref,
    entry: renamedA,
  });
});

it('flushes pending changes before connection invalidation in the same batch', () => {
  const cache = new DirectoryCache();
  const dir = root('disk');
  const initial = new Map([['a', fileEntry(dir, 'a')]]);
  const addedBefore = fileEntry(dir, 'b');
  const addedAfter = fileEntry(dir, 'c');
  cache.save(dir, initial);

  const events: string[] = [];
  cache.subscribeDirectoryChanges(dir, (batch) => {
    events.push(`dir:${batch.changes.length}:${batch.nextEntries ? 'cached' : 'uncached'}`);
  });
  cache.subscribe(() => {
    events.push(`invalidate:v${cache.version(dir.connectionId)}`);
  });

  cache.applyChanges([
    { kind: 'added', parent: dir, entry: addedBefore },
    { kind: 'invalidate-connection', connectionId: dir.connectionId },
    { kind: 'added', parent: dir, entry: addedAfter },
  ]);

  expect(events).toEqual(['dir:1:cached', 'invalidate:v1', 'dir:1:uncached']);
  expect(cache.peek(dir)).toBeUndefined();
});
