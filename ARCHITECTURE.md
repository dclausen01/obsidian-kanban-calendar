# Architecture

Why the code is arranged the way it is, for whoever touches it next — including
the author in six months.

## The load-bearing decision: a pure core

```
src/
  syntax.ts            the card syntax, defined once
  types.ts             the data model
  parser/
    kanban-parser.ts   markdown  → KanbanTask[]        pure
    task-writer.ts     KanbanTask + change → markdown   pure
    interop.ts         Tasks-plugin and Dataview syntax pure
    task-repository.ts the only file that touches the vault
  calendar/            date arithmetic, indexes, layout, holidays, workload — pure
  ics/
    ics-parser.ts      iCalendar → events              pure
    ics-export.ts      tasks → iCalendar               pure
    ics-source.ts      fetching and caching            impure
  ui/                  React components and the Obsidian view
  i18n/                translations: en (fallback), de, fr, es
tests/                 one file per module
```

Everything above marked *pure* takes strings and objects and returns strings and
objects. No `import { … } from 'obsidian'`, no `window`, no clock beyond what is
passed in. That is what lets 335 tests run in half a second without a vault, an
Obsidian install or a DOM.

The two impure files, `task-repository.ts` and `ics-source.ts`, are thin: they
read a file, hand the text to a pure function, and write the result back.

## Why `syntax.ts` exists

The original code defined the card syntax in seven regular expressions spread
across the parser. The reader looked for `@@14:30`; the writer produced
`@@{14:30}`. A task created in the calendar could not be read back by the
calendar, and nobody noticed because nothing tested the round trip.

Now every pattern lives in one module, together with the functions that *write*
the same syntax, and a test asserts that reading what was written gives the
original back. Adding a marker means touching one file.

## Why cards are addressed by `file:line`

Edits used to locate a card by searching the file for its *display* text —
which the parser had already stripped of tags, emphasis and markers. A card
written as `- [ ] *Important* Meeting` could therefore never be found: dragging
it did nothing and logged to the console.

A task now carries `source`, `line` and `rawText`. The writer goes to the line,
verifies the raw text still matches, and re-scans a bounded window if the file
shifted. If two candidates sit equally close, it refuses — editing the wrong
card is worse than doing nothing.

## Why the parser reads blocks, not lines

The old parser looked at most three lines past a checkbox for a date. A card
with three subtasks put its metadata on the fourth line, so the card vanished
from the calendar while its subtasks appeared individually.

Parsing now takes the whole card block: from a top-level checkbox to the next
top-level checkbox or the next lane heading. Metadata is collected from every
continuation line in it.

## Why components live at module level

React compares component *types* between renders. When `TaskModal` and friends
were defined inside the calendar component's body, every render produced a new
type and React threw the whole subtree away — which is why the create dialog
lost the title you had typed as soon as you touched the date field.

Every component now lives in its own module under `ui/components/`. State that
must survive a parent render lives in the parent.

## Why dates are strings

`new Date('2025-06-01')` parses as UTC midnight and reports **May** in any
western time zone. The year view used to file the first of each month under the
previous one for anyone outside Europe.

Days are `YYYY-MM-DD` strings everywhere. `Date` objects are used only for
arithmetic, always constructed from local components, and converted back with
`formatIsoDate`. The CI runs the suite in a western and an eastern zone for
exactly this reason.

## Why the overlay is read-only

Subscribed calendars exist to answer "when am I already busy". Writing back
would mean sync, conflict resolution and credentials — a different product. The
overlay renders behind the tasks, is not interactive, and nothing about it ever
leaves the vault.

`requestUrl` from the Obsidian API is used instead of `fetch`: the renderer
enforces CORS, and virtually no calendar server sends the headers that would
satisfy it.

## Why repetitions are virtual

`@wdh{woche}` expands into copies that exist only in memory, marked with
`virtualOf`. Materialising them into the board would turn one Kanban column into
fifty-two cards, and there would be no line in any file to write an edit back
to — so virtual copies are not draggable and cannot be ticked off.

## Performance notes

- Vault events are debounced and filtered: a change to an unrelated note does
  not trigger a reload. Previously every keystroke-triggered autosave anywhere
  in the vault caused `vault.read` over every markdown file.
- `cachedRead` rather than `read`, per Obsidian's plugin guidelines.
- The repository caches parsed tasks per file and re-reads only what changed.
- Tasks are grouped into a `Map` by day once per render instead of being
  filtered per calendar cell.
- The production bundle defines `NODE_ENV`, so React ships its production build:
  172 KB instead of 1.1 MB.

## Testing

`scripts/build-tests.mjs` compiles `tests/*.test.ts` with the esbuild that the
plugin already depends on, then runs the result through `node --test`. No test
framework, no extra dependency, and it works on any Node version Obsidian
development targets — the compiled files are passed by name rather than as a
glob, because glob patterns in `node --test` only work from Node 21.

Every bug listed in `REVIEW.md` has a test named after the behaviour it broke.

Translations are covered structurally rather than by eye: a test asserts that
each locale defines every key English defines, defines nothing English does not,
leaves nothing blank, and preserves every `{placeholder}`. Adding a string
without translating it therefore fails the build, which is the only way a
four-language UI stays honest over time.
