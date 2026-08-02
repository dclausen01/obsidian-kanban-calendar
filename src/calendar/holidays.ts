/**
 * German public holidays, computed rather than fetched.
 *
 * Everything here is deterministic, so the calendar shows holidays offline and
 * for any year — which is what makes backward planning around them possible
 * ("this deadline is two days after the Easter break").
 *
 * School holidays are not computed: they are set by each state every year and
 * cannot be derived. Subscribe to them as an ICS calendar instead; the settings
 * tab points at a source.
 */
import { addDays } from './date-utils';
import { formatIsoDate } from '../syntax';

export type GermanState =
  | 'BW'
  | 'BY'
  | 'BE'
  | 'BB'
  | 'HB'
  | 'HH'
  | 'HE'
  | 'MV'
  | 'NI'
  | 'NW'
  | 'RP'
  | 'SL'
  | 'SN'
  | 'ST'
  | 'SH'
  | 'TH';

export const GERMAN_STATES: Array<[GermanState, string]> = [
  ['BW', 'Baden-Württemberg'],
  ['BY', 'Bayern'],
  ['BE', 'Berlin'],
  ['BB', 'Brandenburg'],
  ['HB', 'Bremen'],
  ['HH', 'Hamburg'],
  ['HE', 'Hessen'],
  ['MV', 'Mecklenburg-Vorpommern'],
  ['NI', 'Niedersachsen'],
  ['NW', 'Nordrhein-Westfalen'],
  ['RP', 'Rheinland-Pfalz'],
  ['SL', 'Saarland'],
  ['SN', 'Sachsen'],
  ['ST', 'Sachsen-Anhalt'],
  ['SH', 'Schleswig-Holstein'],
  ['TH', 'Thüringen'],
];

export interface Holiday {
  iso: string;
  name: string;
  /** `false` for holidays that only apply in some states. */
  nationwide: boolean;
}

/**
 * Easter Sunday by the anonymous Gregorian algorithm.
 *
 * Every movable German holiday is an offset from this one date, so getting it
 * right is the whole of the calculation.
 */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;

  return new Date(year, month - 1, day);
}

/** Repentance Day: the Wednesday before 23 November. */
export function repentanceDay(year: number): Date {
  const cursor = new Date(year, 10, 22);
  while (cursor.getDay() !== 3) cursor.setDate(cursor.getDate() - 1);
  return cursor;
}

interface Definition {
  name: string;
  /** Fixed date as `MM-DD`, or an offset in days from Easter Sunday. */
  fixed?: string;
  easterOffset?: number;
  /** Omitted means nationwide. */
  states?: GermanState[];
}

const DEFINITIONS: Definition[] = [
  { name: 'Neujahr', fixed: '01-01' },
  { name: 'Heilige Drei Könige', fixed: '01-06', states: ['BW', 'BY', 'ST'] },
  { name: 'Internationaler Frauentag', fixed: '03-08', states: ['BE', 'MV'] },
  { name: 'Karfreitag', easterOffset: -2 },
  { name: 'Ostersonntag', easterOffset: 0, states: ['BB'] },
  { name: 'Ostermontag', easterOffset: 1 },
  { name: 'Tag der Arbeit', fixed: '05-01' },
  { name: 'Christi Himmelfahrt', easterOffset: 39 },
  { name: 'Pfingstsonntag', easterOffset: 49, states: ['BB'] },
  { name: 'Pfingstmontag', easterOffset: 50 },
  {
    name: 'Fronleichnam',
    easterOffset: 60,
    states: ['BW', 'BY', 'HE', 'NW', 'RP', 'SL'],
  },
  { name: 'Mariä Himmelfahrt', fixed: '08-15', states: ['SL'] },
  { name: 'Weltkindertag', fixed: '09-20', states: ['TH'] },
  { name: 'Tag der Deutschen Einheit', fixed: '10-03' },
  {
    name: 'Reformationstag',
    fixed: '10-31',
    states: ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'],
  },
  { name: 'Allerheiligen', fixed: '11-01', states: ['BW', 'BY', 'NW', 'RP', 'SL'] },
  { name: '1. Weihnachtstag', fixed: '12-25' },
  { name: '2. Weihnachtstag', fixed: '12-26' },
];

/**
 * Public holidays of one year.
 *
 * Without a state only the nationwide ones are returned, which is the safe
 * default: showing a holiday that is not one where the user lives is worse
 * than showing none.
 */
export function publicHolidays(year: number, state?: GermanState): Holiday[] {
  const easter = easterSunday(year);
  const holidays: Holiday[] = [];

  for (const definition of DEFINITIONS) {
    const nationwide = definition.states === undefined;
    if (!nationwide && (!state || !definition.states?.includes(state))) continue;

    const date =
      definition.easterOffset !== undefined
        ? addDays(easter, definition.easterOffset)
        : new Date(year, Number(definition.fixed?.slice(0, 2)) - 1, Number(definition.fixed?.slice(3)));

    holidays.push({ iso: formatIsoDate(date), name: definition.name, nationwide });
  }

  if (state === 'SN') {
    holidays.push({ iso: formatIsoDate(repentanceDay(year)), name: 'Buß- und Bettag', nationwide: false });
  }

  return holidays.sort((a, b) => a.iso.localeCompare(b.iso));
}

/** Holiday names by ISO day for the given years, ready for lookup in a grid. */
export function holidayIndex(
  years: readonly number[],
  state?: GermanState
): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const year of years) {
    for (const holiday of publicHolidays(year, state)) {
      index.set(holiday.iso, holiday.name);
    }
  }
  return index;
}

/** `true` if Easter Sunday really is a Sunday — a sanity check for the algorithm. */
export function easterIsSunday(year: number): boolean {
  return easterSunday(year).getDay() === 0;
}

/** Convenience for callers that already hold a `Date`. */
export function isHoliday(date: Date, state?: GermanState): string | null {
  const iso = formatIsoDate(date);
  return publicHolidays(date.getFullYear(), state).find((holiday) => holiday.iso === iso)?.name ?? null;
}
