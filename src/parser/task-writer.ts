/**
 * Writes card changes back into board markdown.
 *
 * Pure string in, string out — the vault is not involved, so every write path
 * is covered by tests.
 *
 * The old implementation located a card by searching for its *cleaned*
 * description (`line.includes(task.description)`). Since cleaning strips tags
 * and emphasis, any card written as `- [ ] *Wichtig* Termin` or with an inline
 * tag could never be found again: dragging it did nothing and logged to the
 * console. Here a card is addressed by line number, with the raw line text as a
 * checksum and a bounded re-scan if the file shifted underneath us.
 */
import type { KanbanTask } from '../types';
import {
  formatAttribute,
  formatTime,
  hasAttribute,
  hasTime,
  parseCheckbox,
  setAttribute,
  setTime,
  splitMarkers,
  type AttributeKey,
  type TimeSpan,
} from '../syntax';

/** How far to look around the recorded line when the file has shifted. */
const RELOCATE_RADIUS = 25;

export interface TaskUpdate {
  /** Raw title (wikilinks and emphasis allowed), not the cleaned description. */
  title?: string;
  /** `null` removes the attribute. */
  date?: string | null;
  endDate?: string | null;
  dueDate?: string | null;
  /** `null` removes the time marker. */
  time?: TimeSpan | null;
  completed?: boolean;
}

export type WriteResult =
  | { ok: true; content: string; line: number }
  | { ok: false; reason: WriteFailure };

export type WriteFailure = 'not-found' | 'ambiguous' | 'no-change' | 'no-lane';

interface CardBlock {
  /** Index of the checkbox line. */
  start: number;
  /** Index after the last line of the block. */
  end: number;
  /** Index of the line carrying the metadata, or `null` if there is none. */
  metaLine: number | null;
}

function indentWidth(indent: string): number {
  return indent.replace(/\t/g, '    ').length;
}

/**
 * Finds the card's checkbox line.
 *
 * Trusts `task.line` when the raw text still matches, otherwise re-scans a
 * bounded window. Refuses to guess when the window holds more than one
 * candidate — silently editing the wrong card is worse than doing nothing.
 */
function locateCard(lines: string[], task: KanbanTask): number | WriteFailure {
  const matches = (index: number): boolean => {
    if (index < 0 || index >= lines.length) return false;
    const checkbox = parseCheckbox(lines[index]);
    return checkbox !== null && checkbox.text.trimEnd() === task.rawText.trimEnd();
  };

  if (matches(task.line)) return task.line;

  // Widen the search one line at a time so the nearest candidate wins. Two
  // candidates at the same distance are a genuine tie, and guessing there would
  // mean editing a card the user did not point at.
  for (let offset = 1; offset <= RELOCATE_RADIUS; offset++) {
    const before = matches(task.line - offset);
    const after = matches(task.line + offset);
    if (before && after) return 'ambiguous';
    if (before) return task.line - offset;
    if (after) return task.line + offset;
  }

  return 'not-found';
}

/**
 * Determines the extent of the card block and which line inside it carries the
 * metadata: the last non-empty continuation line, which is where the Kanban
 * plugin and this plugin both put tags and dates.
 */
function readBlock(lines: string[], start: number): CardBlock {
  let end = start + 1;
  let metaLine: number | null = null;

  for (; end < lines.length; end++) {
    const line = lines[end];
    if (/^##\s+\S/.test(line) || /^\*\*\*\s*$/.test(line) || /^%%\s*kanban:settings/.test(line)) {
      break;
    }
    const checkbox = parseCheckbox(line);
    if (checkbox) {
      if (indentWidth(checkbox.indent) === 0) break;
      continue;
    }
    if (line.trim()) metaLine = end;
  }

  return { start, end, metaLine };
}

/**
 * The line inside the block that satisfies `carries`. Subtask lines are skipped
 * because their markers belong to the subtask, not to the card.
 */
function lineIn(
  lines: string[],
  block: CardBlock,
  carries: (text: string) => boolean
): number | null {
  for (let index = block.start; index < block.end; index++) {
    const checkbox = parseCheckbox(lines[index]);
    if (index !== block.start && checkbox) continue;
    if (carries(checkbox ? checkbox.text : lines[index])) return index;
  }
  return null;
}

/** Rewrites one line, keeping the checkbox prefix intact. */
function editLine(line: string, transform: (text: string) => string): string {
  const checkbox = parseCheckbox(line);
  if (!checkbox) return transform(line);
  const prefix = line.slice(0, line.length - checkbox.text.length);
  return prefix + transform(checkbox.text);
}

/**
 * Applies `update` to the card and returns the new file content.
 *
 * A date is written onto the line that already carries one; if the card has no
 * date yet it goes onto the metadata line, or onto the card line when the card
 * is a one-liner. That keeps the file looking the way the user writes it.
 */
export function applyTaskUpdate(
  content: string,
  task: KanbanTask,
  update: TaskUpdate
): WriteResult {
  const lines = content.split('\n');
  const located = locateCard(lines, task);
  if (typeof located !== 'number') return { ok: false, reason: located };

  const block = readBlock(lines, located);
  let changed = false;

  if (update.completed !== undefined) {
    const marker = update.completed ? '[x]' : '[ ]';
    const replaced = lines[located].replace(/\[[ xX/]\]/, marker);
    if (replaced !== lines[located]) {
      lines[located] = replaced;
      changed = true;
    }
  }

  if (update.title !== undefined) {
    const next = editLine(lines[located], (text) => {
      const { title, markers } = splitMarkers(text);
      if (title === update.title) return text;
      return [update.title, ...markers].filter(Boolean).join(' ');
    });
    if (next !== lines[located]) {
      lines[located] = next;
      changed = true;
    }
  }

  const attributeUpdates: Array<[AttributeKey, string | null | undefined]> = [
    ['date', update.date],
    ['end', update.endDate],
    ['due', update.dueDate],
  ];

  for (const [key, value] of attributeUpdates) {
    if (value === undefined) continue;
    const existing = lineIn(lines, block, (text) => hasAttribute(text, key));
    const target = existing ?? (value === null ? null : block.metaLine ?? block.start);
    if (target === null) continue;

    const next = editLine(lines[target], (text) => setAttribute(text, key, value));
    if (next !== lines[target]) {
      lines[target] = next;
      changed = true;
    }
  }

  if (update.time !== undefined) {
    const existing = lineIn(lines, block, hasTime);
    const target = existing ?? (update.time === null ? null : block.metaLine ?? block.start);
    if (target !== null) {
      const next = editLine(lines[target], (text) => setTime(text, update.time as TimeSpan | null));
      if (next !== lines[target]) {
        lines[target] = next;
        changed = true;
      }
    }
  }

  if (!changed) return { ok: false, reason: 'no-change' };
  return { ok: true, content: lines.join('\n'), line: located };
}

export interface NewTaskOptions {
  title: string;
  date?: string;
  time?: TimeSpan;
  tags?: string[];
  /** Lane to append to. Falls back to the first lane that is not "done". */
  listName?: string;
}

/** Lanes whose name suggests they hold finished work. */
const DONE_LANE = /^\s*(done|erledigt|fertig|abgeschlossen|complete[d]?|archiv)/i;

function findLane(lines: string[], listName?: string): { start: number; end: number } | null {
  const lanes: Array<{ name: string; start: number; end: number }> = [];

  for (let index = 0; index < lines.length; index++) {
    const heading = lines[index].match(/^##\s+(.*\S)\s*$/);
    if (!heading) continue;
    if (lanes.length) lanes[lanes.length - 1].end = index;
    lanes.push({ name: heading[1], start: index, end: lines.length });
  }
  if (!lanes.length) return null;

  // The Kanban settings block is not part of the last lane's content.
  const settings = lines.findIndex((line) => /^%%\s*kanban:settings/.test(line));
  if (settings !== -1) {
    const last = lanes[lanes.length - 1];
    last.end = Math.min(last.end, settings);
  }

  const chosen = listName
    ? lanes.find((lane) => lane.name === listName)
    : lanes.find((lane) => !DONE_LANE.test(lane.name)) ?? lanes[0];

  return chosen ? { start: chosen.start, end: chosen.end } : null;
}

/**
 * Appends a card to a lane, written in the canonical syntax.
 *
 * The card line holds the title, the indented line below it holds tags, date
 * and time — the layout the Kanban plugin produces and the one the user's
 * boards already use.
 */
export function insertTask(content: string, options: NewTaskOptions): WriteResult {
  const lines = content.split('\n');
  const lane = findLane(lines, options.listName);
  if (!lane) return { ok: false, reason: 'no-lane' };

  const markers: string[] = [
    ...(options.tags ?? []).map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)),
  ];
  if (options.date) markers.push(formatAttribute('date', options.date));
  if (options.time) markers.push(formatTime(options.time));

  const card = `- [ ] ${options.title}`;
  const block = markers.length ? [card, `\t${markers.join(' ')}`] : [card];

  // Append after the lane's last non-empty line so the card lands at the
  // bottom of the column rather than in the middle of a blank run.
  let insertAt = lane.end;
  while (insertAt > lane.start + 1 && !lines[insertAt - 1].trim()) insertAt--;

  lines.splice(insertAt, 0, ...block);
  return { ok: true, content: lines.join('\n'), line: insertAt };
}
