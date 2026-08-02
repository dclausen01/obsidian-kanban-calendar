# Projekt-Review: Obsidian Kanban Calendar

Stand: Commit `dfd36dc`, Review-Datum 2026-08-02.
Geprüft: `main.ts`, `calendar-view.ts`, `calendar-component.tsx`, `kanban-parser.ts`,
`types.ts`, `styles.css`, Build-Setup, README/TESTING.

Die mit **[verifiziert]** markierten Punkte habe ich nicht nur gelesen, sondern
reproduziert (Parser isoliert gegen ein Beispiel-Board ausgeführt, Datumslogik
nachgerechnet).

---

## Teil 1 — Code-Qualität & Dokumentation

### 1.1 Funktionale Bugs (nach Schweregrad)

#### B1 — Das dokumentierte Zeitformat `@@{HH:MM}` wird gar nicht geparst **[verifiziert]**

README und TESTING.md beschreiben `@@{14:30}`. Der Parser sucht aber
`/@@(\d{2}:\d{2})/` — also `@@14:30` **ohne** geschweifte Klammern
(`kanban-parser.ts:121-122,145`).

Konsequenz: Wer sich an die Doku hält, bekommt nie eine Uhrzeit angezeigt.
Schlimmer, der Schreibpfad ist gegenläufig inkonsistent:

| Stelle | Format |
|---|---|
| `parseKanbanContent` (lesen) | `@@14:30` / `@@09:00-11:30` |
| `addNewTaskToFile` (`kanban-parser.ts:552`) | schreibt `@@{14:30}` |
| `updateTaskInFile` (`kanban-parser.ts:471-481`) | sucht/schreibt `@@{...}` |
| README/TESTING | `@@{14:30}` |

Das heißt: **eine im Kalender angelegte Aufgabe kann vom eigenen Parser nicht
wieder eingelesen werden** — die Uhrzeit verschwindet beim nächsten Reload. Und
`updateTaskInFile` findet das Zeitmuster nie, Zeit-Änderungen im Bearbeiten-Dialog
schlagen still fehl.

*Fix:* ein einziges Format festlegen (ich würde `@@{...}` nehmen, weil es zu
`@{...}` passt und in der Doku steht), Regex `@@\{(\d{2}:\d{2})(?:-(\d{2}:\d{2}))?\}`
zentral in eine Konstante ziehen und beide Klammer-Varianten beim Lesen tolerieren.

#### B2 — Der 3-Zeilen-Lookahead verschluckt Aufgaben mit ≥3 Unteraufgaben **[verifiziert]**

`kanban-parser.ts:101-142` sucht das Datum maximal 3 Zeilen nach der Task-Zeile.
Bei deinem eigenen Beispiel aus `TESTING.md`:

```markdown
- [ ] **Nachbereitung FoBi systemische Beratung**
	- [x] Evaluation verschicken
	- [x] TaskCards aktualisieren
	- [ ] TN-Zertifikate drucken
	#Fortbildungen @{2025-06-18} @@14:30
```

Ergebnis des Parsers: die **Hauptaufgabe fehlt komplett** im Kalender (Metazeile
liegt bei Offset 4), stattdessen erscheinen die **drei Unteraufgaben einzeln** am
18.06. Der eigentliche Termin ist unsichtbar, dafür steht dreimal Kleinkram im
Kalender. Genau so ein Verhalten erklärt gefühlt "mittleren Mehrwert".

*Fix:* nicht "3 Zeilen" zählen, sondern den **Karten-Block** bis zur nächsten
nicht-eingerückten Task-Zeile bzw. bis zur nächsten `##`-Überschrift lesen und
Metadaten aus dem gesamten Block einsammeln. Unteraufgaben sollten außerdem
standardmäßig *nicht* als eigene Kalendereinträge auftauchen (optional per
Setting) — sie gehören als Fortschritt an die Elternkarte (`3/5 erledigt`).

#### B3 — Einrückungserkennung passt nicht zum Obsidian-Kanban-Format **[verifiziert]**

`isIndented` akzeptiert nur Tab oder **4** Leerzeichen (`kanban-parser.ts:44-46`).
Der Kanban-Plugin-Standard und deine eigene README nutzen aber teils **2**
Leerzeichen. Mit 2-Space-Unteraufgaben bricht der Lookahead sofort ab
(`kanban-parser.ts:107`) und die Karte fällt komplett raus.

*Fix:* `/^\s+/` bzw. Einrücktiefe über `line.length - line.trimStart().length`.

#### B4 — Tags mit Umlauten werden zerschnitten **[verifiziert]**

`/#[a-zA-Z0-9]+/g` (`kanban-parser.ts:29`). Aus `#Prüfung` wird `#Pr`. Für ein
deutschsprachiges Vault ist das eine ziemliche Einschränkung — und deine
Farbregeln (`#Prüfung` → Farbe) greifen dann nie.

Zusätzlich fehlen: verschachtelte Tags (`#Schule/BGG24`), Bindestrich und
Unterstrich.

*Fix:* `/#[\p{L}\p{N}][\p{L}\p{N}_\/-]*/gu` (Unicode-Flag). Noch besser: Tags gar
nicht selbst parsen, sondern aus `app.metadataCache.getFileCache(file).tags`
nehmen — dann gilt automatisch Obsidians eigene Tag-Definition.

#### B5 — Monatsnavigation überspringt Monate **[verifiziert]**

`newDate.setMonth(date.getMonth() ± 1)` (`calendar-component.tsx:477,494`) auf dem
Tagesdatum. Nachgerechnet:

* Stichtag 31.01. + „→" → **März** (Februar wird komplett übersprungen)
* Stichtag 31.05. + „←" → 01.05. (der Klick bewirkt praktisch nichts)

Da `currentDate` mit `new Date().toISOString()` initialisiert wird, tritt das an
jedem 29./30./31. real auf.

*Fix:* immer auf den Monatsersten normalisieren:
`new Date(d.getFullYear(), d.getMonth() + delta, 1)`.

#### B6 — Neue-Aufgabe-Dialog verliert Eingaben beim Datumswechsel **[verifiziert per Code-Analyse]**

`NewTaskModal`, `TaskModal`, `TaskItem`, `WeekView`, `MonthView`, `YearView` sind
**innerhalb** der `CalendarComponent`-Funktion definiert
(`calendar-component.tsx:83,188,401,468,568,638,734`). Bei jedem Render der
Elternkomponente entsteht ein neuer Komponententyp → React unmountet den ganzen
Teilbaum und mountet ihn neu.

Konkret: `newTaskDate` liegt im Eltern-State
(`calendar-component.tsx:36,143-146`). Änderst du im Dialog das Datum, rendert die
Elternkomponente neu, `NewTaskModal` wird neu gemountet — **Beschreibung und Tags
sind gelöscht**.

Nebeneffekt derselben Ursache: der `React.useEffect` in `TaskModal` steht
**nach** einem bedingten `return null` (`calendar-component.tsx:194-204`) — ein
Verstoß gegen die Rules of Hooks. Das kracht aktuell nur deshalb nicht, weil der
Remount die Hook-Reihenfolge jedes Mal zurücksetzt. Der Bug maskiert also den
zweiten Bug.

*Fix:* alle Unterkomponenten auf Modulebene ziehen und Daten per Props übergeben.
Das ist die wichtigste strukturelle Änderung in der Datei.

#### B7 — Änderungen/Verschiebungen schlagen still fehl

`updateTaskDateInFile` und `updateTaskInFile` finden die Zeile über
`line.includes(task.description)` (`kanban-parser.ts:329,410`). `task.description`
ist zu diesem Zeitpunkt aber **bereinigt**: Tags entfernt, `**fett**` entfernt,
`@{...}` entfernt (`kanban-parser.ts:161-172`).

Beispiele, bei denen Drag & Drop deshalb nichts tut (nur `console.error`, keine
UI-Rückmeldung):

* `- [ ] *Wichtig* Elterngespräch @{2025-06-01}` → gesuchter Text
  `Wichtig Elterngespräch` steht so nicht in der Datei
* jede Aufgabe mit Tag *in derselben Zeile*
* zwei Aufgaben mit gleichem Text in derselben Datei → die erste wird geändert,
  ggf. die falsche

*Fix:* beim Parsen `lineNumber` (und idealerweise die Rohzeile) am Task
mitführen und beim Schreiben darüber adressieren, statt Text zu suchen. Das ist
eine kleine Änderung mit großer Wirkung auf die Zuverlässigkeit.

Zusätzlich: `new RegExp('@\\{' + task.date.replace(/[-]/g,'\\-') + '\\}', 'g')`
wird mit `.test()` geprüft und danach mit `.replace()` benutzt — bei `g`-Flag ist
`lastIndex` zustandsbehaftet; das funktioniert hier nur zufällig, weil danach
`break` kommt. `g` weglassen oder Regex neu erzeugen.

#### B8 — Task-IDs sind nicht eindeutig **[verifiziert]**

`task-${pfad}-${beschreibung.substring(0,20)}-${datum}` (`kanban-parser.ts:194`).
Zwei Karten am selben Tag in derselben Datei mit gleichen ersten 20 Zeichen
(„Klassenarbeit korrigier…" / „Klassenarbeit korrigier…") erzeugen identische IDs
→ doppelte React-`key`s und `findIndex(t => t.id === ...)`
(`calendar-view.ts:127,152`) trifft die falsche Aufgabe.

*Fix:* `${filePath}:${lineNumber}` als ID — stabil, eindeutig, und löst B7 gleich mit.

#### B9 — Zwei Einstellungen sind vollständig wirkungslos

* **`showCompletedTasks`** — im Settings-Tab, in `types.ts`, in der README
  dokumentiert, aber **nirgends im Code ausgewertet**. Erledigte Aufgaben
  erscheinen immer.
* **`dateFormat`** — ebenfalls nur Deko; der Parser hat `\d{4}-\d{2}-\d{2}`
  hart verdrahtet.

Entweder implementieren oder aus UI und Doku entfernen. Einstellungen, die nichts
tun, kosten mehr Vertrauen als sie an Funktion versprechen.

#### B10 — `[[Wikilinks]]` bleiben im Anzeigetext stehen **[verifiziert]**

`linkedNote` wird korrekt extrahiert (`kanban-parser.ts:155-158`), aber die
`[[...]]`-Syntax nicht aus `description` entfernt. Im Kalender steht dann
`Termin mit [[Schulleitung]]` — bei 20 Zeichen Kürzung in der Monatsansicht
verbraucht die Syntax die halbe Karte.

*Fix:* `description.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_,t,a) => a ?? t)`
(behandelt auch `[[Ziel|Alias]]`).

#### B11 — Jahresansicht bucketiert über UTC **[verifiziert]**

`new Date(task.date)` (`calendar-component.tsx:746`) interpretiert `2025-06-01`
als UTC-Mitternacht. In `America/New_York` landet die Aufgabe im **Mai**. In
Deutschland (UTC+1/+2) fällt es nicht auf — beim Reisen oder bei geteilten Vaults
schon. Konsistent wäre, überall mit dem `YYYY-MM-DD`-String zu arbeiten
(`task.date.startsWith('2025-06')`) statt mit `Date`-Objekten.

#### B12 — Verlinkte Notiz wird ungefragt angelegt

`calendar-view.ts:271`: wird die Notiz nicht gefunden, legt das Plugin
kommentarlos `${noteName}.md` **im Vault-Root** an. Bei einem Tippfehler im
Wikilink entsteht stillschweigend Datenmüll an der falschen Stelle. Mindestens
nachfragen (`Modal`/`Notice`) und den Ordner aus den Obsidian-Einstellungen für
neue Notizen respektieren. `vault.create` wirft außerdem bei ungültigen
Zeichen — der `catch` schluckt es.

---

### 1.2 Performance

Das ist vermutlich der Punkt, den man im Alltag am meisten spürt.

**Jede Änderung an *irgendeiner* Markdown-Datei im Vault löst einen kompletten
Neuscan aus.** `calendar-view.ts:50-75` registriert `modify`/`create`/`delete`
und ruft jedes Mal `loadTasks()` → `getAllKanbanTasks()`. Ohne gesetztes
`defaultKanbanBoard` heißt das: `vault.getMarkdownFiles()` und `vault.read()` für
**jede** Datei, plus voller Re-Render.

Obsidian feuert `modify` beim Autosave alle paar Sekunden während des Tippens. Bei
einem Vault mit 1.000 Notizen sind das 1.000 Dateilesevorgänge im Sekundentakt,
während du in einer völlig unbeteiligten Notiz schreibst.

Drei Fixes, aufsteigend nach Wirkung:

1. **Filtern**: nur reagieren, wenn die geänderte Datei überhaupt relevant ist
   (Pfad == `defaultKanbanBoard`, oder Frontmatter `kanban-plugin: board`).
2. **Debounce**: Obsidians `debounce()` aus der API, ~300–500 ms.
3. **`vault.cachedRead()` statt `vault.read()`** — Obsidians eigene
   Plugin-Guidelines schreiben das für reine Anzeigezwecke vor; `read()` geht
   immer auf die Platte.
4. **Inkrementell**: nur die geänderte Datei neu parsen und deren Tasks im Cache
   ersetzen, statt alles.

Kleinere Punkte:

* `getAllAvailableLists()` liest den Vault ein **zweites** Mal komplett — die
  Listennamen fallen beim Parsen ohnehin an.
* Die Filterung `tasks.filter(task => task.date === formattedDate)` läuft pro
  Tageszelle über *alle* Tasks — in der Monatsansicht 42× über die Gesamtliste.
  Einmal `Map<string, KanbanTask[]>` per `useMemo` aufbauen. (`useMemo` ist
  bereits importiert, aber nirgends benutzt — `calendar-component.tsx:1`.)
* `setTimeout(..., 50)` nach dem Anlegen einer Aufgabe (`calendar-view.ts:210`)
  ist ein Race gegen den `modify`-Event, kein Synchronisationsmechanismus.

---

### 1.3 Architektur & Struktur

* **Alle Quelldateien liegen im Repo-Root.** Für ein Obsidian-Plugin üblich ist
  `src/` mit Unterordnern (`src/parser/`, `src/ui/`, `src/settings/`). Bei
  1.500 Zeilen noch überschaubar, aber `calendar-component.tsx` ist mit ~800
  Zeilen und sechs eingebetteten Komponenten schon jetzt schwer zu navigieren.

* **Die Trennung Parser/View ist gut** — `KanbanParser` kennt kein React, das ist
  die richtige Achse. Nutz das aus und **teste den Parser** (siehe 1.6).

* **Der Parser vermischt drei Aufgaben**: Zeilen scannen, Metadaten extrahieren,
  Datei schreiben. `updateTaskDateInFile` und `updateTaskInFile` sind zu ~60 %
  identischer Code (`kanban-parser.ts:307-386` vs. `388-504`) — die
  Task-Suchschleife ist wortwörtlich dupliziert. `updateTaskDateInFile` ist ein
  Spezialfall von `updateTaskInFile({date})` und kann ersatzlos entfallen.

* **Die Regex-Muster für Datum/Zeit/Tags stehen an sieben Stellen verstreut.** Genau
  das hat B1 verursacht. Eine Datei `src/syntax.ts` mit den Mustern *und* den
  passenden Formatier-Funktionen (`formatDate`, `formatTime`) würde Lese- und
  Schreibpfad garantiert synchron halten.

* **Fehlerbehandlung geht ausschließlich in die Konsole.** In `kanban-parser.ts`
  und `calendar-view.ts` stehen ~20 `console.log`/`console.error`. Der Nutzer
  bekommt nie eine Rückmeldung, wenn eine Verschiebung fehlschlägt — die Karte
  springt in der UI zurück und niemand weiß, warum. Obsidian hat `new Notice(...)`
  genau dafür. Und `console.log` gehört vor einem Release raus (bzw. hinter ein
  `DEBUG`-Flag, das esbuild im Production-Build wegoptimiert).

* **`calendar-view.ts:94`**: im `catch`-Block steht `console.log("Loaded tasks:", ...)`
  vor dem `console.error` — offenkundig ein verrutschtes Debug-Statement.

* **Kein Undo-Konzept.** `vault.modify()` schreibt die komplette Datei neu. Bei
  einem Parser-Fehler in einer 300-Zeilen-Kanban-Datei ist der Schaden potenziell
  groß und über Obsidians Undo nicht erreichbar (Änderung kam nicht aus dem
  Editor). Für Schreiboperationen wäre `vault.process(file, fn)` die modernere,
  atomare API.

* **`main.ts:74`**: `constructor(app: any, ...)` — `any` in einem `strict`-Projekt.
  Obsidian exportiert `App`. Ebenso `colorConfig: any` in
  `createColorConfigSetting` (`main.ts:299`), obwohl `TaskColorConfig` importiert
  ist und direkt daneben ungenutzt herumliegt.

* **`main.ts:58`**: `workspace.getRightLeaf(false)!` — der Non-Null-Assertion
  umgeht genau den Fall, für den der Rückgabetyp `null` erlaubt.

* **`activateView`** berücksichtigt `openLocation` nur, wenn noch kein Leaf
  existiert. Wer die Einstellung ändert, muss die View erst schließen.

---

### 1.4 Obsidian-Plugin-Konformität

Relevant, falls du je in den Community-Store willst — teils aber auch einfach
Qualität:

| Punkt | Status |
|---|---|
| `manifest.json` `author: "Your Name"`, `authorUrl`/`fundingUrl` mit `yourusername` | Platzhalter, muss raus |
| `package.json` `author: "Your Name"` | dito |
| README verweist auf `LICENSE`-Datei | Datei existiert nicht |
| `package.json` `version`-Script ruft `version-bump.mjs` | Datei existiert nicht → `npm version` bricht ab |
| `versions.json` | fehlt (für `minAppVersion`-Mapping erforderlich) |
| `<h2>` im Settings-Tab (`main.ts:84`) | Guidelines: keine Top-Level-Überschrift, `new Setting().setHeading()` benutzen |
| `app.workspace.setActiveLeaf()` (`calendar-view.ts:243,266,275`) | veraltet; `revealLeaf` reicht |
| `vault.read()` für Anzeige | Guidelines fordern `cachedRead()` |
| `getAbstractFileByPath` | Für Dateien ist `vault.getFileByPath()` typsicherer |
| Hartcodiertes Deutsch im Code | Store-Plugins müssen Englisch als Default haben |
| `isDesktopOnly: false` | Mobil ist die 7-Spalten-Wochenansicht in der Sidebar aber unbenutzbar — entweder Layout anpassen oder Flag ehrlich setzen |

---

### 1.5 Dokumentation

**Was gut ist:** README hat Struktur, Feature-Liste, Installationswege,
Format-Beispiel, Roadmap. TESTING.md mit echten Beispieldaten ist wertvoll — das
machen die wenigsten.

**Was fehlt oder falsch ist:**

1. **Die dokumentierte Syntax stimmt nicht mit dem Code überein** (B1). Das ist
   der schwerwiegendste Doku-Fehler: die Doku beschreibt Software, die es so
   nicht gibt.
2. **Nicht dokumentierte Features**: Drag & Drop, Task-Bearbeitung im Modal,
   Task-Anlegen über „+", Listen-Filter, Task-Farben, `[[Wikilink]]`-Auflösung,
   Öffnungsort. Die README beschreibt einen deutlich kleineren Funktionsumfang,
   als das Plugin hat — die Roadmap listet „Drag & drop to reschedule tasks" als
   *offen*, obwohl es seit `840ac89` implementiert ist.
3. **Nicht dokumentierte Grenzen**: dass Unteraufgaben als eigene Einträge
   erscheinen, dass Metadaten innerhalb von 3 Zeilen stehen müssen, dass beim
   Anlegen immer in die erste Nicht-„Done"-Spalte geschrieben wird und der
   Fallback `ToDo.md` heißt (`calendar-view.ts:176`, nirgends erwähnt).
4. **`TESTING.md:9`** enthält einen absoluten Pfad von deinem alten Rechner
   (`/home/alarm/Projekte/...`).
5. **Sprachmischung**: Code-Kommentare Englisch, UI Deutsch, Doku Englisch mit
   deutschen Beispieldaten. Entscheide dich — für dich privat ruhig Deutsch,
   für Veröffentlichung Englisch + i18n.
6. **Kein `CHANGELOG.md`**, keine Release-Tags. Die Commit-Historie
   („Fix drag & drop and modal button issues", „Implement user-requested
   improvements") trägt allein nicht.
7. **Keine Doku für zukünftige Mitentwickler** (auch: du in sechs Monaten): Warum
   ein eigener Parser statt `metadataCache`? Warum die `@{}`-Syntax statt der
   Emoji-Syntax des Tasks-Plugins? Ein kurzes `ARCHITECTURE.md` oder
   `CLAUDE.md` mit diesen Entscheidungen spart später viel Rätselraten.
8. **JSDoc fehlt an den öffentlichen Methoden** des Parsers. Gerade
   `parseKanbanContent` mit seinen impliziten Format-Annahmen bräuchte einen
   Kopfkommentar mit Grammatik-Beispiel.

---

### 1.6 Tests & Tooling

* **Null automatisierte Tests.** `TESTING.md` ist eine manuelle Checkliste, kein
  Test. Der Parser ist reine Funktion `(string, string) => KanbanTask[]` — das
  ist der mit Abstand am einfachsten testbare Code, den man haben kann. Mit
  Vitest und 20 Fixtures wären B1–B4, B8 und B10 nie ins Repo gekommen. Node 22
  bringt sogar `node:test` mit, dann braucht es nicht mal eine Dependency.
  **Das ist meine wichtigste Empfehlung zur Code-Qualität.**
* **ESLint ist als Dependency drin, aber ohne Config** (`.eslintrc` fehlt) und
  ohne `lint`-Script. Entweder aufsetzen oder Deps entfernen.
* **Keine CI.** Ein GitHub-Actions-Workflow mit `tsc --noEmit` + Tests bei jedem
  Push ist 15 Zeilen.
* **`node_modules` ist nicht installiert**, aber `package-lock.json` ist
  eingecheckt — gut. `obsidian: "latest"` in den devDependencies sollte
  allerdings gepinnt werden, sonst bricht der Build irgendwann unangekündigt.
* **TypeScript 4.7.4 / esbuild 0.17.3 / @types/node 16** sind mittlerweile
  mehrere Jahre alt.
* `tsconfig.json` hat `declaration: true` und `outDir: ./dist` — für ein Plugin,
  das per esbuild in ein einzelnes `main.js` gebündelt wird, sinnlos.
* `strict: true` ist gesetzt — sehr gut. Nur wird es durch die `any`s in
  `main.ts` an den kritischen Stellen ausgehebelt.

---

### 1.7 Was gut gelöst ist

Damit das nicht untergeht:

* Konsequente Nutzung von Obsidians CSS-Variablen (`--text-normal`,
  `--background-primary`, `--interactive-accent`) — das Plugin passt sich jedem
  Theme an, ohne dass du es pflegen musst. Vorbildlich.
* Saubere Trennung Parser ↔ View ↔ React-Komponente.
* `registerEvent`/`registerView` korrekt benutzt, `root.unmount()` in `onClose` —
  keine Memory-Leaks bei View-Wechseln.
* Der Filter-Mechanismus für Listen (include/exclude mit sinnvollem
  Default-Verhalten) ist durchdacht.
* Die Farbkonfiguration mit Tag+Status-Kombination und Fallback auf reine
  Status-Regel (`calendar-component.tsx:48-80`) ist ein gutes, erweiterbares Modell.

---

## Teil 2 — Weiterentwicklung

### 2.1 Warum der Mehrwert aktuell „mittel" ist

Meine Diagnose, aus dem Code heraus:

**Der Kalender ist derzeit eine zweite Darstellung derselben Information, ohne
eine Dimension hinzuzufügen, die das Kanban-Board nicht hat.**

Konkret:

* Die **Wochenansicht** (`calendar-component.tsx:568`) ist buchstäblich ein
  Kanban-Board mit sieben Spalten. Gleiche Karten, gleiche Interaktion, andere
  Spaltenüberschriften. Wer schon ein Board hat, gewinnt nichts.
* Die **Monatsansicht** zeigt maximal 3 Aufgaben pro Tag, „+2 mehr" ist **nicht
  klickbar** (`calendar-component.tsx:721-723`). Bei einem vollen Tag siehst du
  also weniger als im Board.
* Die **Jahresansicht** zeigt nur „17 Aufgaben" pro Monat — eine Zahl ohne
  Handlungsrelevanz.
* `startTime` und `endTime` werden **geparst und nie benutzt**. Der Kalender
  kennt die Uhrzeiten deiner Aufgaben und stellt sie trotzdem als
  undifferenzierte Liste dar.
* Der Kalender kann nur Aufgaben zeigen, **die schon ein Datum haben**. Der
  eigentliche Planungsakt — „was von meinem Backlog mache ich wann?" — findet
  weiterhin im Board statt.

Ein Kalender rechtfertigt sich gegenüber einem Board durch genau drei Dinge:
**die Zeitachse innerhalb des Tages**, **Kapazität/Auslastung** und **den Abgleich
mit Fixterminen**. Keines davon ist bisher da.

### 2.2 Vorschläge, nach Wirkung sortiert

#### Stufe 1 — Das, was den Mehrwert von „mittel" auf „nutze ich täglich" hebt

**V1 · Wochenansicht mit echtem Stundenraster.**
Die mit Abstand größte Hebelwirkung, und die Daten liegen schon vor.
`@@{09:00-11:30}` wird zu einem Block, der über 2,5 Stunden geht. Undatierte-Zeit-
Aufgaben (nur `@{}`, kein `@@{}`) kommen in eine Ganztags-Leiste oben.
Drag auf eine Zeitzelle setzt Datum **und** Uhrzeit, vertikales Ziehen an der
Blockkante ändert die Dauer.

Damit siehst du zum ersten Mal etwas, das ein Kanban-Board strukturell nicht
zeigen kann: **wie voll ein Tag tatsächlich ist**. Wenn Donnerstag von 8–15 Uhr
Unterricht steht und du drei Korrekturaufgaben draufgelegt hast, wird das sofort
sichtbar statt erst am Donnerstag um 16 Uhr.

**V2 · Backlog-Seitenleiste mit undatierten Karten.**
Eine schmale Spalte neben dem Kalender, die alle Kanban-Karten **ohne** `@{}`
zeigt (gefiltert nach Liste, wie jetzt schon konfigurierbar). Von dort per Drag
in einen Tag oder Zeitslot ziehen → das Plugin schreibt `@{...}` in die Karte
zurück.

Das macht aus dem Kalender ein **Planungswerkzeug statt einer Anzeige**. Aktuell
ist der Kalender read-mostly; hiermit wird er der Ort, an dem Wochenplanung
passiert. Das ist der Punkt, an dem er komplementär zum Board wird statt
redundant.

**V3 · Fixtermine gegenprüfen (ICS-Overlay, read-only).**
Ein oder mehrere ICS-URLs in den Einstellungen (Schulkalender, Nextcloud,
Vertretungsplan-Export), die als **nicht editierbare Hintergrundblöcke** im
Stundenraster erscheinen. Kein Sync, kein Schreiben — nur Kontext.

Ohne das planst du im luftleeren Raum: Der Kalender weiß nicht, dass Dienstag
14–16 Uhr Konferenz ist. Mit dem Overlay siehst du freie Slots. Zusammen mit V1
und V2 entsteht der Workflow, der den Mehrwert erzeugt: *Backlog → freie Lücke →
Termin.* Aufwand ist überschaubar (ICS-Parsing ohne RRULE-Vollausbau ist ~200
Zeilen), Wirkung hoch.

#### Stufe 2 — Deutlicher Komfortgewinn, moderater Aufwand

**V4 · Zeiträume und mehrtägige Aufgaben.**
`@{2026-01-15}-@{2026-01-28}` oder ein separates `@bis{...}`, dargestellt als
durchgehender Balken. Korrekturphasen, Projektwochen, Praktikumsbetreuung,
Abi-Zeiträume — alles Dinge, die als Punkt-auf-einem-Tag falsch dargestellt
sind. Ein Board kann Zeiträume prinzipiell nicht abbilden, ein Kalender schon.

**V5 · Ferien-, Feiertags- und Schuljahres-Kontext.**
Wochenenden, Feiertage und Schulferien (Bundesland als Einstellung) als
Hintergrundfärbung in Monats- und Jahresansicht. Statisches JSON reicht,
alternativ die offene API von `ferien-api.de`.

Damit wird die Jahresansicht überhaupt erst nützlich: nicht „17 Aufgaben im
März", sondern „diese Deadline liegt zwei Tage nach den Osterferien". Rückwärts
zu planen ist der Hauptgrund, im Schuljahr überhaupt eine Jahresansicht
aufzumachen.

**V6 · Deadline ≠ Bearbeitungstag.**
Zwei Datumsfelder: wann etwas **fertig sein muss** und wann du es **einplanst**.
Fälligkeiten als kleine Marker am Tagesrand, eingeplante Arbeit als Block. Ohne
diese Unterscheidung landet alles auf dem Abgabetag und der Kalender behauptet,
du hättest am 20.06. zwölf Aufgaben, obwohl du sie über zwei Wochen verteilt
abarbeitest. (Entspricht `⏳ scheduled` vs. `📅 due` im Tasks-Plugin.)

**V7 · Agenda-/Listenansicht als vierter Modus.**
„Die nächsten 14 Tage" als chronologische Liste. In einer schmalen rechten
Sidebar — deiner Default-Einstellung (`types.ts:41`) — ist ein 7-Spalten-Gitter
kaum lesbar; eine Agenda ist es. Auch die richtige Ansicht für Mobil.
Aufwandsarm und sofort spürbar.

**V8 · Filter- und Suchleiste direkt in der View.**
Die Listen-Filter existieren, liegen aber in den Einstellungen und erfordern
einen Reload. Eine Toolbar mit Tag-Chips (`#Unterricht`, `#Privat`,
`#Fortbildung`), Volltextsuche und „Erledigte ausblenden" (implementiert
gleich B9 mit) macht aus „alles auf einmal" gezielte Sichten:
Unterrichtsplanung vs. Privates.

#### Stufe 3 — Ausbau, wenn Stufe 1+2 sitzt

**V9 · Auslastungsanzeige.** Pro Tag ein dünner Balken: Summe der geplanten
Zeiten gegen ein konfigurierbares Tages-Budget. Färbt sich bei Überplanung. Das
ist die Antwort auf „warum wird meine Wochenplanung nie fertig".

**V10 · Wiederkehrende Aufgaben.** `@wdh{weekly}` o. Ä. — im Schulkontext
(wöchentliche Vorbereitung, Klassenrat, feste Sprechzeiten) sehr wirksam.
Wichtig: nur virtuell im Kalender expandieren, **nicht** in die Kanban-Datei
schreiben, sonst explodiert das Board.

**V11 · Daily-Notes-Anbindung.** Klick auf eine Tageszahl öffnet die Tagesnotiz.
Optional Aufgaben aus Tagesnotizen mit einlesen.

**V12 · Interoperabilität mit dem Ökosystem.** Zusätzlich zur eigenen
`@{}`-Syntax auch die Emoji-Syntax des Tasks-Plugins (`📅 2025-06-20`) und
Dataview-Inline-Fields (`[due:: 2025-06-20]`) lesen. Kostet wenig (drei weitere
Regex-Muster), macht das Plugin aber für andere Vaults als deines brauchbar —
Voraussetzung, falls du irgendwann veröffentlichen willst.

**V13 · Export als ICS.** Der umgekehrte Weg zu V3: deine Kanban-Termine als
abonnierbaren Kalender ausgeben, damit sie im Handy-Kalender erscheinen.

### 2.3 Was ich *nicht* weiterentwickeln würde

* **Die Jahresansicht in aktueller Form.** Eine Aufgabenzahl pro Monat ist keine
  Entscheidungsgrundlage. Entweder mit V5 (Ferien/Deadlines) neu denken oder
  streichen — weniger Oberfläche zu pflegen ist auch ein Gewinn.
* **Vollständige bidirektionale Kanban-Synchronisation.** Der Weg
  „Kanban ist die Wahrheit, Kalender ist Sicht + gezielter Schreibzugriff" ist
  richtig. Eine eigene Datenhaltung würde Konfliktauflösung erfordern und den
  Reiz von Plaintext zerstören.
* **Veröffentlichung im Community-Store — noch nicht.** Erst B1–B8 fixen, Tests
  bauen, i18n einführen. Ein Plugin mit Datei-Schreibzugriff und einem Parser,
  der Karten verschluckt, veröffentlicht man nicht.

### 2.4 Konkreter Vorschlag für die Reihenfolge

| Schritt | Inhalt | Warum zuerst |
|---|---|---|
| 1 | Parser-Tests (`node:test` oder Vitest) mit Fixtures aus deinem echten Board | Sicherheitsnetz für alles Weitere |
| 2 | B1–B4, B8, B10 fixen: einheitliche Syntax-Konstanten, Block-basiertes Parsen, Unicode-Tags, `file:line`-IDs | Behebt den „warum fehlt die Aufgabe"-Frust an der Wurzel |
| 3 | B7 (Schreiben über Zeilennummer) + `Notice` bei Fehlern | Macht Drag & Drop und Bearbeiten verlässlich |
| 4 | B6 (Komponenten auf Modulebene) + B5 (Navigation) | Beseitigt sichtbare UI-Bugs, macht die Datei erweiterbar |
| 5 | Performance: Debounce + `cachedRead` + inkrementeller Reload | Plugin fühlt sich „leicht" an statt zäh |
| 6 | **V1** Stundenraster-Woche | Erster echter Mehrwert gegenüber Kanban |
| 7 | **V2** Backlog-Sidebar mit Drag-to-Schedule | Macht den Kalender zum Planungswerkzeug |
| 8 | **V3** ICS-Overlay | Schließt den Planungs-Workflow |
| 9 | V7 Agenda, V8 Filterleiste, V5 Ferien | Alltagstauglichkeit |
| 10 | V4 Zeiträume, V6 Deadline/Scheduled, V9 Auslastung | Ausbau |

Schritte 1–5 sind Konsolidierung — danach steht ein Fundament, auf dem 6–8 ohne
Umbauten gehen. Schritte 6–8 sind der Teil, der die Frage „warum nutze ich das
eigentlich so selten?" beantwortet.
