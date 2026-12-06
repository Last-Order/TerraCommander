import { createStore } from 'zustand/vanilla';
import type { TaskQueueViewClient, TaskQueueViewSnapshot } from '@renderer/tasks/task-types';
import type {
  CreateDirectoryTaskRequest,
  DeleteEntriesRequest,
  PasteEntriesRequest,
  PasteEntriesResponse,
  RenameTaskRequest,
  StorageDirectoryChange,
  StorageTaskEvent,
  StorageTaskGroupItem,
  StorageTaskItem,
  StorageTaskSnapshot,
  TaskProgress,
  TransferFromLocalDialogRequest,
  TransferFromLocalPathsRequest,
  TransferToLocalDirectoryRequest,
} from '@shared/tasks';
import type { DirectoryCache } from '../directory/state/directory-cache';
import type { DirectoryEffectsStore } from '../directory/state/directory-effects';
import { resultOf } from '../storage-client';

function ignoreCommandFailure(): void {
  // Task failures and state changes flow back through snapshot events.
}

/** Renderer view store and command bridge backed by the main-process task queue. */
export class StorageTaskClient implements TaskQueueViewClient<
  StorageTaskItem,
  StorageTaskGroupItem
> {
  readonly store = createStore<TaskQueueViewSnapshot<StorageTaskItem, StorageTaskGroupItem>>()(
    () => ({
      tasks: [],
      groups: [],
    }),
  );

  private readonly directoryCache: DirectoryCache;
  private readonly directoryEffects: DirectoryEffectsStore;
  private readonly onAuthRequired: () => void;

  constructor(options: {
    directoryCache: DirectoryCache;
    directoryEffects: DirectoryEffectsStore;
    onAuthRequired: () => void;
  }) {
    this.directoryCache = options.directoryCache;
    this.directoryEffects = options.directoryEffects;
    this.onAuthRequired = options.onAuthRequired;
  }

  connect(): () => void {
    const api = window.desktop.tasks;
    let settled = false;
    let liveSnapshotSeen = false;
    const unsubscribe = api.onEvent((event) => {
      if (settled) return;
      if (event.type === 'snapshot') liveSnapshotSeen = true;
      this.handleEvent(event);
    });
    void resultOf(api.getSnapshot())
      .then((snapshot) => {
        if (!settled && !liveSnapshotSeen) this.applySnapshot(snapshot);
      })
      .catch(ignoreCommandFailure);
    return () => {
      settled = true;
      unsubscribe();
    };
  }

  enqueueCreateDirectory(request: CreateDirectoryTaskRequest): Promise<boolean> {
    return resultOf(window.desktop.tasks.enqueueCreateDirectory(request));
  }

  enqueueRename(request: RenameTaskRequest): Promise<boolean> {
    return resultOf(window.desktop.tasks.enqueueRename(request));
  }

  enqueueDelete(request: DeleteEntriesRequest): Promise<boolean> {
    return resultOf(window.desktop.tasks.enqueueDelete(request));
  }

  getPathForFile(file: File): string {
    return window.desktop.tasks.getPathForFile(file);
  }

  transferFromLocalDialog(request: TransferFromLocalDialogRequest): Promise<PasteEntriesResponse> {
    return resultOf(window.desktop.tasks.transferFromLocalDialog(request));
  }

  transferFromLocalPaths(request: TransferFromLocalPathsRequest): Promise<PasteEntriesResponse> {
    return resultOf(window.desktop.tasks.transferFromLocalPaths(request));
  }

  transferToLocalDirectory(
    request: TransferToLocalDirectoryRequest,
  ): Promise<PasteEntriesResponse> {
    return resultOf(window.desktop.tasks.transferToLocalDirectory(request));
  }

  pasteEntries(request: PasteEntriesRequest): Promise<PasteEntriesResponse> {
    return resultOf(window.desktop.tasks.pasteEntries(request));
  }

  confirmTransfer(confirmationId: string): Promise<void> {
    return resultOf(window.desktop.tasks.confirmTransfer(confirmationId));
  }

  cancelTransferConfirmation(confirmationId: string): Promise<void> {
    return resultOf(window.desktop.tasks.cancelTransferConfirmation(confirmationId));
  }

  pause(taskId: number): Promise<void> {
    return resultOf(window.desktop.tasks.pause(taskId)).catch(ignoreCommandFailure);
  }

  resume(taskId: number): Promise<void> {
    return resultOf(window.desktop.tasks.resume(taskId)).catch(ignoreCommandFailure);
  }

  cancel(taskId: number): Promise<void> {
    return resultOf(window.desktop.tasks.cancel(taskId)).catch(ignoreCommandFailure);
  }

  retry(taskId: number): Promise<void> {
    return resultOf(window.desktop.tasks.retry(taskId)).catch(ignoreCommandFailure);
  }

  clearFinished(): Promise<void> {
    return resultOf(window.desktop.tasks.clearFinished()).catch(ignoreCommandFailure);
  }

  private handleEvent(event: StorageTaskEvent): void {
    switch (event.type) {
      case 'snapshot':
        this.applySnapshot(event.snapshot);
        return;
      case 'task-progress':
        this.applyTaskProgress(event.taskId, event.progress);
        return;
      case 'directory-changes':
        // TODO: Add batch apply support to DirectoryCache and useDirectoryListing
        // to avoid cloning the full directory entries Map once per change in large directories.
        for (const change of event.changes) this.applyDirectoryChange(change);
        return;
      case 'auth-required':
        this.onAuthRequired();
    }
  }

  private applySnapshot(snapshot: StorageTaskSnapshot): void {
    this.store.setState({ tasks: snapshot.tasks, groups: snapshot.groups });
    this.directoryEffects.apply(snapshot.directoryEffects);
  }

  private applyTaskProgress(taskId: number, progress: TaskProgress): void {
    this.store.setState((state) => {
      const index = state.tasks.findIndex((task) => task.id === taskId);
      if (index < 0) return state;
      const tasks = [...state.tasks];
      tasks[index] = { ...tasks[index]!, progress };
      return { tasks };
    });
  }

  private applyDirectoryChange(change: StorageDirectoryChange): void {
    switch (change.kind) {
      case 'renamed':
        try {
          this.directoryCache.rename(change);
        } catch {
          console.error('Could not apply the rename result; invalidating the directory cache.');
          this.directoryCache.invalidateConnection(change.parent.connectionId);
        }
        return;
      case 'removed':
        try {
          this.directoryCache.remove(change);
        } catch {
          console.error('Could not apply the deletion result; invalidating the directory cache.');
          this.directoryCache.invalidateConnection(change.parent.connectionId);
        }
        return;
      case 'added':
        try {
          this.directoryCache.add(change);
        } catch {
          console.error('Could not apply the upload result; invalidating the directory cache.');
          this.directoryCache.invalidateConnection(change.parent.connectionId);
        }
        return;
      case 'invalidate-connection':
        try {
          this.directoryCache.invalidateConnection(change.connectionId);
        } catch {
          console.error('Download directory refresh failed.');
        }
    }
  }
}
