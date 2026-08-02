/**
 * A small iCalendar reader for the read-only overlay.
 *
 * Scope is deliberate: enough of RFC 5545 to render a school timetable, a
 * Nextcloud calendar or a shared family calendar behind the tasks, and nothing
 * more. No VTODO, no attendee handling, no writing.
 *
 * Time zones: values ending in `Z` are converted from UTC to local time.
 * Values carrying a `TZID` are treated as local, because resolving arbitrary
 * VTIMEZONE definitions would cost more than it buys here — for a calendar in
 * the user's own zone, which is the case this overlay exists for, the result is
 * identical. {@link IcsEvent.approximateZone} marks the events where that
 * assumption was made.
 */
import { addDays } from '../calendar/date-utils';
import {
  formatIsoDate,
  minutesToTime,
  parseIsoDate,
  timeToMinutes,
  type TimeSpan,
} from '../syntax';

export interface IcsEvent {
  uid: string;
  title: string;
  location?: string;
  /** First day of the event, `YYYY-MM-DD`. */
  date: string;
  /** Last day, for events that span several days. Inclusive. */
  endDate?: string;
  /** Absent for all-day events. */
  time?: TimeSpan;
  /** `true` when a TZID was present and assumed to be the local zone. */
  approximateZone?: boolean;
}

interface RawProperty {
  name: string;
  params: Record<string, string>;
  value: string;
}

interface IcsDate {
  iso: string;
  /** `HH:MM`, absent for all-day values. */
  time?: string;
  approximateZone?: boolean;
}

interface RawEvent {
  uid: string;
  title: string;
  location?: string;
  start: IcsDate;
  end?: IcsDate;
  durationMinutes?: number;
  rrule?: string;
  exdates: Set<string>;
  approximateZone?: boolean;
}

/** Hard ceiling on generated occurrences, so a broken RRULE cannot hang the UI. */
const MAX_OCCURRENCES = 2000;

/** Reverses RFC 5545 line folding: a leading space continues the line before. */
function unfold(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^[ \t]/.test(line) && lines.length) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

function parseProperty(line: string): RawProperty | null {
  const colon = line.indexOf(':');
  if (colon === -1) return null;

  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...paramParts] = head.split(';');

  const params: Record<string, string> = {};
  for (const part of paramParts) {
    const equals = part.indexOf('=');
    if (equals === -1) continue;
    params[part.slice(0, equals).toUpperCase()] = part.slice(equals + 1).replace(/^"|"$/g, '');
  }

  return { name: name.toUpperCase(), params, value };
}

/** Undoes the text escaping ICS applies to SUMMARY and friends. */
function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

export function parseIcsDate(value: string, params: Record<string, string> = {}): IcsDate | null {
  const trimmed = value.trim();

  if (params.VALUE === 'DATE' || /^\d{8}$/.test(trimmed)) {
    const match = trimmed.match(/^(\d{4})(\d{2})(\d{2})$/);
    return match ? { iso: `${match[1]}-${match[2]}-${match[3]}` } : null;
  }

  const match = trimmed.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!match) return null;

  const [, year, month, day, hour, minute, , utc] = match;

  if (utc) {
    const asUtc = new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
    );
    return {
      iso: formatIsoDate(asUtc),
      time: `${String(asUtc.getHours()).padStart(2, '0')}:${String(asUtc.getMinutes()).padStart(2, '0')}`,
    };
  }

  return {
    iso: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
    approximateZone: params.TZID !== undefined,
  };
}

/** Reads the subset of ISO 8601 durations that calendars actually emit. */
export function parseDuration(value: string): number | null {
  const match = value
    .trim()
    .match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!match) return null;

  const [, sign, weeks, days, hours, minutes, seconds] = match;
  const total =
    Number(weeks ?? 0) * 7 * 24 * 60 +
    Number(days ?? 0) * 24 * 60 +
    Number(hours ?? 0) * 60 +
    Number(minutes ?? 0) +
    Math.round(Number(seconds ?? 0) / 60);

  return sign === '-' ? -total : total;
}

/** Splits the VEVENT blocks out of a calendar and reads their properties. */
function readEvents(text: string): RawEvent[] {
  const events: RawEvent[] = [];
  let current: Partial<RawEvent> & { exdates: Set<string> } = { exdates: new Set() };
  let inEvent = false;

  for (const line of unfold(text)) {
    const property = parseProperty(line);
    if (!property) continue;

    if (property.name === 'BEGIN' && property.value === 'VEVENT') {
      inEvent = true;
      current = { exdates: new Set() };
      continue;
    }
    if (property.name === 'END' && property.value === 'VEVENT') {
      inEvent = false;
      if (current.start) {
        events.push({
          uid: current.uid ?? `${current.start.iso}-${current.title ?? ''}`,
          title: current.title ?? '(ohne Titel)',
          location: current.location,
          start: current.start,
          end: current.end,
          durationMinutes: current.durationMinutes,
          rrule: current.rrule,
          exdates: current.exdates,
          approximateZone: current.start.approximateZone,
        });
      }
      continue;
    }
    if (!inEvent) continue;

    switch (property.name) {
      case 'UID':
        current.uid = property.value.trim();
        break;
      case 'SUMMARY':
        current.title = unescapeText(property.value);
        break;
      case 'LOCATION': {
        const location = unescapeText(property.value);
        if (location) current.location = location;
        break;
      }
      case 'DTSTART':
        current.start = parseIcsDate(property.value, property.params) ?? undefined;
        break;
      case 'DTEND':
        current.end = parseIcsDate(property.value, property.params) ?? undefined;
        break;
      case 'DURATION':
        current.durationMinutes = parseDuration(property.value) ?? undefined;
        break;
      case 'RRULE':
        current.rrule = property.value.trim();
        break;
      case 'EXDATE':
        for (const part of property.value.split(',')) {
          const excluded = parseIcsDate(part, property.params);
          if (excluded) current.exdates.add(excluded.iso);
        }
        break;
      default:
        break;
    }
  }

  return events;
}

interface Recurrence {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  count?: number;
  until?: string;
  /** Weekday codes for WEEKLY rules, e.g. `['MO', 'WE']`. */
  byDay?: string[];
}

const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function parseRrule(rule: string): Recurrence | null {
  const parts: Record<string, string> = {};
  for (const segment of rule.split(';')) {
    const equals = segment.indexOf('=');
    if (equals === -1) continue;
    parts[segment.slice(0, equals).toUpperCase()] = segment.slice(equals + 1);
  }

  const freq = parts.FREQ?.toUpperCase();
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') {
    return null;
  }

  // UNTIL is an instant, usually in UTC; it is reduced to the local day it
  // falls on. Occurrences are compared by day, so a rule can over-run its bound
  // by at most the hours between the instant and local midnight.
  const until = parts.UNTIL ? parseIcsDate(parts.UNTIL)?.iso : undefined;
  const byDay = parts.BYDAY
    ? parts.BYDAY.split(',')
        // Positional prefixes such as `2FR` are beyond this reader; drop them
        // rather than misplacing the occurrence.
        .map((code) => code.trim().toUpperCase())
        .filter((code) => WEEKDAY_CODES.includes(code))
    : undefined;

  return {
    freq,
    interval: Math.max(1, Number(parts.INTERVAL ?? 1) || 1),
    count: parts.COUNT ? Number(parts.COUNT) : undefined,
    until,
    byDay: byDay?.length ? byDay : undefined,
  };
}

/** All start days a rule produces that fall inside `[from, to]`. */
function occurrenceDays(start: string, rule: Recurrence, from: string, to: string): string[] {
  const startDate = parseIsoDate(start);
  if (!startDate) return [];

  const days: string[] = [];
  let emitted = 0;
  let cursor = startDate;
  let guard = 0;

  const wanted = rule.byDay?.map((code) => WEEKDAY_CODES.indexOf(code)) ?? null;

  while (guard++ < MAX_OCCURRENCES) {
    const iso = formatIsoDate(cursor);
    if (iso > to) break;
    if (rule.until && iso > rule.until) break;
    if (rule.count !== undefined && emitted >= rule.count) break;

    if (rule.freq === 'WEEKLY' && wanted) {
      // Emit every requested weekday of this week before stepping on.
      const monday = addDays(cursor, cursor.getDay() === 0 ? -6 : 1 - cursor.getDay());
      for (let offset = 0; offset < 7; offset++) {
        const day = addDays(monday, offset);
        if (!wanted.includes(day.getDay())) continue;
        const dayIso = formatIsoDate(day);
        if (dayIso < start || dayIso > to) continue;
        if (rule.until && dayIso > rule.until) continue;
        if (rule.count !== undefined && emitted >= rule.count) break;
        emitted++;
        if (dayIso >= from) days.push(dayIso);
      }
      cursor = addDays(cursor, 7 * rule.interval);
      continue;
    }

    emitted++;
    if (iso >= from) days.push(iso);

    switch (rule.freq) {
      case 'DAILY':
        cursor = addDays(cursor, rule.interval);
        break;
      case 'WEEKLY':
        cursor = addDays(cursor, 7 * rule.interval);
        break;
      case 'MONTHLY':
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + rule.interval, cursor.getDate());
        break;
      case 'YEARLY':
        cursor = new Date(cursor.getFullYear() + rule.interval, cursor.getMonth(), cursor.getDate());
        break;
    }
  }

  return days;
}

/** Minutes between start and end, or the DURATION, or a default. */
function eventDuration(event: RawEvent): number {
  if (event.durationMinutes !== undefined) return event.durationMinutes;
  if (!event.end || !event.start.time || !event.end.time) return 0;

  const startDate = parseIsoDate(event.start.iso);
  const endDate = parseIsoDate(event.end.iso);
  if (!startDate || !endDate) return 0;

  const dayDelta = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000);
  return dayDelta * 24 * 60 + timeToMinutes(event.end.time) - timeToMinutes(event.start.time);
}

/**
 * Reads a calendar and returns the occurrences inside `[from, to]`.
 *
 * Multi-day all-day events use an exclusive DTEND per the spec, so the last
 * day is DTEND minus one — getting this wrong is how holidays end up a day too
 * long.
 */
export function parseIcs(text: string, from: string, to: string): IcsEvent[] {
  const occurrences: IcsEvent[] = [];

  for (const event of readEvents(text)) {
    const rule = event.rrule ? parseRrule(event.rrule) : null;
    const startDays = rule
      ? occurrenceDays(event.start.iso, rule, from, to)
      : event.start.iso <= to && (event.end?.iso ?? event.start.iso) >= from
        ? [event.start.iso]
        : [];

    const duration = eventDuration(event);

    for (const day of startDays) {
      if (event.exdates.has(day)) continue;

      const occurrence: IcsEvent = {
        uid: `${event.uid}:${day}`,
        title: event.title,
        date: day,
        location: event.location,
      };
      if (event.approximateZone) occurrence.approximateZone = true;

      if (event.start.time) {
        const startMin = timeToMinutes(event.start.time);
        const endMin = startMin + (duration > 0 ? duration : 60);
        occurrence.time =
          endMin <= 24 * 60
            ? { start: event.start.time, end: minutesToTime(endMin) }
            : { start: event.start.time, end: '23:59' };
      } else {
        // All-day: DTEND is the first day *after* the event.
        const startDate = parseIsoDate(day);
        const endIso = event.end?.iso;
        if (startDate && endIso && endIso > day) {
          const last = addDays(parseIsoDate(endIso) ?? startDate, -1);
          const lastIso = formatIsoDate(last);
          if (lastIso > day) occurrence.endDate = lastIso;
        }
      }

      occurrences.push(occurrence);
      if (occurrences.length >= MAX_OCCURRENCES) return occurrences;
    }
  }

  return occurrences;
}
