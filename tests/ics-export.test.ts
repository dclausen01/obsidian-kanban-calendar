import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { escapeIcsText, foldLine, tasksToIcs } from '../src/ics/ics-export';
import { parseIcs } from '../src/ics/ics-parser';
import { parseBoard } from '../src/parser/kanban-parser';

const BOARD = `## Doing

- [ ] **Konferenz** #Schule @{2025-06-18} @@{14:00-16:00}
- [ ] Korrekturphase @{2025-06-20} @bis{2025-06-23}
- [ ] Ohne Zeit @{2025-06-19}
- [x] Erledigt @{2025-06-17}
- [ ] Ungeplant
`;

const tasks = parseBoard(BOARD, 'Boards/Schule.md');
const NOW = new Date(Date.UTC(2025, 5, 1, 12, 0, 0));

describe('escapeIcsText', () => {
  it('escapes the reserved characters', () => {
    assert.equal(escapeIcsText('a,b;c\\d'), 'a\\,b\\;c\\\\d');
    assert.equal(escapeIcsText('zwei\nZeilen'), 'zwei\\nZeilen');
  });
});

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    assert.equal(foldLine('SUMMARY:kurz'), 'SUMMARY:kurz');
  });

  it('folds long lines with a leading space', () => {
    const folded = foldLine(`SUMMARY:${'a'.repeat(200)}`);
    assert.ok(folded.includes('\r\n '));
    assert.ok(folded.split('\r\n').every((line) => line.length <= 75));
  });

  it('counts bytes, not characters', () => {
    // Umlauts are two octets each; a line that looks short can still be too long.
    const folded = foldLine(`SUMMARY:${'ü'.repeat(60)}`);
    const encoder = new TextEncoder();
    assert.ok(folded.split('\r\n').every((line) => encoder.encode(line).length <= 75));
  });
});

describe('tasksToIcs', () => {
  const ics = tasksToIcs(tasks, { now: NOW });

  it('produces a well-formed calendar', () => {
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
    assert.match(ics, /VERSION:2\.0/);
  });

  it('uses CRLF line endings', () => {
    assert.equal(ics.includes('\n') && !ics.includes('\r\n') ? 'lf' : 'crlf', 'crlf');
  });

  it('skips completed and undated tasks by default', () => {
    assert.ok(!ics.includes('Erledigt'));
    assert.ok(!ics.includes('Ungeplant'));
  });

  it('includes completed tasks on request', () => {
    assert.ok(tasksToIcs(tasks, { now: NOW, includeCompleted: true }).includes('Erledigt'));
  });

  it('writes a timed task as a floating-time event', () => {
    assert.match(ics, /DTSTART:20250618T140000\r\n/);
    assert.match(ics, /DTEND:20250618T160000\r\n/);
  });

  it('writes an untimed task as an all-day event with an exclusive end', () => {
    assert.match(ics, /DTSTART;VALUE=DATE:20250619\r\nDTEND;VALUE=DATE:20250620/);
  });

  it('writes a span with the day after its last day as DTEND', () => {
    assert.match(ics, /DTSTART;VALUE=DATE:20250620\r\nDTEND;VALUE=DATE:20250624/);
  });

  it('carries tags over as categories', () => {
    assert.match(ics, /CATEGORIES:Schule/);
  });

  it('records the source in the description', () => {
    assert.match(ics, /Quelle: Boards\/Schule\.md/);
  });

  it('gives every event a stable uid', () => {
    const uids = [...ics.matchAll(/^UID:(.+)$/gm)].map((match) => match[1]);
    assert.equal(new Set(uids).size, uids.length);
    assert.equal(tasksToIcs(tasks, { now: NOW }), ics, 'output must be reproducible');
  });

  it('skips generated repetitions', () => {
    const withVirtual = [...tasks, { ...tasks[0], id: 'x@2025-07-01', date: '2025-07-01', virtualOf: tasks[0].id }];
    const exported = tasksToIcs(withVirtual, { now: NOW });
    assert.ok(!exported.includes('20250701'));
  });

  it('handles an empty task list', () => {
    const empty = tasksToIcs([], { now: NOW });
    assert.ok(!empty.includes('BEGIN:VEVENT'));
  });
});

describe('export and import round trip', () => {
  it('reads back what it wrote', () => {
    const ics = tasksToIcs(tasks, { now: NOW });
    const events = parseIcs(ics, '2025-06-01', '2025-06-30');

    const konferenz = events.find((event) => event.title === 'Konferenz');
    assert.ok(konferenz, `not found in [${events.map((event) => event.title).join(', ')}]`);
    assert.equal(konferenz.date, '2025-06-18');
    assert.deepEqual(konferenz.time, { start: '14:00', end: '16:00' });

    const span = events.find((event) => event.title === 'Korrekturphase');
    assert.equal(span?.date, '2025-06-20');
    assert.equal(span?.endDate, '2025-06-23', 'the inclusive last day must survive the round trip');
  });
});
