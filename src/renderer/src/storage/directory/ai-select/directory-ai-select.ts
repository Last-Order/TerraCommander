import type { DecisionSelectionEntry, DecisionSelectionResult } from '@shared/decisions';
import type { DirectoryRow } from '../directory-types';
import type { DirectoryEntries } from '../state/directory-cache';

export type AiSelectionMode = 'replace' | 'add' | 'refine';

interface MergedAiSelection {
  readonly nextLocators: readonly string[];
  readonly primaryLocator: string | null;
  readonly matchedCount: number;
}

export function collectAiSelectionEntries(
  rows: readonly DirectoryRow[],
  selectedLocators: ReadonlySet<string>,
  mode: AiSelectionMode,
): DecisionSelectionEntry[] {
  const source =
    mode === 'refine' ? rows.filter((row) => selectedLocators.has(row.entry.ref.locator)) : rows;

  return source.map((row) => ({
    locator: row.entry.ref.locator,
    name: row.name,
    kind: row.entry.kind,
    ...(row.entry.size !== undefined ? { size: row.entry.size } : {}),
    ...(row.entry.modifiedAt !== undefined ? { modifiedAt: row.entry.modifiedAt } : {}),
    ...(row.entry.mediaType !== undefined ? { mediaType: row.entry.mediaType } : {}),
  }));
}

export function mergeAiSelectionResult(
  mode: AiSelectionMode,
  previousLocators: ReadonlySet<string>,
  result: Pick<DecisionSelectionResult, 'matchedLocators' | 'primaryLocator'>,
  currentEntries: DirectoryEntries,
): MergedAiSelection {
  const validMatched = result.matchedLocators.filter((locator) => currentEntries.has(locator));
  const validPrimary =
    result.primaryLocator !== null &&
    currentEntries.has(result.primaryLocator) &&
    validMatched.includes(result.primaryLocator)
      ? result.primaryLocator
      : (validMatched[0] ?? null);

  if (mode === 'add') {
    const combined: string[] = [];
    const seen = new Set<string>();
    for (const locator of previousLocators) {
      if (currentEntries.has(locator) && !seen.has(locator)) {
        seen.add(locator);
        combined.push(locator);
      }
    }
    for (const locator of validMatched) {
      if (!seen.has(locator)) {
        seen.add(locator);
        combined.push(locator);
      }
    }
    return {
      nextLocators: combined,
      primaryLocator: validPrimary ?? combined[0] ?? null,
      matchedCount: validMatched.length,
    };
  }

  return {
    nextLocators: validMatched,
    primaryLocator: validPrimary,
    matchedCount: validMatched.length,
  };
}
