import { isFinishedGroup } from '@shared/task-selectors';
import {
  mergeResourceLocks,
  normalizeResourceLocks,
  type ResourceLocks,
  type TaskConflictLedger,
} from './conflict-ledger';
import { TaskGroupPreparations } from './group-preparations';
import { buildGroup, createEmptyGroupSummary } from './group-summary';
import type {
  TaskDefinitions,
  TaskFailure,
  TaskGroup,
  TaskGroupDefinitions,
  TaskGroupHooks,
  TaskGroupOptions,
  TaskGroupPreparation,
  TaskGroupRequest,
  TaskGroupState,
  TaskGroupSummary,
  TaskMembership,
  TaskRequest,
  TaskStatus,
} from './types';

interface GroupRecord<Definitions extends TaskDefinitions> {
  closed: boolean;
  finalized: boolean;
  phase: TaskGroupState['phase'];
  hooks: TaskGroupHooks<Definitions>;
  preparation: TaskGroupPreparation;
  members: Set<string>;
  locks: ResourceLocks;
  summary: TaskGroupSummary;
  dirty: boolean;
}

export interface GroupSyncResult<Groups extends TaskGroupDefinitions> {
  groups: readonly TaskGroup<Groups>[];
  changed: boolean;
  finalizeCandidates: number[];
  settleCandidates: number[];
}

interface GroupCoordinatorDeps<
  Definitions extends TaskDefinitions,
  Groups extends TaskGroupDefinitions,
> {
  conflicts: TaskConflictLedger;
  nextId(): number;
  getGroups(): readonly TaskGroup<Groups>[];
  addGroup(group: TaskGroup<Groups>): void;
  requestSync(): void;
  batch<T>(run: () => T): T;
  subscribe(listener: () => void): () => void;
  enqueue(
    request: TaskRequest<Definitions>,
    membership: TaskMembership & { allowSealed?: boolean },
  ): boolean;
  invokeHook(id: number, hook: () => void | Promise<void>): Promise<void>;
  isDisposed(): boolean;
}

/** Coordinates group preparation, backpressure, settlement, and resource release. */
export class TaskGroupCoordinator<
  Definitions extends TaskDefinitions,
  Groups extends TaskGroupDefinitions,
> {
  private readonly records = new Map<number, GroupRecord<Definitions>>();
  private readonly preparations = new TaskGroupPreparations();
  private readonly settlements = new Map<number, Promise<void>>();

  constructor(private readonly deps: GroupCoordinatorDeps<Definitions, Groups>) {}

  createGroup(
    request: TaskGroupRequest<Groups>,
    hooks: TaskGroupHooks<Definitions> = {},
    options: TaskGroupOptions = {},
  ): number | undefined {
    if (this.deps.isDisposed()) return undefined;
    const resources = request.resources ?? [];
    const pendingLocks = options.reservationId
      ? this.deps.conflicts.getPendingLocks(options.reservationId)
      : undefined;
    if (options.reservationId && !pendingLocks) return undefined;
    const mergedLocks = pendingLocks
      ? mergeResourceLocks(pendingLocks, resources)
      : normalizeResourceLocks(resources);
    if (
      this.deps.conflicts.hasConflicts(mergedLocks, {
        ignoreReservation: options.reservationId,
      })
    ) {
      return undefined;
    }
    const id = this.deps.nextId();
    if (options.reservationId) {
      if (!this.deps.conflicts.transferPendingToGroup(options.reservationId, id, resources)) {
        return undefined;
      }
    } else {
      this.deps.conflicts.reserveGroup(id, mergedLocks);
    }
    const preparation: TaskGroupPreparation = {
      status: hooks.prepare ? 'queued' : 'completed',
      issues: [],
    };
    const summary = createEmptyGroupSummary();
    this.records.set(id, {
      closed: false,
      finalized: false,
      phase: 'active',
      hooks,
      preparation,
      members: new Set(),
      locks: mergedLocks,
      summary,
      dirty: false,
    });
    const group = buildGroup(id, request, summary, false, 'active', preparation);
    this.deps.batch(() => {
      this.deps.addGroup(group);
      if (hooks.prepare) this.preparations.enqueue((signal) => this.prepareGroup(id, signal));
    });
    return id;
  }

  sealGroup(id: number): void {
    const record = this.records.get(id);
    if (!record) return;
    record.closed = true;
    record.dirty = true;
    this.deps.requestSync();
  }

  hasMember(groupId: number, memberKey: string): boolean {
    return this.records.get(groupId)?.members.has(memberKey) ?? false;
  }

  registerMember(groupId: number, memberKey: string | undefined): void {
    if (memberKey) this.records.get(groupId)?.members.add(memberKey);
  }

  onTaskAdded(groupId: number, status: TaskStatus): void {
    const record = this.records.get(groupId);
    if (!record) return;
    record.summary.total += 1;
    record.summary[status] += 1;
    record.dirty = true;
  }

  onTaskStatusChanged(groupId: number, previous: TaskStatus, next: TaskStatus): void {
    if (previous === next) return;
    const record = this.records.get(groupId);
    if (!record) return;
    record.summary[previous] -= 1;
    record.summary[next] += 1;
    record.dirty = true;
  }

  hasUnsettledGroups(): boolean {
    for (const record of this.records.values()) {
      if (record.phase !== 'settled') return true;
    }
    return false;
  }

  waitForCapacity(groupId: number, signal: AbortSignal, limit = 64): Promise<void> {
    const available = () => {
      const record = this.records.get(groupId);
      if (!record) return true;
      return record.summary.queued + record.summary.running + record.summary.paused < limit;
    };
    if (signal.aborted) return Promise.reject(new Error('Task cancelled'));
    if (available()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        unsubscribe();
        signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        cleanup();
        reject(new Error('Task cancelled'));
      };
      const unsubscribe = this.deps.subscribe(() => {
        if (available()) {
          cleanup();
          resolve();
        }
      });
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  canRetryMember(groupId: number | undefined): boolean {
    if (groupId === undefined) return true;
    return this.records.get(groupId)?.phase !== 'settling';
  }

  extraRetryConflicts(groupId: number | undefined): ResourceLocks {
    if (groupId === undefined) return [];
    const record = this.records.get(groupId);
    if (record?.phase !== 'settled') return [];
    return record.locks;
  }

  reopenForRetry(groupId: number | undefined): void {
    if (groupId === undefined) return;
    const record = this.records.get(groupId);
    if (!record) return;
    record.phase = 'active';
    record.finalized = false;
    record.dirty = true;
    this.deps.conflicts.reserveGroup(groupId, record.locks);
  }

  hasReleaseHook(groupId: number): boolean {
    return this.records.get(groupId)?.hooks.release !== undefined;
  }

  clearFinished(): { finishedGroupIds: Set<number> } {
    const finishedGroupIds = new Set(
      this.deps
        .getGroups()
        .filter(isFinishedGroup)
        .map((group) => group.id),
    );
    for (const id of finishedGroupIds) {
      const record = this.records.get(id);
      if (record?.hooks.release) void this.deps.invokeHook(id, () => record.hooks.release?.());
      this.records.delete(id);
      this.deps.conflicts.releaseGroup(id);
    }
    return { finishedGroupIds };
  }

  computeSync(): GroupSyncResult<Groups> {
    const currentGroups = this.deps.getGroups();
    const finalizeCandidates: number[] = [];
    const settleCandidates: number[] = [];
    let changed = false;
    const nextGroups = currentGroups.map((previous) => {
      const record = this.records.get(previous.id);
      if (!record || !record.dirty) return previous;
      record.dirty = false;
      changed = true;
      let group = buildGroup(
        previous.id,
        previous.request,
        record.summary,
        record.closed,
        record.phase,
        record.preparation,
      );
      const allFinished =
        record.summary.queued === 0 && record.summary.running === 0 && record.summary.paused === 0;
      if (record.phase === 'active' && group.sealed && allFinished) {
        if (!record.finalized && record.hooks.finalize) {
          record.finalized = true;
          finalizeCandidates.push(group.id);
        } else {
          record.phase = 'settling';
          group = buildGroup(
            previous.id,
            previous.request,
            record.summary,
            record.closed,
            'settling',
            record.preparation,
          );
          settleCandidates.push(group.id);
        }
      }
      return group;
    });
    return {
      groups: changed ? nextGroups : currentGroups,
      changed,
      finalizeCandidates,
      settleCandidates,
    };
  }

  runFinalize(id: number): void {
    const record = this.records.get(id);
    if (!record || !record.hooks.finalize) return;
    let enqueued = false;
    try {
      record.hooks.finalize({
        groupId: id,
        enqueue: (request, memberKey) => {
          const added = this.deps.enqueue(request, {
            groupId: id,
            ...(memberKey !== undefined ? { memberKey } : {}),
            allowSealed: true,
          });
          if (added) enqueued = true;
          return added;
        },
      });
    } catch {
      console.error('Task group finalize hook failed.', { groupId: id });
    }
    if (!enqueued) {
      record.dirty = true;
      this.deps.requestSync();
    }
  }

  startSettle(id: number): void {
    const pending = this.settleGroup(id).finally(() => this.settlements.delete(id));
    this.settlements.set(id, pending);
  }

  disposePreparations(): Promise<void> {
    return this.preparations.dispose();
  }

  async waitForSettlementsAndRelease(): Promise<void> {
    await Promise.allSettled(this.settlements.values());
    await Promise.all(
      [...this.records].map(([id, record]) =>
        this.deps.invokeHook(id, () => record.hooks.release?.()),
      ),
    );
  }

  private async prepareGroup(id: number, signal: AbortSignal): Promise<void> {
    const record = this.records.get(id);
    if (!record) return;
    const active = () => !signal.aborted && record.preparation.status === 'running';
    record.preparation = { status: signal.aborted ? 'cancelled' : 'running', issues: [] };
    record.dirty = true;
    this.deps.requestSync();
    try {
      if (!signal.aborted) {
        await record.hooks.prepare?.({
          groupId: id,
          signal,
          enqueue: async (request, memberKey) => {
            if (!active()) return false;
            if (memberKey && this.hasMember(id, memberKey)) return true;
            await this.waitForCapacity(id, signal);
            if (!active()) return false;
            return this.deps.enqueue(request, { groupId: id, ...(memberKey ? { memberKey } : {}) });
          },
          reportIssue: (issue) => {
            if (!active()) return;
            record.preparation = {
              ...record.preparation,
              issues: [...record.preparation.issues, issue],
            };
            record.dirty = true;
            this.deps.requestSync();
          },
        });
      }
      record.preparation = {
        ...record.preparation,
        status: signal.aborted ? 'cancelled' : 'completed',
      };
    } catch (error) {
      if (signal.aborted) {
        record.preparation = { ...record.preparation, status: 'cancelled' };
      } else {
        let failure: TaskFailure = { code: 'unknown', message: { key: 'tasks:unknownError' } };
        try {
          failure = record.hooks.toFailure?.(error) ?? failure;
        } catch {
          console.error('Task group preparation error mapping failed.', { groupId: id });
        }
        record.preparation = { ...record.preparation, status: 'failed', failure };
        await this.deps.invokeHook(id, () => record.hooks.onPreparationFailure?.(failure));
      }
    } finally {
      record.closed = true;
      record.dirty = true;
      this.deps.requestSync();
    }
  }

  private async settleGroup(id: number): Promise<void> {
    const record = this.records.get(id);
    if (!record) return;
    if (record.hooks.onSettled) await this.deps.invokeHook(id, () => record.hooks.onSettled?.());
    record.phase = 'settled';
    record.dirty = true;
    this.deps.conflicts.releaseGroup(id);
    this.deps.requestSync();
  }
}
