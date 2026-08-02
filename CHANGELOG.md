# Changelog

All notable changes to this plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [2.1.0] — 2026-08-02

### Added

- French and Spanish translations alongside English and German. The interface
  follows Obsidian's own language setting and falls back to English per string,
  so a partial translation cannot blank the UI.
- Repeat rules are readable in all four languages: `quotidien`,
  `toutes les 2 semaines`, `jours ouvrés`, `diario`, `cada 3 meses`,
  `días laborables`, plus French and Spanish weekday names.
- A test that every locale covers every key, keeps every `{placeholder}` and
  carries no stale keys, so an untranslated addition fails the build.

### Fixed

- Accented repeat rules were never recognised: `\b` is an ASCII word boundary,
  so `\baño\b` could not match. Rules are now folded to ASCII before matching,
  German umlauts keeping their two-letter spelling.

### Notes

- `di` and `do` keep their German meaning (Tuesday, Thursday) rather than being
  read as *dimanche* or *domingo*, because existing boards depend on it. French
  and Spanish Sunday is `dim`/`dimanche` and `dom`/`domingo`.
- The card syntax is unchanged and stays language-independent, so boards remain
  portable between users.

## [2.0.0] — 2026-08-02

A rewrite of the parser, the write path and the calendar UI, plus the features
that make a calendar worth having next to a Kanban board.

### Added

- Week view with a real hour grid: time ranges become blocks, overlapping
  blocks sit side by side, and dropping a card on an hour sets its time.
- Backlog panel listing undated cards, with drag-to-schedule into a day or an
  hour and drag-back to unschedule.
- Read-only overlay from subscribed ICS calendars, with recurrence expansion
  and a configurable refresh interval.
- Agenda view for narrow sidebars and phones.
- Filter bar with search, tag chips and a completed toggle.
- Public holidays for all sixteen German states, computed offline.
- Multi-day spans (`@bis{…}`), deadlines separate from scheduling
  (`@faellig{…}`) and repeat rules (`@wdh{…}`, expanded for display only).
- Workload bar measured against a configurable daily budget.
- Reads the Tasks plugin's emoji fields and Dataview inline fields.
- ICS export command, daily-note links, and a day dialog behind "+N more".
- English translations, with German kept as a locale.

### Fixed

- The documented time syntax `@@{HH:MM}` was never parsed; the reader wanted
  `@@14:30` while the writer produced `@@{14:30}`, so a task created in the
  calendar could not be read back.
- A card with three or more subtasks lost its own date and disappeared from the
  calendar while its subtasks showed up individually.
- Cards indented with two spaces were skipped entirely.
- Tags were truncated at the first umlaut: `#Prüfung` became `#Pr`.
- Month navigation skipped a month when the current day did not exist in the
  neighbouring one — from 31 January, "next" landed in March.
- The create dialog cleared the title and tags whenever the date was changed.
- Dragging a card with emphasis or an inline tag silently did nothing.
- Two cards with the same text on the same day shared an id, so edits could
  land on the wrong one.
- The year view filed the first of each month under the previous month in any
  western time zone.
- "+N more" in a month cell was a dead label; those tasks were unreachable.
- `[[Wikilinks]]` were shown raw in the card text.
- A missing linked note was created silently in the vault root.
- `showCompletedTasks` had no effect; `dateFormat` did nothing at all and has
  been removed.

### Changed

- Cards are addressed by file and line rather than by searching for their text,
  and writes go through `Vault.process` so a concurrent editor change is not
  lost. Ambiguous targets are refused instead of guessed.
- Failures surface as a notice; roughly twenty `console.log` calls per render
  are gone from the production build.
- Vault events are debounced and filtered, files are read with `cachedRead`,
  and only the changed file is re-parsed.
- The production bundle dropped from 1.1 MB to 172 KB.
- Requires Obsidian 1.4.0.

### Added for developers

- 305 tests covering syntax, parsing, writing, layout, recurrence, holidays,
  workload and both ICS directions — run in several time zones in CI.
- `src/` layout with a pure, vault-free core; see ARCHITECTURE.md.
- ESLint configuration, GitHub Actions workflow, LICENSE, versions.json.

## [1.0.0]

Initial version: week, month and year views, task modal, drag and drop,
list filter and task colours.
