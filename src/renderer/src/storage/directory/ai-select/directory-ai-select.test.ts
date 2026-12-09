import { describe, expect, it } from 'vitest';
import type { Entry } from '@shared/storage';
import type { DirectoryRow } from '../directory-types';
import { collectAiSelectionEntries, mergeAiSelectionResult } from './directory-ai-select';

function makeRow(locator: string, name: string, size?: number): DirectoryRow {
  const entry: Entry = {
    ref: { connectionId: 'local', spaceId: 'disk', locator },
    name,
    kind: 'file',
    ...(size !== undefined ? { size } : {}),
    capabilities: {},
  };
  return { entry, name, modifiedAt: undefined, size };
}

describe('directory-ai-select', () => {
  const rows = [
    makeRow('loc-1', 'report.pdf', 1200),
    makeRow('loc-2', 'draft.txt', 200),
    makeRow('loc-3', 'invoice.pdf', 800),
  ];
  const entries = new Map(rows.map((row) => [row.entry.ref.locator, row.entry]));

  it('collects all rows for replace/add and only selected rows for refine', () => {
    const selected = new Set(['loc-2', 'loc-3']);
    expect(collectAiSelectionEntries(rows, selected, 'replace')).toHaveLength(3);
    expect(collectAiSelectionEntries(rows, selected, 'add')).toHaveLength(3);
    expect(collectAiSelectionEntries(rows, selected, 'refine').map((item) => item.locator)).toEqual(
      ['loc-2', 'loc-3'],
    );
  });

  it('merges matched locators in add mode and drops stale locators removed during flight', () => {
    const previous = new Set(['loc-1', 'loc-deleted']);
    const merged = mergeAiSelectionResult(
      'add',
      previous,
      { matchedLocators: ['loc-3', 'loc-gone'], primaryLocator: 'loc-3' },
      entries,
    );

    expect(merged.nextLocators).toEqual(['loc-1', 'loc-3']);
    expect(merged.primaryLocator).toBe('loc-3');
    expect(merged.matchedCount).toBe(1);
  });

  it('replaces selection with valid matched locators in replace and refine modes', () => {
    const merged = mergeAiSelectionResult(
      'replace',
      new Set(['loc-1']),
      { matchedLocators: ['loc-2', 'loc-3'], primaryLocator: 'loc-gone' },
      entries,
    );

    expect(merged.nextLocators).toEqual(['loc-2', 'loc-3']);
    expect(merged.primaryLocator).toBe('loc-2');
    expect(merged.matchedCount).toBe(2);
  });
});
