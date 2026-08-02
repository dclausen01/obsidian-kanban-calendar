import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addDays,
  isInMonth,
  isoRange,
  isSameDay,
  monthGrid,
  monthsOfYear,
  shiftMonth,
  shiftYear,
  startOfWeek,
  weekDays,
} from '../src/calendar/date-utils';
import { formatIsoDate } from '../src/syntax';

describe('shiftMonth', () => {
  it('never skips a month, whatever the day of month', () => {
    // The regression: from 31 January, `setMonth(+1)` produced 3 March.
    assert.equal(formatIsoDate(shiftMonth(new Date(2025, 0, 31), 1)), '2025-02-01');
    assert.equal(formatIsoDate(shiftMonth(new Date(2025, 4, 31), -1)), '2025-04-01');
    assert.equal(formatIsoDate(shiftMonth(new Date(2025, 2, 31), 1)), '2025-04-01');
  });

  it('walks a full year forwards without gaps or repeats', () => {
    let cursor = new Date(2025, 0, 31);
    const months: number[] = [];
    for (let step = 0; step < 12; step++) {
      cursor = shiftMonth(cursor, 1);
      months.push(cursor.getMonth());
    }
    assert.deepEqual(months, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0]);
  });

  it('crosses the year boundary in both directions', () => {
    assert.equal(formatIsoDate(shiftMonth(new Date(2025, 11, 15), 1)), '2026-01-01');
    assert.equal(formatIsoDate(shiftMonth(new Date(2025, 0, 15), -1)), '2024-12-01');
  });
});

describe('shiftYear', () => {
  it('anchors to 1 January so leap days cannot shift it', () => {
    assert.equal(formatIsoDate(shiftYear(new Date(2024, 1, 29), 1)), '2025-01-01');
  });
});

describe('startOfWeek', () => {
  it('returns the Monday of the week', () => {
    // 2025-06-18 is a Wednesday.
    assert.equal(formatIsoDate(startOfWeek(new Date(2025, 5, 18))), '2025-06-16');
  });

  it('treats Sunday as the last day of the week, not the first', () => {
    // 2025-06-22 is a Sunday; its week starts on the 16th.
    assert.equal(formatIsoDate(startOfWeek(new Date(2025, 5, 22))), '2025-06-16');
  });

  it('is idempotent on a Monday', () => {
    const monday = new Date(2025, 5, 16);
    assert.equal(formatIsoDate(startOfWeek(monday)), '2025-06-16');
  });
});

describe('weekDays', () => {
  it('returns seven consecutive days starting on Monday', () => {
    const days = weekDays(new Date(2025, 5, 18));
    assert.equal(days.length, 7);
    assert.deepEqual(
      days.map((day) => day.iso),
      [
        '2025-06-16',
        '2025-06-17',
        '2025-06-18',
        '2025-06-19',
        '2025-06-20',
        '2025-06-21',
        '2025-06-22',
      ]
    );
  });

  it('marks Saturday and Sunday as weekend', () => {
    const days = weekDays(new Date(2025, 5, 18));
    assert.deepEqual(
      days.map((day) => day.isWeekend),
      [false, false, false, false, false, true, true]
    );
  });

  it('marks today', () => {
    const today = new Date(2025, 5, 18);
    const days = weekDays(today, today);
    assert.equal(days.filter((day) => day.isToday).length, 1);
    assert.equal(days.find((day) => day.isToday)?.iso, '2025-06-18');
  });
});

describe('monthGrid', () => {
  it('always returns six full weeks', () => {
    for (let month = 0; month < 12; month++) {
      assert.equal(monthGrid(new Date(2025, month, 1)).length, 42);
    }
  });

  it('starts on a Monday and ends on a Sunday', () => {
    const grid = monthGrid(new Date(2025, 5, 1));
    assert.equal(grid[0].date.getDay(), 1);
    assert.equal(grid[41].date.getDay(), 0);
  });

  it('contains every day of the month exactly once', () => {
    const grid = monthGrid(new Date(2025, 1, 15));
    const inMonth = grid.filter((day) => day.inMonth).map((day) => day.iso);
    assert.equal(inMonth.length, 28);
    assert.equal(new Set(inMonth).size, 28);
    assert.equal(inMonth[0], '2025-02-01');
    assert.equal(inMonth[27], '2025-02-28');
  });

  it('pads with the neighbouring months', () => {
    // June 2025 starts on a Sunday, so the grid opens with late May.
    const grid = monthGrid(new Date(2025, 5, 1));
    assert.equal(grid[0].iso, '2025-05-26');
    assert.equal(grid[0].inMonth, false);
  });

  it('is contiguous', () => {
    const grid = monthGrid(new Date(2025, 9, 1));
    for (let index = 1; index < grid.length; index++) {
      assert.equal(grid[index].iso, formatIsoDate(addDays(grid[index - 1].date, 1)));
    }
  });

  it('survives the daylight saving change', () => {
    // Germany switches on the last Sunday of March and October.
    const march = monthGrid(new Date(2025, 2, 1));
    assert.equal(march.filter((day) => day.inMonth).length, 31);
    const october = monthGrid(new Date(2025, 9, 1));
    assert.equal(october.filter((day) => day.inMonth).length, 31);
  });
});

describe('isInMonth', () => {
  it('files the first of the month under that month', () => {
    // `new Date('2025-06-01').getMonth()` is May in any western time zone,
    // which is how the year view mis-filed tasks.
    assert.equal(isInMonth('2025-06-01', new Date(2025, 5, 15)), true);
    assert.equal(isInMonth('2025-05-31', new Date(2025, 5, 15)), false);
    assert.equal(isInMonth('2025-07-01', new Date(2025, 5, 15)), false);
  });

  it('does not confuse the same month in another year', () => {
    assert.equal(isInMonth('2024-06-15', new Date(2025, 5, 1)), false);
  });
});

describe('monthsOfYear', () => {
  it('returns twelve first-of-month dates', () => {
    const months = monthsOfYear(new Date(2025, 7, 20));
    assert.equal(months.length, 12);
    assert.equal(formatIsoDate(months[0]), '2025-01-01');
    assert.equal(formatIsoDate(months[11]), '2025-12-01');
  });
});

describe('isoRange', () => {
  it('includes both ends', () => {
    assert.deepEqual(isoRange('2025-06-30', '2025-07-02'), [
      '2025-06-30',
      '2025-07-01',
      '2025-07-02',
    ]);
  });

  it('returns a single day for an equal range', () => {
    assert.deepEqual(isoRange('2025-06-30', '2025-06-30'), ['2025-06-30']);
  });

  it('returns nothing for an inverted range', () => {
    assert.deepEqual(isoRange('2025-07-02', '2025-06-30'), []);
  });

  it('respects the limit so a typo cannot allocate forever', () => {
    assert.equal(isoRange('2025-01-01', '2099-01-01', 10).length, 10);
  });
});

describe('isSameDay', () => {
  it('ignores the time of day', () => {
    assert.equal(isSameDay(new Date(2025, 5, 18, 0, 1), new Date(2025, 5, 18, 23, 59)), true);
    assert.equal(isSameDay(new Date(2025, 5, 18), new Date(2025, 5, 19)), false);
  });
});
