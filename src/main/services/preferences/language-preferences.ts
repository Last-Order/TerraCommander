import { app } from 'electron';
import log from 'electron-log/main';
import Store from 'electron-store';
import { z } from 'zod';
import { AccountError } from '@main/accounts/core/errors';
import {
  fallbackLanguage,
  languagePreferences,
  type AppLanguage,
  type LanguagePreference,
  type LanguageSettings,
} from '@shared/language';

export const languagePreferenceSchema = z.enum(languagePreferences);

function resolveAppLanguage(
  preference: LanguagePreference,
  systemLanguages: readonly string[],
): AppLanguage {
  if (preference !== 'system') return preference;
  for (const tag of systemLanguages) {
    try {
      const { language, script } = new Intl.Locale(tag).maximize();
      if (language === 'en') return 'en';
      if (language === 'zh' && script === 'Hans') return 'zh-CN';
      if (language === 'ja') return 'ja';
    } catch {
      // Skip malformed system language tags and try the next preference.
    }
  }
  return fallbackLanguage;
}

export class LanguagePreferences {
  private readonly store: Store<{ language: unknown }>;
  private settings: LanguageSettings;

  constructor() {
    this.store = new Store<{ language: unknown }>({
      cwd: app.getPath('userData'),
      name: 'interface',
      clearInvalidConfig: true,
    });
    let preference: LanguagePreference = 'system';
    try {
      const saved = languagePreferenceSchema.safeParse(this.store.get('language'));
      if (saved.success) preference = saved.data;
    } catch {
      log.warn('Could not read the interface language preference');
    }
    this.settings = this.resolve(preference);
  }

  get = (): LanguageSettings => this.settings;

  set = (next: LanguagePreference): LanguageSettings => {
    const updated = this.resolve(next);
    try {
      this.store.set('language', next);
    } catch (error) {
      log.warn('Could not save the interface language preference');
      throw new AccountError('PersistenceFailed', error);
    }
    this.settings = updated;
    return this.settings;
  };

  private resolve(preference: LanguagePreference): LanguageSettings {
    let languages: readonly string[] = [];
    if (preference === 'system') {
      try {
        languages = app.getPreferredSystemLanguages();
      } catch {
        log.warn('Could not determine the preferred system languages');
      }
    }
    return { preference, language: resolveAppLanguage(preference, languages) };
  }
}

export type LanguagePreferencesPort = Pick<LanguagePreferences, 'get' | 'set'>;
