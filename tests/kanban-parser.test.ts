import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { extractListNames, filterTasks, parseBoard } from '../src/parser/kanban-parser';
import type { KanbanTask } from '../src/types';

/** The board from TESTING.md, which the previous parser mangled. */
const REAL_BOARD = `---
kanban-plugin: board
---

## Doing

- [ ] **Abi-Prüfungen finalisieren**
	#Unterricht @{2025-06-20}
- [ ] **Nachbereitung FoBi systemische Beratung**
	- [x] Evaluation verschicken
	- [x] TaskCards aktualisieren
	- [ ] TN-Zertifikate drucken
	#Fortbildungen @{2025-06-18} @@{14:30}
- [ ] **Wintergartendachreinigung anrufen**
	#privat @{2025-05-26}

## To Do

- [ ] **Hausaufgaben-Abgaben Forms**
  - [ ] BGG24 (mit Aufg. 1)
  - [ ] BGWT24
  #Unterricht @{2025-05-20}
- [ ] **Termin mit [[Schulleitung]]**
	#Prüfung @{2025-06-19} @@{09:00-11:30}

## Done

- [x] **Medikamente bei der Apotheke abholen**
	#privat @{2025-06-05}

%% kanban:settings
\`\`\`
{"kanban-plugin":"board","date-format":"YYYY-MM-DD"}
\`\`\`
%%
`;

function byDescription(tasks: KanbanTask[], description: string): KanbanTask {
  const task = tasks.find((candidate) => candidate.description === description);
  assert.ok(task, `no task named "${description}" in [${tasks.map((t) => t.description).join(' | ')}]`);
  return task;
}

describe('parseBoard — the card block', () => {
  const tasks = parseBoard(REAL_BOARD, 'Boards/Schule.md');

  it('keeps a card whose metadata sits below three subtasks', () => {
    // The old parser looked ahead exactly three lines, so this card silently
    // disappeared from the calendar while its subtasks showed up instead.
    const card = byDescription(tasks, 'Nachbereitung FoBi systemische Beratung');
    assert.equal(card.date, '2025-06-18');
    assert.deepEqual(card.time, { start: '14:30' });
    assert.deepEqual(card.tags, ['#Fortbildungen']);
  });

  it('reads a card indented with two spaces', () => {
    // Only tabs and four spaces were recognised before, so two-space boards
    // lost every card that had subtasks.
    const card = byDescription(tasks, 'Hausaufgaben-Abgaben Forms');
    assert.equal(card.date, '2025-05-20');
    assert.equal(card.progress.total, 2);
  });

  it('does not emit subtasks as calendar entries by default', () => {
    assert.equal(
      tasks.some((task) => task.description === 'Evaluation verschicken'),
      false
    );
    assert.equal(tasks.every((task) => task.isSubtask === false), true);
  });

  it('counts subtask progress on the card', () => {
    const card = byDescription(tasks, 'Nachbereitung FoBi systemische Beratung');
    assert.deepEqual(card.progress, { done: 2, total: 3 });
  });

  it('reports no progress for a card without subtasks', () => {
    assert.deepEqual(byDescription(tasks, 'Abi-Prüfungen finalisieren').progress, {
      done: 0,
      total: 0,
    });
  });

  it('assigns each card to its lane', () => {
    assert.equal(byDescription(tasks, 'Abi-Prüfungen finalisieren').listName, 'Doing');
    assert.equal(byDescription(tasks, 'Hausaufgaben-Abgaben Forms').listName, 'To Do');
    assert.equal(byDescription(tasks, 'Medikamente bei der Apotheke abholen').listName, 'Done');
  });

  it('keeps umlauts in tags', () => {
    assert.deepEqual(byDescription(tasks, 'Termin mit Schulleitung').tags, ['#Prüfung']);
  });

  it('resolves wikilinks in the description and records the target', () => {
    const card = byDescription(tasks, 'Termin mit Schulleitung');
    assert.equal(card.linkedNote, 'Schulleitung');
  });

  it('reads a time range', () => {
    assert.deepEqual(byDescription(tasks, 'Termin mit Schulleitung').time, {
      start: '09:00',
      end: '11:30',
    });
  });

  it('marks done cards as completed', () => {
    assert.equal(byDescription(tasks, 'Medikamente bei der Apotheke abholen').completed, true);
    assert.equal(byDescription(tasks, 'Abi-Prüfungen finalisieren').completed, false);
  });

  it('ignores frontmatter and the Kanban settings block', () => {
    assert.equal(
      tasks.some((task) => task.description.includes('kanban-plugin')),
      false
    );
  });

  it('finds exactly the six cards on the board', () => {
    assert.equal(tasks.length, 6);
  });
});

describe('parseBoard — identity', () => {
  it('uses file and line as the id', () => {
    const tasks = parseBoard('## Doing\n\n- [ ] Aufgabe @{2025-01-01}\n', 'Board.md');
    assert.equal(tasks[0].id, 'Board.md:2');
    assert.equal(tasks[0].line, 2);
  });

  it('gives identical cards distinct ids', () => {
    // Two cards with the same text on the same day used to collide, which
    // produced duplicate React keys and edits landing on the wrong card.
    const board = `## Doing

- [ ] Klassenarbeit korrigieren BGG24 @{2025-01-01}
- [ ] Klassenarbeit korrigieren BGWT24 @{2025-01-01}
- [ ] Klassenarbeit korrigieren BGG24 @{2025-01-01}
`;
    const tasks = parseBoard(board, 'Board.md');
    const ids = new Set(tasks.map((task) => task.id));
    assert.equal(tasks.length, 3);
    assert.equal(ids.size, 3);
  });

  it('keeps the raw line text for the writer', () => {
    const tasks = parseBoard('- [ ] **Fett** #tag @{2025-01-01}\n', 'B.md');
    assert.equal(tasks[0].rawText, '**Fett** #tag @{2025-01-01}');
    assert.equal(tasks[0].description, 'Fett');
  });
});

describe('parseBoard — scheduling attributes', () => {
  it('returns cards without a date instead of dropping them', () => {
    // The backlog sidebar needs exactly these.
    const tasks = parseBoard('## To Do\n\n- [ ] Irgendwann mal aufräumen\n', 'B.md');
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].date, undefined);
  });

  it('reads span, deadline and recurrence', () => {
    const board = '- [ ] Korrekturphase @{2025-01-13} @bis{2025-01-24} @faellig{2025-01-27} @wdh{jahr}\n';
    const task = parseBoard(board, 'B.md')[0];
    assert.equal(task.date, '2025-01-13');
    assert.equal(task.endDate, '2025-01-24');
    assert.equal(task.dueDate, '2025-01-27');
    assert.equal(task.repeat, 'jahr');
  });

  it('drops an end date that precedes the start', () => {
    const task = parseBoard('- [ ] Unsinn @{2025-01-20} @bis{2025-01-10}\n', 'B.md')[0];
    assert.equal(task.endDate, undefined);
  });

  it('still reads the legacy brace-less time marker', () => {
    const task = parseBoard('- [ ] Alt\n\t@{2025-01-01} @@14:30\n', 'B.md')[0];
    assert.deepEqual(task.time, { start: '14:30' });
  });

  it('reads metadata from the card line itself', () => {
    const task = parseBoard('- [ ] Einkaufen #privat @{2025-06-01} @@{17:00}\n', 'B.md')[0];
    assert.equal(task.date, '2025-06-01');
    assert.deepEqual(task.time, { start: '17:00' });
    assert.equal(task.description, 'Einkaufen');
  });
});

describe('parseBoard — subtasks as entries', () => {
  const board = `## Doing

- [ ] **Eltern-Abende**
	- [x] BGG24 @{2025-02-03}
	- [ ] BGWT24
	#Unterricht @{2025-02-10} @@{18:00}
`;

  it('emits subtasks when asked to', () => {
    const tasks = parseBoard(board, 'B.md', { includeSubtasks: true });
    assert.equal(tasks.length, 3);
  });

  it('lets a subtask keep its own date', () => {
    const tasks = parseBoard(board, 'B.md', { includeSubtasks: true });
    assert.equal(byDescription(tasks, 'BGG24').date, '2025-02-03');
  });

  it('inherits the card date, time and tags when the subtask has none', () => {
    const tasks = parseBoard(board, 'B.md', { includeSubtasks: true });
    const inherited = byDescription(tasks, 'BGWT24');
    assert.equal(inherited.date, '2025-02-10');
    assert.deepEqual(inherited.time, { start: '18:00' });
    assert.deepEqual(inherited.tags, ['#Unterricht']);
  });

  it('links a subtask to its card', () => {
    const tasks = parseBoard(board, 'B.md', { includeSubtasks: true });
    assert.equal(byDescription(tasks, 'BGWT24').parentId, byDescription(tasks, 'Eltern-Abende').id);
    assert.equal(byDescription(tasks, 'BGWT24').isSubtask, true);
  });
});

describe('parseBoard — robustness', () => {
  it('ignores checkbox lines inside a fenced code block', () => {
    const board = `## Doing

\`\`\`markdown
- [ ] Beispiel aus der Doku @{2025-01-01}
\`\`\`

- [ ] Echte Aufgabe @{2025-01-02}
`;
    const tasks = parseBoard(board, 'B.md');
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].description, 'Echte Aufgabe');
  });

  it('handles an empty file and a file without tasks', () => {
    assert.deepEqual(parseBoard('', 'B.md'), []);
    assert.deepEqual(parseBoard('Nur Fließtext.\n\n## Überschrift\n', 'B.md'), []);
  });

  it('handles CRLF line endings', () => {
    const tasks = parseBoard('## Doing\r\n\r\n- [ ] Aufgabe @{2025-01-01}\r\n', 'B.md');
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].date, '2025-01-01');
    assert.equal(tasks[0].description, 'Aufgabe');
  });

  it('does not treat a nested list without checkboxes as a card boundary', () => {
    const board = `- [ ] Vortrag vorbereiten
	- Folien
	- Handout
	@{2025-03-01}
`;
    const tasks = parseBoard(board, 'B.md');
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].date, '2025-03-01');
  });

  it('resets the lane at the archive separator', () => {
    const board = `## Done

- [x] Erledigt @{2025-01-01}

***

- [x] Archiviert @{2024-01-01}
`;
    const tasks = parseBoard(board, 'B.md');
    assert.equal(byDescription(tasks, 'Erledigt').listName, 'Done');
    assert.equal(byDescription(tasks, 'Archiviert').listName, undefined);
  });
});

describe('extractListNames', () => {
  it('returns lane headings in document order', () => {
    assert.deepEqual(extractListNames(REAL_BOARD), ['Doing', 'To Do', 'Done']);
  });

  it('ignores headings inside code blocks and settings', () => {
    const board = '## A\n\n```\n## Nicht echt\n```\n\n## B\n';
    assert.deepEqual(extractListNames(board), ['A', 'B']);
  });
});

describe('filterTasks', () => {
  const tasks = parseBoard(REAL_BOARD, 'Boards/Schule.md');

  it('passes everything through without a filter', () => {
    assert.equal(filterTasks(tasks, {}).length, tasks.length);
  });

  it('hides completed tasks when asked', () => {
    // This setting existed in the UI for months without doing anything.
    const visible = filterTasks(tasks, { showCompleted: false });
    assert.equal(visible.some((task) => task.completed), false);
    assert.equal(visible.length, tasks.length - 1);
  });

  it('restricts to the included lists', () => {
    const visible = filterTasks(tasks, { includedLists: ['Doing'] });
    assert.equal(visible.every((task) => task.listName === 'Doing'), true);
  });

  it('removes the excluded lists', () => {
    const visible = filterTasks(tasks, { excludedLists: ['Done'] });
    assert.equal(visible.some((task) => task.listName === 'Done'), false);
  });

  it('lets exclusion win over inclusion', () => {
    const visible = filterTasks(tasks, { includedLists: ['Doing'], excludedLists: ['Doing'] });
    assert.equal(visible.length, 0);
  });

  it('keeps tasks from files that have no lanes at all', () => {
    const loose = parseBoard('- [ ] Aus einer normalen Notiz @{2025-01-01}\n', 'Notiz.md');
    assert.equal(filterTasks(loose, { includedLists: ['Doing'] }).length, 1);
  });
});
