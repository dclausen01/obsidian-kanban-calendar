/**
 * Repeating cards, expanded for display only.
 *
 * The expansion is deliberately virtual: nothing is written back to the board.
 * Materialising a weekly card into fifty-two cards would turn a Kanban column
 * into a wall of noise, which is exactly what a Kanban board is meant to avoid.
 */
import { formatIsoDate, parseIsoDate } from '../syntax';
import type { KanbanTask } from '../types';
import { addDays } from './date-utils';

export type RecurrenceKind = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'weekdays' | 'byday';

export interface RecurrenceRule {
  kind: RecurrenceKind;
  /** Every n-th day/week/month/year. */
  interval: number;
  /** Weekday numbers (0 = Sunday) for `byday`. */
  days?: number[];
}

/** Upper bound on generated occurrences per card. */
const MAX_OCCURRENCES = 400;

/**
 * Weekday names in every supported language, keyed after normalisation.
 *
 * Two-letter abbreviations collide across languages and are therefore only
 * accepted where every language agrees:
 *
 *   `di` is German Dienstag (Tuesday), but French *dimanche* is Sunday
 *   `do` is German Donnerstag (Thursday), but Spanish *domingo* is Sunday
 *
 * Both keep their German meaning, which is what existing boards rely on.
 * French and Spanish Sunday must be written `dim` / `dimanche` and
 * `dom` / `domingo`; those three-letter forms are unambiguous.
 */
const WEEKDAY_NAMES: Record<string, number> = {
  // Sunday
  so: 0, son: 0, sonntag: 0, su: 0, sun: 0, sunday: 0,
  dim: 0, dimanche: 0, dom: 0, domingo: 0,
  // Monday
  mo: 1, mon: 1, montag: 1, monday: 1,
  lu: 1, lun: 1, lundi: 1, lunes: 1,
  // Tuesday
  di: 2, die: 2, dienstag: 2, tu: 2, tue: 2, tuesday: 2,
  ma: 2, mar: 2, mardi: 2, martes: 2,
  // Wednesday
  mi: 3, mit: 3, mittwoch: 3, we: 3, wed: 3, wednesday: 3,
  me: 3, mer: 3, mercredi: 3, mie: 3, miercoles: 3,
  // Thursday
  do: 4, don: 4, donnerstag: 4, th: 4, thu: 4, thursday: 4,
  je: 4, jeu: 4, jeudi: 4, ju: 4, jue: 4, jueves: 4,
  // Friday
  fr: 5, fre: 5, freitag: 5, fri: 5, friday: 5,
  ve: 5, ven: 5, vendredi: 5, vi: 5, vie: 5, viernes: 5,
  // Saturday
  sa: 6, sam: 6, samstag: 6, sat: 6, saturday: 6,
  samedi: 6, sab: 6, sabado: 6,
};

/**
 * Folds a rule down to lowercase ASCII.
 *
 * German umlauts become their two-letter spelling first (`täglich` →
 * `taeglich`), then every remaining diacritic is dropped, so `année`,
 * `miércoles` and `año` reduce to plain letters. That matters beyond tidiness:
 * `\b` is an ASCII word boundary, so `\baño\b` would never match.
 */
function normalise(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

/**
 * Reads a human-written repeat rule.
 *
 * Accepts what a person would actually type on a card, in any of the languages
 * the plugin speaks: `woche`, `alle 2 wochen`, `every 3 days`, `werktags`,
 * `toutes les 2 semaines`, `jours ouvrés`, `cada 3 meses`, `mo,mi,fr`.
 */
export function parseRecurrence(text: string): RecurrenceRule | null {
  const normalised = normalise(text);
  if (!normalised) return null;

  // Checked first: "jours ouvrés" and "días laborables" also contain a word
  // that the daily pattern would otherwise claim.
  if (/\b(werktags|wochentags|weekdays?|ouvres?|ouvrables?|laborables?|habil(?:es)?)\b/.test(normalised)) {
    return { kind: 'weekdays', interval: 1 };
  }

  const interval = Number(normalised.match(/\b(\d+)\b/)?.[1] ?? 1) || 1;

  if (/\b(taeglich|tag|tage|tagen|daily|days?|quotidiennes?|quotidiens?|jours?|diari[ao]s?|dias?)\b/.test(normalised)) {
    return { kind: 'daily', interval };
  }
  if (/\b(woechentlich|woche|wochen|weekly|weeks?|hebdomadaires?|semaines?|semanal(?:es)?|semanas?)\b/.test(normalised)) {
    return { kind: 'weekly', interval };
  }
  if (/\b(monatlich|monat|monate|monaten|monthly|months?|mensuelles?|mensuels?|mois|mensual(?:es)?|mes|meses)\b/.test(normalised)) {
    return { kind: 'monthly', interval };
  }
  if (/\b(jaehrlich|jahr|jahre|jahren|yearly|annually|years?|annuelles?|annuels?|ans?|annees?|anual(?:es)?|anos?)\b/.test(normalised)) {
    return { kind: 'yearly', interval };
  }

  // A bare list of weekday names, e.g. "mo,mi,fr".
  const days = normalised
    .split(/[\s,;/+]+/)
    .map((token) => WEEKDAY_NAMES[token])
    .filter((day): day is number => day !== undefined);

  if (days.length > 0) {
    return { kind: 'byday', interval: 1, days: [...new Set(days)].sort() };
  }

  return null;
}

/**
 * The days a rule produces inside `[from, to]`, excluding the original day —
 * that one is already in the index as the real card.
 */
export function expandRecurrence(
  startIso: string,
  rule: RecurrenceRule,
  from: string,
  to: string
): string[] {
  const start = parseIsoDate(startIso);
  if (!start || to < startIso) return [];

  const days: string[] = [];
  const push = (iso: string): void => {
    if (iso > startIso && iso >= from && iso <= to) days.push(iso);
  };

  if (rule.kind === 'weekdays' || rule.kind === 'byday') {
    const wanted = rule.kind === 'weekdays' ? [1, 2, 3, 4, 5] : (rule.days ?? []);
    if (wanted.length === 0) return [];

    const fromDate = parseIsoDate(from);
    let cursor = fromDate && fromDate > start ? fromDate : start;
    for (let guard = 0; guard < MAX_OCCURRENCES * 2 && days.length < MAX_OCCURRENCES; guard++) {
      const iso = formatIsoDate(cursor);
      if (iso > to) break;
      if (wanted.includes(cursor.getDay())) push(iso);
      cursor = addDays(cursor, 1);
    }
    return days;
  }

  let cursor = start;
  for (let guard = 0; guard < MAX_OCCURRENCES && days.length < MAX_OCCURRENCES; guard++) {
    switch (rule.kind) {
      case 'daily':
        cursor = addDays(cursor, rule.interval);
        break;
      case 'weekly':
        cursor = addDays(cursor, 7 * rule.interval);
        break;
      case 'monthly':
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + rule.interval, cursor.getDate());
        break;
      case 'yearly':
        cursor = new Date(cursor.getFullYear() + rule.interval, cursor.getMonth(), cursor.getDate());
        break;
    }

    const iso = formatIsoDate(cursor);
    if (iso > to) break;
    push(iso);
  }

  return days;
}

/**
 * Returns the original tasks plus a virtual copy for every future repetition.
 *
 * Virtual copies carry `virtualOf` so the UI can show them without offering
 * edits that would have nowhere to go.
 */
export function expandRecurringTasks(
  tasks: readonly KanbanTask[],
  from: string,
  to: string
): KanbanTask[] {
  const expanded: KanbanTask[] = [];

  for (const task of tasks) {
    expanded.push(task);
    if (!task.repeat || !task.date) continue;

    const rule = parseRecurrence(task.repeat);
    if (!rule) continue;

    for (const iso of expandRecurrence(task.date, rule, from, to)) {
      expanded.push({
        ...task,
        id: `${task.id}@${iso}`,
        date: iso,
        // A span repeats as its first day only; repeating the whole range
        // would fill the calendar with overlapping bars.
        endDate: undefined,
        // The master's tick applies to the master's day, not to every future
        // repetition of it.
        completed: false,
        virtualOf: task.id,
      });
    }
  }

  return expanded;
}
