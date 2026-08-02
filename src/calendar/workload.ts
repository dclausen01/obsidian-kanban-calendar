/**
 * How full a day already is.
 *
 * The board can say *what* is planned; only the calendar can say whether it
 * fits. This is the difference between "Thursday has five cards" and "Thursday
 * is planned at 140 % of a working day".
 */
import { timeToMinutes } from '../syntax';
import type { KanbanTask } from '../types';

export interface DayWorkload {
  /** Planned minutes on the day. */
  minutes: number;
  /** Open tasks counted. */
  count: number;
  /** Planned minutes over the budget; 0 when no budget is configured. */
  ratio: number;
  overloaded: boolean;
}

export const EMPTY_WORKLOAD: DayWorkload = {
  minutes: 0,
  count: 0,
  ratio: 0,
  overloaded: false,
};

/**
 * Minutes a single task claims on a day.
 *
 * A card with a time range costs its range. One with only a start, or with no
 * time at all, costs the configured default — otherwise a day full of untimed
 * tasks would look empty, which is exactly the illusion this is meant to
 * dispel. A multi-day span costs the default once per day, not its full length.
 */
export function taskMinutes(task: KanbanTask, defaultMinutes: number): number {
  if (task.time?.end) {
    return Math.max(0, timeToMinutes(task.time.end) - timeToMinutes(task.time.start));
  }
  return defaultMinutes;
}

/** Aggregates the open tasks of one day. Completed work no longer competes. */
export function dayWorkload(
  tasks: readonly KanbanTask[],
  budgetMinutes: number,
  defaultMinutes: number
): DayWorkload {
  let minutes = 0;
  let count = 0;

  for (const task of tasks) {
    if (task.completed) continue;
    minutes += taskMinutes(task, defaultMinutes);
    count++;
  }

  const ratio = budgetMinutes > 0 ? minutes / budgetMinutes : 0;
  return { minutes, count, ratio, overloaded: ratio > 1 };
}

/** `3 h 30 min`, or `45 min` — short enough for a tooltip. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}
