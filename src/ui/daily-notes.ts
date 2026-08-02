/**
 * Opens the daily note for a calendar day.
 *
 * Obsidian does not expose the daily-notes settings through its public API, so
 * the folder and format are read defensively from the core plugin's own
 * configuration. Everything is guarded: if the shape ever changes, the user
 * gets a message instead of an exception.
 */
import { App, Notice, TFile, normalizePath } from 'obsidian';

import { t } from '../i18n';
import { reportError } from '../log';
import { parseIsoDate } from '../syntax';

interface DailyNotesConfig {
  folder: string;
  format: string;
  template: string;
}

const DEFAULT_FORMAT = 'YYYY-MM-DD';

/** Reads the core daily-notes settings, falling back to Obsidian's defaults. */
function readConfig(app: App): DailyNotesConfig {
  const internal = (
    app as unknown as {
      internalPlugins?: { getPluginById?(id: string): { instance?: { options?: Partial<DailyNotesConfig> } } | null };
    }
  ).internalPlugins;

  const options = internal?.getPluginById?.('daily-notes')?.instance?.options ?? {};
  return {
    folder: (options.folder ?? '').trim(),
    format: (options.format ?? '').trim() || DEFAULT_FORMAT,
    template: (options.template ?? '').trim(),
  };
}

/**
 * Formats `iso` with a moment-style pattern.
 *
 * Obsidian ships moment on the window object; without it the ISO date is a
 * perfectly good filename, so there is no reason to fail.
 */
function formatWithMoment(iso: string, format: string): string {
  const moment = (window as unknown as { moment?: (input: string) => { format(f: string): string } })
    .moment;
  if (!moment) return iso;
  try {
    return moment(iso).format(format);
  } catch (error) {
    reportError('Could not apply the daily note format', error);
    return iso;
  }
}

/** Vault path of the daily note for `iso`, without checking whether it exists. */
export function dailyNotePath(app: App, iso: string): string {
  const config = readConfig(app);
  const name = formatWithMoment(iso, config.format);
  return normalizePath(config.folder ? `${config.folder}/${name}.md` : `${name}.md`);
}

/**
 * Opens the daily note for `iso`, creating it when it does not exist yet.
 *
 * Creating is the expected behaviour here — unlike for a mistyped wikilink,
 * the path is derived from the user's own configuration, so there is nothing to
 * guess and nothing to litter.
 */
export async function openDailyNote(app: App, iso: string): Promise<void> {
  if (!parseIsoDate(iso)) return;

  const path = dailyNotePath(app, iso);
  let file = app.vault.getAbstractFileByPath(path);

  if (!(file instanceof TFile)) {
    try {
      const folder = path.slice(0, path.lastIndexOf('/'));
      if (folder && !app.vault.getAbstractFileByPath(folder)) {
        await app.vault.createFolder(folder);
      }
      file = await app.vault.create(path, '');
    } catch (error) {
      reportError('Could not create the daily note', error);
      new Notice(t('notice.dailyNoteFailed', { path }));
      return;
    }
  }

  if (file instanceof TFile) {
    await app.workspace.getLeaf(false).openFile(file);
  }
}
