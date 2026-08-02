import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  expandRecurrence,
  expandRecurringTasks,
  parseRecurrence,
} from '../src/calendar/recurrence';
import { parseBoard } from '../src/parser/kanban-parser';

describe('parseRecurrence', () => {
  it('reads the German words', () => {
    assert.deepEqual(parseRecurrence('täglich'), { kind: 'daily', interval: 1 });
    assert.deepEqual(parseRecurrence('wöchentlich'), { kind: 'weekly', interval: 1 });
    assert.deepEqual(parseRecurrence('monatlich'), { kind: 'monthly', interval: 1 });
    assert.deepEqual(parseRecurrence('jährlich'), { kind: 'yearly', interval: 1 });
  });

  it('reads the English words', () => {
    assert.deepEqual(parseRecurrence('weekly'), { kind: 'weekly', interval: 1 });
    assert.deepEqual(parseRecurrence('every 3 days'), { kind: 'daily', interval: 3 });
  });

  it('reads an interval', () => {
    assert.deepEqual(parseRecurrence('alle 2 wochen'), { kind: 'weekly', interval: 2 });
    assert.deepEqual(parseRecurrence('alle 3 monate'), { kind: 'monthly', interval: 3 });
  });

  it('reads working days', () => {
    assert.deepEqual(parseRecurrence('werktags'), { kind: 'weekdays', interval: 1 });
    assert.deepEqual(parseRecurrence('weekdays'), { kind: 'weekdays', interval: 1 });
  });

  it('reads a list of weekdays', () => {
    assert.deepEqual(parseRecurrence('mo,mi,fr'), { kind: 'byday', interval: 1, days: [1, 3, 5] });
    assert.deepEqual(parseRecurrence('Di Do'), { kind: 'byday', interval: 1, days: [2, 4] });
  });

  it('returns null for anything it cannot place', () => {
    assert.equal(parseRecurrence('gelegentlich'), null);
    assert.equal(parseRecurrence(''), null);
  });

  it('reads the French words', () => {
    assert.deepEqual(parseRecurrence('quotidien'), { kind: 'daily', interval: 1 });
    assert.deepEqual(parseRecurrence('hebdomadaire'), { kind: 'weekly', interval: 1 });
    assert.deepEqual(parseRecurrence('mensuel'), { kind: 'monthly', interval: 1 });
    assert.deepEqual(parseRecurrence('annuel'), { kind: 'yearly', interval: 1 });
    assert.deepEqual(parseRecurrence('toutes les 2 semaines'), { kind: 'weekly', interval: 2 });
    assert.deepEqual(parseRecurrence('tous les 3 mois'), { kind: 'monthly', interval: 3 });
  });

  it('reads the Spanish words', () => {
    assert.deepEqual(parseRecurrence('diario'), { kind: 'daily', interval: 1 });
    assert.deepEqual(parseRecurrence('semanal'), { kind: 'weekly', interval: 1 });
    assert.deepEqual(parseRecurrence('mensual'), { kind: 'monthly', interval: 1 });
    assert.deepEqual(parseRecurrence('anual'), { kind: 'yearly', interval: 1 });
    assert.deepEqual(parseRecurrence('cada 2 semanas'), { kind: 'weekly', interval: 2 });
    assert.deepEqual(parseRecurrence('cada 3 meses'), { kind: 'monthly', interval: 3 });
  });

  it('reads accented words, which an ASCII word boundary would miss', () => {
    // `\baño\b` never matches, because ñ is not an ASCII word character.
    assert.deepEqual(parseRecurrence('cada año'), { kind: 'yearly', interval: 1 });
    assert.deepEqual(parseRecurrence('chaque année'), { kind: 'yearly', interval: 1 });
    assert.deepEqual(parseRecurrence('cada día'), { kind: 'daily', interval: 1 });
  });

  it('reads working days in French and Spanish', () => {
    // "jours ouvrés" also contains "jours"; the weekday rule has to win.
    assert.deepEqual(parseRecurrence('jours ouvrés'), { kind: 'weekdays', interval: 1 });
    assert.deepEqual(parseRecurrence('días laborables'), { kind: 'weekdays', interval: 1 });
  });

  it('reads French and Spanish weekday lists', () => {
    assert.deepEqual(parseRecurrence('lun,mer,ven'), { kind: 'byday', interval: 1, days: [1, 3, 5] });
    assert.deepEqual(parseRecurrence('lunes miércoles viernes'), {
      kind: 'byday',
      interval: 1,
      days: [1, 3, 5],
    });
    assert.deepEqual(parseRecurrence('mar jue'), { kind: 'byday', interval: 1, days: [2, 4] });
  });

  it('keeps the German meaning of the ambiguous two-letter days', () => {
    // `di` is Dienstag here, not dimanche; `do` is Donnerstag, not domingo.
    // Existing boards depend on this, so Sunday needs the longer form.
    assert.deepEqual(parseRecurrence('di'), { kind: 'byday', interval: 1, days: [2] });
    assert.deepEqual(parseRecurrence('do'), { kind: 'byday', interval: 1, days: [4] });
    assert.deepEqual(parseRecurrence('dim'), { kind: 'byday', interval: 1, days: [0] });
    assert.deepEqual(parseRecurrence('dom'), { kind: 'byday', interval: 1, days: [0] });
  });

  it('agrees across languages where the abbreviations agree', () => {
    for (const [input, day] of [
      ['mi', 3],
      ['mie', 3],
      ['me', 3],
      ['sa', 6],
      ['sam', 6],
      ['sab', 6],
    ] as const) {
      assert.deepEqual(parseRecurrence(input)?.days, [day], `${input}`);
    }
  });
});

describe('expandRecurrence', () => {
  it('repeats weekly and skips the original day', () => {
    assert.deepEqual(
      expandRecurrence('2025-06-02', { kind: 'weekly', interval: 1 }, '2025-06-01', '2025-06-30'),
      ['2025-06-09', '2025-06-16', '2025-06-23', '2025-06-30']
    );
  });

  it('honours the interval', () => {
    assert.deepEqual(
      expandRecurrence('2025-06-02', { kind: 'weekly', interval: 2 }, '2025-06-01', '2025-06-30'),
      ['2025-06-16', '2025-06-30']
    );
  });

  it('repeats monthly on the same day of month', () => {
    assert.deepEqual(
      expandRecurrence('2025-01-15', { kind: 'monthly', interval: 1 }, '2025-01-01', '2025-04-30'),
      ['2025-02-15', '2025-03-15', '2025-04-15']
    );
  });

  it('produces the working days of a week', () => {
    assert.deepEqual(
      expandRecurrence('2025-06-02', { kind: 'weekdays', interval: 1 }, '2025-06-01', '2025-06-08'),
      ['2025-06-03', '2025-06-04', '2025-06-05', '2025-06-06']
    );
  });

  it('produces the selected weekdays', () => {
    assert.deepEqual(
      expandRecurrence(
        '2025-06-02',
        { kind: 'byday', interval: 1, days: [1, 4] },
        '2025-06-01',
        '2025-06-14'
      ),
      ['2025-06-05', '2025-06-09', '2025-06-12']
    );
  });

  it('stays inside the window', () => {
    const days = expandRecurrence(
      '2020-01-01',
      { kind: 'daily', interval: 1 },
      '2025-06-01',
      '2025-06-05'
    );
    assert.ok(days.every((iso) => iso >= '2025-06-01' && iso <= '2025-06-05'));
  });

  it('returns nothing when the window is before the start', () => {
    assert.deepEqual(
      expandRecurrence('2025-06-02', { kind: 'weekly', interval: 1 }, '2024-01-01', '2024-12-31'),
      []
    );
  });

  it('terminates rather than filling memory', () => {
    const days = expandRecurrence(
      '2000-01-01',
      { kind: 'daily', interval: 1 },
      '2000-01-01',
      '2100-01-01'
    );
    assert.ok(days.length <= 400);
  });
});

describe('expandRecurringTasks', () => {
  const board = `## Doing

- [x] Klassenrat @{2025-06-02} @@{08:00} @wdh{woche}
- [ ] Einmalig @{2025-06-03}
`;
  const tasks = parseBoard(board, 'B.md');

  it('keeps the original cards', () => {
    const expanded = expandRecurringTasks(tasks, '2025-06-01', '2025-06-30');
    assert.ok(expanded.some((task) => task.id === tasks[0].id && !task.virtualOf));
  });

  it('adds a virtual copy per repetition', () => {
    const expanded = expandRecurringTasks(tasks, '2025-06-01', '2025-06-30');
    const virtual = expanded.filter((task) => task.virtualOf);
    assert.equal(virtual.length, 4);
    assert.ok(virtual.every((task) => task.virtualOf === tasks[0].id));
  });

  it('gives every copy a distinct id and keeps the time', () => {
    const virtual = expandRecurringTasks(tasks, '2025-06-01', '2025-06-30').filter(
      (task) => task.virtualOf
    );
    assert.equal(new Set(virtual.map((task) => task.id)).size, virtual.length);
    assert.deepEqual(virtual[0].time, { start: '08:00' });
  });

  it('does not carry the original completion into future repetitions', () => {
    // Ticking off this week's meeting must not tick off every future one.
    const virtual = expandRecurringTasks(tasks, '2025-06-01', '2025-06-30').filter(
      (task) => task.virtualOf
    );
    assert.ok(virtual.every((task) => task.completed === false));
  });

  it('leaves cards without a repeat rule alone', () => {
    const expanded = expandRecurringTasks(tasks, '2025-06-01', '2025-06-30');
    assert.equal(expanded.filter((task) => task.description === 'Einmalig').length, 1);
  });

  it('ignores an unparseable rule instead of failing', () => {
    const odd = parseBoard('- [ ] X @{2025-06-02} @wdh{gelegentlich}\n', 'B.md');
    assert.equal(expandRecurringTasks(odd, '2025-06-01', '2025-06-30').length, 1);
  });
});
