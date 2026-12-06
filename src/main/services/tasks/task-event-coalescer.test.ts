import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EntryRef } from '@shared/storage';
import type { StorageTaskEvent, StorageTaskSnapshot } from '@shared/tasks';
import { TaskEventCoalescer } from './task-event-coalescer';

const parent: EntryRef = { connectionId: 'local', spaceId: 'disk', locator: '.' };

function emptySnapshot(marker: number): StorageTaskSnapshot {
  return {
    tasks: [],
    groups: [],
    directoryEffects: {
      busyEntries: [{ ...parent, locator: `file-${marker}` }],
      renames: [],
    },
  };
}

describe('TaskEventCoalescer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('flushes immediately on idle boundaries and throttles intermediate bursts with causal directory-changes ordering', () => {
    vi.useFakeTimers();
    let idle = true;
    let version = 0;
    const events: StorageTaskEvent[] = [];
    const getSnapshot = vi.fn(() => emptySnapshot(version));
    const coalescer = new TaskEventCoalescer({
      getSnapshot,
      isIdle: () => idle,
      emit: (event) => events.push(event),
    });

    // Leading edge: idle -> active flushes immediately.
    idle = false;
    version = 1;
    coalescer.onSnapshotChange();
    expect(events).toEqual([{ type: 'snapshot', snapshot: emptySnapshot(1) }]);
    expect(getSnapshot).toHaveBeenCalledTimes(1);

    // Rapid intermediate bursts within 80ms are coalesced.
    for (let i = 2; i <= 5; i += 1) {
      version = i;
      coalescer.onDirectoryChanged({
        kind: 'removed',
        parent,
        ref: { ...parent, locator: `f-${i}` },
      });
      coalescer.onSnapshotChange();
    }
    expect(events).toHaveLength(1);
    expect(getSnapshot).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(79);
    expect(events).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(events).toHaveLength(3);
    expect(events[1]).toEqual({
      type: 'directory-changes',
      changes: [
        { kind: 'removed', parent, ref: { ...parent, locator: 'f-2' } },
        { kind: 'removed', parent, ref: { ...parent, locator: 'f-3' } },
        { kind: 'removed', parent, ref: { ...parent, locator: 'f-4' } },
        { kind: 'removed', parent, ref: { ...parent, locator: 'f-5' } },
      ],
    });
    expect(events[2]).toEqual({ type: 'snapshot', snapshot: emptySnapshot(5) });

    // Trailing edge: active -> idle flushes immediately even inside the 80ms window.
    version = 6;
    coalescer.onDirectoryChanged({
      kind: 'removed',
      parent,
      ref: { ...parent, locator: 'f-6' },
    });
    idle = true;
    coalescer.onSnapshotChange();
    expect(events).toHaveLength(5);
    expect(events[3]).toEqual({
      type: 'directory-changes',
      changes: [{ kind: 'removed', parent, ref: { ...parent, locator: 'f-6' } }],
    });
    expect(events[4]).toEqual({ type: 'snapshot', snapshot: emptySnapshot(6) });

    coalescer.dispose();
  });

  it('cancels pending timers on dispose and supports explicit flush', () => {
    vi.useFakeTimers();
    let idle = false;
    let version = 1;
    const events: StorageTaskEvent[] = [];
    const coalescer = new TaskEventCoalescer({
      getSnapshot: () => emptySnapshot(version),
      isIdle: () => idle,
      emit: (event) => events.push(event),
    });

    coalescer.onSnapshotChange();
    expect(events).toHaveLength(1);

    version = 2;
    coalescer.onSnapshotChange();
    expect(events).toHaveLength(1);
    coalescer.flush();
    expect(events).toHaveLength(2);

    version = 3;
    coalescer.onDirectoryChanged({
      kind: 'removed',
      parent,
      ref: { ...parent, locator: 'f-3' },
    });
    coalescer.onSnapshotChange();
    coalescer.dispose();

    vi.advanceTimersByTime(200);
    expect(events).toHaveLength(2);
    idle = true;
    coalescer.onSnapshotChange();
    expect(events).toHaveLength(2);
  });
});
