import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  easterSunday,
  holidayIndex,
  isHoliday,
  publicHolidays,
  repentanceDay,
} from '../src/calendar/holidays';
import { formatIsoDate } from '../src/syntax';

describe('easterSunday', () => {
  it('matches the known dates', () => {
    const known: Record<number, string> = {
      2020: '2020-04-12',
      2021: '2021-04-04',
      2022: '2022-04-17',
      2023: '2023-04-09',
      2024: '2024-03-31',
      2025: '2025-04-20',
      2026: '2026-04-05',
      2027: '2027-03-28',
      2030: '2030-04-21',
      2038: '2038-04-25',
    };
    for (const [year, iso] of Object.entries(known)) {
      assert.equal(formatIsoDate(easterSunday(Number(year))), iso, `Easter ${year}`);
    }
  });

  it('always lands on a Sunday', () => {
    for (let year = 1900; year <= 2100; year++) {
      assert.equal(easterSunday(year).getDay(), 0, `Easter ${year} is not a Sunday`);
    }
  });

  it('always falls between 22 March and 25 April', () => {
    for (let year = 1900; year <= 2100; year++) {
      const iso = formatIsoDate(easterSunday(year)).slice(5);
      assert.ok(iso >= '03-22' && iso <= '04-25', `Easter ${year} out of range: ${iso}`);
    }
  });
});

describe('repentanceDay', () => {
  it('is the Wednesday before 23 November', () => {
    assert.equal(formatIsoDate(repentanceDay(2025)), '2025-11-19');
    assert.equal(formatIsoDate(repentanceDay(2024)), '2024-11-20');
  });

  it('is always a Wednesday', () => {
    for (let year = 2000; year <= 2050; year++) {
      assert.equal(repentanceDay(year).getDay(), 3, `${year}`);
    }
  });
});

describe('publicHolidays', () => {
  it('returns the nationwide holidays without a state', () => {
    const names = publicHolidays(2025).map((holiday) => holiday.name);
    assert.deepEqual(names, [
      'Neujahr',
      'Karfreitag',
      'Ostermontag',
      'Tag der Arbeit',
      'Christi Himmelfahrt',
      'Pfingstmontag',
      'Tag der Deutschen Einheit',
      '1. Weihnachtstag',
      '2. Weihnachtstag',
    ]);
  });

  it('places the movable holidays correctly in 2025', () => {
    const byName = new Map(publicHolidays(2025).map((holiday) => [holiday.name, holiday.iso]));
    assert.equal(byName.get('Karfreitag'), '2025-04-18');
    assert.equal(byName.get('Ostermontag'), '2025-04-21');
    assert.equal(byName.get('Christi Himmelfahrt'), '2025-05-29');
    assert.equal(byName.get('Pfingstmontag'), '2025-06-09');
  });

  it('adds Reformationstag in Niedersachsen but not in Bayern', () => {
    const ni = publicHolidays(2025, 'NI').map((holiday) => holiday.name);
    const by = publicHolidays(2025, 'BY').map((holiday) => holiday.name);
    assert.ok(ni.includes('Reformationstag'));
    assert.ok(!by.includes('Reformationstag'));
  });

  it('adds Fronleichnam in Bayern but not in Niedersachsen', () => {
    const byName = new Map(publicHolidays(2025, 'BY').map((holiday) => [holiday.name, holiday.iso]));
    assert.equal(byName.get('Fronleichnam'), '2025-06-19');
    assert.ok(!publicHolidays(2025, 'NI').some((holiday) => holiday.name === 'Fronleichnam'));
  });

  it('adds Buß- und Bettag only in Sachsen', () => {
    assert.ok(publicHolidays(2025, 'SN').some((holiday) => holiday.name === 'Buß- und Bettag'));
    assert.ok(!publicHolidays(2025, 'TH').some((holiday) => holiday.name === 'Buß- und Bettag'));
  });

  it('marks regional holidays as not nationwide', () => {
    const reformation = publicHolidays(2025, 'NI').find(
      (holiday) => holiday.name === 'Reformationstag'
    );
    assert.equal(reformation?.nationwide, false);
    const newYear = publicHolidays(2025, 'NI').find((holiday) => holiday.name === 'Neujahr');
    assert.equal(newYear?.nationwide, true);
  });

  it('returns holidays in date order', () => {
    const isos = publicHolidays(2025, 'BY').map((holiday) => holiday.iso);
    assert.deepEqual(isos, [...isos].sort());
  });

  it('produces valid dates for every state and a range of years', () => {
    const states = ['BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH'] as const;
    for (const state of states) {
      for (const year of [2024, 2025, 2026]) {
        for (const holiday of publicHolidays(year, state)) {
          assert.match(holiday.iso, /^\d{4}-\d{2}-\d{2}$/);
          assert.ok(holiday.iso.startsWith(String(year)), `${state} ${holiday.name} ${holiday.iso}`);
        }
      }
    }
  });
});

describe('holidayIndex', () => {
  it('covers several years at once', () => {
    const index = holidayIndex([2025, 2026], 'NI');
    assert.equal(index.get('2025-12-25'), '1. Weihnachtstag');
    assert.equal(index.get('2026-04-03'), 'Karfreitag');
    assert.equal(index.get('2025-06-11'), undefined);
  });
});

describe('isHoliday', () => {
  it('answers for a local Date without a timezone shift', () => {
    // Parsing '2025-01-01' as UTC would report 31 December in the Americas.
    assert.equal(isHoliday(new Date(2025, 0, 1)), 'Neujahr');
    assert.equal(isHoliday(new Date(2025, 0, 2)), null);
    assert.equal(isHoliday(new Date(2025, 9, 31), 'NI'), 'Reformationstag');
    assert.equal(isHoliday(new Date(2025, 9, 31), 'BY'), null);
  });
});
