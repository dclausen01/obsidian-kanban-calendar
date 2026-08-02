import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayWorkload, formatMinutes, taskMinutes } from '../src/calendar/workload';
import { parseBoard } from '../src/parser/kanban-parser';

const tasks = (board: string) => parseBoard(board, 'B.md');

describe('taskMinutes', () => {
  it('uses the length of a time range', () => {
    const [task] = tasks('- [ ] Konferenz @{2025-06-18} @@{14:00-16:30}\n');
    assert.equal(taskMinutes(task, 30), 150);
  });

  it('falls back to the default for a point in time', () => {
    const [task] = tasks('- [ ] Anruf @{2025-06-18} @@{14:00}\n');
    assert.equal(taskMinutes(task, 30), 30);
  });

  it('falls back to the default for an untimed task', () => {
    // Otherwise a day full of untimed work would look empty, which is the
    // illusion this whole module exists to dispel.
    const [task] = tasks('- [ ] Korrigieren @{2025-06-18}\n');
    assert.equal(taskMinutes(task, 45), 45);
  });

  it('costs a multi-day span the default per day, not its full length', () => {
    const [task] = tasks('- [ ] Korrekturphase @{2025-06-18} @bis{2025-06-25}\n');
    assert.equal(taskMinutes(task, 30), 30);
  });
});

describe('dayWorkload', () => {
  const day = tasks(`## Doing

- [ ] A @{2025-06-18} @@{08:00-10:00}
- [ ] B @{2025-06-18} @@{10:00-12:00}
- [ ] C @{2025-06-18}
- [x] Erledigt @{2025-06-18} @@{13:00-17:00}
`);

  it('sums the open tasks only', () => {
    const workload = dayWorkload(day, 480, 30);
    assert.equal(workload.minutes, 120 + 120 + 30);
    assert.equal(workload.count, 3);
  });

  it('reports the ratio against the budget', () => {
    assert.equal(dayWorkload(day, 270, 30).ratio, 1);
    assert.equal(dayWorkload(day, 540, 30).ratio, 0.5);
  });

  it('flags an overloaded day', () => {
    assert.equal(dayWorkload(day, 120, 30).overloaded, true);
    assert.equal(dayWorkload(day, 480, 30).overloaded, false);
  });

  it('reports a zero ratio when no budget is configured', () => {
    const workload = dayWorkload(day, 0, 30);
    assert.equal(workload.ratio, 0);
    assert.equal(workload.overloaded, false);
    assert.equal(workload.minutes, 270, 'minutes are still counted');
  });

  it('handles an empty day', () => {
    assert.deepEqual(dayWorkload([], 480, 30), {
      minutes: 0,
      count: 0,
      ratio: 0,
      overloaded: false,
    });
  });
});

describe('formatMinutes', () => {
  it('formats hours and minutes', () => {
    assert.equal(formatMinutes(45), '45 min');
    assert.equal(formatMinutes(60), '1 h');
    assert.equal(formatMinutes(210), '3 h 30 min');
    assert.equal(formatMinutes(0), '0 min');
  });
});
