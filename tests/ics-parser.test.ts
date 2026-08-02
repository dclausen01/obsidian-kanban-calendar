import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseDuration, parseIcs, parseIcsDate, parseRrule } from '../src/ics/ics-parser';
import { formatIsoDate } from '../src/syntax';

function calendar(...events: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');
}

function event(...lines: string[]): string {
  return ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
}

describe('parseIcsDate', () => {
  it('reads an all-day value', () => {
    assert.deepEqual(parseIcsDate('20250618'), { iso: '2025-06-18' });
    assert.deepEqual(parseIcsDate('20250618', { VALUE: 'DATE' }), { iso: '2025-06-18' });
  });

  it('reads a floating local time', () => {
    assert.deepEqual(parseIcsDate('20250618T143000'), {
      iso: '2025-06-18',
      time: '14:30',
      approximateZone: false,
    });
  });

  it('marks a TZID value as an approximation', () => {
    const parsed = parseIcsDate('20250618T143000', { TZID: 'Europe/Berlin' });
    assert.equal(parsed?.approximateZone, true);
  });

  it('converts a UTC value into local time', () => {
    const parsed = parseIcsDate('20250618T120000Z');
    assert.ok(parsed);
    const expected = new Date(Date.UTC(2025, 5, 18, 12, 0));
    assert.equal(
      parsed.time,
      `${String(expected.getHours()).padStart(2, '0')}:${String(expected.getMinutes()).padStart(2, '0')}`
    );
  });

  it('rejects nonsense', () => {
    assert.equal(parseIcsDate('not-a-date'), null);
    assert.equal(parseIcsDate(''), null);
  });
});

describe('parseDuration', () => {
  it('reads hours and minutes', () => {
    assert.equal(parseDuration('PT1H30M'), 90);
    assert.equal(parseDuration('PT45M'), 45);
  });

  it('reads days and weeks', () => {
    assert.equal(parseDuration('P1D'), 1440);
    assert.equal(parseDuration('P1W'), 10080);
  });

  it('rejects malformed input', () => {
    assert.equal(parseDuration('1h'), null);
    assert.equal(parseDuration(''), null);
  });
});

describe('parseRrule', () => {
  it('reads frequency and interval', () => {
    assert.deepEqual(parseRrule('FREQ=WEEKLY;INTERVAL=2'), {
      freq: 'WEEKLY',
      interval: 2,
      count: undefined,
      until: undefined,
      byDay: undefined,
    });
  });

  it('reads COUNT, UNTIL and BYDAY', () => {
    const rule = parseRrule('FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5;UNTIL=20250701T000000Z');
    assert.equal(rule?.count, 5);
    // UNTIL is an instant in UTC, so the local day it falls on depends on the
    // reader's zone: midnight UTC is still 30 June in the Americas. Comparing
    // against the same instant keeps this test honest everywhere.
    assert.equal(rule?.until, formatIsoDate(new Date(Date.UTC(2025, 6, 1, 0, 0))));
    assert.deepEqual(rule?.byDay, ['MO', 'WE']);
  });

  it('defaults a missing or broken interval to one', () => {
    assert.equal(parseRrule('FREQ=DAILY')?.interval, 1);
    assert.equal(parseRrule('FREQ=DAILY;INTERVAL=abc')?.interval, 1);
  });

  it('drops positional weekdays it cannot place correctly', () => {
    assert.equal(parseRrule('FREQ=MONTHLY;BYDAY=2FR')?.byDay, undefined);
  });

  it('rejects an unsupported frequency', () => {
    assert.equal(parseRrule('FREQ=HOURLY'), null);
    assert.equal(parseRrule('nonsense'), null);
  });
});

describe('parseIcs — single events', () => {
  it('reads a timed event', () => {
    const ics = calendar(
      event(
        'UID:1@example.org',
        'SUMMARY:Konferenz',
        'LOCATION:Raum 204',
        'DTSTART:20250618T140000',
        'DTEND:20250618T160000'
      )
    );
    const events = parseIcs(ics, '2025-06-01', '2025-06-30');
    assert.equal(events.length, 1);
    assert.equal(events[0].title, 'Konferenz');
    assert.equal(events[0].location, 'Raum 204');
    assert.equal(events[0].date, '2025-06-18');
    assert.deepEqual(events[0].time, { start: '14:00', end: '16:00' });
  });

  it('uses DURATION when there is no DTEND', () => {
    const ics = calendar(
      event('UID:2', 'SUMMARY:Kurz', 'DTSTART:20250618T090000', 'DURATION:PT45M')
    );
    assert.deepEqual(parseIcs(ics, '2025-06-01', '2025-06-30')[0].time, {
      start: '09:00',
      end: '09:45',
    });
  });

  it('gives a zero-length event a readable default duration', () => {
    const ics = calendar(event('UID:3', 'SUMMARY:Punkt', 'DTSTART:20250618T090000'));
    assert.deepEqual(parseIcs(ics, '2025-06-01', '2025-06-30')[0].time, {
      start: '09:00',
      end: '10:00',
    });
  });

  it('treats an exclusive DTEND correctly for all-day events', () => {
    // Three days: 18th, 19th, 20th. DTEND is the 21st.
    const ics = calendar(
      event('UID:4', 'SUMMARY:Projektwoche', 'DTSTART;VALUE=DATE:20250618', 'DTEND;VALUE=DATE:20250621')
    );
    const parsed = parseIcs(ics, '2025-06-01', '2025-06-30')[0];
    assert.equal(parsed.date, '2025-06-18');
    assert.equal(parsed.endDate, '2025-06-20');
    assert.equal(parsed.time, undefined);
  });

  it('leaves a one-day all-day event without an end date', () => {
    const ics = calendar(
      event('UID:5', 'SUMMARY:Feiertag', 'DTSTART;VALUE=DATE:20250618', 'DTEND;VALUE=DATE:20250619')
    );
    assert.equal(parseIcs(ics, '2025-06-01', '2025-06-30')[0].endDate, undefined);
  });

  it('clamps an event that would run past midnight', () => {
    const ics = calendar(
      event('UID:6', 'SUMMARY:Spät', 'DTSTART:20250618T233000', 'DURATION:PT2H')
    );
    assert.deepEqual(parseIcs(ics, '2025-06-01', '2025-06-30')[0].time, {
      start: '23:30',
      end: '23:59',
    });
  });

  it('skips events outside the window', () => {
    const ics = calendar(event('UID:7', 'SUMMARY:Alt', 'DTSTART:20240101T100000'));
    assert.deepEqual(parseIcs(ics, '2025-06-01', '2025-06-30'), []);
  });
});

describe('parseIcs — text handling', () => {
  it('unfolds continued lines', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:8',
      'SUMMARY:Ein sehr langer Titel der ',
      ' über zwei Zeilen geht',
      'DTSTART:20250618T100000',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    assert.equal(
      parseIcs(ics, '2025-06-01', '2025-06-30')[0].title,
      'Ein sehr langer Titel der über zwei Zeilen geht'
    );
  });

  it('unescapes commas, semicolons and newlines', () => {
    const ics = calendar(
      event('UID:9', 'SUMMARY:Test\\, mit\\; Zeichen\\nund Umbruch', 'DTSTART:20250618T100000')
    );
    assert.equal(
      parseIcs(ics, '2025-06-01', '2025-06-30')[0].title,
      'Test, mit; Zeichen und Umbruch'
    );
  });

  it('survives an event without a summary', () => {
    const ics = calendar(event('UID:10', 'DTSTART:20250618T100000'));
    assert.equal(parseIcs(ics, '2025-06-01', '2025-06-30')[0].title, '(ohne Titel)');
  });

  it('ignores an event without a start', () => {
    assert.deepEqual(parseIcs(calendar(event('UID:11', 'SUMMARY:Kaputt')), '2025-01-01', '2025-12-31'), []);
  });

  it('handles an empty calendar and junk input', () => {
    assert.deepEqual(parseIcs('', '2025-01-01', '2025-12-31'), []);
    assert.deepEqual(parseIcs('nicht mal annähernd ICS', '2025-01-01', '2025-12-31'), []);
  });

  it('reads several events from one calendar', () => {
    const ics = calendar(
      event('UID:a', 'SUMMARY:A', 'DTSTART:20250618T100000'),
      event('UID:b', 'SUMMARY:B', 'DTSTART:20250619T100000')
    );
    assert.equal(parseIcs(ics, '2025-06-01', '2025-06-30').length, 2);
  });
});

describe('parseIcs — recurrence', () => {
  it('expands a weekly rule', () => {
    const ics = calendar(
      event('UID:r1', 'SUMMARY:Klassenrat', 'DTSTART:20250602T080000', 'RRULE:FREQ=WEEKLY')
    );
    const dates = parseIcs(ics, '2025-06-01', '2025-06-30').map((occurrence) => occurrence.date);
    assert.deepEqual(dates, ['2025-06-02', '2025-06-09', '2025-06-16', '2025-06-23', '2025-06-30']);
  });

  it('honours INTERVAL', () => {
    const ics = calendar(event('UID:r2', 'SUMMARY:A', 'DTSTART:20250602T080000', 'RRULE:FREQ=WEEKLY;INTERVAL=2'));
    assert.deepEqual(
      parseIcs(ics, '2025-06-01', '2025-06-30').map((occurrence) => occurrence.date),
      ['2025-06-02', '2025-06-16', '2025-06-30']
    );
  });

  it('honours COUNT', () => {
    const ics = calendar(event('UID:r3', 'SUMMARY:A', 'DTSTART:20250602T080000', 'RRULE:FREQ=DAILY;COUNT=3'));
    assert.equal(parseIcs(ics, '2025-06-01', '2025-06-30').length, 3);
  });

  it('honours UNTIL', () => {
    const ics = calendar(
      event('UID:r4', 'SUMMARY:A', 'DTSTART:20250602T080000', 'RRULE:FREQ=WEEKLY;UNTIL=20250617T000000Z')
    );
    assert.deepEqual(
      parseIcs(ics, '2025-06-01', '2025-06-30').map((occurrence) => occurrence.date),
      ['2025-06-02', '2025-06-09', '2025-06-16']
    );
  });

  it('expands BYDAY across the week', () => {
    // 2025-06-02 is a Monday.
    const ics = calendar(
      event('UID:r5', 'SUMMARY:Sprechzeit', 'DTSTART:20250602T080000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH')
    );
    assert.deepEqual(
      parseIcs(ics, '2025-06-01', '2025-06-15').map((occurrence) => occurrence.date),
      ['2025-06-02', '2025-06-05', '2025-06-09', '2025-06-12']
    );
  });

  it('skips excluded dates', () => {
    const ics = calendar(
      event(
        'UID:r6',
        'SUMMARY:A',
        'DTSTART:20250602T080000',
        'RRULE:FREQ=WEEKLY',
        'EXDATE:20250609T080000'
      )
    );
    assert.deepEqual(
      parseIcs(ics, '2025-06-01', '2025-06-20').map((occurrence) => occurrence.date),
      ['2025-06-02', '2025-06-16']
    );
  });

  it('only returns occurrences inside the window', () => {
    const ics = calendar(event('UID:r7', 'SUMMARY:A', 'DTSTART:20200101T080000', 'RRULE:FREQ=YEARLY'));
    assert.deepEqual(
      parseIcs(ics, '2025-01-01', '2025-12-31').map((occurrence) => occurrence.date),
      ['2025-01-01']
    );
  });

  it('gives each occurrence its own uid', () => {
    const ics = calendar(event('UID:r8', 'SUMMARY:A', 'DTSTART:20250602T080000', 'RRULE:FREQ=DAILY;COUNT=3'));
    const uids = parseIcs(ics, '2025-06-01', '2025-06-30').map((occurrence) => occurrence.uid);
    assert.equal(new Set(uids).size, 3);
  });

  it('terminates on an endless rule instead of hanging', () => {
    const ics = calendar(event('UID:r9', 'SUMMARY:A', 'DTSTART:20250101T080000', 'RRULE:FREQ=DAILY'));
    const events = parseIcs(ics, '2025-01-01', '2035-01-01');
    assert.ok(events.length <= 2000);
    assert.ok(events.length > 300);
  });
});
