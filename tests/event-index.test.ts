import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildEventIndex, eventsOn, type OverlayEvent } from '../src/calendar/event-index';

const event = (partial: Partial<OverlayEvent> & { uid: string; date: string }): OverlayEvent => ({
  title: partial.uid,
  sourceName: 'Schule',
  color: '#7e57c2',
  ...partial,
});

describe('buildEventIndex', () => {
  it('groups events by day', () => {
    const index = buildEventIndex([
      event({ uid: 'a', date: '2025-06-18' }),
      event({ uid: 'b', date: '2025-06-18' }),
      event({ uid: 'c', date: '2025-06-19' }),
    ]);
    assert.equal(eventsOn(index, '2025-06-18').length, 2);
    assert.equal(eventsOn(index, '2025-06-19').length, 1);
  });

  it('spreads a multi-day event across its days', () => {
    const index = buildEventIndex([
      event({ uid: 'ferien', date: '2025-07-03', endDate: '2025-07-06' }),
    ]);
    for (const iso of ['2025-07-03', '2025-07-04', '2025-07-05', '2025-07-06']) {
      assert.equal(eventsOn(index, iso).length, 1, `missing on ${iso}`);
    }
    assert.equal(eventsOn(index, '2025-07-07').length, 0);
  });

  it('sorts all-day events before timed ones, then by clock', () => {
    const index = buildEventIndex([
      event({ uid: 'spaet', date: '2025-06-18', time: { start: '15:00' } }),
      event({ uid: 'frueh', date: '2025-06-18', time: { start: '08:00' } }),
      event({ uid: 'ganztags', date: '2025-06-18' }),
    ]);
    assert.deepEqual(
      eventsOn(index, '2025-06-18').map((entry) => entry.uid),
      ['ganztags', 'frueh', 'spaet']
    );
  });

  it('returns a stable empty list for days without events', () => {
    const index = buildEventIndex([]);
    assert.deepEqual(eventsOn(index, '2025-06-18'), []);
    assert.equal(eventsOn(index, '2025-06-18'), eventsOn(index, '2030-01-01'));
  });
});
