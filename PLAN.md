# Umsetzungsplan

**Status: abgeschlossen.** Alle zwölf Stufen sind umgesetzt; 305 Tests laufen in
drei Zeitzonen grün, `npm run build` und `npm run lint` sind sauber. Die
Historie liegt in sieben Commits auf `claude/plugin-project-review-6framw`,
die Zusammenfassung der Änderungen in `CHANGELOG.md`.

Arbeitsgrundlage: `REVIEW.md`. Jede Stufe ist ein eigener Commit, der für sich
lauffähig ist (`npm run build` und `npm test` grün). Bug-Nummern (B*) und
Feature-Nummern (V*) verweisen auf das Review.

## Zielarchitektur

```
src/
  main.ts                  Plugin-Einstieg
  syntax.ts                zentrale Regex/Format-Konstanten (Lesen == Schreiben)
  types.ts                 Datenmodell + Settings
  i18n/                    Übersetzungen, Englisch als Default
  parser/
    kanban-parser.ts       block-basiertes Parsen, rein & testbar
    task-writer.ts         Schreiben über file:line
    interop.ts             Tasks-Plugin- und Dataview-Syntax
  ics/
    ics-parser.ts          VEVENT + einfache RRULE
    ics-source.ts          Abruf + Cache
  calendar/
    holidays.ts            Feiertage/Ferien
    layout.ts              Überlappungs-Layout für Zeitblöcke
  ui/
    calendar-view.ts       Obsidian-ItemView
    components/*.tsx       React-Komponenten (Modulebene!)
  settings/
    settings-tab.ts
tests/
  *.test.ts                node:test, via esbuild kompiliert
scripts/
  build-tests.mjs
```

`main.js` bleibt als Bundle im Repo-Root, weil das Obsidian-Manifest es dort
erwartet.

## Stufen

| # | Inhalt | Behebt / Liefert |
|---|---|---|
| 1 | `src/`-Layout, `syntax.ts`, Test-Runner (esbuild + `node:test`, keine neuen Deps) | Fundament |
| 2 | Parser-Neuschreibung, block-basiert | B1, B2, B3, B4, B8, B10 |
| 3 | `TaskWriter` über `file:line`, `vault.process`, `Notice` statt `console` | B7, B12 |
| 4 | Komponenten auf Modulebene, Navigation, Jahresansicht, „+N mehr" klickbar | B5, B6, B11 |
| 5 | Debounce, `cachedRead`, inkrementeller Reload, Datums-Index | Performance |
| 6 | Wochenansicht mit Stundenraster, Drag auf Zeitslot, Resize | V1 |
| 7 | Backlog-Sidebar, Drag-to-Schedule | V2 |
| 8 | ICS-Overlay (read-only) | V3 |
| 9 | Agenda-Ansicht, Filterleiste, Feiertage/Ferien | V7, V8, V5, B9 |
| 10 | Zeiträume, Deadline≠Scheduled, Auslastung | V4, V6, V9 |
| 11 | Wiederholungen, Daily Notes, Tasks/Dataview-Interop, ICS-Export | V10–V13 |
| 12 | LICENSE, `versions.json`, Metadaten, i18n, ESLint, CI, Doku | Guidelines |

## Regeln für die Umsetzung

1. **Rückwärtskompatibilität der Syntax.** Bestehende Boards mit `@{...}` und
   `@@HH:MM` müssen weiter funktionieren. Neue Formen werden zusätzlich
   akzeptiert; geschrieben wird immer die kanonische Form aus `syntax.ts`.
2. **Kein Schreibzugriff ohne Test.** Jede Funktion, die eine Vault-Datei
   verändert, bekommt vorher einen Test gegen ein In-Memory-Fixture.
3. **Einstellungen bleiben kompatibel.** `loadSettings` migriert alte
   `data.json`-Stände, statt sie zu verwerfen.
4. **Keine Einstellung ohne Wirkung.** Was in der UI steht, muss im Code
   ausgewertet werden (B9).
