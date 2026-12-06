import type { StorageDirectoryChange, StorageTaskEvent, StorageTaskSnapshot } from '@shared/tasks';

const eventFlushIntervalMs = 80;

export interface TaskEventCoalescerHost {
  getSnapshot(): StorageTaskSnapshot;
  isIdle(): boolean;
  emit(event: StorageTaskEvent): void;
}

/** Coalesces high-frequency queue snapshots and batches directory changes for renderer delivery. */
export class TaskEventCoalescer {
  private snapshotDirty = false;
  private pendingDirectoryChanges: StorageDirectoryChange[] = [];
  private lastFlushAt = -Infinity;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private microtaskPending = false;
  private wasIdle = true;
  private disposed = false;

  constructor(private readonly host: TaskEventCoalescerHost) {}

  onSnapshotChange(): void {
    if (this.disposed) return;
    this.snapshotDirty = true;
    const idle = this.host.isIdle();
    if (this.wasIdle !== idle) {
      this.flush();
      return;
    }
    this.schedule();
  }

  onDirectoryChanged(change: StorageDirectoryChange): void {
    if (this.disposed) return;
    this.pendingDirectoryChanges.push(change);
    this.schedule();
  }

  flush(): void {
    if (this.disposed) return;
    this.clearScheduled();
    if (!this.snapshotDirty && this.pendingDirectoryChanges.length === 0) return;

    this.lastFlushAt = performance.now();

    if (this.pendingDirectoryChanges.length > 0) {
      const changes = this.pendingDirectoryChanges;
      this.pendingDirectoryChanges = [];
      this.host.emit({ type: 'directory-changes', changes });
    }

    if (this.snapshotDirty) {
      this.snapshotDirty = false;
      this.wasIdle = this.host.isIdle();
      this.host.emit({ type: 'snapshot', snapshot: this.host.getSnapshot() });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearScheduled();
    this.snapshotDirty = false;
    this.pendingDirectoryChanges = [];
  }

  private schedule(): void {
    if (this.timer !== undefined || this.microtaskPending) return;
    const elapsed = performance.now() - this.lastFlushAt;
    if (elapsed >= eventFlushIntervalMs) {
      this.microtaskPending = true;
      queueMicrotask(() => {
        if (!this.microtaskPending) return;
        this.microtaskPending = false;
        this.flush();
      });
      return;
    }
    const delay = Math.max(0, eventFlushIntervalMs - elapsed);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.flush();
    }, delay);
    this.timer.unref();
  }

  private clearScheduled(): void {
    this.microtaskPending = false;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
