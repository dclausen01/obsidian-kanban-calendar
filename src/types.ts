import type { GermanState } from './calendar/holidays';
import type { TimeSpan } from './syntax';

export type { TimeSpan };

/** How many of a card's subtasks are done. */
export interface TaskProgress {
  done: number;
  total: number;
}

/**
 * One card from a Kanban board, as the calendar sees it.
 *
 * `date` is optional: cards without a date are what the backlog sidebar offers
 * for scheduling. Views that place tasks on a day must filter for it.
 */
export interface KanbanTask {
  /** `path/to/board.md:42` — stable, unique, and directly addressable. */
  id: string;
  /** Display text, with syntax markers, tags and markdown decoration removed. */
  description: string;
  /**
   * What the user actually typed: markers stripped, but wikilinks and emphasis
   * intact. This is what the edit dialog shows and what the writer replaces, so
   * renaming a card cannot destroy a `[[link]]`.
   */
  title: string;
  /** The raw text of the checkbox line, before any cleaning. */
  rawText: string;
  /** Scheduled day, `YYYY-MM-DD`. Absent for backlog cards. */
  date?: string;
  /** Last day of a multi-day span, `YYYY-MM-DD`. */
  endDate?: string;
  /** Deadline, independent of the scheduled day. */
  dueDate?: string;
  /** Recurrence rule as written on the card. */
  repeat?: string;
  time?: TimeSpan;
  tags: string[];
  completed: boolean;
  /** Vault-relative path of the board file. */
  source: string;
  /** Zero-based index of the checkbox line within the file. */
  line: number;
  /** Target of the first `[[wikilink]]` in the card. */
  linkedNote?: string;
  /** Heading of the Kanban lane the card sits in. */
  listName?: string;
  /** Set for indented checkbox lines below a card. */
  isSubtask: boolean;
  /** Id of the owning card, for subtasks. */
  parentId?: string;
  /** Subtask tally of a card. `total` is 0 when there are none. */
  progress: TaskProgress;
  /**
   * Set on the generated repetitions of a recurring card, pointing at the id of
   * the card in the file. Virtual tasks are display-only: there is no line to
   * write an edit back to.
   */
  virtualOf?: string;
}

export interface TaskColorConfig {
  tag?: string;
  status: 'completed' | 'in-progress';
  color: string;
}

export type CalendarViewMode = 'agenda' | 'week' | 'month' | 'year';

/** A subscribed read-only calendar shown behind the tasks. */
export interface IcsSourceConfig {
  name: string;
  /** `https://` or `webcal://`. */
  url: string;
  color: string;
  enabled: boolean;
}

export interface KanbanCalendarSettings {
  /** Empty means: scan every markdown file in the vault. */
  defaultKanbanBoard: string;
  calendarView: CalendarViewMode;
  showCompletedTasks: boolean;
  /** Show indented checkbox lines as calendar entries of their own. */
  showSubtasks: boolean;
  /** Whether the backlog panel is open, remembered across sessions. */
  showBacklog: boolean;
  /** Federal state for public holidays; empty means nationwide only. */
  holidayRegion: GermanState | '';
  /** Minutes of task work a day can hold before it counts as overloaded; 0 disables the bar. */
  workloadBudgetMinutes: number;
  /** Minutes charged to a task that carries no time range. */
  defaultTaskMinutes: number;
  /** Read-only calendars drawn behind the tasks. */
  icsSources: IcsSourceConfig[];
  /** How long a fetched calendar stays fresh. */
  icsRefreshMinutes: number;
  /** Vault path the ICS export command writes to. */
  icsExportPath: string;
  taskColors: TaskColorConfig[];
  openLocation: 'sidebar' | 'tab';
  /** Empty means: every list is included. */
  includedLists: string[];
  excludedLists: string[];
  /** Bumped when the stored shape changes, so an old data.json can migrate. */
  settingsVersion: number;
}

export const SETTINGS_VERSION = 2;

export const DEFAULT_SETTINGS: KanbanCalendarSettings = {
  defaultKanbanBoard: '',
  calendarView: 'month',
  showCompletedTasks: true,
  showSubtasks: false,
  showBacklog: false,
  holidayRegion: 'NI',
  workloadBudgetMinutes: 0,
  defaultTaskMinutes: 30,
  icsSources: [],
  icsRefreshMinutes: 60,
  icsExportPath: 'kanban-kalender.ics',
  taskColors: [
    { status: 'completed', color: '#4caf50' },
    { status: 'in-progress', color: '#2196f3' },
  ],
  openLocation: 'sidebar',
  includedLists: [],
  excludedLists: [],
  settingsVersion: SETTINGS_VERSION,
};
