import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findInteropAttributes, stripInteropMarkers } from '../src/parser/interop';
import { parseBoard } from '../src/parser/kanban-parser';

describe('findInteropAttributes — Tasks plugin', () => {
  it('reads the scheduled emoji as the planning day', () => {
    assert.equal(findInteropAttributes('Aufgabe ⏳ 2025-06-20').date, '2025-06-20');
  });

  it('reads the due emoji as the deadline', () => {
    assert.equal(findInteropAttributes('Aufgabe 📅 2025-06-30').due, '2025-06-30');
  });

  it('reads both at once', () => {
    const found = findInteropAttributes('Aufgabe ⏳ 2025-06-20 📅 2025-06-30');
    assert.equal(found.date, '2025-06-20');
    assert.equal(found.due, '2025-06-30');
  });

  it('reads the start emoji when there is no scheduled date', () => {
    assert.equal(findInteropAttributes('Aufgabe 🛫 2025-06-18').date, '2025-06-18');
  });

  it('reads the repeat emoji', () => {
    assert.equal(findInteropAttributes('Aufgabe 🔁 every week 📅 2025-06-30').repeat, 'every week');
  });

  it('ignores an invalid date', () => {
    assert.equal(findInteropAttributes('Aufgabe 📅 2025-02-30').due, undefined);
  });
});

describe('findInteropAttributes — Dataview', () => {
  it('reads bracketed inline fields', () => {
    const found = findInteropAttributes('Aufgabe [scheduled:: 2025-06-20] [due:: 2025-06-30]');
    assert.equal(found.date, '2025-06-20');
    assert.equal(found.due, '2025-06-30');
  });

  it('reads parenthesised inline fields', () => {
    assert.equal(findInteropAttributes('Aufgabe (due:: 2025-06-30)').due, '2025-06-30');
  });

  it('reads German field names', () => {
    assert.equal(findInteropAttributes('Aufgabe [fällig:: 2025-06-30]').due, '2025-06-30');
  });

  it('ignores unknown fields', () => {
    assert.deepEqual(findInteropAttributes('Aufgabe [priority:: hoch]'), {});
  });
});

describe('findInteropAttributes — plain times', () => {
  it('only reads a bare clock time when asked', () => {
    assert.equal(findInteropAttributes('Besprechung 14:30').time, undefined);
    assert.deepEqual(findInteropAttributes('Besprechung 14:30', { plainTime: true }).time, {
      start: '14:30',
    });
  });

  it('reads a bare range', () => {
    assert.deepEqual(findInteropAttributes('Besprechung 9:00-11:30', { plainTime: true }).time, {
      start: '09:00',
      end: '11:30',
    });
  });
});

describe('stripInteropMarkers', () => {
  it('removes emoji fields and inline fields', () => {
    assert.equal(
      stripInteropMarkers('Klassenarbeit korrigieren ⏳ 2025-06-20 📅 2025-06-30 [due:: 2025-06-30]'),
      'Klassenarbeit korrigieren'
    );
  });

  it('removes priority markers', () => {
    assert.equal(stripInteropMarkers('Wichtig ⏫'), 'Wichtig');
  });

  it('leaves ordinary text untouched', () => {
    assert.equal(stripInteropMarkers('Ganz normaler Titel'), 'Ganz normaler Titel');
  });
});

describe('parseBoard with foreign syntax', () => {
  it('reads a Tasks-plugin line', () => {
    const [task] = parseBoard('- [ ] Aufsatz bewerten ⏳ 2025-06-20 📅 2025-06-30\n', 'B.md');
    assert.equal(task.date, '2025-06-20');
    assert.equal(task.dueDate, '2025-06-30');
    assert.equal(task.description, 'Aufsatz bewerten');
  });

  it('reads a Dataview line', () => {
    const [task] = parseBoard('- [ ] Antrag stellen [scheduled:: 2025-07-01]\n', 'B.md');
    assert.equal(task.date, '2025-07-01');
    assert.equal(task.description, 'Antrag stellen');
  });

  it('schedules a due-only card on its deadline', () => {
    const [task] = parseBoard('- [ ] Abgabe 📅 2025-06-30\n', 'B.md');
    assert.equal(task.date, '2025-06-30');
    assert.equal(task.dueDate, '2025-06-30');
  });

  it('lets the native syntax win', () => {
    const [task] = parseBoard('- [ ] Doppelt @{2025-01-01} ⏳ 2025-06-20\n', 'B.md');
    assert.equal(task.date, '2025-01-01');
  });

  it('can be switched off', () => {
    const [task] = parseBoard('- [ ] Aufsatz ⏳ 2025-06-20\n', 'B.md', { readForeignSyntax: false });
    assert.equal(task.date, undefined);
  });
});
