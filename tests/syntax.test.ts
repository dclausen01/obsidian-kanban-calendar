import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  cleanDescription,
  displayTime,
  findAttributes,
  findTags,
  findTime,
  findWikilink,
  formatIsoDate,
  formatTime,
  isIsoDate,
  minutesToTime,
  normaliseTime,
  parseCheckbox,
  parseIsoDate,
  setAttribute,
  setTime,
  timeToMinutes,
} from '../src/syntax';

describe('date helpers', () => {
  it('accepts well-formed dates', () => {
    assert.equal(isIsoDate('2025-06-20'), true);
    assert.equal(isIsoDate('2024-02-29'), true);
  });

  it('rejects impossible and malformed dates', () => {
    assert.equal(isIsoDate('2025-02-30'), false);
    assert.equal(isIsoDate('2025-13-01'), false);
    assert.equal(isIsoDate('2025-6-20'), false);
    assert.equal(isIsoDate('20250620'), false);
    assert.equal(isIsoDate(''), false);
  });

  it('formats in local time, not UTC', () => {
    // Late evening local time would roll over to the next day under UTC in
    // eastern time zones, and to the previous day in western ones.
    assert.equal(formatIsoDate(new Date(2025, 5, 20, 23, 30)), '2025-06-20');
    assert.equal(formatIsoDate(new Date(2025, 5, 20, 0, 15)), '2025-06-20');
  });

  it('round-trips through parseIsoDate at local midnight', () => {
    const parsed = parseIsoDate('2025-06-01');
    assert.ok(parsed);
    assert.equal(parsed.getHours(), 0);
    assert.equal(parsed.getMonth(), 5, 'June must stay June regardless of time zone');
    assert.equal(formatIsoDate(parsed), '2025-06-01');
  });

  it('returns null for unparseable input', () => {
    assert.equal(parseIsoDate('nope'), null);
  });
});

describe('time helpers', () => {
  it('zero-pads single digit hours', () => {
    assert.equal(normaliseTime('9:05'), '09:05');
    assert.equal(normaliseTime('09:05'), '09:05');
  });

  it('rejects impossible clock values', () => {
    assert.equal(normaliseTime('24:00'), null);
    assert.equal(normaliseTime('12:60'), null);
    assert.equal(normaliseTime('12'), null);
  });

  it('converts between minutes and clock time', () => {
    assert.equal(timeToMinutes('09:30'), 570);
    assert.equal(minutesToTime(570), '09:30');
    assert.equal(minutesToTime(-10), '00:00');
    assert.equal(minutesToTime(99999), '23:59');
  });
});

describe('findTime', () => {
  it('reads the canonical braced form', () => {
    assert.deepEqual(findTime('Termin @@{14:30}'), { start: '14:30' });
  });

  it('reads the canonical braced range', () => {
    assert.deepEqual(findTime('Termin @@{09:00-11:30}'), { start: '09:00', end: '11:30' });
  });

  it('still reads the legacy brace-less form', () => {
    // Boards written before the syntax was unified must keep working.
    assert.deepEqual(findTime('Termin @@14:30'), { start: '14:30' });
    assert.deepEqual(findTime('Termin @@09:00-11:30'), { start: '09:00', end: '11:30' });
  });

  it('tolerates spaces around the range dash and single digit hours', () => {
    assert.deepEqual(findTime('@@{9:00 - 11:30}'), { start: '09:00', end: '11:30' });
  });

  it('ignores a zero-length range', () => {
    assert.deepEqual(findTime('@@{10:00-10:00}'), { start: '10:00' });
  });

  it('returns null when there is no time marker', () => {
    assert.equal(findTime('Termin @{2025-06-20}'), null);
    assert.equal(findTime('nothing here'), null);
  });

  it('does not mistake a date for a time', () => {
    assert.equal(findTime('@{2025-06-20}'), null);
  });
});

describe('findAttributes', () => {
  it('reads a plain scheduled date', () => {
    assert.deepEqual(findAttributes('#Unterricht @{2025-06-20}'), { date: '2025-06-20' });
  });

  it('reads span, deadline and recurrence', () => {
    const text = '@{2025-06-20} @bis{2025-06-27} @faellig{2025-06-30} @wdh{woche}';
    assert.deepEqual(findAttributes(text), {
      date: '2025-06-20',
      end: '2025-06-27',
      due: '2025-06-30',
      repeat: 'woche',
    });
  });

  it('accepts English and umlaut spellings', () => {
    assert.deepEqual(findAttributes('@{2025-01-01} @until{2025-01-05} @fällig{2025-01-07}'), {
      date: '2025-01-01',
      end: '2025-01-05',
      due: '2025-01-07',
    });
  });

  it('is not confused by an adjacent time marker', () => {
    assert.deepEqual(findAttributes('@{2025-06-18} @@{14:30}'), { date: '2025-06-18' });
  });

  it('skips invalid dates instead of inventing them', () => {
    assert.deepEqual(findAttributes('@{2025-02-30}'), {});
    assert.deepEqual(findAttributes('@{tomorrow}'), {});
  });

  it('keeps the first occurrence when a key repeats', () => {
    assert.deepEqual(findAttributes('@{2025-01-01} @{2025-02-02}'), { date: '2025-01-01' });
  });
});

describe('findTags', () => {
  it('keeps umlauts intact', () => {
    // The old `#[a-zA-Z0-9]+` pattern turned this into `#Pr`.
    assert.deepEqual(findTags('#Prüfung fällig'), ['#Prüfung']);
  });

  it('supports nested tags, hyphens and underscores', () => {
    assert.deepEqual(findTags('#Schule/BGG24 #Fort-Bildung #privat_2025'), [
      '#Schule/BGG24',
      '#Fort-Bildung',
      '#privat_2025',
    ]);
  });

  it('de-duplicates while preserving order', () => {
    assert.deepEqual(findTags('#a #b #a'), ['#a', '#b']);
  });

  it('ignores colour literals and URL fragments', () => {
    assert.deepEqual(findTags('Farbe #4caf50'), []);
    assert.deepEqual(findTags('siehe https://example.org/page#section'), []);
  });

  it('ignores a hash inside a word', () => {
    assert.deepEqual(findTags('C#-Kurs'), []);
  });

  it('finds a tag after an opening bracket', () => {
    assert.deepEqual(findTags('(#privat)'), ['#privat']);
  });
});

describe('findWikilink', () => {
  it('returns the link target', () => {
    assert.equal(findWikilink('Termin mit [[Schulleitung]]'), 'Schulleitung');
  });

  it('returns the target, not the alias', () => {
    assert.equal(findWikilink('[[Notizen/Konferenz|Konferenz]]'), 'Notizen/Konferenz');
  });

  it('returns undefined when there is no link', () => {
    assert.equal(findWikilink('kein Link'), undefined);
  });
});

describe('parseCheckbox', () => {
  it('recognises open and done tasks', () => {
    assert.deepEqual(parseCheckbox('- [ ] Aufgabe'), {
      indent: '',
      completed: false,
      text: 'Aufgabe',
    });
    assert.deepEqual(parseCheckbox('- [x] Aufgabe'), {
      indent: '',
      completed: true,
      text: 'Aufgabe',
    });
    assert.deepEqual(parseCheckbox('- [X] Aufgabe'), {
      indent: '',
      completed: true,
      text: 'Aufgabe',
    });
  });

  it('captures indentation of any width', () => {
    // Two spaces, four spaces and a tab all occur in real Kanban boards; the
    // old parser only recognised tabs and four spaces.
    assert.equal(parseCheckbox('  - [ ] Sub')?.indent, '  ');
    assert.equal(parseCheckbox('    - [ ] Sub')?.indent, '    ');
    assert.equal(parseCheckbox('\t- [ ] Sub')?.indent, '\t');
  });

  it('accepts asterisk and plus bullets', () => {
    assert.equal(parseCheckbox('* [ ] Aufgabe')?.text, 'Aufgabe');
    assert.equal(parseCheckbox('+ [ ] Aufgabe')?.text, 'Aufgabe');
  });

  it('rejects non-task lines', () => {
    assert.equal(parseCheckbox('- kein Task'), null);
    assert.equal(parseCheckbox('## Doing'), null);
    assert.equal(parseCheckbox('Text mit - [ ] mittendrin'), null);
  });
});

describe('cleanDescription', () => {
  it('strips every syntax marker', () => {
    const raw = '**Abi-Prüfungen** #Unterricht @{2025-06-20} @@{09:00-11:30}';
    assert.equal(cleanDescription(raw), 'Abi-Prüfungen');
  });

  it('reduces wikilinks to their label', () => {
    assert.equal(cleanDescription('Termin mit [[Schulleitung]]'), 'Termin mit Schulleitung');
    assert.equal(cleanDescription('[[Notizen/Konferenz|Konferenz]] vorbereiten'), 'Konferenz vorbereiten');
  });

  it('removes emphasis without eating standalone asterisks', () => {
    assert.equal(cleanDescription('*wichtig* und __unterstrichen__'), 'wichtig und unterstrichen');
    assert.equal(cleanDescription('~~verworfen~~ ==markiert=='), 'verworfen markiert');
    assert.equal(cleanDescription('`code` bleibt'), 'code bleibt');
  });

  it('keeps snake_case and multiplication intact', () => {
    assert.equal(cleanDescription('datei_name_lang prüfen'), 'datei_name_lang prüfen');
    assert.equal(cleanDescription('3 * 4 rechnen'), '3 * 4 rechnen');
  });

  it('reduces markdown links to their text', () => {
    assert.equal(cleanDescription('[Formular](https://example.org) ausfüllen'), 'Formular ausfüllen');
  });

  it('collapses the whitespace left behind', () => {
    assert.equal(cleanDescription('Aufgabe   @{2025-01-01}   #tag'), 'Aufgabe');
  });
});

describe('setAttribute', () => {
  it('replaces an existing date in place', () => {
    assert.equal(
      setAttribute('#Unterricht @{2025-06-20} @@{14:30}', 'date', '2025-06-21'),
      '#Unterricht @{2025-06-21} @@{14:30}'
    );
  });

  it('appends when the attribute is missing', () => {
    assert.equal(setAttribute('#Unterricht', 'date', '2025-06-21'), '#Unterricht @{2025-06-21}');
  });

  it('removes an attribute when given null', () => {
    assert.equal(setAttribute('Text @faellig{2025-06-30}', 'due', null), 'Text');
  });

  it('normalises an alias to the canonical spelling', () => {
    assert.equal(setAttribute('@until{2025-01-05}', 'end', '2025-01-06'), '@bis{2025-01-06}');
  });

  it('does not touch a different attribute', () => {
    assert.equal(
      setAttribute('@{2025-01-01} @bis{2025-01-05}', 'end', '2025-01-09'),
      '@{2025-01-01} @bis{2025-01-09}'
    );
  });
});

describe('setTime', () => {
  it('replaces an existing time', () => {
    assert.equal(setTime('@{2025-06-20} @@{14:30}', { start: '15:00' }), '@{2025-06-20} @@{15:00}');
  });

  it('upgrades a legacy brace-less marker to the canonical form', () => {
    assert.equal(setTime('@{2025-06-20} @@14:30', { start: '15:00' }), '@{2025-06-20} @@{15:00}');
  });

  it('appends when there is no time yet', () => {
    assert.equal(
      setTime('@{2025-06-20}', { start: '09:00', end: '11:30' }),
      '@{2025-06-20} @@{09:00-11:30}'
    );
  });

  it('removes the time when given null', () => {
    assert.equal(setTime('@{2025-06-20} @@{14:30}', null), '@{2025-06-20}');
  });

  it('is a no-op when removing a time that is not there', () => {
    assert.equal(setTime('@{2025-06-20}', null), '@{2025-06-20}');
  });
});

describe('round trip between reading and writing', () => {
  // This is the regression guard for the bug that made a task created by the
  // plugin unreadable by the plugin: the writer produced `@@{...}` while the
  // reader looked for `@@...`.
  it('reads back exactly what it wrote', () => {
    const cases = [
      { start: '14:30' },
      { start: '09:00', end: '11:30' },
      { start: '07:05', end: '23:59' },
    ];

    for (const span of cases) {
      const line = setTime(setAttribute('- [ ] Aufgabe', 'date', '2025-06-20'), span);
      assert.deepEqual(findTime(line), span, `time round trip failed for ${formatTime(span)}`);
      assert.deepEqual(findAttributes(line).date, '2025-06-20');
      assert.equal(cleanDescription(line.replace('- [ ] ', '')), 'Aufgabe');
    }
  });

  it('renders a range for humans with an en dash', () => {
    assert.equal(displayTime({ start: '09:00', end: '11:30' }), '09:00–11:30');
    assert.equal(displayTime({ start: '09:00' }), '09:00');
  });
});
