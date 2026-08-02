import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseBoard } from '../src/parser/kanban-parser';
import { applyTaskUpdate, insertTask, type TaskUpdate } from '../src/parser/task-writer';
import type { KanbanTask } from '../src/types';

const BOARD = `---
kanban-plugin: board
---

## Doing

- [ ] **Abi-Prüfungen finalisieren**
	#Unterricht @{2025-06-20}
- [ ] Einkaufen #privat @{2025-06-01} @@{17:00}
- [ ] *Wichtig* Elterngespräch
	@{2025-06-05}

## Done

- [x] **Erledigt** @{2025-05-01}

%% kanban:settings
\`\`\`
{"kanban-plugin":"board"}
\`\`\`
%%
`;

function taskNamed(content: string, description: string): KanbanTask {
  const task = parseBoard(content, 'Board.md').find((candidate) => candidate.description === description);
  assert.ok(task, `no card named "${description}"`);
  return task;
}

/** Applies an update and returns the new content, asserting that it succeeded. */
function write(content: string, description: string, update: TaskUpdate): string {
  const result = applyTaskUpdate(content, taskNamed(content, description), update);
  assert.ok(result.ok, `write failed: ${result.ok ? '' : result.reason}`);
  return result.content;
}

describe('applyTaskUpdate — moving a card', () => {
  it('moves a card whose date sits on the metadata line', () => {
    const next = write(BOARD, 'Abi-Prüfungen finalisieren', { date: '2025-06-25' });
    assert.match(next, /#Unterricht @\{2025-06-25\}/);
    assert.equal(next.includes('@{2025-06-20}'), false);
  });

  it('moves a card whose date sits on the card line', () => {
    const next = write(BOARD, 'Einkaufen', { date: '2025-06-02' });
    assert.match(next, /- \[ \] Einkaufen #privat @\{2025-06-02\} @@\{17:00\}/);
  });

  it('moves a card written with emphasis', () => {
    // The old text-search write path could not find this card at all, so
    // dragging it silently did nothing.
    const next = write(BOARD, 'Wichtig Elterngespräch', { date: '2025-06-09' });
    assert.match(next, /@\{2025-06-09\}/);
    assert.equal(next.includes('@{2025-06-05}'), false);
  });

  it('leaves every other line untouched', () => {
    const next = write(BOARD, 'Einkaufen', { date: '2025-06-02' });
    const before = BOARD.split('\n');
    const after = next.split('\n');
    assert.equal(before.length, after.length);
    const differing = before.filter((line, index) => line !== after[index]);
    assert.equal(differing.length, 1);
  });

  it('adds a date to a card that had none', () => {
    const board = '## To Do\n\n- [ ] Irgendwann\n';
    const next = write(board, 'Irgendwann', { date: '2025-07-01' });
    assert.match(next, /- \[ \] Irgendwann @\{2025-07-01\}/);
  });

  it('puts a new date on the metadata line when there is one', () => {
    const board = '- [ ] **Karte**\n\t#tag\n';
    const next = write(board, 'Karte', { date: '2025-07-01' });
    assert.equal(next, '- [ ] **Karte**\n\t#tag @{2025-07-01}\n');
  });
});

describe('applyTaskUpdate — time', () => {
  it('replaces an existing time', () => {
    const next = write(BOARD, 'Einkaufen', { time: { start: '18:30' } });
    assert.match(next, /@@\{18:30\}/);
    assert.equal(next.includes('@@{17:00}'), false);
  });

  it('adds a time range to a card that had none', () => {
    const next = write(BOARD, 'Abi-Prüfungen finalisieren', {
      time: { start: '09:00', end: '11:30' },
    });
    assert.match(next, /#Unterricht @\{2025-06-20\} @@\{09:00-11:30\}/);
  });

  it('removes a time', () => {
    const next = write(BOARD, 'Einkaufen', { time: null });
    assert.equal(next.includes('@@'), false);
    assert.match(next, /- \[ \] Einkaufen #privat @\{2025-06-01\}/);
  });

  it('upgrades a legacy brace-less marker when the time changes', () => {
    const board = '- [ ] Alt\n\t@{2025-01-01} @@14:30\n';
    const next = write(board, 'Alt', { time: { start: '15:00' } });
    assert.match(next, /@@\{15:00\}/);
  });
});

describe('applyTaskUpdate — completion and title', () => {
  it('ticks a card off', () => {
    const next = write(BOARD, 'Einkaufen', { completed: true });
    assert.match(next, /- \[x\] Einkaufen/);
  });

  it('un-ticks a card', () => {
    const next = write(BOARD, 'Erledigt', { completed: false });
    assert.match(next, /- \[ \] \*\*Erledigt\*\*/);
  });

  it('renames a card while keeping its markers', () => {
    const next = write(BOARD, 'Einkaufen', { title: 'Wocheneinkauf' });
    assert.match(next, /- \[ \] Wocheneinkauf #privat @\{2025-06-01\} @@\{17:00\}/);
  });

  it('keeps a wikilink when the title is edited around it', () => {
    const board = '- [ ] Termin mit [[Schulleitung]] @{2025-01-01}\n';
    const task = taskNamed(board, 'Termin mit Schulleitung');
    assert.equal(task.title, 'Termin mit [[Schulleitung]]');

    const result = applyTaskUpdate(board, task, {
      title: 'Kurzer Termin mit [[Schulleitung]]',
    });
    assert.ok(result.ok);
    assert.equal(result.content, '- [ ] Kurzer Termin mit [[Schulleitung]] @{2025-01-01}\n');
  });

  it('applies several changes in one write', () => {
    const next = write(BOARD, 'Einkaufen', {
      completed: true,
      date: '2025-06-03',
      time: { start: '19:00' },
    });
    assert.match(next, /- \[x\] Einkaufen #privat @\{2025-06-03\} @@\{19:00\}/);
  });
});

describe('applyTaskUpdate — refusing to guess', () => {
  it('reports no-change when nothing differs', () => {
    const result = applyTaskUpdate(BOARD, taskNamed(BOARD, 'Einkaufen'), { date: '2025-06-01' });
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.reason, 'no-change');
  });

  it('reports not-found when the card is gone', () => {
    const task = taskNamed(BOARD, 'Einkaufen');
    const withoutCard = BOARD.replace(/- \[ \] Einkaufen.*\n/, '');
    const result = applyTaskUpdate(withoutCard, task, { date: '2025-06-02' });
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.reason, 'not-found');
  });

  it('follows a card that moved a few lines within the file', () => {
    const task = taskNamed(BOARD, 'Einkaufen');
    const shifted = BOARD.replace('## Doing\n', '## Doing\n\n- [ ] Neue Karte davor\n');
    const result = applyTaskUpdate(shifted, task, { date: '2025-06-02' });
    assert.ok(result.ok);
    assert.match(result.content, /Einkaufen #privat @\{2025-06-02\}/);
  });

  it('refuses when two identical cards sit equally far away', () => {
    const board = ['- [ ] A', '- [ ] Doppelt', '- [ ] B', '- [ ] Doppelt', '- [ ] C', ''].join('\n');
    const tasks = parseBoard(board, 'B.md');
    const middle = tasks[2]; // the "B" card, with a "Doppelt" on either side
    const impostor: KanbanTask = { ...middle, rawText: 'Doppelt' };
    const result = applyTaskUpdate(board, impostor, { date: '2025-01-01' });
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.reason, 'ambiguous');
  });

  it('does not touch a subtask when the card is edited', () => {
    const board = '- [ ] **Karte** @{2025-01-01}\n\t- [ ] Unteraufgabe @{2025-02-02}\n';
    const next = write(board, 'Karte', { date: '2025-01-05' });
    assert.match(next, /\*\*Karte\*\* @\{2025-01-05\}/);
    assert.match(next, /Unteraufgabe @\{2025-02-02\}/);
  });
});

describe('insertTask', () => {
  it('appends to the first lane that is not a done lane', () => {
    const result = insertTask(BOARD, { title: 'Neue Aufgabe', date: '2025-07-01' });
    assert.ok(result.ok);
    const lines = result.content.split('\n');
    assert.equal(lines[result.line], '- [ ] Neue Aufgabe');
    assert.equal(lines[result.line + 1], '\t@{2025-07-01}');
    // Still inside "Doing", above the "## Done" heading.
    assert.ok(result.line < lines.indexOf('## Done'));
  });

  it('writes tags, date and time in the canonical form', () => {
    const result = insertTask(BOARD, {
      title: 'Konferenz',
      date: '2025-07-02',
      time: { start: '14:00', end: '16:00' },
      tags: ['Schule', '#privat'],
    });
    assert.ok(result.ok);
    assert.match(result.content, /\t#Schule #privat @\{2025-07-02\} @@\{14:00-16:00\}/);
  });

  it('writes into the named lane', () => {
    const result = insertTask(BOARD, { title: 'Nachtrag', listName: 'Done' });
    assert.ok(result.ok);
    const lines = result.content.split('\n');
    assert.ok(result.line > lines.indexOf('## Done'));
  });

  it('never writes into the Kanban settings block', () => {
    const result = insertTask(BOARD, { title: 'Nachtrag', listName: 'Done' });
    assert.ok(result.ok);
    const lines = result.content.split('\n');
    assert.ok(result.line < lines.findIndex((line) => line.startsWith('%% kanban:settings')));
  });

  it('emits a one-liner when there is no metadata', () => {
    const result = insertTask(BOARD, { title: 'Ohne alles' });
    assert.ok(result.ok);
    assert.equal(result.content.split('\n')[result.line], '- [ ] Ohne alles');
    assert.notEqual(result.content.split('\n')[result.line + 1], '\t');
  });

  it('reports no-lane for a file without headings', () => {
    const result = insertTask('Nur Text\n', { title: 'X' });
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.reason, 'no-lane');
  });

  it('produces a card the parser reads back identically', () => {
    // The round trip that was broken before: written as `@@{...}`, read as `@@...`.
    const result = insertTask(BOARD, {
      title: 'Rückwärts lesbar',
      date: '2025-08-08',
      time: { start: '08:15', end: '09:45' },
      tags: ['#Test'],
    });
    assert.ok(result.ok);

    const parsed = parseBoard(result.content, 'Board.md').find(
      (task) => task.description === 'Rückwärts lesbar'
    );
    assert.ok(parsed);
    assert.equal(parsed.date, '2025-08-08');
    assert.deepEqual(parsed.time, { start: '08:15', end: '09:45' });
    assert.deepEqual(parsed.tags, ['#Test']);
    assert.equal(parsed.completed, false);
    assert.equal(parsed.listName, 'Doing');
  });
});
