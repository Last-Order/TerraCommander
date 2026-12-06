import type {
  TaskGroup,
  TaskGroupDefinitions,
  TaskGroupOutcome,
  TaskGroupPreparation,
  TaskGroupRequest,
  TaskGroupState,
  TaskGroupSummary,
} from './types';

export function createEmptyGroupSummary(): TaskGroupSummary {
  return {
    total: 0,
    queued: 0,
    running: 0,
    paused: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
    skipped: 0,
  };
}

export function buildGroup<Definitions extends TaskGroupDefinitions>(
  id: number,
  request: TaskGroupRequest<Definitions>,
  summary: TaskGroupSummary,
  closed: boolean,
  phase: TaskGroupState['phase'],
  preparation: TaskGroupPreparation,
): TaskGroup<Definitions> {
  const sealed = closed && preparation.status !== 'queued' && preparation.status !== 'running';
  const preparationFailed = preparation.status === 'failed' || preparation.issues.length > 0;
  let outcome: TaskGroupOutcome;
  if (summary.failed || preparationFailed)
    outcome = summary.completed || summary.skipped ? 'partial' : 'failed';
  else if (summary.cancelled || preparation.status === 'cancelled')
    outcome = summary.completed || summary.skipped ? 'partial' : 'cancelled';
  else outcome = 'completed';
  const state: TaskGroupState = phase === 'settled' ? { phase: 'settled', outcome } : { phase };
  return {
    id,
    request,
    sealed,
    state,
    summary: { ...summary },
    preparation,
  };
}
