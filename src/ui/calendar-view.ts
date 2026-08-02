import { debounce, ItemView, Notice, TFile, WorkspaceLeaf } from 'obsidian';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { addDays } from '../calendar/date-utils';
import type { OverlayEvent } from '../calendar/event-index';
import { tasksToIcs } from '../ics/ics-export';
import { IcsService } from '../ics/ics-source';
import { debug, reportError } from '../log';
import { filterTasks } from '../parser/kanban-parser';
import {
  TaskRepository,
  type NewTaskOptions,
  type TaskUpdate,
  type WriteFailure,
  type WriteResult,
} from '../parser/task-repository';
import { formatIsoDate } from '../syntax';
import type { KanbanTask } from '../types';
import { CalendarComponent } from './calendar-component';
import { openDailyNote } from './daily-notes';
import type KanbanCalendarPlugin from '../main';

export const VIEW_TYPE_KANBAN_CALENDAR = 'kanban-calendar-view';

/** Vault events arrive per keystroke-ish; coalesce them into one reload. */
const RELOAD_DELAY_MS = 400;

/**
 * How far around today subscribed calendars are expanded. Wide enough to plan
 * a school year backwards, narrow enough that a weekly rule stays cheap.
 */
const OVERLAY_DAYS_BACK = 60;
const OVERLAY_DAYS_AHEAD = 400;

const WRITE_FAILURE_MESSAGE: Record<WriteFailure, string> = {
  'not-found': 'Aufgabe wurde in der Datei nicht gefunden — wurde sie inzwischen geändert?',
  ambiguous: 'Mehrere identische Aufgaben gefunden. Bitte im Kanban-Board bearbeiten.',
  'no-change': 'Nichts zu ändern.',
  'no-lane': 'Keine passende Kanban-Spalte gefunden.',
};

export class KanbanCalendarView extends ItemView {
  private root: Root | null = null;
  private readonly repository: TaskRepository;
  private readonly plugin: KanbanCalendarPlugin;
  private readonly ics = new IcsService();
  private tasks: KanbanTask[] = [];
  private lanes: string[] = [];
  private events: OverlayEvent[] = [];

  constructor(leaf: WorkspaceLeaf, plugin: KanbanCalendarPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.repository = new TaskRepository(this.app.vault, () => ({
      includeSubtasks: this.plugin.settings.showSubtasks,
    }));
  }

  getViewType(): string {
    return VIEW_TYPE_KANBAN_CALENDAR;
  }

  getDisplayText(): string {
    return 'Kanban-Kalender';
  }

  getIcon(): string {
    return 'calendar-days';
  }

  async onOpen(): Promise<void> {
    const container = this.containerEl.children[1];
    container.empty();
    container.addClass('kanban-calendar-view');

    this.root = createRoot(container);
    await this.loadTasks();
    this.render();

    this.registerVaultEvents();

    // Calendars load after the first paint: the tasks are local and instant,
    // the network is neither.
    void this.loadOverlay().then(() => this.render());
  }

  async onClose(): Promise<void> {
    this.root?.unmount();
    this.root = null;
  }

  /**
   * Reacts to vault changes without re-reading the whole vault.
   *
   * Before, every `modify` event — Obsidian fires those while you type in any
   * note — triggered a full scan with `vault.read` over every markdown file.
   */
  private registerVaultEvents(): void {
    const reload = debounce(
      () => {
        void this.refresh();
      },
      RELOAD_DELAY_MS,
      true
    );

    const onChange = (file: TFile): void => {
      const boardPath = this.plugin.settings.defaultKanbanBoard || undefined;
      if (!this.repository.isRelevant(file, boardPath)) return;
      this.repository.forget(file.path);
      reload();
    };

    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (file instanceof TFile) onChange(file);
      })
    );
    this.registerEvent(
      this.app.vault.on('create', (file) => {
        if (file instanceof TFile) onChange(file);
      })
    );
    this.registerEvent(
      this.app.vault.on('delete', (file) => {
        if (file instanceof TFile) onChange(file);
      })
    );
    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        this.repository.forget(oldPath);
        if (file instanceof TFile) onChange(file);
      })
    );
  }

  private async loadTasks(): Promise<void> {
    const settings = this.plugin.settings;
    try {
      const boardPath = settings.defaultKanbanBoard || undefined;
      const all = await this.repository.loadAll(boardPath);
      this.lanes = boardPath ? await this.repository.listLanes(boardPath) : [];
      // Completion is filtered in the UI so the toolbar toggle is instant;
      // the lane filter is structural and stays here.
      this.tasks = filterTasks(all, {
        includedLists: settings.includedLists,
        excludedLists: settings.excludedLists,
      });
      debug('loaded', this.tasks.length, 'tasks');
    } catch (error) {
      reportError('Could not read Kanban tasks', error);
      new Notice('Kanban-Kalender: Aufgaben konnten nicht gelesen werden.');
      this.tasks = [];
    }
  }

  /** Fetches the subscribed calendars, honouring the cache TTL. */
  private async loadOverlay(): Promise<void> {
    const settings = this.plugin.settings;
    if (settings.icsSources.length === 0) {
      this.events = [];
      return;
    }

    const today = new Date();
    const { events, failed } = await this.ics.load(
      settings.icsSources,
      formatIsoDate(addDays(today, -OVERLAY_DAYS_BACK)),
      formatIsoDate(addDays(today, OVERLAY_DAYS_AHEAD)),
      settings.icsRefreshMinutes
    );

    this.events = events;
    if (failed.length > 0) {
      new Notice(`Kalender nicht erreichbar: ${failed.join(', ')}`);
    }
    debug('overlay events', events.length);
  }

  /** Re-reads everything the cache does not already hold and re-renders. */
  async refresh(): Promise<void> {
    await this.loadTasks();
    this.render();
  }

  /** Forces a network refresh of the subscribed calendars. */
  async refreshOverlay(): Promise<void> {
    this.ics.invalidate();
    await this.loadOverlay();
    this.render();
  }

  /** Called by the settings tab when a setting invalidates the parsed data. */
  async reloadFromSettings(): Promise<void> {
    this.repository.invalidate();
    await this.loadTasks();
    await this.loadOverlay();
    this.render();
  }

  private notifyFailure(result: WriteResult): void {
    if (result.ok || result.reason === 'no-change') return;
    new Notice(WRITE_FAILURE_MESSAGE[result.reason]);
  }

  private render(): void {
    if (!this.root) return;
    const settings = this.plugin.settings;

    this.root.render(
      React.createElement(CalendarComponent, {
        tasks: this.tasks,
        events: this.events,
        taskColors: settings.taskColors,
        initialView: settings.calendarView,
        lanes: this.lanes,
        backlogOpen: settings.showBacklog,
        holidayRegion: settings.holidayRegion,
        showCompleted: settings.showCompletedTasks,
        workloadBudgetMinutes: settings.workloadBudgetMinutes,
        defaultTaskMinutes: settings.defaultTaskMinutes,
        onBacklogToggle: (open: boolean) => {
          this.plugin.settings.showBacklog = open;
          void this.plugin.saveSettings();
        },
        onOpenFile: (task: KanbanTask) => {
          void this.openTaskSource(task);
        },
        onOpenLinkedNote: (noteName: string) => {
          void this.openLinkedNote(noteName);
        },
        onOpenDailyNote: (iso: string) => {
          void openDailyNote(this.app, iso);
        },
        onTaskUpdate: async (task: KanbanTask, update: TaskUpdate) => {
          const result = await this.repository.update(task, update);
          this.notifyFailure(result);
          if (result.ok) await this.refresh();
        },
        onTaskCreate: async (options: NewTaskOptions) => {
          const target = this.plugin.settings.defaultKanbanBoard;
          if (!target) {
            new Notice(
              'Bitte zuerst in den Einstellungen ein Standard-Kanban-Board festlegen, ' +
                'damit neue Aufgaben dort angelegt werden können.'
            );
            return;
          }
          const result = await this.repository.create(target, options);
          this.notifyFailure(result);
          if (result.ok) await this.refresh();
        },
      })
    );
  }

  /**
   * Writes the scheduled tasks to an ICS file in the vault, so a phone's
   * calendar app can subscribe to what lives in the board.
   */
  async exportIcs(path: string): Promise<string> {
    const target = path.endsWith('.ics') ? path : `${path}.ics`;
    const content = tasksToIcs(this.tasks, {
      calendarName: 'Obsidian Kanban',
      defaultDurationMinutes: this.plugin.settings.defaultTaskMinutes,
    });

    const existing = this.app.vault.getAbstractFileByPath(target);
    if (existing instanceof TFile) {
      await this.app.vault.modify(existing, content);
    } else {
      await this.app.vault.create(target, content);
    }
    return target;
  }

  private async openTaskSource(task: KanbanTask): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(task.source);
    if (!(file instanceof TFile)) {
      new Notice(`Datei nicht gefunden: ${task.source}`);
      return;
    }
    await this.app.workspace.getLeaf(false).openFile(file);
  }

  /**
   * Opens the note a card links to.
   *
   * Creating a missing note is left to the user: the old code silently created
   * `<name>.md` in the vault root, so a typo in a wikilink produced a stray
   * empty note in the wrong place.
   */
  private async openLinkedNote(noteName: string): Promise<void> {
    const file = this.app.metadataCache.getFirstLinkpathDest(noteName, '');
    if (!file) {
      new Notice(`Notiz "${noteName}" existiert noch nicht.`);
      return;
    }
    await this.app.workspace.getLeaf(false).openFile(file);
  }
}
