import i18next, { type i18n } from 'i18next';
import type { Lang, TranslationTable } from './extensions';

export type LanguageSetting = 'auto' | Lang;

export function resolveLanguage(setting: LanguageSetting, browserLanguage?: string): Lang {
  if (setting !== 'auto') return setting;
  return browserLanguage?.toLowerCase().startsWith('de') ? 'de' : 'en';
}

/** Creates an i18next instance with flat dotted keys (no nesting). */
export async function createI18n(resources: Record<Lang, TranslationTable>, lng: Lang): Promise<i18n> {
  const instance = i18next.createInstance();
  await instance.init({
    lng,
    fallbackLng: 'en',
    resources: {
      de: { translation: resources.de },
      en: { translation: resources.en },
    },
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return instance;
}
