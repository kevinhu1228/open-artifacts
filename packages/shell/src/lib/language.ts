/**
 * The language the pages speak: the person's choice over the browser's. The daemon writes its `language` setting on the
 * pages it serves (`<html data-ui-language>`); a site keeps the choice in this browser. Small on purpose: the script
 * that watches the app load is built with it.
 */
import type { UiLanguage } from '@openartifactsai/protocol';

export const LANGUAGE_ATTRIBUTE = 'data-ui-language';
export const LANGUAGE_KEY = 'open-artifacts:language';

/** The choices, in the order the settings list them. */
export const LANGUAGES = ['en', 'zh-CN', 'pt-BR', 'ko'] as const satisfies readonly UiLanguage[];

/** What of a window the language is read from. */
export interface LanguageSource {
  document?: { documentElement?: { getAttribute?(name: string): string | null } | null };
  localStorage?: { getItem(key: string): string | null };
  navigator?: { language?: string };
}

const known = (value: string | null | undefined): UiLanguage | null => LANGUAGES.find((language) => language === value) ?? null;

/** The language the person chose, or null: the browser's. */
export function chosenLanguage(win: LanguageSource = globalThis as LanguageSource): UiLanguage | null {
  const written = known(win.document?.documentElement?.getAttribute?.(LANGUAGE_ATTRIBUTE));
  if (written) return written;
  try {
    return known(win.localStorage?.getItem(LANGUAGE_KEY));
  } catch {
    // Storage that is turned off throws: no choice kept here.
    return null;
  }
}

/** Keeps a choice in this browser (a site's page); null forgets it. Throws where storage is turned off. */
export function keepLanguage(language: UiLanguage | null, win: { localStorage?: Pick<Storage, 'setItem' | 'removeItem'> } = globalThis): void {
  if (language === null) win.localStorage?.removeItem(LANGUAGE_KEY);
  else win.localStorage?.setItem(LANGUAGE_KEY, language);
}

/** The language the viewer reads. */
export const viewerLanguage = (win: LanguageSource = globalThis as LanguageSource): string => chosenLanguage(win) ?? (win.navigator?.language || 'en');
