/**
 * Reads Kanban board markdown into {@link KanbanTask}s.
 *
 * Pure string handling on purpose — no Obsidian import — so the whole thing is
 * testable without a vault. File access lives in `task-repository.ts`.
 *
 * The previous implementation searched at most three lines ahead of a checkbox
 * for a date. A card with three subtasks therefore lost its own date and
 * vanished from the calendar while its subtasks showed up individually. This
 * one reads the entire card block instead: everything from a top-level
 * checkbox up to the next top-level checkbox or the next lane heading.
 */
import type { KanbanTask, TaskProgress } from '../types';
import { findInteropAttributes, stripInteropMarkers } from './interop';
import {
  cleanDescription,
  findAttributes,
  findTags,
  findTime,
  findWikilink,
  parseCheckbox,
  splitMarkers,
  type Attributes,
  type TimeSpan,
} from '../syntax';

/** Kanban lanes are level-two headings. */
const LANE_HEADING = /^##\s+(.*\S)\s*$/;
const FRONTMATTER_FENCE = /^---\s*$/;
const CODE_FENCE = /^\s*(?:```|~~~)/;
/** The Kanban plugin appends its own settings block; it is not board content. */
const KANBAN_SETTINGS = /^%%\s*kanban:settings/;
/** Kanban writes this above the archive section. */
const ARCHIVE_SEPARATOR = /^\*\*\*\s*$/;

export interface ParseOptions {
  /** Emit indented checkbox lines as tasks of their own. Default `false`. */
  includeSubtasks?: boolean;
  /**
   * Also read the Tasks plugin's emoji fields and Dataview inline fields.
   * Default `true` — a vault rarely uses only one syntax.
   */
  readForeignSyntax?: boolean;
}

interface CheckboxLine {
  index: number;
  indent: number;
  completed: boolean;
  text: string;
}

/** Tabs count as four columns so mixed indentation compares sensibly. */
function indentWidth(indent: string): number {
  return indent.replace(/\t/g, '    ').length;
}

/**
 * Strips frontmatter, fenced code and the Kanban settings block, returning the
 * lines that may contain board content. Line indices are preserved so that a
 * task's `line` still points at the real file.
 */
function contentLines(lines: string[]): Array<{ index: number; line: string }> {
  const result: Array<{ index: number; line: string }> = [];
  let inFrontmatter = lines.length > 0 && FRONTMATTER_FENCE.test(lines[0]);
  let inCode = false;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];

    if (inFrontmatter) {
      if (index > 0 && FRONTMATTER_FENCE.test(line)) inFrontmatter = false;
      continue;
    }
    if (KANBAN_SETTINGS.test(line)) break;
    if (CODE_FENCE.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;

    result.push({ index, line });
  }

  return result;
}

/** Metadata gathered from one or more lines of a card block. */
interface Metadata {
  attributes: Attributes;
  time?: TimeSpan;
  tags: string[];
  linkedNote?: string;
}

function collectMetadata(texts: string[], readForeign: boolean): Metadata {
  const attributes: Attributes = {};
  const tags: string[] = [];
  let time: TimeSpan | undefined;
  let linkedNote: string | undefined;

  for (const text of texts) {
    const found = findAttributes(text);
    for (const key of ['date', 'end', 'due', 'repeat'] as const) {
      if (attributes[key] === undefined && found[key] !== undefined) {
        attributes[key] = found[key];
      }
    }
    if (!time) time = findTime(text) ?? undefined;
    if (!linkedNote) linkedNote = findWikilink(text);
    for (const tag of findTags(text)) {
      if (!tags.includes(tag)) tags.push(tag);
    }

    // Foreign syntax fills only what the native markers left open.
    if (!readForeign) continue;
    const foreign = findInteropAttributes(text);
    if (attributes.date === undefined && foreign.date) attributes.date = foreign.date;
    if (attributes.due === undefined && foreign.due) attributes.due = foreign.due;
    if (attributes.repeat === undefined && foreign.repeat) attributes.repeat = foreign.repeat;
    if (!time && foreign.time) time = foreign.time;
  }

  // A card that only carries a deadline still has to appear somewhere, and the
  // deadline is the only day it can honestly appear on.
  if (attributes.date === undefined && attributes.due !== undefined) {
    attributes.date = attributes.due;
  }

  return { attributes, time, tags, linkedNote };
}

function buildTask(
  filePath: string,
  checkbox: CheckboxLine,
  metadata: Metadata,
  listName: string | undefined,
  progress: TaskProgress,
  parentId?: string
): KanbanTask {
  const task: KanbanTask = {
    id: `${filePath}:${checkbox.index}`,
    description: stripInteropMarkers(cleanDescription(checkbox.text)),
    title: stripInteropMarkers(splitMarkers(checkbox.text).title),
    rawText: checkbox.text,
    tags: metadata.tags,
    completed: checkbox.completed,
    source: filePath,
    line: checkbox.index,
    isSubtask: parentId !== undefined,
    progress,
  };

  if (metadata.attributes.date) task.date = metadata.attributes.date;
  if (metadata.attributes.end) task.endDate = metadata.attributes.end;
  if (metadata.attributes.due) task.dueDate = metadata.attributes.due;
  if (metadata.attributes.repeat) task.repeat = metadata.attributes.repeat;
  if (metadata.time) task.time = metadata.time;
  if (metadata.linkedNote) task.linkedNote = metadata.linkedNote;
  if (listName) task.listName = listName;
  if (parentId) task.parentId = parentId;

  // A span that ends before it starts is a typo, not a span.
  if (task.endDate && task.date && task.endDate < task.date) delete task.endDate;

  return task;
}

/**
 * Parses one board file.
 *
 * Cards without a date are returned too — the backlog needs them. Callers that
 * place tasks on a calendar day must filter on `date` themselves.
 */
export function parseBoard(
  content: string,
  filePath: string,
  options: ParseOptions = {}
): KanbanTask[] {
  const tasks: KanbanTask[] = [];
  const lines = contentLines(content.split('\n'));
  const readForeign = options.readForeignSyntax !== false;
  let listName: string | undefined;

  for (let cursor = 0; cursor < lines.length; cursor++) {
    const { index, line } = lines[cursor];

    const heading = line.match(LANE_HEADING);
    if (heading) {
      listName = heading[1];
      continue;
    }
    if (ARCHIVE_SEPARATOR.test(line)) {
      listName = undefined;
      continue;
    }

    const checkbox = parseCheckbox(line);
    if (!checkbox || indentWidth(checkbox.indent) > 0) continue;

    // Collect the card block: everything up to the next top-level checkbox,
    // the next lane heading, or the end of the file.
    const card: CheckboxLine = {
      index,
      indent: 0,
      completed: checkbox.completed,
      text: checkbox.text,
    };
    const cardTexts = [checkbox.text];
    const subtasks: CheckboxLine[] = [];

    let lookahead = cursor + 1;
    for (; lookahead < lines.length; lookahead++) {
      const next = lines[lookahead];
      if (LANE_HEADING.test(next.line) || ARCHIVE_SEPARATOR.test(next.line)) break;

      const nextCheckbox = parseCheckbox(next.line);
      if (nextCheckbox) {
        if (indentWidth(nextCheckbox.indent) === 0) break;
        subtasks.push({
          index: next.index,
          indent: indentWidth(nextCheckbox.indent),
          completed: nextCheckbox.completed,
          text: nextCheckbox.text,
        });
        continue;
      }
      if (next.line.trim()) cardTexts.push(next.line);
    }
    cursor = lookahead - 1;

    const cardMetadata = collectMetadata(cardTexts, readForeign);
    const cardId = `${filePath}:${index}`;
    const progress: TaskProgress = {
      done: subtasks.filter((subtask) => subtask.completed).length,
      total: subtasks.length,
    };

    tasks.push(buildTask(filePath, card, cardMetadata, listName, progress));

    if (!options.includeSubtasks) continue;

    for (const subtask of subtasks) {
      const own = collectMetadata([subtask.text], readForeign);
      // A subtask without its own scheduling inherits the card's.
      const metadata: Metadata = {
        attributes: { ...cardMetadata.attributes, ...own.attributes },
        time: own.time ?? cardMetadata.time,
        tags: [...own.tags, ...cardMetadata.tags.filter((tag) => !own.tags.includes(tag))],
        linkedNote: own.linkedNote,
      };
      tasks.push(
        buildTask(
          filePath,
          subtask,
          metadata,
          listName,
          { done: 0, total: 0 },
          cardId
        )
      );
    }
  }

  return tasks;
}

/** Lane headings of a board, in document order, de-duplicated. */
export function extractListNames(content: string): string[] {
  const names: string[] = [];
  for (const { line } of contentLines(content.split('\n'))) {
    const heading = line.match(LANE_HEADING);
    if (heading && !names.includes(heading[1])) names.push(heading[1]);
  }
  return names;
}

export interface TaskFilter {
  includedLists?: string[];
  excludedLists?: string[];
  showCompleted?: boolean;
}

/**
 * Applies the user's list and completion filters.
 *
 * A task without a lane name is kept: it comes from a plain note rather than a
 * board, and excluding it would silently drop content the user can see.
 */
export function filterTasks(tasks: KanbanTask[], filter: TaskFilter): KanbanTask[] {
  const { includedLists, excludedLists, showCompleted = true } = filter;

  return tasks.filter((task) => {
    if (!showCompleted && task.completed) return false;
    if (!task.listName) return true;
    if (excludedLists?.length && excludedLists.includes(task.listName)) return false;
    if (includedLists?.length) return includedLists.includes(task.listName);
    return true;
  });
}
