import { describe, expect, it } from 'vitest';
import type { DecisionSelectionEntry } from '@shared/decisions';
import {
  MAX_SELECTION_ENTRIES,
  planSelectionBatches,
  prepareSelectionCandidates,
  resolveSelectionResult,
  type SelectionModelLimits,
} from './selection-planner';
import { buildSelectionEvaluationInput, parseSelectionBatchResult } from './selection-prompt';

const geminiModel: SelectionModelLimits = {
  maxItemsPerRequest: 1000,
  maxContextTokens: 262_144,
  supportsGlobalComparison: true,
};

function makeEntries(count: number, namePrefix = 'file'): DecisionSelectionEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    locator: `/secret/user/path/${namePrefix}-${idx + 1}.pdf`,
    name: `${namePrefix}-${idx + 1}.pdf`,
    kind: 'file' as const,
    size: (idx + 1) * 1024,
    modifiedAt: '2026-12-01T10:00:00.000Z',
    mediaType: 'application/pdf',
  }));
}

describe('selection-planner', () => {
  it('prepares candidates without exposing raw locators', () => {
    const entries = makeEntries(2);
    const { candidates, locatorByIndex } = prepareSelectionCandidates(entries);

    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toEqual({
      index: 1,
      name: 'file-1.pdf',
      kind: 'file',
      size: 1024,
      modifiedAt: '2026-12-01T10:00:00.000Z',
      mediaType: 'application/pdf',
    });
    expect('locator' in candidates[0]!).toBe(false);
    expect(locatorByIndex.get(1)).toBe('/secret/user/path/file-1.pdf');
    expect(locatorByIndex.get(2)).toBe('/secret/user/path/file-2.pdf');
  });

  it('strips disabled metadata fields while always preserving index and name', () => {
    const entries = makeEntries(1);
    const { candidates } = prepareSelectionCandidates(entries, ['size']);

    expect(candidates[0]).toEqual({
      index: 1,
      name: 'file-1.pdf',
      size: 1024,
    });
    expect('kind' in candidates[0]!).toBe(false);
    expect('modifiedAt' in candidates[0]!).toBe(false);
    expect('mediaType' in candidates[0]!).toBe(false);
  });

  it('uses a single pass when candidates fit within item and token limits', () => {
    const { candidates } = prepareSelectionCandidates(makeEntries(10));
    const plan = planSelectionBatches(candidates, 'Select the largest 3 PDFs', geminiModel);

    expect(plan.globalComparisonPreserved).toBe(true);
    expect(plan.batches).toHaveLength(1);
    expect(plan.batches[0]?.targetCandidates).toHaveLength(10);
    expect(plan.batches[0]?.includeAllCandidates).toBe(false);
  });

  it('batches above maxItemsPerRequest while preserving global comparison when context fits', () => {
    const { candidates } = prepareSelectionCandidates(makeEntries(1200));
    const plan = planSelectionBatches(candidates, 'Select largest files', geminiModel);

    expect(plan.globalComparisonPreserved).toBe(true);
    expect(plan.batches).toHaveLength(2);
    expect(plan.batches[0]?.targetCandidates).toHaveLength(1000);
    expect(plan.batches[1]?.targetCandidates).toHaveLength(200);
    expect(plan.batches[0]?.includeAllCandidates).toBe(true);
    expect(plan.batches[1]?.includeAllCandidates).toBe(true);
  });

  it('falls back to slice-local batches when full directory context exceeds token budget', () => {
    const tightModel: SelectionModelLimits = {
      ...geminiModel,
      maxItemsPerRequest: 100,
      maxContextTokens: 1500,
    };
    const { candidates } = prepareSelectionCandidates(makeEntries(20, 'long-project-report-name'));
    const plan = planSelectionBatches(candidates, 'Select reports', tightModel);

    expect(plan.batches.length).toBeGreaterThan(1);
    expect(plan.globalComparisonPreserved).toBe(false);
    expect(plan.batches.every((batch) => !batch.includeAllCandidates)).toBe(true);
    const totalTargeted = plan.batches.reduce(
      (sum, batch) => sum + batch.targetCandidates.length,
      0,
    );
    expect(totalTargeted).toBe(20);
  });

  it('rejects directories exceeding MAX_SELECTION_ENTRIES', () => {
    const { candidates } = prepareSelectionCandidates(makeEntries(MAX_SELECTION_ENTRIES + 1));
    expect(() => planSelectionBatches(candidates, 'Select all', geminiModel)).toThrowError(
      expect.objectContaining({ code: 'DecisionRequestTooLarge' }),
    );
  });

  it('resolves selected locators in directory order and picks the highest-probability primary locator', () => {
    const { locatorByIndex } = prepareSelectionCandidates(makeEntries(4));
    const result = resolveSelectionResult(
      [
        { index: 3, selected: true, probability: 0.96 },
        { index: 1, selected: true, probability: 0.72 },
        { index: 2, selected: false, probability: 0.12 },
        { index: 99, selected: true, probability: 0.99 },
      ],
      locatorByIndex,
      {
        evaluatedCount: 4,
        globalComparisonPreserved: true,
      },
    );

    expect(result.matchedLocators).toEqual([
      '/secret/user/path/file-1.pdf',
      '/secret/user/path/file-3.pdf',
    ]);
    expect(result.primaryLocator).toBe('/secret/user/path/file-3.pdf');
    expect(result.evaluatedCount).toBe(4);
  });

  it('builds provider-neutral evaluation input and applies threshold to boolean answers', () => {
    const { candidates } = prepareSelectionCandidates(makeEntries(2));
    const evaluationInput = buildSelectionEvaluationInput({
      query: 'Select PDFs',
      context: {
        currentTimeIso: '2026-12-09T15:00:00.000Z',
        timeZone: 'Asia/Shanghai',
        directoryLabel: 'Docs',
        totalCount: 2,
        globalComparisonPreserved: true,
      },
      targetCandidates: candidates,
    });

    expect(evaluationInput.state).toHaveLength(2);
    expect(Object.keys(evaluationInput.questions)).toEqual(['1', '2']);
    expect(evaluationInput.questions['1']?.type).toBe('boolean');

    const decisions = parseSelectionBatchResult(
      candidates,
      {
        answers: {
          '1': { type: 'boolean', probability: 0.8 },
          '2': { type: 'boolean', probability: 0.2 },
        },
      },
      0.5,
    );
    expect(decisions).toEqual([
      { index: 1, selected: true, probability: 0.8 },
      { index: 2, selected: false, probability: 0.2 },
    ]);
  });
});
