import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Store from 'electron-store';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userData: '',
  systemLanguages: ['en-US'],
  warn: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.userData,
    getPreferredSystemLanguages: () => mocks.systemLanguages,
  },
}));

vi.mock('electron-log/main', () => ({
  default: { warn: mocks.warn },
}));

import { LanguagePreferences } from './language-preferences';

afterEach(() => {
  vi.restoreAllMocks();
  mocks.warn.mockReset();
  mocks.systemLanguages = ['en-US'];
});

it('chooses the first supported system language and falls back to English', async () => {
  await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-language-resolve-'));
  mocks.userData = profile.path;

  mocks.systemLanguages = ['fr-FR', 'zh-Hans-CN', 'en-GB'];
  expect(new LanguagePreferences().get().language).toBe('zh-CN');

  mocks.systemLanguages = ['fr-FR', 'ja-JP', 'en-US'];
  expect(new LanguagePreferences().get().language).toBe('ja');

  mocks.systemLanguages = ['ja'];
  expect(new LanguagePreferences().get().language).toBe('ja');

  mocks.systemLanguages = ['zh-Hant-TW', 'invalid!', 'en-GB', 'zh-CN'];
  expect(new LanguagePreferences().get().language).toBe('en');

  mocks.systemLanguages = ['fr-FR', 'zh-HK'];
  expect(new LanguagePreferences().get().language).toBe('en');

  mocks.systemLanguages = [];
  expect(new LanguagePreferences().get().language).toBe('en');
});

it('preserves state and warns on write errors', async () => {
  await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-language-fail-'));
  mocks.userData = profile.path;
  mocks.systemLanguages = ['zh-CN'];

  const preferences = new LanguagePreferences();
  preferences.set('en');
  expect(preferences.get()).toEqual({ preference: 'en', language: 'en' });

  vi.spyOn(Store.prototype, 'set').mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  expect(() => preferences.set('zh-CN')).toThrow(
    expect.objectContaining({ code: 'PersistenceFailed' }),
  );
  expect(preferences.get()).toEqual({ preference: 'en', language: 'en' });
  expect(mocks.warn).toHaveBeenCalledTimes(1);
});

it('restores a saved preference over the system language and can return to system mode', async () => {
  await using profile = await mkdtempDisposable(join(tmpdir(), 'terra-language-'));
  mocks.userData = profile.path;
  mocks.systemLanguages = ['zh-CN'];

  const initial = new LanguagePreferences();
  expect(initial.get()).toEqual({ preference: 'system', language: 'zh-CN' });
  expect(initial.set('en')).toEqual({ preference: 'en', language: 'en' });

  const restarted = new LanguagePreferences();
  expect(restarted.get()).toEqual({ preference: 'en', language: 'en' });
  expect(restarted.set('system')).toEqual({ preference: 'system', language: 'zh-CN' });
  expect(new LanguagePreferences().get()).toEqual({ preference: 'system', language: 'zh-CN' });
});
