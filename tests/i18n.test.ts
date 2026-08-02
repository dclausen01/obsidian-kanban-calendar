import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { en } from '../src/i18n/en';
import {
  availableLocales,
  initLocale,
  t,
  translationsFor,
  type Translations,
} from '../src/i18n';

const KEYS = Object.keys(en) as Array<keyof typeof en>;
const OTHER_LOCALES = availableLocales().filter((locale) => locale !== 'en');

/** Fails loudly rather than leaving the checks below to infer from `undefined`. */
function tableFor(locale: string): Translations {
  const table = translationsFor(locale);
  if (!table) throw new Error(`no translation table for ${locale}`);
  return table;
}

describe('locale registry', () => {
  it('ships the promised languages', () => {
    for (const locale of ['en', 'de', 'fr', 'es']) {
      assert.ok(availableLocales().includes(locale), `missing locale: ${locale}`);
    }
  });

  it('lists English first, since it is the fallback', () => {
    assert.equal(availableLocales()[0], 'en');
  });
});

describe('translation completeness', () => {
  // The guard that keeps this maintainable: adding a key to en.ts without
  // translating it fails here rather than showing an English string to a
  // French user months later.
  for (const locale of OTHER_LOCALES) {
    it(`${locale} translates every key`, () => {
      const table = tableFor(locale);
      const missing = KEYS.filter((key) => !(key in table));
      assert.deepEqual(missing, [], `${locale} is missing: ${missing.join(', ')}`);
    });

    it(`${locale} has no keys that English does not`, () => {
      const table = tableFor(locale);
      const extra = Object.keys(table).filter((key) => !(key in en));
      assert.deepEqual(extra, [], `${locale} has stale keys: ${extra.join(', ')}`);
    });

    it(`${locale} leaves no string empty`, () => {
      const table = tableFor(locale);
      const blank = KEYS.filter((key) => table[key].trim() === '');
      assert.deepEqual(blank, [], `${locale} has blank values: ${blank.join(', ')}`);
    });

    it(`${locale} keeps every placeholder from the English string`, () => {
      // A dropped {path} or a typo'd {count} would render as literal braces.
      const table = tableFor(locale);

      for (const key of KEYS) {
        const expected = [...en[key].matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
        const actual = [...table[key].matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
        assert.deepEqual(actual, expected, `${locale} / ${key}: placeholders differ`);
      }
    });

    it(`${locale} actually differs from English`, () => {
      // Catches a file copied but never translated. Some strings legitimately
      // match (proper nouns, "Agenda"), so this is a ratio check.
      const table = tableFor(locale);
      const identical = KEYS.filter((key) => table[key] === en[key]);
      assert.ok(
        identical.length < KEYS.length * 0.2,
        `${locale}: ${identical.length} of ${KEYS.length} strings are still English`
      );
    });
  }
});

describe('t', () => {
  it('returns English by default', () => {
    initLocale('en');
    assert.equal(t('form.save'), 'Save');
  });

  it('switches language', () => {
    initLocale('de');
    assert.equal(t('form.save'), 'Speichern');
    initLocale('fr');
    assert.equal(t('form.save'), 'Enregistrer');
    initLocale('es');
    assert.equal(t('form.save'), 'Guardar');
    initLocale('en');
  });

  it('falls back to English for an unknown locale', () => {
    initLocale('kl');
    assert.equal(t('form.save'), 'Save');
    initLocale('en');
  });

  it('substitutes placeholders', () => {
    initLocale('fr');
    assert.equal(t('notice.fileNotFound', { path: 'Board.md' }), 'Fichier introuvable : Board.md');
    initLocale('es');
    assert.equal(t('calendar.more', { count: 3 }), '+3 más');
    initLocale('en');
  });

  it('leaves an unknown placeholder in place rather than blanking it', () => {
    initLocale('en');
    assert.match(t('notice.fileNotFound', {}), /\{path\}/);
  });

  it('substitutes every occurrence in a multi-placeholder string', () => {
    initLocale('en');
    assert.equal(
      t('settings.lanesActive', { included: 2, excluded: 1 }),
      'Active: 2 included, 1 excluded.'
    );
  });
});
