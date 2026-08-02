/**
 * Single source of truth for the inline syntax used on Kanban cards.
 *
 * Every read and every write goes through this module. That is the whole point:
 * before this existed, the parser read `@@14:30` while the writer produced
 * `@@{14:30}`, so a task created by the plugin could not be read back by it.
 *
 * Canonical forms (what we write):
 *
 *   @{2025-06-20}            scheduled day — the day the card appears on
 *   @bis{2025-06-27}         end of a multi-day span
 *   @faellig{2025-06-30}     deadline, independent of the scheduled day
 *   @wdh{woche}              recurrence rule
 *   @@{14:30}                point in time
 *   @@{09:00-11:30}          time range
 *
 * Accepted on read but never written (kept for boards that predate this
 * module): `@@14:30`, `@@09:00-11:30`, English attribute names, and single
 * digit hours.
 */

/** Attribute keys, normalised. German and English spellings map onto these. */
export type AttributeKey = 'date' | 'end' | 'due' | 'repeat';

const ATTRIBUTE_ALIASES: Record<string, AttributeKey> = {
  '': 'date',
  bis: 'end',
  end: 'end',
  until: 'end',
  faellig: 'due',
  fällig: 'due',
  due: 'due',
  deadline: 'due',
  wdh: 'repeat',
  wiederholung: 'repeat',
  repeat: 'repeat',
  recur: 'repeat',
};

/** Canonical attribute spelling used when writing back to a file. */
const ATTRIBUTE_CANONICAL: Record<AttributeKey, string> = {
  date: '',
  end: 'bis',
  due: 'faellig',
  repeat: 'wdh',
};

/**
 * `@key{value}` — the negative lookbehind keeps this from matching the second
 * `@` of a `@@{...}` time marker.
 */
const ATTRIBUTE_PATTERN = /(?<!@)@(\p{L}*)\{([^}]*)\}/gu;

/**
 * `@@{09:00-11:30}`, `@@{14:30}`, and the legacy brace-less variants.
 * Hours may be one or two digits so that `@@9:00` is not silently dropped.
 */
const TIME_PATTERN = /@@\{?(\d{1,2}:\d{2})(?:\s*-\s*(\d{1,2}:\d{2}))?\}?/;

/**
 * Obsidian tags: start with a letter or underscore, then letters, digits,
 * underscore, hyphen or slash (nested tags). Unicode-aware, so `#Prüfung` and
 * `#Schule/BGG24` survive — the previous `#[a-zA-Z0-9]+` turned `#Prüfung`
 * into `#Pr`.
 *
 * The lookbehind requires the `#` to sit at a boundary so that neither a
 * colour literal (`#4caf50` — starts with a digit anyway) nor a URL fragment
 * (`…/page#section`) is picked up.
 */
const TAG_PATTERN = /(?<![^\s(\[>])#([\p{L}_][\p{L}\p{N}_/-]*)/gu;

/**
 * Any of the three marker kinds, in one pass, so that a card line can be split
 * into "what the user typed" and "what the plugin manages". The alternation is
 * ordered: an attribute is tried before a time marker, which is why the
 * attribute branch's `(?<!@)` matters — without it `@@{14:30}` would be read as
 * an attribute named nothing with the value `14:30`.
 */
const MARKER_PATTERN =
  /(?<!@)@\p{L}*\{[^}]*\}|@@\{?\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2})?\}?|(?<![^\s(\[>])#[\p{L}_][\p{L}\p{N}_/-]*/gu;

const WIKILINK_PATTERN = /\[\[([^[\]|]+)(?:\|([^[\]]+))?\]\]/g;
const MARKDOWN_LINK_PATTERN = /\[([^[\]]*)\]\(([^()\s]+)\)/g;
const CHECKBOX_PATTERN = /^(\s*)[-*+]\s+\[([ xX/])\]\s?/;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface TimeSpan {
  /** `HH:MM`, zero padded. */
  start: string;
  /** `HH:MM`, only set for ranges. */
  end?: string;
}

export interface Attributes {
  date?: string;
  end?: string;
  due?: string;
  repeat?: string;
}

/** Escapes a string for literal use inside a `RegExp`. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** `true` for a well-formed, actually existing `YYYY-MM-DD` date. */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(year, month - 1, day);
  return probe.getFullYear() === year && probe.getMonth() === month - 1 && probe.getDate() === day;
}

/** Normalises `9:05` to `09:05`; returns `null` for impossible clock values. */
export function normaliseTime(value: string): string | null {
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Formats a `Date` as `YYYY-MM-DD` in **local** time.
 *
 * Deliberately not `toISOString()`: that converts to UTC first, which shifts
 * the day for anyone west of Greenwich.
 */
export function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parses `YYYY-MM-DD` into a local-midnight `Date` (never UTC). */
export function parseIsoDate(value: string): Date | null {
  if (!isIsoDate(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Minutes since midnight, for sorting and for placing blocks on a time grid. */
export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Inverse of {@link timeToMinutes}, clamped to a single day. */
export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  const hours = Math.floor(clamped / 60);
  return `${String(hours).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

/** Collects every `@key{value}` attribute in `text`, first occurrence wins. */
export function findAttributes(text: string): Attributes {
  const attributes: Attributes = {};
  for (const match of text.matchAll(ATTRIBUTE_PATTERN)) {
    const key = ATTRIBUTE_ALIASES[match[1].toLowerCase()];
    if (!key || attributes[key] !== undefined) continue;
    const value = match[2].trim();
    if (key === 'repeat') {
      if (value) attributes.repeat = value;
    } else if (isIsoDate(value)) {
      attributes[key] = value;
    }
  }
  return attributes;
}

/** `true` if `text` carries the given attribute. */
export function hasAttribute(text: string, key: AttributeKey): boolean {
  for (const match of text.matchAll(ATTRIBUTE_PATTERN)) {
    if (ATTRIBUTE_ALIASES[match[1].toLowerCase()] === key) return true;
  }
  return false;
}

/** `true` if `text` carries a `@@…` time marker. */
export function hasTime(text: string): boolean {
  return TIME_PATTERN.test(text);
}

/** Extracts the first `@@…` time marker in `text`. */
export function findTime(text: string): TimeSpan | null {
  const match = text.match(TIME_PATTERN);
  if (!match) return null;
  const start = normaliseTime(match[1]);
  if (!start) return null;
  const end = match[2] ? normaliseTime(match[2]) : null;
  return end && end !== start ? { start, end } : { start };
}

/** Extracts tags including the leading `#`, de-duplicated, order preserved. */
export function findTags(text: string): string[] {
  const tags: string[] = [];
  for (const match of text.matchAll(TAG_PATTERN)) {
    const tag = `#${match[1]}`;
    // A tag made of digits only is a heading anchor or an issue reference.
    if (!/\p{L}|_/u.test(match[1])) continue;
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/** The first `[[wikilink]]` target in `text`, alias stripped. */
export function findWikilink(text: string): string | undefined {
  WIKILINK_PATTERN.lastIndex = 0;
  const match = WIKILINK_PATTERN.exec(text);
  return match ? match[1].trim() : undefined;
}

/**
 * Splits a task line into indentation, checkbox state and the remaining text.
 * Accepts `-`, `*` and `+` bullets, any indentation width, and treats `/`
 * (the Tasks plugin's "in progress") as not-done.
 */
export function parseCheckbox(
  line: string
): { indent: string; completed: boolean; text: string } | null {
  const match = line.match(CHECKBOX_PATTERN);
  if (!match) return null;
  return {
    indent: match[1],
    completed: match[2].toLowerCase() === 'x',
    text: line.slice(match[0].length),
  };
}

/**
 * Turns raw card text into what the calendar should display: syntax markers,
 * tags and markdown decoration removed, wikilinks reduced to their label.
 */
export function cleanDescription(text: string): string {
  return text
    .replace(ATTRIBUTE_PATTERN, '')
    .replace(TIME_PATTERN, '')
    .replace(TAG_PATTERN, '')
    .replace(WIKILINK_PATTERN, (_full, target: string, alias?: string) => alias ?? target)
    .replace(MARKDOWN_LINK_PATTERN, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(?<![*\w])\*(?!\s)([^*]+?)(?<!\s)\*(?!\*)/g, '$1')
    .replace(/(?<![_\w])_(?!\s)([^_]+?)(?<!\s)_(?!_)/g, '$1')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/==(.*?)==/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Splits card text into the part the user wrote and the markers the plugin
 * manages.
 *
 * `title` keeps wikilinks and emphasis intact — unlike
 * {@link cleanDescription}, which is for display only. Editing a card title
 * therefore round-trips without destroying `[[links]]`.
 */
export function splitMarkers(text: string): { title: string; markers: string[] } {
  const markers: string[] = [];
  const title = text
    .replace(MARKER_PATTERN, (match) => {
      markers.push(match);
      return '';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { title, markers };
}

/** Canonical rendering of a date attribute, e.g. `@{2025-06-20}`. */
export function formatAttribute(key: AttributeKey, value: string): string {
  return `@${ATTRIBUTE_CANONICAL[key]}{${value}}`;
}

/** Canonical rendering of a time marker, e.g. `@@{09:00-11:30}`. */
export function formatTime(span: TimeSpan): string {
  return span.end ? `@@{${span.start}-${span.end}}` : `@@{${span.start}}`;
}

/**
 * Reads what a user typed into a time field.
 *
 * Returns `null` for an empty field (meaning "no time") and the string
 * `'invalid'` for anything unparseable, so the caller can tell the two apart
 * and show an error instead of silently discarding the input.
 */
export function parseTimeSpan(input: string): TimeSpan | 'invalid' | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{1,2}:\d{2})\s*(?:[-–—]\s*(\d{1,2}:\d{2}))?$/);
  if (!match) return 'invalid';

  const start = normaliseTime(match[1]);
  if (!start) return 'invalid';
  if (!match[2]) return { start };

  const end = normaliseTime(match[2]);
  if (!end) return 'invalid';
  return end === start ? { start } : { start, end };
}

/** Human-readable time for the UI, e.g. `09:00–11:30`. */
export function displayTime(span: TimeSpan): string {
  return span.end ? `${span.start}–${span.end}` : span.start;
}

/**
 * Replaces the value of an attribute in `text`, or appends the attribute if it
 * is not present yet. Passing `null` removes it.
 */
export function setAttribute(text: string, key: AttributeKey, value: string | null): string {
  let replaced = false;
  let result = text.replace(ATTRIBUTE_PATTERN, (full, rawKey: string) => {
    if (ATTRIBUTE_ALIASES[rawKey.toLowerCase()] !== key || replaced) return full;
    replaced = true;
    return value === null ? '' : formatAttribute(key, value);
  });

  if (!replaced && value !== null) {
    result = `${result.trimEnd()} ${formatAttribute(key, value)}`;
  }
  return result.replace(/\s{2,}/g, ' ').trimEnd();
}

/** Replaces the time marker in `text`, appends it, or removes it for `null`. */
export function setTime(text: string, span: TimeSpan | null): string {
  const hasTime = TIME_PATTERN.test(text);
  let result: string;

  if (hasTime) {
    result = text.replace(TIME_PATTERN, span === null ? '' : formatTime(span));
  } else if (span === null) {
    return text;
  } else {
    result = `${text.trimEnd()} ${formatTime(span)}`;
  }
  return result.replace(/\s{2,}/g, ' ').trimEnd();
}
