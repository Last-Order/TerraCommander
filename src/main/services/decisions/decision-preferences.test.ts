import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultDecisionContextFields, defaultDecisionSelectionThreshold } from '@shared/decisions';
import { DecisionPreferences } from './decision-preferences';

const mocks = vi.hoisted(() => {
  let userDataPath = '';
  return {
    getUserDataPath: () => userDataPath,
    setUserDataPath: (dir: string) => {
      userDataPath = dir;
    },
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => mocks.getUserDataPath() },
}));

vi.mock('electron-log/main', () => ({
  default: { warn: vi.fn() },
}));

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'terra-decision-prefs-'));
  tempDirs.push(dir);
  mocks.setUserDataPath(dir);
  return dir;
}

describe('DecisionPreferences', () => {
  it('defaults to all context fields, pre-run confirmation enabled, and 0.5 threshold', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    expect(prefs.get()).toEqual({
      contextFields: [...defaultDecisionContextFields],
      confirmBeforeSelect: true,
      selectionThreshold: defaultDecisionSelectionThreshold,
    });
  });

  it('persists context fields, confirmBeforeSelect, and selectionThreshold across reloads', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    const updatedFields = prefs.setContextFields(['mediaType', 'size', 'mediaType']);
    expect(updatedFields.contextFields).toEqual(['size', 'mediaType']);

    const updatedConfirm = prefs.setConfirmBeforeSelect(false);
    expect(updatedConfirm.confirmBeforeSelect).toBe(false);

    const updatedThreshold = prefs.setSelectionThreshold(0.7500000001);
    expect(updatedThreshold.selectionThreshold).toBe(0.75);

    const reloaded = new DecisionPreferences();
    expect(reloaded.get()).toEqual({
      contextFields: ['size', 'mediaType'],
      confirmBeforeSelect: false,
      selectionThreshold: 0.75,
    });
  });

  it('allows disabling all optional context fields (sending only entry names)', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    expect(prefs.setContextFields([]).contextFields).toEqual([]);

    const reloaded = new DecisionPreferences();
    expect(reloaded.get().contextFields).toEqual([]);
  });

  it('rejects out-of-range or non-finite selection thresholds', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    expect(() => prefs.setSelectionThreshold(0)).toThrowError(
      expect.objectContaining({ code: 'InvalidArgument' }),
    );
    expect(() => prefs.setSelectionThreshold(1)).toThrowError(
      expect.objectContaining({ code: 'InvalidArgument' }),
    );
    expect(() => prefs.setSelectionThreshold(Number.NaN)).toThrowError(
      expect.objectContaining({ code: 'InvalidArgument' }),
    );
    expect(prefs.get().selectionThreshold).toBe(defaultDecisionSelectionThreshold);
  });
});
