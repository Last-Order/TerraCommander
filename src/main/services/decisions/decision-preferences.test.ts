import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultDecisionContextFields } from '@shared/decisions';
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
  it('defaults to all context fields enabled and pre-run confirmation enabled', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    expect(prefs.get()).toEqual({
      contextFields: [...defaultDecisionContextFields],
      confirmBeforeSelect: true,
    });
  });

  it('persists canonical context field sets and confirmBeforeSelect across reloads', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    const updatedFields = prefs.setContextFields(['mediaType', 'size', 'mediaType']);
    expect(updatedFields.contextFields).toEqual(['size', 'mediaType']);

    const updatedConfirm = prefs.setConfirmBeforeSelect(false);
    expect(updatedConfirm.confirmBeforeSelect).toBe(false);

    const reloaded = new DecisionPreferences();
    expect(reloaded.get()).toEqual({
      contextFields: ['size', 'mediaType'],
      confirmBeforeSelect: false,
    });
  });

  it('allows disabling all optional context fields (sending only entry names)', () => {
    createTempDir();
    const prefs = new DecisionPreferences();
    expect(prefs.setContextFields([]).contextFields).toEqual([]);

    const reloaded = new DecisionPreferences();
    expect(reloaded.get().contextFields).toEqual([]);
  });
});
