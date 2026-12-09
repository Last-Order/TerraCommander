export { assertNotCancelled, DecisionError, normalizeDecisionError } from './core/errors';
export type { CandidateDecision, ResolvedDecisionProfile } from './core/ports';
export type { DecisionProviderRegistry } from './core/registry';
export {
  DEFAULT_SELECTION_THRESHOLD,
  MAX_SELECTION_ENTRIES,
  planSelectionBatches,
  prepareSelectionCandidates,
  resolveSelectionResult,
} from './core/selection-planner';
export type {
  DecisionProfileRecord,
  DecisionProfileRepository,
} from './persistence/profile-repository';
