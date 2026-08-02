/**
 * Translations, with English as the default.
 *
 * The plugin was written German-first, which is fine for one vault and a
 * blocker for anyone else. Strings live here; the UI only ever refers to keys.
 */
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';

export type TranslationKey = keyof typeof en;
export type Translations = Record<TranslationKey, string>;

/**
 * Keyed by the base language tag. Obsidian reports regional variants such as
 * `pt-BR`, so {@link detectLocale} strips the region before looking up.
 */
const LOCALES: Record<string, Translations> = { en, de, es, fr };

/**
 * The language Obsidian is running in.
 *
 * Obsidian stores the interface language in `localStorage` under `language`
 * and leaves it empty for English. Everything is guarded, because reading
 * `localStorage` can throw in restricted contexts.
 */
function detectLocale(): string {
  try {
    const stored = window.localStorage?.getItem('language');
    if (stored) return stored.toLowerCase().split('-')[0];
  } catch {
    // Fall through to the navigator, then to English.
  }
  return (navigator?.language ?? 'en').toLowerCase().split('-')[0];
}

let active: Translations = en;

/** Picks the translation table. Called once at plugin load. */
export function initLocale(locale = detectLocale()): void {
  active = LOCALES[locale] ?? en;
}

/**
 * Looks up a string, substituting `{name}` placeholders.
 *
 * Falls back to English, then to the key itself, so a missing translation
 * degrades to something readable instead of blank UI.
 */
export function t(key: TranslationKey, values?: Record<string, string | number>): string {
  const template = active[key] ?? en[key] ?? key;
  if (!values) return template;

  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match
  );
}

/** The locales that have a translation table, English first. */
export function availableLocales(): string[] {
  return Object.keys(LOCALES);
}

/** The translation table for a locale, for tests and tooling. */
export function translationsFor(locale: string): Translations | undefined {
  return LOCALES[locale];
}
