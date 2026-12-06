import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entry, EntryRef } from '@shared/storage';
import type { StorageTaskEvent, StorageTaskSnapshot, TasksApi } from '@shared/tasks';
import { DirectoryCache } from '../directory/state/directory-cache';
import { DirectoryEffectsStore } from '../directory/state/directory-effects';
import { StorageTaskClient } from './storage-task-client';

const parent: EntryRef = { connectionId: 'conn', spaceId: 'drive', locator: 'folder' };
const file: Entry = {
  ref: { ...parent, locator: 'file-1' },
  name: 'report.txt',
  kind: 'file',
  capabilities: {},
};

const idleControls = {
  supportsPause: true,
  supportsCancel: true,
  canPause: true,
  canResume: false,
  canCancel: true,
  canRetry: false,
};

function createSnapshot(): StorageTaskSnapshot {
  return {
    tasks: [
      {
        id: 1,
        status: 'running',
        controls: idleControls,
        request: {
          type: 'transfer',
          input: {
            mode: 'copy',
            sourceProvider: 'google-drive',
            targetProvider: 'local',
            sourceParent: parent,
            targetParent: { connectionId: 'local', spaceId: 'vol', locator: '.' },
            entry: file,
            targetName: file.name,
            sourceDirectoryPath: '/',
            targetDirectoryPath: 'D:\\',
          },
        },
        progress: { kind: 'determinate', completed: 10, total: 100, unit: 'bytes' },
      },
    ],
    groups: [
      {
        id: 2,
        request: {
          kind: 'transfer',
          input: {
            mode: 'copy',
            sourceProvider: 'google-drive',
            targetProvider: 'local',
            names: ['docs'],
            sourcePath: '/',
            destinationPath: 'D:\\docs',
            sourceEntries: [file.ref],
            targetParent: { connectionId: 'local', spaceId: 'vol', locator: '.' },
          },
        },
        sealed: false,
        state: { phase: 'active' },
        summary: {
          total: 0,
          queued: 0,
          running: 0,
          paused: 0,
          completed: 0,
          failed: 0,
          cancelled: 0,
          skipped: 0,
        },
        preparation: { status: 'running', issues: [] },
      },
    ],
    directoryEffects: {
      busyEntries: [file.ref],
      renames: [],
    },
  };
}

describe('StorageTaskClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hydrates directory effects from snapshots and patches progress without touching effects', async () => {
    let emit: ((event: StorageTaskEvent) => void) | undefined;
    const initial = createSnapshot();
    const api = {
      getSnapshot: vi.fn(async () => ({ ok: true as const, value: initial })),
      onEvent: vi.fn((listener: (event: StorageTaskEvent) => void) => {
        emit = listener;
        return () => {
          emit = undefined;
        };
      }),
    } as unknown as TasksApi;
    vi.stubGlobal('window', { desktop: { tasks: api } });

    const directoryCache = new DirectoryCache();
    const directoryEffects = new DirectoryEffectsStore();
    const applySpy = vi.spyOn(directoryEffects, 'apply');
    const client = new StorageTaskClient({
      directoryCache,
      directoryEffects,
      onAuthRequired: vi.fn(),
    });

    const disconnect = client.connect();
    await vi.waitFor(() => expect(client.store.getState().tasks).toHaveLength(1));

    expect(directoryEffects.isBusy(file.ref)).toBe(true);
    expect(applySpy).toHaveBeenCalledTimes(1);

    emit?.({
      type: 'task-progress',
      taskId: 1,
      progress: {
        kind: 'determinate',
        completed: 50,
        total: 100,
        unit: 'bytes',
        bytesPerSecond: 1024,
      },
    });

    expect(client.store.getState().tasks[0]?.progress).toEqual({
      kind: 'determinate',
      completed: 50,
      total: 100,
      unit: 'bytes',
      bytesPerSecond: 1024,
    });
    expect(applySpy).toHaveBeenCalledTimes(1);

    disconnect();
  });

  it('applies batched directory-changes events to the directory cache in order', async () => {
    let emit: ((event: StorageTaskEvent) => void) | undefined;
    const getSnapshot = vi.fn(async () => ({
      ok: true as const,
      value: { tasks: [], groups: [], directoryEffects: { busyEntries: [], renames: [] } },
    }));
    const api = {
      getSnapshot,
      onEvent: vi.fn((listener: (event: StorageTaskEvent) => void) => {
        emit = listener;
        return () => {
          emit = undefined;
        };
      }),
    } as unknown as TasksApi;
    vi.stubGlobal('window', { desktop: { tasks: api } });

    const directoryCache = new DirectoryCache();
    const secondFile: Entry = {
      ref: { ...parent, locator: 'file-2' },
      name: 'notes.txt',
      kind: 'file',
      capabilities: {},
    };
    directoryCache.save(parent, new Map([[file.ref.locator, file]]));
    const onDirectoryChanges = vi.fn();
    directoryCache.subscribeDirectoryChanges(parent, onDirectoryChanges);

    const client = new StorageTaskClient({
      directoryCache,
      directoryEffects: new DirectoryEffectsStore(),
      onAuthRequired: vi.fn(),
    });

    const disconnect = client.connect();
    await vi.waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(1));

    emit?.({
      type: 'directory-changes',
      changes: [
        { kind: 'added', parent, entry: secondFile },
        { kind: 'removed', parent, ref: file.ref },
      ],
    });

    expect(onDirectoryChanges).toHaveBeenCalledTimes(1);
    const cached = directoryCache.peek(parent);
    expect(cached?.has(file.ref.locator)).toBe(false);
    expect(cached?.get(secondFile.ref.locator)).toEqual(secondFile);

    disconnect();
  });
});
