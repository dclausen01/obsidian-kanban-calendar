# Obsidian Kanban Calendar

A calendar for the tasks on your Kanban boards — not a second view of the same
columns, but the dimension a board cannot show: **when**, and **whether it
fits**.

The board stays the source of truth. This plugin reads it, draws it on a
calendar, and writes date and time changes back into the markdown.

## What it does

- **Week view with a real hour grid.** `@@{09:00-11:30}` becomes a block that
  occupies two and a half hours. Overlapping blocks sit side by side, so a
  collision at 14:00 is visible instead of hidden.
- **Backlog with drag-to-schedule.** Cards without a date are listed beside the
  calendar. Drag one onto a day — or onto an hour — and the date is written into
  the card. Drag it back to unschedule it.
- **Subscribed calendars as a read-only backdrop.** Point the plugin at an ICS
  URL (school timetable, Nextcloud, a shared family calendar) and its
  appointments appear behind the tasks, so you plan into the gaps that are
  actually free.
- **Month, agenda and year views.** The agenda is a chronological list of the
  days that have something on them — the only readable layout in a narrow
  sidebar or on a phone.
- **Public holidays**, computed offline for every German federal state.
- **Workload bar.** Set a daily budget and see which days are already over it.
- **Deadlines separate from scheduling.** `@{...}` is the day you work on it,
  `@faellig{...}` is the day it is due.
- **Multi-day spans** for correction phases and project weeks.
- **Repeating cards**, expanded for display only — nothing is written back.
- **Reads the Tasks plugin and Dataview syntax** as well as its own.
- **ICS export** so a phone calendar can subscribe to the board.
- **English, German, French and Spanish**, following Obsidian's own language
  setting.

## Card syntax

The plugin reads ordinary markdown checkboxes. Metadata may sit on the card line
or on an indented line below it — anywhere inside the card's block.

```markdown
## Doing

- [ ] **Finalise exam papers**
	#teaching @{2025-06-20}

- [ ] **Conference**
	#school @{2025-06-18} @@{14:00-16:00}

- [ ] **Correction phase**
	@{2025-06-20} @bis{2025-06-27} @faellig{2025-06-30}

- [ ] **Class council**
	@{2025-06-02} @@{08:00} @wdh{woche}

- [ ] **Meeting with [[Head of school]]**
	#meeting @{2025-06-19} @@{09:00}
```

| Marker | Meaning |
|---|---|
| `@{2025-06-20}` | the day the card is scheduled on |
| `@bis{2025-06-27}` | last day of a multi-day span (`@until{…}`) |
| `@faellig{2025-06-30}` | deadline, independent of the scheduled day (`@due{…}`) |
| `@wdh{woche}` | repeat rule (`@repeat{…}`) |
| `@@{14:30}` | a point in time |
| `@@{09:00-11:30}` | a time range |
| `#tag` | tags, including umlauts and nested tags like `#school/year12` |
| `[[Note]]` | linked note, reachable from the task dialog |

Repeat rules accept what a person would write, in any of the four languages:

| | daily | weekly | monthly | yearly | working days |
|---|---|---|---|---|---|
| English | `daily`, `every 3 days` | `weekly`, `every 2 weeks` | `monthly` | `yearly` | `weekdays` |
| Deutsch | `täglich` | `woche`, `alle 2 wochen` | `monatlich` | `jährlich` | `werktags` |
| Français | `quotidien` | `toutes les 2 semaines` | `mensuel` | `annuel` | `jours ouvrés` |
| Español | `diario`, `cada día` | `cada 2 semanas` | `mensual` | `anual` | `días laborables` |

Weekday lists work too: `mo,mi,fr`, `lun,mer,ven`, `lunes miércoles viernes`.
One caveat — `di` and `do` keep their German meaning (Dienstag, Donnerstag), so
French and Spanish Sunday must be written `dim`/`dimanche` and `dom`/`domingo`.

Cards written for the **Tasks plugin** (`⏳ 2025-06-20`, `📅 2025-06-30`,
`🔁 every week`) and **Dataview** (`[scheduled:: 2025-06-20]`, `[due:: …]`) are
read as well. Where both syntaxes appear on one card, the `@{…}` form wins.

Boards written with the older brace-less time marker (`@@14:30`) keep working;
anything the plugin writes uses the canonical form above.

## Installation

Requires Obsidian 1.4.0 or newer.

### From a release

1. Download `main.js`, `manifest.json` and `styles.css` from the releases page.
2. Put them in `YourVault/.obsidian/plugins/kanban-calendar/`.
3. Enable the plugin under Settings → Community plugins.

### From source

```bash
cd YourVault/.obsidian/plugins/
git clone https://github.com/dclausen01/obsidian-kanban-calendar.git
cd obsidian-kanban-calendar
npm install
npm run build
```

## Settings

| Setting | Effect |
|---|---|
| Default Kanban board | Path to the board. Leaving it empty scans every note, which is slower; a path is **required** for creating tasks from the calendar. |
| Default view | Agenda, week, month or year. |
| Open in | Right sidebar or a new tab. |
| Show completed tasks | Initial state of the filter bar's toggle. |
| Subtasks as separate entries | Off, subtasks count towards the card's progress; on, each appears on its own. |
| German federal state for public holidays | Which regional holidays to shade. |
| Daily budget | Hours a day should hold before the workload bar marks it overloaded. 0 hides the bar. |
| Duration without a time | What an untimed task contributes to the workload. |
| Export file | Where "Export tasks as ICS" writes. |
| List filter | Which Kanban columns feed the calendar. |
| Task colours | Colour rules by tag and status; tag rules win over status-only rules. |
| Subscribed calendars | Read-only ICS URLs, with a colour and a refresh interval each. |

School holidays are not computed — they are set per state, per year. Subscribe
to them as an ICS calendar; [openholidaysapi.org](https://openholidaysapi.org)
publishes them for every German state.

## Languages

The interface follows Obsidian's own language setting: **English**, **Deutsch**,
**Français** and **Español**. Anything else falls back to English, string by
string, so a partial translation can never leave the UI blank.

Dates, weekday and month names come from the runtime locale, so they are correct
in languages the plugin itself does not translate.

The **card syntax stays the same in every language**. `@{…}`, `@bis{…}`,
`@faellig{…}` and `@wdh{…}` — with the English aliases `@until{…}`, `@due{…}`
and `@repeat{…}` — are what gets written into your markdown, so a board stays
readable no matter which language its author uses. Only the repeat *values* are
multilingual, since those are prose.

Adding a language means one file in `src/i18n/` and one line in its registry. A
test asserts that every locale covers every key and keeps every `{placeholder}`,
so an untranslated addition fails the build rather than surfacing months later.

## Commands

- **Open Kanban calendar**
- **Reload subscribed calendars**
- **Export tasks as ICS**

## Development

```bash
npm install
npm run dev        # watch build
npm run build      # type check + production bundle
npm test           # 335 tests, no test framework required
npm run typecheck
npm run lint
```

The parser, the writer and all calendar arithmetic are pure functions with no
Obsidian import, which is what makes them testable without a vault. See
[ARCHITECTURE.md](ARCHITECTURE.md) for how the pieces fit together and why.

Tests run under several time zones in CI, because date bugs that only appear
west of Greenwich are the easiest kind to ship by accident.

## License

MIT — see [LICENSE](LICENSE).
