import { App, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';

import { GERMAN_STATES, type GermanState } from './calendar/holidays';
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
    await this.loadSettings();

    this.registerView(VIEW_TYPE_KANBAN_CALENDAR, (leaf) => new KanbanCalendarView(leaf, this));

    this.addRibbonIcon('calendar-days', 'Kanban-Kalender öffnen', () => {
      void this.activateView();
    });

    this.addCommand({
      id: 'open-kanban-calendar',
      name: 'Kanban-Kalender öffnen',
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: 'refresh-kanban-calendar',
      name: 'Abonnierte Kalender neu laden',
      callback: () => {
        void this.refreshOverlays();
      },
    });

    this.addCommand({
      id: 'export-kanban-calendar-ics',
      name: 'Aufgaben als ICS exportieren',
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
      new Notice('Bitte zuerst den Kanban-Kalender öffnen.');
      return;
    }

    try {
      const path = await view.exportIcs(this.settings.icsExportPath);
      new Notice(`Kalender exportiert nach ${path}`);
    } catch (error) {
      reportError('Could not export the calendar', error);
      new Notice('Export fehlgeschlagen. Siehe Konsole für Details.');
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
      new Notice('Kanban-Kalender: Kein Platz zum Öffnen gefunden.');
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
      .setName('Standard Kanban-Board')
      .setDesc(
        'Pfad zur Kanban-Datei. Leer lassen, um alle Notizen zu durchsuchen — ' +
          'ein gesetzter Pfad ist deutlich schneller und wird zum Anlegen neuer Aufgaben benötigt.'
      )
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
      .setName('Standard-Ansicht')
      .setDesc('Ansicht beim Öffnen des Kalenders')
      .addDropdown((dropdown) =>
        dropdown
          .addOption('agenda', 'Agenda (gut für schmale Seitenleiste)')
          .addOption('week', 'Woche')
          .addOption('month', 'Monat')
          .addOption('year', 'Jahr')
          .setValue(this.plugin.settings.calendarView)
          .onChange(async (value) => {
            this.plugin.settings.calendarView = value as CalendarViewMode;
            await this.commit(false);
          })
      );

    new Setting(containerEl)
      .setName('Öffnungsort')
      .setDesc('Wo der Kalender geöffnet wird')
      .addDropdown((dropdown) =>
        dropdown
          .addOption('sidebar', 'Seitenleiste (rechts)')
          .addOption('tab', 'Neuer Tab')
          .setValue(this.plugin.settings.openLocation)
          .onChange(async (value) => {
            this.plugin.settings.openLocation = value as 'sidebar' | 'tab';
            await this.commit(false);
          })
      );

    new Setting(containerEl)
      .setName('Erledigte Aufgaben anzeigen')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showCompletedTasks).onChange(async (value) => {
          this.plugin.settings.showCompletedTasks = value;
          await this.commit();
        })
      );

    new Setting(containerEl)
      .setName('Unteraufgaben als eigene Einträge')
      .setDesc(
        'Aus: Unteraufgaben zählen nur als Fortschritt auf der Karte (empfohlen). ' +
          'An: jede Unteraufgabe erscheint einzeln im Kalender.'
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showSubtasks).onChange(async (value) => {
          this.plugin.settings.showSubtasks = value;
          await this.commit();
        })
      );

    new Setting(containerEl)
      .setName('Bundesland für Feiertage')
      .setDesc(
        'Gesetzliche Feiertage werden offline berechnet und im Kalender hinterlegt. ' +
          'Schulferien lassen sich als Kalender-Abo ergänzen (siehe unten).'
      )
      .addDropdown((dropdown) => {
        dropdown.addOption('', 'Nur bundesweite Feiertage');
        for (const [code, name] of GERMAN_STATES) dropdown.addOption(code, name);
        dropdown.setValue(this.plugin.settings.holidayRegion).onChange(async (value) => {
          this.plugin.settings.holidayRegion = value as GermanState | '';
          await this.commit();
        });
      });

    new Setting(containerEl)
      .setName('Tages-Budget')
      .setDesc(
        'Stunden Aufgabenzeit, die ein Tag fassen soll. Darüber wird der Tag als überplant ' +
          'markiert. 0 blendet die Auslastungsanzeige aus.'
      )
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
      .setName('Dauer ohne Zeitangabe')
      .setDesc('Minuten, mit denen eine Aufgabe ohne Zeitblock in die Auslastung eingeht.')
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
      .setName('Export-Datei')
      .setDesc('Pfad, in den der Befehl "Aufgaben als ICS exportieren" schreibt.')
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
    new Setting(containerEl).setName('Abonnierte Kalender').setHeading();
    containerEl.createEl('p', {
      text:
        'Nur lesend: Termine aus diesen Kalendern erscheinen als Hintergrund im Wochen- und ' +
        'Monatsraster, damit man Aufgaben in die freien Lücken plant. Es wird nichts zurückgeschrieben. ' +
        'Schulferien gibt es als ICS unter openholidaysapi.org.',
      cls: 'setting-item-description',
    });

    this.plugin.settings.icsSources.forEach((source, index) => {
      new Setting(containerEl)
        .setName(`Kalender ${index + 1}`)
        .addText((text) =>
          text
            .setPlaceholder('Name')
            .setValue(source.name)
            .onChange(async (value) => {
              this.plugin.settings.icsSources[index].name = value;
              await this.commit(false);
            })
        )
        .addText((text) =>
          text
            .setPlaceholder('https://… oder webcal://…')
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
            .setTooltip('Aktiv')
            .setValue(source.enabled)
            .onChange(async (value) => {
              this.plugin.settings.icsSources[index].enabled = value;
              await this.commit();
            })
        )
        .addExtraButton((button) =>
          button
            .setIcon('trash-2')
            .setTooltip('Kalender entfernen')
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
          .setButtonText('Kalender hinzufügen')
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
        button.setButtonText('Jetzt neu laden').onClick(async () => {
          await this.plugin.refreshOverlays();
          new Notice('Kalender werden neu geladen.');
        })
      );

    new Setting(containerEl)
      .setName('Aktualisierungsintervall')
      .setDesc('Wie lange ein abgerufener Kalender als aktuell gilt (Minuten).')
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
    new Setting(containerEl).setName('Listen-Filter').setHeading();

    const { includedLists, excludedLists } = this.plugin.settings;
    const active = includedLists.length > 0 || excludedLists.length > 0;

    new Setting(containerEl)
      .setName('Verfügbare Listen')
      .setDesc(
        active
          ? `Aktiv: ${includedLists.length} eingeschlossen, ${excludedLists.length} ausgeschlossen.`
          : 'Ohne Auswahl werden alle Listen angezeigt.'
      )
      .addButton((button) =>
        button.setButtonText('Listen laden').onClick(async () => {
          await this.loadLanes();
          this.display();
        })
      )
      .addButton((button) =>
        button
          .setButtonText('Filter zurücksetzen')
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
        text: 'Keine Listen gefunden. Kanban-Listen sind Überschriften der Form "## Name".',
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
      new Notice('Listen konnten nicht gelesen werden.');
      this.availableLanes = [];
    }
  }

  private displayTaskColors(containerEl: HTMLElement): void {
    new Setting(containerEl).setName('Aufgaben-Farben').setHeading();
    containerEl.createEl('p', {
      text: 'Die erste passende Regel gewinnt. Regeln mit Tag werden vor Regeln ohne Tag geprüft.',
      cls: 'setting-item-description',
    });

    this.plugin.settings.taskColors.forEach((colorConfig, index) => {
      this.createColorSetting(containerEl, colorConfig, index);
    });

    new Setting(containerEl).addButton((button) =>
      button
        .setButtonText('Farbregel hinzufügen')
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
      .setName(`Regel ${index + 1}`)
      .addText((text) =>
        text
          .setPlaceholder('#Tag (optional)')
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
          .addOption('in-progress', 'Offen')
          .addOption('completed', 'Erledigt')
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
          .setTooltip('Regel löschen')
          .onClick(async () => {
            this.plugin.settings.taskColors.splice(index, 1);
            await this.commit(false);
            this.display();
          })
      );
  }
}
