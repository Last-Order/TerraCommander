import { expect, it } from 'vitest';
import { rendererNamespaces } from './create-renderer-i18n';
import { en } from './en';
import { ja } from './ja';
import { zhCN } from './zh-CN';

const translations = [
  ['zh-CN', zhCN],
  ['ja', ja],
] as const;

it('uses the same interpolation parameters across all translations', () => {
  const parameters = (text: string) =>
    new Set(Array.from(text.matchAll(/{{\s*([^}]+?)\s*}}/g), (match) => match[1]));
  for (const [language, catalog] of translations) {
    for (const namespace of rendererNamespaces) {
      const translated = new Map(Object.entries(catalog[namespace]));
      for (const [key, text] of Object.entries(en[namespace])) {
        expect(parameters(translated.get(key) ?? ''), `${language}:${namespace}:${key}`).toEqual(
          parameters(text),
        );
      }
    }
  }
});
