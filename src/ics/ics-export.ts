/**
 * Writes the calendar's tasks out as an iCalendar file.
 *
 * The counterpart to the read-only overlay: tasks live in the vault, but the
 * phone's calendar app does not read markdown. Exporting produces a file that
 * can be synced or subscribed to.
 */
import { timeToMinutes, minutesToTime } from '../syntax';
import type { KanbanTask } from '../types';
import { addDays } from '../calendar/date-utils';
import { formatIsoDate, parseIsoDate } from '../syntax';

const PRODID = '-//obsidian-kanban-calendar//DE';
/** RFC 5545 wants lines of at most 75 octets. */
const MAX_LINE_OCTETS = 74;

/** Escapes the characters iCalendar gives special meaning to. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Folds a property line to the length limit.
 *
 * Counts UTF-8 bytes, not characters: a line of umlauts that looks short can
 * still exceed the octet limit, and readers do reject that.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= MAX_LINE_OCTETS + 1) return line;

  const parts: string[] = [];
  let current = '';
  let octets = 0;

  for (const char of line) {
    const size = encoder.encode(char).length;
    if (octets + size > (parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1)) {
      parts.push(current);
      current = '';
      octets = 0;
    }
    current += char;
    octets += size;
  }
  if (current) parts.push(current);

  return parts.join('\r\n ');
}

function icsDate(iso: string): string {
  return iso.replace(/-/g, '');
}

function icsDateTime(iso: string, time: string): string {
  return `${icsDate(iso)}T${time.replace(':', '')}00`;
}

/** A stable UID: the same task exports to the same event on every run. */
function uidFor(task: KanbanTask): string {
  const slug = task.id.replace(/[^a-zA-Z0-9]/g, '-');
  return `${slug}@obsidian-kanban-calendar`;
}

export interface ExportOptions {
  calendarName?: string;
  /** Include tasks that are already ticked off. Default `false`. */
  includeCompleted?: boolean;
  /** Minutes given to a task that has a start but no end. */
  defaultDurationMinutes?: number;
  /** Fixed timestamp, for reproducible output in tests. */
  now?: Date;
}

function stamp(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`
  );
}

/**
 * Renders the scheduled tasks as an iCalendar document.
 *
 * Timed tasks become floating-time events — no TZID, no UTC conversion — which
 * is what a calendar app interprets in the reader's own zone. That is right for
 * tasks written as "Thursday at 14:00" in a vault the owner carries with them.
 */
export function tasksToIcs(tasks: readonly KanbanTask[], options: ExportOptions = {}): string {
  const {
    calendarName = 'Obsidian Kanban',
    includeCompleted = false,
    defaultDurationMinutes = 30,
    now = new Date(),
  } = options;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  const dtstamp = stamp(now);

  for (const task of tasks) {
    if (!task.date) continue;
    if (task.completed && !includeCompleted) continue;
    // Repetitions are generated for display; exporting them would duplicate
    // what the RRULE below already says.
    if (task.virtualOf) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uidFor(task)}`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(foldLine(`SUMMARY:${escapeIcsText(task.description)}`));

    if (task.time) {
      const startMin = timeToMinutes(task.time.start);
      const endMin = task.time.end
        ? timeToMinutes(task.time.end)
        : Math.min(24 * 60 - 1, startMin + defaultDurationMinutes);
      lines.push(`DTSTART:${icsDateTime(task.date, task.time.start)}`);
      lines.push(`DTEND:${icsDateTime(task.date, minutesToTime(endMin))}`);
    } else {
      // All-day events use an exclusive DTEND, hence the extra day.
      const last = task.endDate ?? task.date;
      const dayAfter = parseIsoDate(last);
      lines.push(`DTSTART;VALUE=DATE:${icsDate(task.date)}`);
      lines.push(
        `DTEND;VALUE=DATE:${icsDate(dayAfter ? formatIsoDate(addDays(dayAfter, 1)) : last)}`
      );
    }

    const description = [
      task.listName ? `Liste: ${task.listName}` : null,
      task.dueDate ? `Fällig: ${task.dueDate}` : null,
      task.progress.total > 0 ? `Unteraufgaben: ${task.progress.done}/${task.progress.total}` : null,
      `Quelle: ${task.source}`,
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(foldLine(`DESCRIPTION:${escapeIcsText(description)}`));

    if (task.tags.length > 0) {
      lines.push(foldLine(`CATEGORIES:${task.tags.map((tag) => escapeIcsText(tag.slice(1))).join(',')}`));
    }
    if (task.completed) lines.push('STATUS:CONFIRMED');

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
