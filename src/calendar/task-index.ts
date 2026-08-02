/**
 * Groups tasks by day once, instead of filtering the whole list per cell.
 *
 * The month view rendered 42 cells, each running `tasks.filter(...)` over every
 * task in the vault — quadratic work on every render.
 */
import type { KanbanTask } from '../types';
import { timeToMinutes } from '../syntax';
import { isoRange } from './date-utils';

export type TaskIndex = ReadonlyMap<string, readonly KanbanTask[]>;

/** Cards with a start time come first, in clock order; then the rest. */
export function compareTasks(a: KanbanTask, b: KanbanTask): number {
  const aStart = a.time ? timeToMinutes(a.time.start) : Number.POSITIVE_INFINITY;
  const bStart = b.time ? timeToMinutes(b.time.start) : Number.POSITIVE_INFINITY;
  if (aStart !== bStart) return aStart - bStart;
  if (a.completed !== b.completed) return a.completed ? 1 : -1;
  return a.description.localeCompare(b.description);
}

/**
 * Builds the day index.
 *
 * A card with an end date occupies every day of its span, so a correction week
 * or a project week shows up on each of its days rather than only the first.
 */
export function buildTaskIndex(tasks: readonly KanbanTask[]): TaskIndex {
  const index = new Map<string, KanbanTask[]>();

  for (const task of tasks) {
    if (!task.date) continue;
    const days = task.endDate ? isoRange(task.date, task.endDate) : [task.date];
    for (const day of days) {
      const bucket = index.get(day);
      if (bucket) {
        bucket.push(task);
      } else {
        index.set(day, [task]);
      }
    }
  }

  for (const bucket of index.values()) bucket.sort(compareTasks);
  return index;
}

const EMPTY: readonly KanbanTask[] = [];

export function tasksOn(index: TaskIndex, iso: string): readonly KanbanTask[] {
  return index.get(iso) ?? EMPTY;
}

/**
 * Deadlines by day, for cards whose deadline is not the day they are scheduled
 * on.
 *
 * Keeping these apart is the point of having two dates: a card worked on over
 * two weeks should not make its submission day look like fourteen days of work,
 * and the deadline should still be visible on the day it actually falls.
 */
export function buildDueIndex(tasks: readonly KanbanTask[]): TaskIndex {
  const index = new Map<string, KanbanTask[]>();

  for (const task of tasks) {
    if (!task.dueDate || task.completed) continue;
    if (task.dueDate === task.date) continue;

    const bucket = index.get(task.dueDate);
    if (bucket) bucket.push(task);
    else index.set(task.dueDate, [task]);
  }

  for (const bucket of index.values()) bucket.sort(compareTasks);
  return index;
}

/** Cards with no scheduled day — the backlog. */
export function backlogTasks(tasks: readonly KanbanTask[]): KanbanTask[] {
  return tasks.filter((task) => !task.date).sort(compareTasks);
}

/** How many tasks fall in the given month, counting a span only once. */
export function countInMonth(tasks: readonly KanbanTask[], prefix: string): number {
  return tasks.filter((task) => task.date?.startsWith(prefix)).length;
}
