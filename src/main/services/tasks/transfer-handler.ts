import type { TaskHandler } from '@main/tasks/types';
import { entryKey, type Entry, type EntryRef, type RemoveOptions } from '@shared/storage';
import type { StorageDirectoryChange, TaskProgress, TransferTaskDisplayInput } from '@shared/tasks';
import type { TransferService } from '../transfers/transfer-service';
import type { TransferProgress, TransferWorkRef } from '../transfers/transfer-types';
import { SourceCleanupError, toBrowserErrorCode, toTaskFailure } from './task-errors';
import { queueOwnerId } from './transfer-session-coordinator';

export interface InternalTransferInput {
  display: TransferTaskDisplayInput;
  workRef: TransferWorkRef;
}

interface TransferCallbacks {
  emitAuthRequired: (connectionId: string) => void;
  emitDirectoryChanged: (change: StorageDirectoryChange) => void;
  deleteVerifiedSource: (
    ref: EntryRef,
    options: RemoveOptions,
    signal?: AbortSignal,
  ) => Promise<void>;
}

function toRunningProgress(progress: TransferProgress): TaskProgress {
  const stage = {
    key:
      progress.stage === 'finalizing'
        ? ('storage:transferFinalizing' as const)
        : ('storage:transferring' as const),
  };
  const rate =
    progress.bytesPerSecond !== undefined ? { bytesPerSecond: progress.bytesPerSecond } : {};
  if (progress.totalBytes !== undefined && progress.totalBytes > 0) {
    return {
      kind: 'determinate',
      completed: progress.completedBytes,
      total: progress.totalBytes,
      unit: 'bytes',
      stage,
      ...rate,
    };
  }
  return {
    kind: 'indeterminate',
    stage,
    ...(progress.completedBytes > 0 ? { completedBytes: progress.completedBytes } : {}),
    ...rate,
  };
}

function toPausedProgress(completedBytes: number, totalBytes?: number): TaskProgress {
  if (totalBytes !== undefined && totalBytes > 0) {
    return {
      kind: 'determinate',
      completed: completedBytes,
      total: totalBytes,
      unit: 'bytes',
    };
  }
  return { kind: 'indeterminate', completedBytes };
}

/** Builds the unified queue handler for cross-source byte transfers. */
export function createTransferHandler(
  transfers: TransferService,
  callbacks: TransferCallbacks,
): TaskHandler<InternalTransferInput, Entry, 'transfer'> {
  return {
    category: 'transfer',
    conflictKeys: ({ display }) => [entryKey(display.entry.ref)],
    execute: async ({ display, workRef }, context) => {
      if (
        display.entry.kind !== 'file' ||
        display.entry.capabilities.read?.support === 'unsupported'
      ) {
        return { status: 'skipped' };
      }
      try {
        let committed = transfers.getCommittedFile(queueOwnerId, workRef);
        if (!committed) {
          const result = await transfers.runWork(queueOwnerId, workRef, {
            signal: context.signal,
            onProgress: (progress) => {
              context.reportControls(progress.controls);
              context.reportProgress(toRunningProgress(progress));
            },
          });
          if (result.status === 'skipped') return { status: 'skipped' };
          if (result.status === 'cancelled') return { status: 'cancelled' };
          if (result.status === 'paused') {
            context.reportProgress(toPausedProgress(result.completedBytes, result.totalBytes));
            return {
              status: 'paused',
              ...(result.error !== undefined ? { failure: toTaskFailure(result.error) } : {}),
            };
          }
          callbacks.emitDirectoryChanged({
            kind: 'added',
            parent: display.targetParent,
            entry: result.entry,
          });
          committed = transfers.getCommittedFile(queueOwnerId, workRef) ?? {
            itemId: workRef.itemId,
            targetEntry: result.entry,
            targetParent: display.targetParent,
            sourceSnapshot: result.sourceSnapshot,
            sourceDeleted: false,
          };
        }

        if (display.mode === 'move' && !committed.sourceDeleted) {
          const snap = committed.sourceSnapshot;
          const removeOptions: RemoveOptions = {
            ...(snap.revision !== undefined ? { expectedRevision: snap.revision } : {}),
            ...(snap.checksum !== undefined ? { expectedChecksum: snap.checksum } : {}),
            ...(snap.size !== undefined ? { expectedSize: snap.size } : {}),
          };
          try {
            await callbacks.deleteVerifiedSource(snap.ref, removeOptions, context.signal);
          } catch (error) {
            throw new SourceCleanupError(error);
          }
          transfers.markSourceDeleted(queueOwnerId, workRef);
          callbacks.emitDirectoryChanged({
            kind: 'removed',
            parent: snap.parent,
            ref: snap.ref,
          });
        }

        return { status: 'completed', result: committed.targetEntry };
      } catch (error) {
        if (toBrowserErrorCode(error) === 'Cancelled') return { status: 'cancelled' };
        throw error;
      }
    },
    pause: ({ workRef }) => {
      transfers.pauseWork(queueOwnerId, workRef);
    },
    cancel: ({ workRef }) => transfers.cancelWork(queueOwnerId, workRef),
    canRetry: ({ workRef }) => transfers.canRetryWork(queueOwnerId, workRef),
    retry: async () => {},
    release: ({ workRef }) => transfers.releaseWork(queueOwnerId, workRef),
    toFailure: (error) => toTaskFailure(error),
    onFailure: ({ display }, failure) => {
      if (failure.code === 'AuthRequired') {
        const connectionId =
          display.sourceProvider !== 'local' && display.targetProvider === 'local'
            ? display.sourceParent.connectionId
            : display.targetParent.connectionId;
        callbacks.emitAuthRequired(connectionId);
      }
    },
  };
}
