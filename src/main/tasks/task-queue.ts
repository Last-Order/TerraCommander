import { isFinishedTask } from '@shared/task-selectors';
import {
  mergeResourceLocks,
  normalizeResourceLocks,
  TaskConflictLedger,
  type ResourceLocks,
} from './conflict-ledger';
import { TaskGroupCoordinator } from './group-coordinator';
import type {
  QueueTask,
  TaskDefinitions,
  TaskExecutionOutcome,
  TaskFailure,
  TaskGroup,
  TaskGroupDefinitions,
  TaskGroupHooks,
  TaskGroupOptions,
  TaskGroupRequest,
  TaskHandlers,
  TaskMembership,
  TaskProgress,
  TaskQueueChange,
  TaskQueueOptions,
  TaskQueueSnapshot,
  TaskRequest,
  TaskState,
  TaskType,
} from './types';

type StoreListener<Definitions extends TaskDefinitions, Groups extends TaskGroupDefinitions> = (
  state: TaskQueueSnapshot<Definitions, Groups>,
  previous: TaskQueueSnapshot<Definitions, Groups>,
  change: TaskQueueChange,
) => void;

interface CategoryQueue {
  ids: number[];
  head: number;
}

/** Domain-neutral priority queue with bounded category concurrency and cooperative cancellation. */
export class TaskQueue<
  Definitions extends TaskDefinitions,
  Groups extends TaskGroupDefinitions = TaskGroupDefinitions,
  Category extends string = string,
> {
  private state: TaskQueueSnapshot<Definitions, Groups> = { tasks: [], groups: [] };
  private readonly listeners = new Set<StoreListener<Definitions, Groups>>();
  readonly store = {
    getState: (): TaskQueueSnapshot<Definitions, Groups> => this.state,
    subscribe: (listener: StoreListener<Definitions, Groups>) => {
      this.listeners.add(listener);
      return () => {
        this.listeners.delete(listener);
      };
    },
  };

  private nextId = 0;
  private nextReservation = 0;
  private draining = false;
  private activeTaskCount = 0;
  private batchDepth = 0;
  private batchStartState: TaskQueueSnapshot<Definitions, Groups> | undefined;
  private batchDirty = false;
  private batchNeedsSync = false;
  private batchNeedsDrain = false;
  private batchChange: TaskQueueChange | undefined;
  private readonly concurrencyLimits: Record<Category, number>;
  private readonly running: Record<string, number> = {};
  private readonly queuedByCategory = new Map<Category, CategoryQueue>();
  private readonly taskIndexById = new Map<number, number>();
  private readonly conflicts = new TaskConflictLedger();
  private readonly taskLocks = new Map<number, ResourceLocks>();
  private readonly executions = new Map<number, symbol>();
  private readonly controllers = new Map<number, AbortController>();
  private readonly retrying = new Set<number>();
  private readonly retryRuns = new Map<number, Promise<void>>();
  private readonly taskRuns = new Map<number, Promise<void>>();
  private readonly groupCoordinator: TaskGroupCoordinator<Definitions, Groups>;
  private disposed = false;
  private disposal: Promise<void> | undefined;

  constructor(
    private readonly handlers: TaskHandlers<Definitions, Category>,
    options: TaskQueueOptions<Category>,
  ) {
    this.concurrencyLimits = { ...options.concurrencyLimits };
    for (const category of Object.keys(options.concurrencyLimits) as Category[]) {
      this.running[category] = 0;
      this.queuedByCategory.set(category, { ids: [], head: 0 });
    }
    this.groupCoordinator = new TaskGroupCoordinator({
      conflicts: this.conflicts,
      nextId: () => ++this.nextId,
      getGroups: () => this.state.groups,
      addGroup: (group) => this.addGroup(group),
      requestSync: () => this.requestSync(),
      batch: (run) => this.batch(run),
      subscribe: (listener) => this.store.subscribe(listener),
      enqueue: (request, membership) => this.enqueueInternal(request, membership),
      invokeHook: (id, hook) => this.invokeHook(id, hook),
      isDisposed: () => this.disposed,
    });
  }

  isIdle(): boolean {
    return this.activeTaskCount === 0 && !this.groupCoordinator.hasUnsettledGroups();
  }

  /** Coalesces multiple mutations into a single sync, drain, and subscriber notification. */
  batch<T>(run: () => T): T {
    const outermost = this.batchDepth === 0;
    if (outermost) {
      this.batchStartState = this.state;
      this.batchDirty = false;
      this.batchNeedsSync = false;
      this.batchNeedsDrain = false;
      this.batchChange = undefined;
    }
    this.batchDepth += 1;
    try {
      return run();
    } finally {
      this.batchDepth -= 1;
      if (outermost) {
        this.flushBatch();
      }
    }
  }

  /** Reserves resource locks before confirmation; atomically transfer via enqueue/createGroup or release. */
  reserve(locks: ResourceLocks): string | undefined {
    if (this.disposed) return undefined;
    const id = `res-${++this.nextReservation}`;
    return this.conflicts.reservePending(id, locks) ? id : undefined;
  }

  releaseReservation(reservationId: string): void {
    this.conflicts.releasePending(reservationId);
  }

  createGroup(
    request: TaskGroupRequest<Groups>,
    hooks: TaskGroupHooks<Definitions> = {},
    options?: TaskGroupOptions,
  ): number | undefined {
    return this.groupCoordinator.createGroup(request, hooks, options);
  }

  sealGroup(id: number): void {
    this.groupCoordinator.sealGroup(id);
  }

  /** Updates a category's concurrency limit and drains queued tasks if capacity increased. */
  setConcurrencyLimit(category: Category, limit: number): void {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(`Concurrency limit for ${category} must be a positive integer.`);
    }
    if (this.concurrencyLimits[category] === limit) return;
    this.concurrencyLimits[category] = limit;
    this.drain();
  }

  enqueue<Type extends TaskType<Definitions>>(
    request: TaskRequest<Definitions, Type>,
    membership: TaskMembership = {},
  ): boolean {
    return this.enqueueInternal(request, membership);
  }

  enqueueBatch<Type extends TaskType<Definitions>>(
    requests: readonly TaskRequest<Definitions, Type>[],
    membership: Pick<TaskMembership, 'groupId'> = {},
  ): number {
    if (this.disposed || requests.length === 0) return 0;
    return this.batch(() => {
      if (!this.canAdmitIntoGroup(membership.groupId)) return 0;
      const added: QueueTask<Definitions, Type>[] = [];
      let nextIndex = this.state.tasks.length;
      for (const request of requests) {
        const task = this.admitTask(request, membership, nextIndex);
        if (!task) continue;
        nextIndex += 1;
        added.push(task);
      }
      if (added.length > 0) {
        this.applyStatePatch({ tasks: [...this.state.tasks, ...added] });
        if (membership.groupId !== undefined) this.batchNeedsSync = true;
        this.batchNeedsDrain = true;
      }
      return added.length;
    });
  }

  private enqueueInternal<Type extends TaskType<Definitions>>(
    request: TaskRequest<Definitions, Type>,
    membership: TaskMembership & { allowSealed?: boolean } = {},
  ): boolean {
    if (this.disposed) return false;
    return this.batch(() => {
      if (!this.canAdmitIntoGroup(membership.groupId, membership.allowSealed)) return false;
      const task = this.admitTask(request, membership, this.state.tasks.length);
      if (!task) return false;
      this.applyStatePatch({ tasks: [...this.state.tasks, task] });
      if (membership.groupId !== undefined) this.batchNeedsSync = true;
      this.batchNeedsDrain = true;
      return true;
    });
  }

  private canAdmitIntoGroup(groupId: number | undefined, allowSealed = false): boolean {
    if (groupId === undefined) return true;
    const group = this.state.groups.find((item) => item.id === groupId);
    return group !== undefined && (!group.sealed || allowSealed);
  }

  private admitTask<Type extends TaskType<Definitions>>(
    request: TaskRequest<Definitions, Type>,
    membership: TaskMembership,
    index: number,
  ): QueueTask<Definitions, Type> | undefined {
    if (
      membership.memberKey &&
      membership.groupId !== undefined &&
      this.groupCoordinator.hasMember(membership.groupId, membership.memberKey)
    ) {
      return undefined;
    }
    const keys =
      request.resources ?? this.handlers[request.type].conflictKeys?.(request.input) ?? [];
    const pendingLocks = membership.reservationId
      ? this.conflicts.getPendingLocks(membership.reservationId)
      : undefined;
    if (membership.reservationId && !pendingLocks) return undefined;
    const mergedLocks = pendingLocks
      ? mergeResourceLocks(pendingLocks, keys)
      : normalizeResourceLocks(keys);
    if (
      this.conflicts.hasConflicts(mergedLocks, {
        ownGroup: membership.groupId,
        ignoreReservation: membership.reservationId,
      })
    ) {
      return undefined;
    }

    const taskId = ++this.nextId;
    if (membership.reservationId) {
      if (
        !this.conflicts.transferPendingToTask(
          membership.reservationId,
          taskId,
          keys,
          membership.groupId,
        )
      ) {
        return undefined;
      }
    } else {
      this.conflicts.reserveTask(taskId, mergedLocks);
    }

    const task: QueueTask<Definitions, Type> = {
      id: taskId,
      request,
      status: 'queued',
      ...(membership.groupId !== undefined ? { groupId: membership.groupId } : {}),
      ...(membership.memberKey !== undefined ? { memberKey: membership.memberKey } : {}),
    };
    this.taskLocks.set(task.id, mergedLocks);
    this.taskIndexById.set(task.id, index);
    this.activeTaskCount += 1;
    if (membership.groupId !== undefined) {
      this.groupCoordinator.registerMember(membership.groupId, membership.memberKey);
      this.groupCoordinator.onTaskAdded(membership.groupId, 'queued');
    }
    this.pushQueued(task.request.type, task.id);
    return task;
  }

  clearFinished(): void {
    this.batch(() => {
      const { finishedGroupIds } = this.groupCoordinator.clearFinished();
      const removable = (task: QueueTask<Definitions>) =>
        isFinishedTask(task) && (task.groupId === undefined || finishedGroupIds.has(task.groupId));
      for (const task of this.state.tasks) {
        if (!removable(task)) continue;
        this.taskLocks.delete(task.id);
        if (task.groupId !== undefined) continue;
        void this.handlers[task.request.type].release?.(task.request.input).catch(() => {
          console.error('Task resource release failed.', { taskId: task.id });
        });
      }
      const nextTasks = this.state.tasks.filter((task) => !removable(task));
      const nextGroups = this.state.groups.filter((group) => !finishedGroupIds.has(group.id));
      this.taskIndexById.clear();
      for (let index = 0; index < nextTasks.length; index += 1) {
        this.taskIndexById.set(nextTasks[index]!.id, index);
      }
      this.applyStatePatch({ tasks: nextTasks, groups: nextGroups });
    });
  }

  canRetry(task: QueueTask<Definitions>): boolean {
    return (
      !this.retrying.has(task.id) &&
      task.status === 'failed' &&
      this.groupCoordinator.canRetryMember(task.groupId) &&
      !this.disposed &&
      (this.handlers[task.request.type].canRetry?.(task.request.input) ?? true) &&
      this.handlers[task.request.type].retry !== undefined
    );
  }

  retry(id: number): Promise<void> {
    const run = this.executeRetry(id).finally(() => {
      if (this.retryRuns.get(id) === run) this.retryRuns.delete(id);
    });
    this.retryRuns.set(id, run);
    return run;
  }

  private async executeRetry(id: number): Promise<void> {
    const task = this.findTask(id);
    if (!task || !this.canRetry(task)) return;
    const handler = this.handlers[task.request.type];
    const keys =
      this.taskLocks.get(id) ??
      task.request.resources ??
      handler.conflictKeys?.(task.request.input) ??
      [];
    const extraConflicts = this.groupCoordinator.extraRetryConflicts(task.groupId);
    const combined = mergeResourceLocks(keys, extraConflicts);
    if (this.conflicts.hasConflicts(combined, { ownGroup: task.groupId })) return;
    this.batch(() => {
      this.groupCoordinator.reopenForRetry(task.groupId);
      this.conflicts.reserveTask(id, keys);
      this.retrying.add(id);
      this.pushQueued(task.request.type, id);
      this.update({ id, request: task.request, status: 'queued' });
    });
    try {
      await handler.retry?.(task.request.input);
      if (this.disposed) {
        this.finish({ id, request: task.request, status: 'cancelled' });
        return;
      }
      this.update({ id, request: task.request, status: 'queued' });
    } catch (error) {
      this.finish({
        id,
        request: task.request,
        status: 'failed',
        failure: handler.toFailure(error),
      });
    } finally {
      this.retrying.delete(id);
    }
    this.drain();
  }

  supportsControl(task: QueueTask<Definitions>, control: 'pause' | 'cancel'): boolean {
    return this.handlers[task.request.type][control] !== undefined;
  }

  canCancel(task: QueueTask<Definitions>): boolean {
    return (
      !this.retrying.has(task.id) &&
      !isFinishedTask(task) &&
      task.controlRequest === undefined &&
      (task.status !== 'running' || task.controls.cancellable) &&
      this.supportsControl(task, 'cancel')
    );
  }

  canPause(task: QueueTask<Definitions>): boolean {
    return (
      task.status === 'running' &&
      task.controlRequest === undefined &&
      task.controls.pausable &&
      this.supportsControl(task, 'pause')
    );
  }

  async pause(id: number): Promise<void> {
    const task = this.findTask(id);
    if (!task || task.status !== 'running' || !this.canPause(task)) return;
    const execution = this.executions.get(id);
    this.updateRunning(task, { controlRequest: 'pause' });
    try {
      await this.handlers[task.request.type].pause?.(task.request.input);
    } catch {
      const current = this.findTask(id);
      if (current?.status === 'running' && this.executions.get(id) === execution)
        this.updateRunning(current, { controlRequest: undefined });
    }
  }

  canResume(task: QueueTask<Definitions>): boolean {
    return task.status === 'paused' && task.controlRequest === undefined;
  }

  resume(id: number): void {
    if (this.disposed) return;
    const task = this.findTask(id);
    if (!task || task.status !== 'paused' || !this.canResume(task)) return;
    this.batch(() => {
      this.pushQueued(task.request.type, id);
      this.update({
        id: task.id,
        request: task.request,
        status: 'queued',
        ...(task.progress ? { progress: task.progress } : {}),
      });
      this.batchNeedsDrain = true;
    });
  }

  async cancel(id: number): Promise<void> {
    const task = this.findTask(id);
    if (
      !task ||
      (task.status !== 'queued' && task.status !== 'paused' && task.status !== 'running') ||
      !this.canCancel(task)
    )
      return;
    const execution = this.executions.get(id);
    this.controllers.get(id)?.abort();
    if (task.status === 'running') this.updateRunning(task, { controlRequest: 'cancel' });
    else
      this.update({
        id: task.id,
        request: task.request,
        status: task.status,
        controlRequest: 'cancel',
        ...(task.progress ? { progress: task.progress } : {}),
      });
    try {
      await this.handlers[task.request.type].cancel?.(task.request.input);
      if (task.status !== 'running')
        this.finish({ id, request: task.request, status: 'cancelled' });
    } catch (error) {
      if (task.status !== 'running')
        this.finish({
          id,
          request: task.request,
          status: 'failed',
          failure: this.handlers[task.request.type].toFailure(error),
        });
      else {
        const current = this.findTask(id);
        if (current?.status === 'running' && this.executions.get(id) === execution)
          this.updateRunning(current, { controlRequest: undefined });
      }
    } finally {
      this.drain();
    }
  }

  dispose(): Promise<void> {
    this.disposal ??= this.disposeQueue();
    return this.disposal;
  }

  private async disposeQueue(): Promise<void> {
    this.disposed = true;
    await Promise.allSettled([
      this.groupCoordinator.disposePreparations(),
      ...this.state.tasks
        .filter((task) => !isFinishedTask(task))
        .map((task) => this.cancel(task.id)),
    ]);
    await Promise.allSettled(this.taskRuns.values());
    await Promise.allSettled(this.retryRuns.values());
    await Promise.allSettled(
      this.state.tasks.filter((task) => !isFinishedTask(task)).map((task) => this.cancel(task.id)),
    );
    await this.groupCoordinator.waitForSettlementsAndRelease();
    await Promise.all(
      this.state.tasks
        .filter(
          (task) =>
            task.groupId === undefined || !this.groupCoordinator.hasReleaseHook(task.groupId),
        )
        .map((task) =>
          this.invokeHook(task.id, () =>
            this.handlers[task.request.type].release?.(task.request.input),
          ),
        ),
    );
  }

  private findTask(id: number): QueueTask<Definitions> | undefined {
    const index = this.taskIndexById.get(id);
    return index === undefined ? undefined : this.state.tasks[index];
  }

  private pushQueued(type: TaskType<Definitions>, taskId: number): void {
    const category = this.handlers[type].category;
    let queue = this.queuedByCategory.get(category);
    if (!queue) {
      queue = { ids: [], head: 0 };
      this.queuedByCategory.set(category, queue);
    }
    queue.ids.push(taskId);
  }

  private addGroup(group: TaskGroup<Groups>): void {
    this.batch(() => {
      this.applyStatePatch({ groups: [...this.state.groups, group] });
    });
  }

  private requestSync(): void {
    this.batch(() => {
      this.batchNeedsSync = true;
    });
  }

  private applyStatePatch(
    patch: Partial<TaskQueueSnapshot<Definitions, Groups>>,
    change: TaskQueueChange = { kind: 'snapshot' },
  ): void {
    this.state = {
      tasks: patch.tasks ?? this.state.tasks,
      groups: patch.groups ?? this.state.groups,
    };
    if (!this.batchDirty) {
      this.batchChange = change;
    } else if (
      this.batchChange?.kind !== 'task-progress' ||
      change.kind !== 'task-progress' ||
      this.batchChange.taskId !== change.taskId
    ) {
      this.batchChange = { kind: 'snapshot' };
    }
    this.batchDirty = true;
  }

  private flushBatch(): void {
    const finalizeCandidates: number[] = [];
    const settleCandidates: number[] = [];

    while (this.batchNeedsSync || this.batchNeedsDrain) {
      if (this.batchNeedsSync) {
        this.batchNeedsSync = false;
        const synced = this.groupCoordinator.computeSync();
        if (synced.changed) {
          this.applyStatePatch({ groups: synced.groups });
        }
        finalizeCandidates.push(...synced.finalizeCandidates);
        settleCandidates.push(...synced.settleCandidates);
      }
      if (this.batchNeedsDrain) {
        this.batchNeedsDrain = false;
        this.drainInBatch();
      }
    }

    const startState = this.batchStartState;
    const dirty = this.batchDirty;
    const change = this.batchChange ?? { kind: 'snapshot' };
    this.batchStartState = undefined;
    this.batchDirty = false;
    this.batchChange = undefined;

    if (dirty && startState) {
      for (const listener of [...this.listeners]) {
        listener(this.state, startState, change);
      }
    }

    for (const id of finalizeCandidates) {
      this.groupCoordinator.runFinalize(id);
    }
    for (const id of settleCandidates) {
      this.groupCoordinator.startSettle(id);
    }
  }

  private update(task: QueueTask<Definitions>, change?: TaskQueueChange): void {
    this.batch(() => {
      const index = this.taskIndexById.get(task.id);
      if (index === undefined) return;
      const previous = this.state.tasks[index]!;
      const updated: QueueTask<Definitions> =
        previous.groupId === undefined && previous.memberKey === undefined
          ? task
          : ({
              ...task,
              ...(previous.groupId !== undefined ? { groupId: previous.groupId } : {}),
              ...(previous.memberKey !== undefined ? { memberKey: previous.memberKey } : {}),
            } as QueueTask<Definitions>);
      const nextTasks = this.state.tasks.slice();
      nextTasks[index] = updated;
      if (previous.status !== updated.status) {
        const wasFinished = isFinishedTask(previous);
        const nowFinished = isFinishedTask(updated);
        if (!wasFinished && nowFinished) this.activeTaskCount -= 1;
        else if (wasFinished && !nowFinished) this.activeTaskCount += 1;
        if (updated.groupId !== undefined) {
          this.groupCoordinator.onTaskStatusChanged(
            updated.groupId,
            previous.status,
            updated.status,
          );
          this.batchNeedsSync = true;
        }
      }
      this.applyStatePatch({ tasks: nextTasks }, change);
    });
  }

  private updateRunning(
    task: QueueTask<Definitions>,
    changes: Partial<Extract<TaskState<unknown>, { status: 'running' }>> & {
      progress?: TaskProgress;
    },
    change?: TaskQueueChange,
  ): void {
    if (task.status !== 'running') return;
    this.update(
      {
        id: task.id,
        request: task.request,
        status: 'running',
        controls: task.controls,
        ...(task.controlRequest ? { controlRequest: task.controlRequest } : {}),
        ...(task.progress ? { progress: task.progress } : {}),
        ...changes,
      },
      change,
    );
  }

  private async invokeHook(taskId: number, hook: () => void | Promise<void>): Promise<void> {
    try {
      await hook();
    } catch {
      // Never expose provider errors or turn an already successful write into a failed task.
      console.error('Task result callback failed.', { taskId });
    }
  }

  private async execute<Type extends TaskType<Definitions>>(
    task: QueueTask<Definitions, Type>,
  ): Promise<void> {
    const handler = this.handlers[task.request.type];
    const input = task.request.input;
    const execution = Symbol();
    const controller = new AbortController();
    this.controllers.set(task.id, controller);
    this.executions.set(task.id, execution);
    this.update({
      id: task.id,
      request: task.request,
      status: 'running',
      controls: { cancellable: handler.cancel !== undefined, pausable: false },
      ...(task.progress ? { progress: task.progress } : {}),
    });
    let outcome: TaskExecutionOutcome<Definitions[Type]['result']>;
    try {
      outcome = await handler.execute(input, {
        taskId: task.id,
        signal: controller.signal,
        ...(task.groupId !== undefined ? { groupId: task.groupId } : {}),
        reportProgress: (progress) => {
          const current = this.findTask(task.id);
          if (current?.status === 'running' && this.executions.get(task.id) === execution) {
            this.updateRunning(current, { progress }, { kind: 'task-progress', taskId: task.id });
          }
        },
        reportControls: (controls) => {
          const current = this.findTask(task.id);
          if (
            current?.status === 'running' &&
            this.executions.get(task.id) === execution &&
            (current.controls.cancellable !== controls.cancellable ||
              current.controls.pausable !== controls.pausable)
          )
            this.updateRunning(current, { controls });
        },
      });
    } catch (error) {
      let failure: TaskFailure;
      try {
        failure = handler.toFailure(error);
      } catch {
        console.error('Task error mapping failed.', { taskId: task.id });
        failure = { code: 'unknown', message: { key: 'tasks:unknownError' } };
      }
      await this.invokeHook(task.id, () => handler.onFailure?.(input, failure));
      this.finish({ id: task.id, request: task.request, status: 'failed', failure });
      return;
    }
    switch (outcome.status) {
      case 'failed':
        await this.invokeHook(task.id, () => handler.onFailure?.(input, outcome.failure));
        this.finish({
          id: task.id,
          request: task.request,
          status: 'failed',
          failure: outcome.failure,
        });
        return;
      case 'paused': {
        if (outcome.failure) {
          const failure = outcome.failure;
          await this.invokeHook(task.id, () => handler.onFailure?.(input, failure));
        }
        const current = this.findTask(task.id);
        if (current)
          this.update({
            id: task.id,
            request: task.request,
            status: 'paused',
            ...(current.progress ? { progress: current.progress } : {}),
            ...(outcome.failure ? { failure: outcome.failure } : {}),
          });
        return;
      }
      case 'cancelled':
      case 'skipped':
        this.finish({ id: task.id, request: task.request, status: outcome.status });
        return;
      case 'completed':
        await this.invokeHook(task.id, () => handler.onSuccess?.(input, outcome.result));
        this.finish({
          id: task.id,
          request: task.request,
          status: outcome.status,
          result: outcome.result,
        });
    }
  }

  private finish(task: QueueTask<Definitions>): void {
    this.conflicts.releaseTask(task.id);
    this.executions.delete(task.id);
    this.controllers.delete(task.id);
    this.update(task);
  }

  private drain(): void {
    this.batch(() => {
      this.batchNeedsDrain = true;
    });
  }

  private drainInBatch(): void {
    if (this.draining || this.disposed) return;
    this.draining = true;
    this.batchDepth += 1;
    try {
      let task: QueueTask<Definitions> | undefined;
      while ((task = this.nextRunnable())) {
        const category = this.handlers[task.request.type].category;
        const taskId = task.id;
        this.running[category] = (this.running[category] ?? 0) + 1;
        const execution: Promise<void> = this.execute(task).finally(() => {
          if (this.taskRuns.get(taskId) === execution) this.taskRuns.delete(taskId);
          this.running[category] = (this.running[category] ?? 1) - 1;
          this.drain();
        });
        this.taskRuns.set(task.id, execution);
      }
    } finally {
      this.batchDepth -= 1;
      this.draining = false;
    }
  }

  private nextRunnable(): QueueTask<Definitions> | undefined {
    for (const [category, queue] of this.queuedByCategory) {
      const running = this.running[category] ?? 0;
      if (running >= this.concurrencyLimits[category]) continue;
      const deferred: number[] = [];
      let next: QueueTask<Definitions> | undefined;
      while (queue.head < queue.ids.length) {
        const id = queue.ids[queue.head++]!;
        const task = this.findTask(id);
        if (!task || task.status !== 'queued' || task.controlRequest !== undefined) continue;
        if (this.retrying.has(id)) {
          deferred.push(id);
          continue;
        }
        next = task;
        break;
      }
      for (let index = deferred.length - 1; index >= 0; index -= 1) {
        queue.ids[--queue.head] = deferred[index]!;
      }
      if (
        (next && queue.head > 64 && queue.head * 2 >= queue.ids.length) ||
        (!next && queue.head > 0)
      ) {
        queue.ids = queue.ids.slice(queue.head);
        queue.head = 0;
      }
      if (next) return next;
    }
    return undefined;
  }
}
