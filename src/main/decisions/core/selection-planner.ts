import {
  defaultDecisionContextFields,
  type DecisionContextField,
  type DecisionModelDescriptor,
  type DecisionSelectionEntry,
  type DecisionSelectionResult,
} from '@shared/decisions';
import { DecisionError } from './errors';
import type { CandidateDecision, SelectionCandidate } from './ports';

export const DEFAULT_SELECTION_THRESHOLD = 0.5;
export const MAX_SELECTION_ENTRIES = 5_000;
const CONTEXT_TOKEN_SAFETY_RATIO = 0.65;
const QUESTION_OVERHEAD_TOKENS = 28;
const PROMPT_HEADER_TOKENS = 350;

interface PreparedSelectionCandidates {
  readonly candidates: readonly SelectionCandidate[];
  readonly locatorByIndex: ReadonlyMap<number, string>;
}

interface PlannedSelectionBatch {
  readonly targetCandidates: readonly SelectionCandidate[];
  readonly includeAllCandidates: boolean;
}

interface SelectionBatchPlan {
  readonly batches: readonly PlannedSelectionBatch[];
  readonly globalComparisonPreserved: boolean;
}

export function prepareSelectionCandidates(
  entries: readonly DecisionSelectionEntry[],
  contextFields: readonly DecisionContextField[] = defaultDecisionContextFields,
): PreparedSelectionCandidates {
  const included = new Set(contextFields);
  const includeKind = included.has('kind');
  const includeSize = included.has('size');
  const includeModifiedAt = included.has('modifiedAt');
  const includeMediaType = included.has('mediaType');

  const candidates: SelectionCandidate[] = [];
  const locatorByIndex = new Map<number, string>();

  for (const [offset, entry] of entries.entries()) {
    const index = offset + 1;
    locatorByIndex.set(index, entry.locator);
    candidates.push({
      index,
      name: entry.name,
      ...(includeKind ? { kind: entry.kind } : {}),
      ...(includeSize && entry.size !== undefined ? { size: entry.size } : {}),
      ...(includeModifiedAt && entry.modifiedAt !== undefined
        ? { modifiedAt: entry.modifiedAt }
        : {}),
      ...(includeMediaType && entry.mediaType !== undefined ? { mediaType: entry.mediaType } : {}),
    });
  }

  return { candidates, locatorByIndex };
}

/** Conservative UTF-8-aware token estimate so CJK filenames do not undercount context usage. */
function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 2.5);
}

function estimateCandidateTokens(candidate: SelectionCandidate): number {
  return estimateTextTokens(JSON.stringify(candidate));
}

function estimateQuestionTokens(candidate: SelectionCandidate): number {
  return QUESTION_OVERHEAD_TOKENS + estimateTextTokens(candidate.name);
}

export function planSelectionBatches(
  candidates: readonly SelectionCandidate[],
  query: string,
  model: DecisionModelDescriptor,
): SelectionBatchPlan {
  if (candidates.length === 0) {
    return { batches: [], globalComparisonPreserved: true };
  }
  if (candidates.length > MAX_SELECTION_ENTRIES) {
    throw new DecisionError('DecisionRequestTooLarge');
  }

  const maxTokens = Math.max(1, Math.floor(model.maxContextTokens * CONTEXT_TOKEN_SAFETY_RATIO));
  const baseTokens = PROMPT_HEADER_TOKENS + estimateTextTokens(query);
  const candidateTokenCounts = candidates.map(estimateCandidateTokens);
  const questionTokenCounts = candidates.map(estimateQuestionTokens);
  const allCandidatesTokens = candidateTokenCounts.reduce((sum, tokens) => sum + tokens, 0);

  const maxItems = Math.max(1, model.maxItemsPerRequest);

  // Single-pass fast path: all candidates and all questions fit in one call.
  const allQuestionTokens = questionTokenCounts.reduce((sum, tokens) => sum + tokens, 0);
  if (
    candidates.length <= maxItems &&
    baseTokens + allCandidatesTokens + allQuestionTokens <= maxTokens
  ) {
    return {
      batches: [{ targetCandidates: candidates, includeAllCandidates: false }],
      globalComparisonPreserved: model.supportsGlobalComparison,
    };
  }

  // Multi-batch with preserved global comparison: keep the full candidate list in shared state if it fits.
  const canKeepGlobalContext =
    model.supportsGlobalComparison && baseTokens + allCandidatesTokens < maxTokens;

  if (canKeepGlobalContext) {
    const questionBudget = maxTokens - baseTokens - allCandidatesTokens;
    const batches: PlannedSelectionBatch[] = [];
    let current: SelectionCandidate[] = [];
    let currentQuestionTokens = 0;

    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index]!;
      const qTokens = questionTokenCounts[index]!;
      if (qTokens > questionBudget) {
        current = [];
        batches.length = 0;
        break;
      }
      if (
        current.length > 0 &&
        (current.length >= maxItems || currentQuestionTokens + qTokens > questionBudget)
      ) {
        batches.push({ targetCandidates: current, includeAllCandidates: true });
        current = [];
        currentQuestionTokens = 0;
      }
      current.push(candidate);
      currentQuestionTokens += qTokens;
    }

    if (current.length > 0) {
      batches.push({ targetCandidates: current, includeAllCandidates: true });
    }
    if (batches.length > 0) {
      return {
        batches,
        globalComparisonPreserved: true,
      };
    }
  }

  // Fallback: slice-local batches when full directory context exceeds the safe token budget.
  const sliceBudget = maxTokens - baseTokens;
  if (sliceBudget <= 0) {
    throw new DecisionError('DecisionRequestTooLarge');
  }

  const batches: PlannedSelectionBatch[] = [];
  let current: SelectionCandidate[] = [];
  let currentTokens = 0;

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index]!;
    const itemTokens = candidateTokenCounts[index]! + questionTokenCounts[index]!;
    if (itemTokens > sliceBudget) {
      throw new DecisionError('DecisionRequestTooLarge');
    }
    if (
      current.length > 0 &&
      (current.length >= maxItems || currentTokens + itemTokens > sliceBudget)
    ) {
      batches.push({ targetCandidates: current, includeAllCandidates: false });
      current = [];
      currentTokens = 0;
    }
    current.push(candidate);
    currentTokens += itemTokens;
  }

  if (current.length > 0) {
    batches.push({ targetCandidates: current, includeAllCandidates: false });
  }

  return {
    batches,
    globalComparisonPreserved: false,
  };
}

export function resolveSelectionResult(
  decisions: readonly CandidateDecision[],
  locatorByIndex: ReadonlyMap<number, string>,
  meta: {
    readonly evaluatedCount: number;
    readonly globalComparisonPreserved: boolean;
  },
): DecisionSelectionResult {
  const byIndex = new Map<number, CandidateDecision>();
  for (const decision of decisions) {
    if (!locatorByIndex.has(decision.index)) continue;
    byIndex.set(decision.index, decision);
  }

  const selectedDecisions = [...byIndex.values()]
    .filter((decision) => decision.selected)
    .toSorted((left, right) => left.index - right.index);

  const matchedLocators = selectedDecisions
    .map((decision) => locatorByIndex.get(decision.index))
    .filter((locator): locator is string => locator !== undefined);

  let primaryDecision: CandidateDecision | undefined;
  for (const decision of selectedDecisions) {
    if (!primaryDecision) {
      primaryDecision = decision;
      continue;
    }
    const leftScore = decision.probability ?? -1;
    const rightScore = primaryDecision.probability ?? -1;
    if (leftScore > rightScore) {
      primaryDecision = decision;
    }
  }

  const primaryLocator =
    primaryDecision !== undefined ? (locatorByIndex.get(primaryDecision.index) ?? null) : null;

  return {
    matchedLocators,
    primaryLocator,
    evaluatedCount: meta.evaluatedCount,
    globalComparisonPreserved: meta.globalComparisonPreserved,
  };
}
