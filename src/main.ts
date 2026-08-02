import { App, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';

import { GERMAN_STATES, type GermanState } from './calendar/holidays';
import { initLocale, t } from './i18n';
import { reportError } from './log';
import { TaskRepository } from './parser/task-repository';
import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  type CalendarViewMode,
  type KanbanCalendarSettings,
  type TaskColorConfig,
} from './types';
import { KanbanCalendarView, VIEW_TYPE_KANBAN_CALENDAR } from './ui/calendar-view';

export default class KanbanCalendarPlugin extends Plugin {
  settings: KanbanCalendarSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    initLocale();
    await this.loadSettings();

    this.registerView(VIEW_TYPE_KANBAN_CALENDAR, (leaf) => new KanbanCalendarView(leaf, this));

    this.addRibbonIcon('calendar-days', t('ribbon.open'), () => {
      void this.activateView();
    });

    this.addCommand({
      id: 'open-kanban-calendar',
      name: t('command.open'),
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: 'refresh-kanban-calendar',
      name: t('command.refresh'),
      callback: () => {
        void this.refreshOverlays();
      },
    });

    this.addCommand({
      id: 'export-kanban-calendar-ics',
      name: t('command.export'),
      callback: () => {
        void this.exportIcs();
      },
    });

    this.addSettingTab(new KanbanCalendarSettingTab(this.app, this));
  }

  /**
   * Merges stored settings over the defaults and drops keys that no longer
   * exist, so a `data.json` written by an older version keeps working instead
   * of resurrecting settings that do nothing.
   */
  async loadSettings(): Promise<void> {
    const stored = ((await this.loadData()) ?? {}) as Partial<KanbanCalendarSettings>;
    const merged = { ...DEFAULT_SETTINGS, ...stored, settingsVersion: SETTINGS_VERSION };

    const known = Object.keys(DEFAULT_SETTINGS) as Array<keyof KanbanCalendarSettings>;
    this.settings = Object.fromEntries(
      known.map((key) => [key, merged[key]])
    ) as unknown as KanbanCalendarSettings;
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** Re-reads every open calendar view after a setting changed the data. */
  async refreshViews(): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_KANBAN_CALENDAR)) {
      const view = leaf.view;
      if (view instanceof KanbanCalendarView) await view.reloadFromSettings();
    }
  }

  /** Writes the calendar's tasks to the configured ICS file. */
  async exportIcs(): Promise<void> {
    const [leaf] = this.app.workspace.getLeavesOfType(VIEW_TYPE_KANBAN_CALENDAR);
    const view = leaf?.view;
    if (!(view instanceof KanbanCalendarView)) {
      new Notice(t('notice.openCalendarFirst'));
      return;
    }

    try {
      const path = await view.exportIcs(this.settings.icsExportPath);
      new Notice(t('notice.exported', { path }));
    } catch (error) {
      reportError('Could not export the calendar', error);
      new Notice(t('notice.exportFailed'));
    }
  }

  /** Forces a network refresh of the subscribed calendars in every view. */
  async refreshOverlays(): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_KANBAN_CALENDAR)) {
      const view = leaf.view;
      if (view instanceof KanbanCalendarView) await view.refreshOverlay();
    }
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;

    const existing = workspace.getLeavesOfType(VIEW_TYPE_KANBAN_CALENDAR)[0];
    if (existing) {
      workspace.revealLeaf(existing);
      return;
    }

    const leaf =
      this.settings.openLocation === 'tab' ? workspace.getLeaf('tab') : workspace.getRightLeaf(false);

    if (!leaf) {
      new Notice(t('notice.noSpace'));
      return;
    }

    await leaf.setViewState({ type: VIEW_TYPE_KANBAN_CALENDAR, active: true });
    workspace.revealLeaf(leaf);
  }
}

class KanbanCalendarSettingTab extends PluginSettingTab {
  private readonly plugin: KanbanCalendarPlugin;
  private availableLanes: string[] | null = null;

  constructor(app: App, plugin: KanbanCalendarPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** Persists a setting and refreshes open views in one step. */
  private async commit(reload = true): Promise<void> {
    await this.plugin.saveSettings();
    if (reload) await this.plugin.refreshViews();
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName(t('settings.board'))
      .setDesc(t('settings.boardDesc'))
      .addText((text) =>
        text
          .setPlaceholder('Boards/Schule.md')
          .setValue(this.plugin.settings.defaultKanbanBoard)
          .onChange(async (value) => {
            this.plugin.settings.defaultKanbanBoard = value.trim();
            this.availableLanes = null;
            await this.commit();
          })
      );

    new Setting(containerEl)
      .setName(t('settings.defaultView'))
      .setDesc(t('settings.defaultViewDesc'))
      .addDropdown((dropdown) =>
        dropdown
          .addOption('agenda', t('settings.agendaHint'))
          .addOption('week', t('view.week'))
          .addOption('month', t('view.month'))
          .addOption('year', t('view.year'))
          .setValue(this.plugin.settings.calendarView)
          .onChange(async (value) => {
            this.plugin.settings.calendarView = value as CalendarViewMode;
            await this.commit(false);
          })
      );

    new Setting(containerEl)
      .setName(t('settings.openLocation'))
      .setDesc(t('settings.openLocationDesc'))
      .addDropdown((dropdown) =>
        dropdown
          .addOption('sidebar', t('settings.sidebar'))
          .addOption('tab', t('settings.tab'))
          .setValue(this.plugin.settings.openLocation)
          .onChange(async (value) => {
            this.plugin.settings.openLocation = value as 'sidebar' | 'tab';
            await this.commit(false);
          })
      );

    new Setting(containerEl)
      .setName(t('settings.showCompleted'))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showCompletedTasks).onChange(async (value) => {
          this.plugin.settings.showCompletedTasks = value;
          await this.commit();
        })
      );

    new Setting(containerEl)
      .setName(t('settings.showSubtasks'))
      .setDesc(t('settings.showSubtasksDesc'))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showSubtasks).onChange(async (value) => {
          this.plugin.settings.showSubtasks = value;
          await this.commit();
        })
      );

    new Setting(containerEl)
      .setName(t('settings.holidayRegion'))
      .setDesc(t('settings.holidayRegionDesc'))
      .addDropdown((dropdown) => {
        dropdown.addOption('', t('settings.holidayNationwide'));
        for (const [code, name] of GERMAN_STATES) dropdown.addOption(code, name);
        dropdown.setValue(this.plugin.settings.holidayRegion).onChange(async (value) => {
          this.plugin.settings.holidayRegion = value as GermanState | '';
          await this.commit();
        });
      });

    new Setting(containerEl)
      .setName(t('settings.workloadBudget'))
      .setDesc(t('settings.workloadBudgetDesc'))
      .addText((text) =>
        text
          .setPlaceholder('0')
          .setValue(String(this.plugin.settings.workloadBudgetMinutes / 60 || 0))
          .onChange(async (value) => {
            const hours = Number(value.replace(',', '.'));
            if (!Number.isFinite(hours) || hours < 0) return;
            this.plugin.settings.workloadBudgetMinutes = Math.round(hours * 60);
            await this.commit(false);
          })
      );

    new Setting(containerEl)
      .setName(t('settings.defaultDuration'))
      .setDesc(t('settings.defaultDurationDesc'))
      .addText((text) =>
        text
          .setPlaceholder('30')
          .setValue(String(this.plugin.settings.defaultTaskMinutes))
          .onChange(async (value) => {
            const minutes = Number(value);
            if (!Number.isFinite(minutes) || minutes < 0) return;
            this.plugin.settings.defaultTaskMinutes = Math.round(minutes);
            await this.commit(false);
          })
      );

    new Setting(containerEl)
      .setName(t('settings.exportPath'))
      .setDesc(t('settings.exportPathDesc'))
      .addText((text) =>
        text
          .setPlaceholder('Kalender/kanban.ics')
          .setValue(this.plugin.settings.icsExportPath)
          .onChange(async (value) => {
            this.plugin.settings.icsExportPath = value.trim() || 'kanban-kalender.ics';
            await this.commit(false);
          })
      );

    this.displayLaneFilter(containerEl);
    this.displayTaskColors(containerEl);
    this.displayIcsSources(containerEl);
  }

  private displayIcsSources(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t('settings.calendars')).setHeading();
    containerEl.createEl('p', {
      text: t('settings.calendarsDesc'),
      cls: 'setting-item-description',
    });

    this.plugin.settings.icsSources.forEach((source, index) => {
      new Setting(containerEl)
        .setName(t('settings.calendarName', { index: index + 1 }))
        .addText((text) =>
          text
            .setPlaceholder(t('settings.calendarNamePlaceholder'))
            .setValue(source.name)
            .onChange(async (value) => {
              this.plugin.settings.icsSources[index].name = value;
              await this.commit(false);
            })
        )
        .addText((text) =>
          text
            .setPlaceholder(t('settings.calendarUrlPlaceholder'))
            .setValue(source.url)
            .onChange(async (value) => {
              this.plugin.settings.icsSources[index].url = value.trim();
              await this.commit();
            })
        )
        .addColorPicker((picker) =>
          picker.setValue(source.color).onChange(async (value) => {
            this.plugin.settings.icsSources[index].color = value;
            await this.commit(false);
          })
        )
        .addToggle((toggle) =>
          toggle
            .setTooltip(t('settings.calendarEnabled'))
            .setValue(source.enabled)
            .onChange(async (value) => {
              this.plugin.settings.icsSources[index].enabled = value;
              await this.commit();
            })
        )
        .addExtraButton((button) =>
          button
            .setIcon('trash-2')
            .setTooltip(t('settings.removeCalendar'))
            .onClick(async () => {
              this.plugin.settings.icsSources.splice(index, 1);
              await this.commit();
              this.display();
            })
        );
    });

    new Setting(containerEl)
      .addButton((button) =>
        button
          .setButtonText(t('settings.addCalendar'))
          .setCta()
          .onClick(async () => {
            this.plugin.settings.icsSources.push({
              name: '',
              url: '',
              color: '#7e57c2',
              enabled: true,
            });
            await this.commit(false);
            this.display();
          })
      )
      .addButton((button) =>
        button.setButtonText(t('settings.reloadNow')).onClick(async () => {
          await this.plugin.refreshOverlays();
          new Notice(t('notice.calendarsReloading'));
        })
      );

    new Setting(containerEl)
      .setName(t('settings.refreshInterval'))
      .setDesc(t('settings.refreshIntervalDesc'))
      .addText((text) =>
        text
          .setPlaceholder('60')
          .setValue(String(this.plugin.settings.icsRefreshMinutes))
          .onChange(async (value) => {
            const minutes = Number(value);
            if (Number.isFinite(minutes) && minutes >= 1) {
              this.plugin.settings.icsRefreshMinutes = Math.round(minutes);
              await this.commit(false);
            }
          })
      );
  }

  private displayLaneFilter(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t('settings.laneFilter')).setHeading();

    const { includedLists, excludedLists } = this.plugin.settings;
    const active = includedLists.length > 0 || excludedLists.length > 0;

    new Setting(containerEl)
      .setName(t('settings.availableLanes'))
      .setDesc(
        active
          ? t('settings.lanesActive', {
              included: includedLists.length,
              excluded: excludedLists.length,
            })
          : t('settings.lanesInactive')
      )
      .addButton((button) =>
        button.setButtonText(t('settings.loadLanes')).onClick(async () => {
          await this.loadLanes();
          this.display();
        })
      )
      .addButton((button) =>
        button
          .setButtonText(t('settings.resetFilter'))
          .setDisabled(!active)
          .onClick(async () => {
            this.plugin.settings.includedLists = [];
            this.plugin.settings.excludedLists = [];
            await this.commit();
            this.display();
          })
      );

    if (!this.availableLanes) return;

    if (this.availableLanes.length === 0) {
      containerEl.createEl('p', {
        text: t('settings.noLanes'),
        cls: 'setting-item-description',
      });
      return;
    }

    for (const lane of this.availableLanes) {
      const isExcluded = excludedLists.includes(lane);
      new Setting(containerEl).setName(lane).addToggle((toggle) =>
        toggle.setValue(!isExcluded).onChange(async (value) => {
          const settings = this.plugin.settings;
          settings.includedLists = settings.includedLists.filter((name) => name !== lane);
          settings.excludedLists = settings.excludedLists.filter((name) => name !== lane);
          if (value) {
            settings.includedLists.push(lane);
          } else {
            settings.excludedLists.push(lane);
          }
          await this.commit();
        })
      );
    }
  }

  private async loadLanes(): Promise<void> {
    try {
      const repository = new TaskRepository(this.app.vault);
      this.availableLanes = await repository.listLanes(
        this.plugin.settings.defaultKanbanBoard || undefined
      );
    } catch (error) {
      reportError('Could not read lane names', error);
      new Notice(t('notice.lanesFailed'));
      this.availableLanes = [];
    }
  }

  private displayTaskColors(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t('settings.colors')).setHeading();
    containerEl.createEl('p', {
      text: t('settings.colorsDesc'),
      cls: 'setting-item-description',
    });

    this.plugin.settings.taskColors.forEach((colorConfig, index) => {
      this.createColorSetting(containerEl, colorConfig, index);
    });

    new Setting(containerEl).addButton((button) =>
      button
        .setButtonText(t('settings.addColorRule'))
        .setCta()
        .onClick(async () => {
          this.plugin.settings.taskColors.push({ status: 'in-progress', color: '#2196f3' });
          await this.commit(false);
          this.display();
        })
    );
  }

  private createColorSetting(
    containerEl: HTMLElement,
    colorConfig: TaskColorConfig,
    index: number
  ): void {
    new Setting(containerEl)
      .setName(t('settings.colorRule', { index: index + 1 }))
      .addText((text) =>
        text
          .setPlaceholder(t('settings.colorTagPlaceholder'))
          .setValue(colorConfig.tag ?? '')
          .onChange(async (value) => {
            const trimmed = value.trim();
            if (trimmed) {
              this.plugin.settings.taskColors[index].tag = trimmed;
            } else {
              delete this.plugin.settings.taskColors[index].tag;
            }
            await this.commit(false);
          })
      )
      .addDropdown((dropdown) =>
        dropdown
          .addOption('in-progress', t('settings.statusOpen'))
          .addOption('completed', t('settings.statusDone'))
          .setValue(colorConfig.status)
          .onChange(async (value) => {
            this.plugin.settings.taskColors[index].status = value as TaskColorConfig['status'];
            await this.commit(false);
          })
      )
      .addColorPicker((picker) =>
        picker.setValue(colorConfig.color).onChange(async (value) => {
          this.plugin.settings.taskColors[index].color = value;
          await this.commit(false);
        })
      )
      .addExtraButton((button) =>
        button
          .setIcon('trash-2')
          .setTooltip(t('settings.deleteRule'))
          .onClick(async () => {
            this.plugin.settings.taskColors.splice(index, 1);
            await this.commit(false);
            this.display();
          })
      );
  }
}
