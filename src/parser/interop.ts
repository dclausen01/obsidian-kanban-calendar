/**
 * Reads the scheduling syntax of the two plugins most Obsidian vaults already
 * use, so this calendar is not limited to boards written for it.
 *
 * Supported:
 *   Tasks plugin   ⏳ 2025-06-20  📅 2025-06-20  🛫 2025-06-20  🔁 every week
 *   Dataview       [scheduled:: 2025-06-20]  [due:: 2025-06-20]  (due:: …)
 *
 * The plugin's own `@{...}` syntax always wins where both are present: it is
 * what the writer produces, and having a card read one way and write another is
 * the class of bug this codebase spent a while getting rid of.
 */
import { isIsoDate, normaliseTime, type TimeSpan } from '../syntax';

export interface InteropAttributes {
  date?: string;
  due?: string;
  repeat?: string;
  time?: TimeSpan;
}

/** Tasks plugin emoji markers, in the meaning this calendar gives them. */
const EMOJI_FIELDS: Array<[RegExp, 'date' | 'due']> = [
  // ⏳ scheduled: the day the work is planned for — our `date`.
  [/[⏳⌛]\s*(\d{4}-\d{2}-\d{2})/u, 'date'],
  // 🛫 start: also a planning day; only used when there is no scheduled date.
  [/🛫\s*(\d{4}-\d{2}-\d{2})/u, 'date'],
  // 📅 due: the deadline.
  [/[📅📆🗓]\s*(\d{4}-\d{2}-\d{2})/u, 'due'],
];

const EMOJI_REPEAT = /🔁\s*([^📅📆🗓⏳⌛🛫✅❌➕⏫🔼🔽🔺#]+)/u;

/** `[key:: value]` and `(key:: value)`. */
const DATAVIEW_FIELD = /[[(]\s*([a-zA-ZäöüÄÖÜ]+)\s*::\s*([^\])]+)[\])]/gu;

const DATAVIEW_KEYS: Record<string, 'date' | 'due' | 'repeat'> = {
  scheduled: 'date',
  geplant: 'date',
  start: 'date',
  termin: 'date',
  due: 'due',
  deadline: 'due',
  faellig: 'due',
  fällig: 'due',
  repeat: 'repeat',
  wiederholung: 'repeat',
};

/** A bare `HH:MM-HH:MM` or `HH:MM` that is not already an `@@` marker. */
const PLAIN_TIME = /(?<![@\d:])(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?(?![\d:])/;

/**
 * Extracts what the foreign syntaxes say about scheduling.
 *
 * Only fills fields it actually finds; the caller merges these underneath the
 * native attributes.
 */
export function findInteropAttributes(text: string, options: { plainTime?: boolean } = {}): InteropAttributes {
  const found: InteropAttributes = {};

  for (const [pattern, key] of EMOJI_FIELDS) {
    const match = text.match(pattern);
    if (match && isIsoDate(match[1]) && found[key] === undefined) {
      found[key] = match[1];
    }
  }

  const repeat = text.match(EMOJI_REPEAT)?.[1]?.trim();
  if (repeat) found.repeat = repeat;

  for (const match of text.matchAll(DATAVIEW_FIELD)) {
    const key = DATAVIEW_KEYS[match[1].toLowerCase()];
    if (!key) continue;
    const value = match[2].trim();

    if (key === 'repeat') {
      if (found.repeat === undefined) found.repeat = value;
    } else if (isIsoDate(value) && found[key] === undefined) {
      found[key] = value;
    }
  }

  // A bare clock time is only trusted when explicitly asked for: plenty of
  // task titles contain something like "Raum 12:30" by accident.
  if (options.plainTime) {
    const match = text.match(PLAIN_TIME);
    if (match) {
      const start = normaliseTime(match[1]);
      const end = match[2] ? normaliseTime(match[2]) : null;
      if (start) found.time = end && end !== start ? { start, end } : { start };
    }
  }

  return found;
}

/** Strips the foreign markers so they do not end up in the display text. */
export function stripInteropMarkers(text: string): string {
  return text
    .replace(/[⏳⌛🛫📅📆🗓✅❌➕]\s*\d{4}-\d{2}-\d{2}/gu, '')
    .replace(EMOJI_REPEAT, '')
    .replace(DATAVIEW_FIELD, '')
    .replace(/[⏫🔼🔽🔺]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
