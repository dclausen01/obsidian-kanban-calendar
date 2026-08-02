import type { IcsEvent } from '../ics/ics-parser';
import { timeToMinutes } from '../syntax';
import { isoRange } from './date-utils';

/** An occurrence enriched with the calendar it came from. */
export interface OverlayEvent extends IcsEvent {
  sourceName: string;
  color: string;
}

export type EventIndex = ReadonlyMap<string, readonly OverlayEvent[]>;

const EMPTY: readonly OverlayEvent[] = [];

/** Groups overlay events by day, expanding multi-day events onto each day. */
export function buildEventIndex(events: readonly OverlayEvent[]): EventIndex {
  const index = new Map<string, OverlayEvent[]>();

  for (const event of events) {
    const days = event.endDate ? isoRange(event.date, event.endDate) : [event.date];
    for (const day of days) {
      const bucket = index.get(day);
      if (bucket) bucket.push(event);
      else index.set(day, [event]);
    }
  }

  for (const bucket of index.values()) {
    bucket.sort((a, b) => {
      const aStart = a.time ? timeToMinutes(a.time.start) : -1;
      const bStart = b.time ? timeToMinutes(b.time.start) : -1;
      return aStart - bStart || a.title.localeCompare(b.title);
    });
  }

  return index;
}

export function eventsOn(index: EventIndex, iso: string): readonly OverlayEvent[] {
  return index.get(iso) ?? EMPTY;
}
