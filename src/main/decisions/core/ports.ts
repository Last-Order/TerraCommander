import type { StructuredLogger } from '@main/common/logger';
import type {
  DecisionModelId,
  DecisionProfileAttributes,
  DecisionProfileSecrets,
  DecisionProviderDescriptor,
  DecisionProviderId,
} from '@shared/decisions';
import type { Entry } from '@shared/storage';

export interface SelectionCandidate {
  readonly index: number;
  readonly name: string;
  readonly kind?: Entry['kind'] | undefined;
  readonly size?: number | undefined;
  readonly modifiedAt?: string | undefined;
  readonly mediaType?: string | undefined;
}

interface CandidateSelectionContext {
  readonly currentTimeIso: string;
  readonly timeZone: string;
  readonly directoryLabel?: string | undefined;
  readonly totalCount: number;
  readonly globalComparisonPreserved: boolean;
}

export interface CandidateSelectionInput {
  readonly query: string;
  readonly context: CandidateSelectionContext;
  /** Present when batching retains the full directory list for relative comparisons. */
  readonly allCandidates?: readonly SelectionCandidate[] | undefined;
  readonly targetCandidates: readonly SelectionCandidate[];
}

export interface CandidateDecision {
  readonly index: number;
  readonly selected: boolean;
  readonly probability?: number | undefined;
}

export interface CandidateSelectionBatchResult {
  readonly decisions: readonly CandidateDecision[];
}

export interface ResolvedDecisionProfile {
  readonly model: DecisionModelId;
  readonly provider: DecisionProviderId;
  readonly attributes: DecisionProfileAttributes;
  readonly secrets: DecisionProfileSecrets;
}

export interface DecisionProviderServices {
  readonly logger: StructuredLogger;
}

export interface DecisionProvider {
  readonly id: DecisionProviderId;
  evaluateSelection(
    profile: ResolvedDecisionProfile,
    input: CandidateSelectionInput,
    options: { threshold: number; signal?: AbortSignal | undefined },
  ): Promise<CandidateSelectionBatchResult>;
  verifyConnection(profile: ResolvedDecisionProfile, signal?: AbortSignal): Promise<void>;
  dispose(): Promise<void>;
}

export interface DecisionProviderRegistration {
  readonly descriptor: DecisionProviderDescriptor;
  readonly validateAttributes: (input: unknown) => DecisionProfileAttributes;
  readonly create: (
    services: DecisionProviderServices,
    signal: AbortSignal,
  ) => Promise<DecisionProvider>;
}
