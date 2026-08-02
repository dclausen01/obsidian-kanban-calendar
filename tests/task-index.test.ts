import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backlogTasks, buildTaskIndex, compareTasks, tasksOn } from '../src/calendar/task-index';
import { parseBoard } from '../src/parser/kanban-parser';

const BOARD = `## Doing

- [ ] Frueh @{2025-06-18} @@{08:00}
- [ ] Spaet @{2025-06-18} @@{15:00}
- [ ] Ohne Zeit @{2025-06-18}
- [x] Erledigt ohne Zeit @{2025-06-18}
- [ ] Korrekturphase @{2025-06-20} @bis{2025-06-23}
- [ ] Irgendwann
- [ ] Auch irgendwann
`;

const tasks = parseBoard(BOARD, 'B.md');

describe('buildTaskIndex', () => {
  const index = buildTaskIndex(tasks);

  it('groups tasks by day', () => {
    assert.equal(tasksOn(index, '2025-06-18').length, 4);
  });

  it('leaves undated tasks out of the day index', () => {
    const dated = [...index.values()].flat();
    assert.equal(dated.some((task) => task.description.includes('irgendwann')), false);
  });

  it('spreads a multi-day card across every day of its span', () => {
    for (const iso of ['2025-06-20', '2025-06-21', '2025-06-22', '2025-06-23']) {
      assert.equal(
        tasksOn(index, iso).some((task) => task.description === 'Korrekturphase'),
        true,
        `missing on ${iso}`
      );
    }
    assert.equal(tasksOn(index, '2025-06-24').length, 0);
  });

  it('returns a stable empty list for an unknown day', () => {
    assert.deepEqual(tasksOn(index, '1999-01-01'), []);
    assert.equal(tasksOn(index, '1999-01-01'), tasksOn(index, '2000-01-01'));
  });

  it('sorts timed tasks before untimed ones, in clock order', () => {
    assert.deepEqual(
      tasksOn(index, '2025-06-18').map((task) => task.description),
      ['Frueh', 'Spaet', 'Ohne Zeit', 'Erledigt ohne Zeit']
    );
  });

  it('handles an empty task list', () => {
    assert.equal(buildTaskIndex([]).size, 0);
  });
});

describe('compareTasks', () => {
  const named = (description: string) =>
    tasks.find((task) => task.description === description)!;

  it('puts an earlier start first', () => {
    assert.ok(compareTasks(named('Frueh'), named('Spaet')) < 0);
  });

  it('puts open tasks before completed ones at the same time', () => {
    assert.ok(compareTasks(named('Ohne Zeit'), named('Erledigt ohne Zeit')) < 0);
  });
});

describe('backlogTasks', () => {
  it('returns exactly the cards without a date', () => {
    assert.deepEqual(
      backlogTasks(tasks).map((task) => task.description),
      ['Auch irgendwann', 'Irgendwann']
    );
  });

  it('is empty when everything is scheduled', () => {
    assert.deepEqual(backlogTasks(parseBoard('- [ ] A @{2025-01-01}\n', 'B.md')), []);
  });
});
