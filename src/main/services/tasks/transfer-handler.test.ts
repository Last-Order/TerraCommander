import { expect, it, vi } from 'vitest';
import { StorageError } from '@main/storage';
import type { TaskContext } from '@main/tasks/types';
import type { Entry, EntryRef } from '@shared/storage';
import type { TransferService } from '../transfers/transfer-service';
import type { CommittedTransferFile } from '../transfers/transfer-types';
import { createTransferHandler, type InternalTransferInput } from './transfer-handler';

const sourceParent: EntryRef = { connectionId: 'cloud-a', spaceId: 'drive', locator: 'src' };
const targetParent: EntryRef = { connectionId: 'cloud-b', spaceId: 'drive', locator: 'dst' };

function createContext() {
  const controller = new AbortController();
  const reportProgress = vi.fn();
  const reportControls = vi.fn();
  const context: TaskContext = {
    taskId: 1,
    signal: controller.signal,
    reportProgress,
    reportControls,
  };
  return { context, reportProgress, reportControls };
}

function createInput(overrides?: Partial<InternalTransferInput['display']>): InternalTransferInput {
  const sourceEntry: Entry = {
    ref: { ...sourceParent, locator: 'file-1' },
    name: 'doc.txt',
    kind: 'file',
    size: 5,
    revision: 'rev-1',
    capabilities: { read: { support: 'supported' }, remove: { support: 'supported' } },
  };
  return {
    display: {
      mode: 'copy',
      sourceProvider: 'google-drive',
      targetProvider: 'google-drive',
      sourceParent,
      targetParent,
      entry: sourceEntry,
      targetName: 'doc.txt',
      sourceDirectoryPath: '/src',
      targetDirectoryPath: '/dst',
      ...overrides,
    },
    workRef: { planId: 'plan-1', itemId: 0 },
  };
}

function createTransfersMock(overrides: Partial<TransferService> = {}) {
  return {
    getCommittedFile: vi.fn(() => undefined),
    runWork: vi.fn(),
    markSourceDeleted: vi.fn(),
    pauseWork: vi.fn(),
    cancelWork: vi.fn(async () => undefined),
    canRetryWork: vi.fn(() => true),
    releaseWork: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as TransferService;
}

it('returns skipped when the entry is not a readable file without calling runWork', async () => {
  const runWork = vi.fn();
  const transfers = createTransfersMock({ runWork });
  const handler = createTransferHandler(transfers, {
    emitAuthRequired: vi.fn(),
    emitDirectoryChanged: vi.fn(),
    deleteVerifiedSource: vi.fn(async () => undefined),
  });

  const input = createInput({
    entry: {
      ref: { ...sourceParent, locator: 'file-1' },
      name: 'doc.txt',
      kind: 'file',
      capabilities: { read: { support: 'unsupported' } },
    },
  });
  const result = await handler.execute(input, createContext().context);
  expect(result).toEqual({ status: 'skipped' });
  expect(runWork).not.toHaveBeenCalled();
});

it('maps determinate/indeterminate progress, paused status, cancelled error, and AuthRequired failure', async () => {
  const emitAuthRequired = vi.fn();
  const { context, reportProgress } = createContext();

  const pausedTransfers = createTransfersMock({
    runWork: vi.fn(async (_owner, _ref, { onProgress }) => {
      onProgress({
        controls: { cancellable: true, pausable: true },
        stage: 'transferring',
        completedBytes: 4,
        totalBytes: 0,
      });
      onProgress({
        controls: { cancellable: true, pausable: false },
        stage: 'finalizing',
        completedBytes: 5,
        totalBytes: 10,
        bytesPerSecond: 20,
      });
      return {
        status: 'paused' as const,
        completedBytes: 5,
        totalBytes: 10,
        error: new StorageError('NetworkError'),
      };
    }),
  });
  const pausedHandler = createTransferHandler(pausedTransfers, {
    emitAuthRequired,
    emitDirectoryChanged: vi.fn(),
    deleteVerifiedSource: vi.fn(async () => undefined),
  });

  const paused = await pausedHandler.execute(createInput(), context);
  expect(paused).toEqual({
    status: 'paused',
    failure: { code: 'NetworkError', message: { key: 'errors:networkError' } },
  });
  expect(reportProgress).toHaveBeenNthCalledWith(1, {
    kind: 'indeterminate',
    stage: { key: 'storage:transferring' },
    completedBytes: 4,
  });
  expect(reportProgress).toHaveBeenNthCalledWith(2, {
    kind: 'determinate',
    completed: 5,
    total: 10,
    unit: 'bytes',
    stage: { key: 'storage:transferFinalizing' },
    bytesPerSecond: 20,
  });
  expect(reportProgress).toHaveBeenNthCalledWith(3, {
    kind: 'determinate',
    completed: 5,
    total: 10,
    unit: 'bytes',
  });

  const cancelledTransfers = createTransfersMock({
    runWork: vi.fn(async () => {
      throw new StorageError('Cancelled');
    }),
  });
  const cancelledHandler = createTransferHandler(cancelledTransfers, {
    emitAuthRequired,
    emitDirectoryChanged: vi.fn(),
    deleteVerifiedSource: vi.fn(async () => undefined),
  });
  const input = createInput();
  expect(await cancelledHandler.execute(input, createContext().context)).toEqual({
    status: 'cancelled',
  });

  await cancelledHandler.onFailure?.(input, {
    code: 'AuthRequired',
    message: { key: 'errors:authRequired' },
  });
  expect(emitAuthRequired).toHaveBeenCalledWith('cloud-b');
});

it('fails move with SourceCleanupFailed when source deletion fails and retries only source deletion', async () => {
  const input = createInput({ mode: 'move' });
  const sourceEntry = input.display.entry;
  const committedTarget: Entry = {
    ref: { ...targetParent, locator: 'file-copy-1' },
    name: 'doc.txt',
    kind: 'file',
    size: 5,
    capabilities: {},
  };

  let committed: CommittedTransferFile | undefined;
  const runWork = vi.fn(async () => {
    committed = {
      itemId: 0,
      targetEntry: committedTarget,
      targetParent,
      sourceSnapshot: {
        ref: sourceEntry.ref,
        parent: sourceParent,
        name: sourceEntry.name,
        kind: 'file',
        size: 5,
        revision: 'rev-1',
      },
      sourceDeleted: false,
    };
    return {
      status: 'completed' as const,
      entry: committedTarget,
      sourceSnapshot: committed.sourceSnapshot,
    };
  });
  const transfers = createTransfersMock({
    getCommittedFile: vi.fn(() => committed),
    runWork,
    markSourceDeleted: vi.fn(() => {
      if (committed) committed.sourceDeleted = true;
    }),
  });

  const emitDirectoryChanged = vi.fn();
  const deleteVerifiedSource = vi
    .fn()
    .mockRejectedValueOnce(new StorageError('PreconditionFailed'))
    .mockResolvedValueOnce(undefined);
  const handler = createTransferHandler(transfers, {
    emitAuthRequired: vi.fn(),
    emitDirectoryChanged,
    deleteVerifiedSource,
  });

  await expect(handler.execute(input, createContext().context)).rejects.toSatisfy((error) => {
    expect(handler.toFailure(error)).toEqual({
      code: 'SourceCleanupFailed',
      message: { key: 'storage:copiedSourceNotRemoved' },
    });
    return true;
  });
  expect(runWork).toHaveBeenCalledTimes(1);
  expect(deleteVerifiedSource).toHaveBeenCalledWith(
    sourceEntry.ref,
    { expectedRevision: 'rev-1', expectedSize: 5 },
    expect.any(AbortSignal),
  );
  expect(emitDirectoryChanged).toHaveBeenCalledWith({
    kind: 'added',
    parent: targetParent,
    entry: committedTarget,
  });

  // Retry must skip re-transferring the file and only retry source deletion.
  const retryResult = await handler.execute(input, createContext().context);
  expect(retryResult).toEqual({ status: 'completed', result: committedTarget });
  expect(runWork).toHaveBeenCalledTimes(1);
  expect(deleteVerifiedSource).toHaveBeenCalledTimes(2);
  expect(emitDirectoryChanged).toHaveBeenCalledWith({
    kind: 'removed',
    parent: sourceParent,
    ref: sourceEntry.ref,
  });
});
