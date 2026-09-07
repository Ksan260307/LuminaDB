# Changelog archive (v1.51 and earlier)

The continuation of [CHANGELOG.en.md](../CHANGELOG.en.md), which holds the three most
recent releases.

---

### v1.51 — Seventh pass. Numbers that disagreed, and actions with no way back

Fifty findings, forty-eight fixed. Two were **my own misreadings** (listed at the end).

The two heaviest are both things a first-time user hits in the shipped sample data.

**"+ Row" always failed on the bundled `users` table**

```
NOT NULL constraint failed: Column 'id' cannot be NULL.
```

`users` has `id INTEGER` as its primary key, with no auto-increment. The button was
always enabled, pressing it produced a raw engine error, and there was no way to supply
the key. A feature that only works on auto-increment tables did not work on the sample
that ships with the app. It now says so before you press, and hands you an `INSERT`
statement instead.

**The test-data generator defaulted to "10,000 rows into `users`"**

Open it, press the button, and `users` goes from 11 to 10,011 rows with no confirmation
and no undo — burying the sample a newcomer was reading. The added rows can now be
removed again, and the toast shows the before and after counts.

**An aggregate with no GROUP BY returned an arbitrary row, with no warning**

```sql
SELECT name, COUNT(*) FROM users   →  Alice | 11
```

`name` could be any row's, and in practice it is whichever row was reached first.
`warnings`, `SHOW WARNINGS` and the console were all empty, so it wore the face of a
correct answer. The statement is still accepted (rejecting it would break existing
queries), but it now raises `AGG_NO_GROUP`.

**The footnote's denominator changed meaning while loading**

For a 50,000-row result with "rows to draw" set to 100:

| | Before | After |
|---|---|---|
| While loading | `Showing 50 of 100` | `Showing 50 of 50,000 (drawing up to 100)` |
| Once loaded | `Showing 100 of 50,000` | `Showing 100 of 50,000 (drawing up to 100)` |

Anyone reading the first one concludes that 100 rows came back. The metric beside it
said 50,000 the whole time. The denominator is now always the result size, with the
drawing cap stated separately.

**The cross-tab warning named a button that no longer exists**

"Another tab updated the database. Use **Load DB** to fetch the latest." — `Load DB` was
renamed out of the UI in v1.34. Worse, a three-second toast was carrying a condition that
does not go away: once it faded, nothing said you were looking at a stale copy, and
writing on top of it made the two tabs diverge silently (measured: tab 2 inserted id 99,
tab 1 then inserted id 98, and tab 1 ended up holding only 98). It is a persistent banner
now, and the first write afterwards stops to ask.

| | Fixed |
|---|---|
| Deleting a row | No undo, while editing a cell has one — the escape hatch was on the lighter action |
| The selected row | Marked with `rgba(239,246,255,.6)`, all but invisible against white, for the row that "− Row" removes |
| The row-number cell | No `data-r`, so clicking it selected nothing — the place every spreadsheet uses as the row handle |
| The inline cell editor | A 74px window inside a 107px cell; 50 characters meant editing 338px of text through it |
| Commit and cancel | The tooltip only discussed NULL; Enter and Esc were written down nowhere |
| Key columns | Double-clicking raised a toast and the cell dialog at once, and the dialog covered the toast |
| Home / End / PageUp / PageDown | Inert in the grid, leaving arrows as the only way across 20,000 rows |
| Ctrl+A | Selected nothing — the usual first step before copying |
| Loading more rows | 50 at a time, so ~400 scrolls to reach the cap. Now 500 (measured: 1,550 rows in three scrolls) |
| Completion | Silent right after `FROM ` and `WHERE ` — you had to know a name to be offered names |
| Misspelled keywords | Tables and columns get "did you mean"; `SELCT` got nothing |
| A missing FROM | Diagnosed as a missing column. It now names the actual cause |
| The console | Dropped its oldest lines silently at 300; it now says so, and can filter by kind |
| History | No timestamps, an English `Run` button, and 16px-tall rows |
| The schema diagram | 3,548px in a single row at 20 tables, in an 1,100px window. Zoom and "Fit" added |
| Column summaries | Listed "most frequent values" for fully unique columns, right under the word "unique" |
| Dictionary and profile | Read as `users11idINTEGERPK NN` and `idUQ` |
| The transaction bar | The one all-English strip, and `Transaction Started` is a sentence, not a keyword |
| Chart view | Persisted across queries, so the next SELECT arrived as a chart |
| "Drop table" | The only menu item that drafts rather than runs, presented identically to the ones that run |
| Parameters | Running with empty ones just said "no matching rows" |
| CSV destination | Always `imported_csv` for a non-Latin filename; it now keeps what it can and dates the rest |
| Text at 200% | The results area collapsed to 64px. The toolbar's type no longer scales with body text |
| Ctrl+Z / Ctrl+Y | Worked, but were missing from the shortcut list (the new grid keys are listed too) |
| Tab ✕ and ＋ | No accessible names, on the control that discards unsaved work |

**Two points that were my own error**

- **History is listed oldest-first** — it is newest-first (`loadQueryHistory().slice().reverse()`).
- **Drag range-selection does not work** — it does. It is built on `pointerdown` / `pointerover`, and I was dispatching `mousedown` / `mousemove`.

**Verification**

```
real browser      53,413 / 53,413   PASS
SQL suites        47,451 / 47,451   PASS
randomized        10,750 shapes / 0 mismatches
bun run check / bun tools/lint.mjs   both green
coverage          241 of 287 engine functions (84%)
```

---

### v1.50 — Sixth pass. Fifty more, from the screen side

Fifty findings, forty-six fixed. Four were **my own misreadings** (listed at the end).

The heaviest one: **the previous release had quietly killed two features.**

**The CSP hashes did not match the scripts that actually run**

v1.49 dropped `'unsafe-inline'` and allowed the three inline scripts by hash. But the
HTML parser **normalises CRLF to LF before tokenising** (per spec). The browser hashes
what comes out of that, so a hash taken over the raw file bytes cannot match. Of the
three scripts, only the one containing no CRLF happened to pass; the other two were
silently blocked on every load.

```
[error] Executing inline script violates the following Content Security Policy
        directive 'script-src 'self' 'unsafe-eval' 'sha256-AQfK4ZLG…'
```

What was being blocked:

- **the few lines that pick the colour scheme before the first paint** — the default is
  "auto (follow the OS)", but `data-theme` was never set, so **anyone whose OS is in dark
  mode got the light UI**. Pressing the toggle worked, which is the only way it could
  have been noticed at all.
- **the few lines that check whether the stylesheet applied** — the warning band written
  for CDN outages, corporate proxies and `file://` could not appear in exactly those cases.

`--check` was green, because the thing that was wrong was the check. It now folds the
newlines before hashing, and there are tests that look at **whether the scripts ran** —
recomputing the hash in a test would only write the same mistake twice.

I walked into the same trap again mid-work: writing `<script src>` in an explanatory
comment made the scanner treat it as a fourth inline script, putting a hash for
non-existent content into the policy (the same shape as v1.48, where the three characters
`script-src` inside a comment destroyed the meta tag). The scanner now strips comments
before it looks.

**The history panel was frozen at page-load time**

Saving worked; the list only ever showed what was there at startup.

```
in the store    6
in the list     1 (the original sample)
calling renderHistoryList() by hand → 6
```

It was drawn once, when the store finished loading. Rather than adding one more call
site to forget, opening a modal now fires a signal (`lumina:modalopen`) the content owner
listens for.

**Wrapped lines made the line numbers wrong**

With `pre-wrap`, one logical line can occupy two or more visual lines, but the gutter
placed exactly one number per logical line (measured: 263px of text against a 209px
gutter). From about line 4 down, the number beside a line belonged to a different line.
Error line numbers and run-statement-at-cursor both count logical lines, so **the editor
stopped wrapping** instead (long lines scroll horizontally).

| | Fixed |
|---|---|
| Predicting slow queries | "It was slow last time, so next time in the worker" also means **the first run always freezes** (measured 3,410ms, with no stop button during it). If the statement reads more than 200,000 rows it now goes to the worker without needing a measurement. The memory is also keyed on the shape of the read rather than the SQL text, so changing `LIMIT 10` to `20` no longer forgets |
| "Rows returned" | Filtering changed the number to the displayed count while the label stayed put (`Rows returned 6 (of 10)`). The label now says "After filter" while a filter is on |
| "Selection" | Hiding the value left the heading — an empty column standing permanently |
| A one-row result | The single answer to `COUNT(*)` still carried sortable headers. There is nothing to sort |
| The query plan | **The order is the meaning**, yet all four columns offered to reorder it |
| Numeric columns | Left-aligned, so `1` and `1234567` could not be compared by place value — in a monospace grid |
| Disabled export | The tooltip described what it *would* do; nothing said why it was off (the neighbouring "Compare" manages it) |
| The console's "Clear" | One click, no confirmation, no undo — for the only place NO_WHERE warnings are kept |
| The reset dialog | "Cannot be undone", but no numbers: no way to judge whether it is a safe amount to lose |
| Leaving the page | Nothing was asked. Inside a transaction auto-save is stopped entirely, so the whole session goes |
| Editor tabs | Twelve can be open, but switching never scrolled the tab into view, and eight of them read "SELECT users" |
| Read-only | The badge appears, but the only way to set it was SQL or the JS API |
| Naming things | Still `window.prompt` — unstyled, untranslatable, no inline validation |
| Reordering columns | Drag only (`tabindex=-1`, no label). Up and down arrows now move them |
| The split handle | `role="separator"` and focusable, with neither a name nor a value |
| The "⋯" menu | `aria-haspopup` without `aria-expanded`, so open and closed read the same |
| The narrow-screen drawer | The scrim was drawn, but Tab still reached the 56 controls behind it |
| Startup | 39 `<script src>` tags, and the page looked ready while it was not |
| The browser tab title | Always "LuminaDB", in an app built to be opened in several tabs |
| The first line of an error | English. The original stays (it is what you search for), with a heading in the reader's language above it |
| Auto-save | It said that it happens, never **when** it last did |
| Saved-query ▶ / ✕ | 20×16 and 18×16, with run and delete side by side |
| More columns to the right | On a 40-column result the only cue was an 8px scrollbar |
| Dark-mode line numbers | 3.95:1 (the light side was fixed in v1.49) |
| The reference's backdrop | `cursor-pointer`, but clicking it did nothing (the other 13 modals close) |
| The command palette | No close button; a mouse-only user had to aim at the backdrop |
| The `>` filter | Showed 10 of 37 commands, and never said the rest existed |
| "Rows to draw" | The neighbouring timeout setting is remembered; this one reset to 100 every time |
| A table with no columns | `CREATE TABLE t ( );` was shown as "the DDL this generates" — SQL that cannot run |

**Narrow screens**

All measured.

| | Before | After |
|---|---|---|
| Metrics at 320px | right edge at 399px, unreachable (`body` is `overflow:hidden`) | fits at 166px |
| Toolbar at 375px | broke mid-word, 42px tall | one 26px line |
| Result bar at 375px | 223px, 5 rows, 13 controls, over a 145px grid | **93px**, controls scroll sideways (all 19 still reachable) |
| The console | fixed 420px × 45vh, covering the first data row | full width at the bottom on narrow screens, resizable on wide ones |

**Four points that were my own error**

Each came from probing without going through the real entry point.

- **Deleting every column and pressing "Create table" does nothing** — it does. "A table needs at least one column." appears inside the dialog (I was watching the toast).
- **An empty saved-queries section leaves a dangling heading** — it does not; the whole section is hidden.
- **The timing log has no empty state** — it has one ("Nothing has run yet."). I called `openModal()` directly instead of `openPerf()`.
- **The completion list never sets `aria-activedescendant`** — it does, as soon as an option is highlighted.

**Verification**

```
real browser      53,413 / 53,413   PASS
SQL suites        47,451 / 47,451   PASS
randomized        10,750 shapes / 0 mismatches
bun run check / bun tools/lint.mjs   both green
coverage          240 of 286 engine functions (84%)
```

---

### v1.49 — Fifth pass. 50 points, from the screen side

This time the subject was the **interface**, not SQL. 50 points raised, 42 fixed.
Eight were **my own misreadings** (listed at the end).

The heaviest one: **the sample query that ships with the app was disabling its own feature.**

**One comment line made the result grid uneditable**

```sql
-- Run it (Ctrl + Enter) to see the result. Clicking a table also shows its contents.
SELECT u.name AS customer, ... FROM orders o JOIN ...
```

That is the statement in the editor on first run. The editability check began with
`/^select/`, so **a leading comment meant "not a SELECT"**. Double-clicking a cell did
nothing, and the badge read "Not directly editable — the result is not from a SELECT"
about the SELECT sitting right there.

The engine (`analyzeEditableSelect`) now strips comments while protecting string
literals, and the duplicate `/^select/` gate in `query-runner.js` is gone.

**Nothing said a cell could be edited**

Even in an editable result, cells looked like every other cell. The only way to find out
was to double-click one and see. Editable cells now get a `cursor: cell`, a faint outline
and a tooltip — and an edit can be **undone on the spot** (the toast carries an Undo).

**A statement's outcome came with the whole grid apparatus**

The answer to `UPDATE ... WHERE id = 1` is one row of two columns: "Success / 1 row updated."
It was being drawn as a result grid, so it carried sortable column headers, a row-number
column, a "1 / 1 rows shown" footnote and a filter box — **six things to click and nothing
to sort or filter**. Outcomes are now shown as a card; the grid stays only when there is
more than one row.

| | Fixed |
|---|---|
| Where errors appear | The squiggle is drawn in the editor, but the message was centred **both ways** in the result area. It now sits directly below the editor, left-aligned, so the red line and the text read as one thing |
| The bar before a run | "Time --- / Rows ---" was a row of labels and dashes. It appears once there are values |
| "Rows" | Rows returned for a SELECT, rows changed for an UPDATE, rows drawn in the footnote — **one word for three numbers**. The label now follows the kind of statement |
| "Display limit" | It read as if it added a `LIMIT` to the query. Renamed to "Rows to draw", with what it affects spelled out |
| Which query this is | After five tabs and a few history entries, **nothing on screen said which statement produced the table**. It is now one line in the bar (full text on hover) |
| Stale notices | A failed run's red toast sat over the next successful result for three seconds. Starting a run clears it |
| Toasts | Two notices in a row meant **the first was never read**. They queue now (errors jump ahead), and there is a close button |
| Tab names | The name changed as you typed — `S`, `SE`, … — so you could not keep track of which tab you were in. Names settle on run, tab switch and blur |
| Timeout advice | It offered "narrow the query, or lift the limit with `SET statement_timeout = 0`" — **putting "remove the limit" first**. The things worth trying (WHERE, LIMIT, an index, the worker) now come first |
| Screens with no way in | Two of fourteen (the command palette and the timing log) opened only via `Ctrl+K`. A "Commands" button now sits in the result bar |
| "Clear" | Five places meant five different things. Each ✕ now says **what it clears** |
| Data-screen tabs | "This browser" and "File" name a place; "Export" and "Import" name a direction. **Mixed axes, so the names could not be chosen between.** Now "DB file", "Export (CSV / JSON / SQL)", "Import (CSV / SQL)" |
| Data-screen prose | Over 300 characters before the first button. One sentence stays; the rest folds away |
| Sidebar columns | Visually spaced, but to a screen reader and to copy-paste it was the single word `idINTEGERPKNN`. Each column now carries a readable sentence, and `PK` / `NN` carry their words |
| Sidebar tables | No description on the row, and the number in the pill could be read as a column count. Now "users (10 rows) — click to open its contents in a new tab" |
| The console badge | A bare number: 7 errors or 7 log lines, no way to tell. It now says so by a means other than colour |
| Console timestamps | `gray-600` on `gray-900` is **2.03:1** — you could not tell this run's lines from the last one's |
| The CSV dead end | Opening it without a file gave an empty screen and an enabled "Import" button. There is a picker and an explanation now |
| Target sizes | Eleven controls measured under 24×24 (language toggle 21×18, search ✕ 18×12, expand ▶ 20×12, **close-tab × 11×14**). The action that discards unsaved work was the smallest one |
| Text sizes | Two 9px abbreviations — under two-thirds of body text, and `PK` and `FK` were not distinguishable |

**Eight points that were my own error**

- **No feedback while running** — there is. `setRunBusy` changes the button to "Running…" and sets `aria-busy`.
- **Heavy queries are not nudged to the worker** — they are. `shouldAutoWorker` decides from the previous measurement, and any automatic switch is written to the console.
- **Esc does not cancel a cell edit** — it does, when the input has focus. My synthetic events were not moving focus.
- **Focus does not return after closing a modal** — it does; same cause.
- **Clicking a sidebar table destroys unsaved work** — it does not. `loadIntoEditor` opens a **new tab** (1 → 2, with "Opened in a new tab").
- **The editor is the 82nd tab stop** — measured, it is 31st of 34, and **the first stop is a skip link to the editor** (`#skipToEditor`). One keystroke.
- **34 contrast failures in light mode** — measured, 16, of which 12 are **disabled controls and hover-only affordances** (both outside WCAG 1.4.3). Four were real. All four are fixed.
- **45 clickable things on screen** — 33 on the opening screen (53 with a table expanded and a result showing).

**Verification**

```
real browser      53,409 / 53,409   PASS
SQL suites        47,451 / 47,451   PASS
randomized        10,750 shapes / 0 mismatches
bun run check / bun tools/lint.mjs   both green
coverage          240 of 286 engine functions (84%)
```

---

### v1.48 — a fourth pass: the guarantees that were not being kept

Fifty findings; forty-one fixed. Five of them were **my own misreadings**, and four
were design decisions written down rather than changed (both lists are at the end).

What mattered most this time: **the limit and the lock were not in force exactly where
they were needed most.**

**The statement timeout skipped the hash join**

```
SET statement_timeout = 500;
SELECT COUNT(*) FROM t a JOIN t b ON a.g = b.g   -- 60,000-row self-join
→ ran to completion in 23,100ms, no error
```

Nested-loop and `CROSS JOIN` stop at exactly 500ms. Only the hash join did not — the
deadline tick (`_mkTick`) had never been placed on that path. The route added in v1.45
to make joins fast was the one route that could not be stopped. Both the build and the
probe now tick, and it **stops at 501ms**.

**The worker inherited neither the timeout nor read-only**

The worker exists so that a heavy query does not freeze the page. But `sync()` sent only
the table contents; `statement_timeout` never reached it (the same self-join did not come
back within 45 seconds).

Read-only was worse:

```js
LuminaDB.readOnly(true, { lock: true });   // the promise: SQL cannot turn this off
db.executeQuery('DELETE FROM users')       // → refused (correct)
await LuminaDB.worker.query('DELETE FROM users')  // → 10 rows deleted.  ✗
await LuminaDB.worker.exec('CREATE TABLE x (i INT)', { allowWrites: true })
await LuminaDB.worker.pull()               // → lands in the locked database  ✗
```

The write guard added to `worker.exec` in v1.46 was never added to `worker.query`, and
`pull()` does not go through SQL, so the read-only check never saw it.

- `sync()` now carries the timeout and the lock (`readOnlyLocked` included)
- `worker.query()` refuses writes of any kind
- `worker.exec` will not write on the copy while the main database is read-only
- `pull()` refuses to write back into a read-only database
- the "run in worker" button says plainly that writes are refused while read-only

**The worker was the one file with no cache stamp**

`importScripts('../engine/table.js')` is a relative path, so it fell outside what the
`?v=` tool looks at (references starting with `js/` or `css/`). **One page could load two
different engine versions** — the main thread's and the worker's. Relative references are
now stamped too.

**Things holding real data were sitting in plain text**

The tables themselves are AES-GCM encrypted in IndexedDB, yet query history, editor tabs
and saved queries were in localStorage as plain text. SQL carries the values with it:

```
luminadb_query_history: ["SELECT * FROM kokyaku WHERE tel = '090-1111-2222'"]
```

More exposed than the tables — the same inversion fixed for parameter values in v1.46.
All three moved to the encrypted store, with the old plaintext claimed and deleted at
startup. What remains in localStorage is `luminadb_console_visible`, and nothing else.

**`'unsafe-inline'` is gone from the CSP**

`script-src` allowed inline scripts, which means **an injected script runs with the same
standing**. The page renders through `innerHTML` in a lot of places, so this is a line
that earns its keep.

There are exactly three inline `<script>` blocks (theme applied before first paint, a
check that the CSS is in effect, the dictionary URL) and zero `onclick=` attributes, so
listing their hashes allows those three and nothing else. Maintaining that by hand is not
possible, so the same tool that stamps `?v=` writes them, and `bun run check` catches drift.
`'unsafe-eval'` cannot go while expression evaluation uses `new Function`; that reason now
sits next to the policy.

`frame-ancestors` is ignored in a `<meta>` CSP (header-only), so it only produced a console
error on every load. It is gone, and `worker-src 'self'` is now explicit.

**String builders had no ceiling**

`REPEAT('a', 10000000)` returned 10M characters in 6ms. Regex patterns had a length limit;
the functions that *build* strings had none, so putting one in a per-row expression was
enough to exhaust memory. `REPEAT` / `SPACE` / `LPAD` / `RPAD` now cap at 16,777,216
characters per value.

**Everything else**

| | what changed |
|---|---|
| Nested procedure errors | `Procedure 'a': Procedure 'b': Procedure 'a': …` stacked a prefix per level, pushing the real cause off to the right. v1.47 fixed this for triggers only; the folding is now shared |
| Recursive user functions | Gave `Function 'f' does not exist. Did you mean 'IF'?` — saying a function that exists does not. It is refused **at `CREATE FUNCTION`**, naming the self-call |
| `DROP TABLE` on a materialized view | The table went but the registration stayed, so recreating it said "already exists" and `REFRESH` brought it back |
| `executeScript` warnings | `NO_WHERE` appears for a single statement but vanished in a script — **exactly when it is most needed**. Warnings are collected and surfaced in the console and a toast |
| `LATERAL` column names | A collision with a left column produced `x_v`; it now matches the result-set convention (`v` / `v_1`) |
| Procedure bodies | Only control-structure shapes were checked, so `BEGIN SELEKT 1; END` was created successfully and failed at `CALL`. The leading verb of each statement is checked at definition |
| `SHOW PROFILE` | Returned one row, so anything run before opening the panel pushed out what you wanted. `SHOW PROFILE 10` goes back ten (and the timings panel shows ten) |
| The read-only badge | `LuminaDB.readOnly(true)` left the status bar silent (only the SQL path refreshed it). A locked database now reads "read-only (fixed)" |
| CSV export | Built 6.2MB synchronously in 674ms, freezing the page. It yields every 5,000 rows |
| Share links | The warning was about length only, never that the values written in the SQL travel with it |
| Screen readers | `#schemaSearch` / `#resultFilter` had no name (a placeholder is not one). The top strip is a `<header>` so it can be reached as a landmark |
| lint | Skipped `js/worker/`, which shares the same global scope |
| CI | The v1.46 changelog said `cross-browser.mjs` was in CI. **It was not.** It is now, along with `bun run coverage`; the stale counts (53,400 / 47,449) are corrected |

**Five findings that were simply wrong**

- **`SHOW FUNCTIONS` omits user functions** — it does not. They appear as `DBL(x)` under
  `User-defined`; my check looked for an exact name match.
- **`MAXVALUE < START WITH` is accepted** — it is refused.
- **A negative-increment sequence has no lower bound check** — it has one; it returns NULL
  at `MINVALUE`.
- **`information_schema` mixes upper and lower case column names** — all thirteen views are
  consistently lowercase (I had read `TABLE_NAME:` in the engine source).
- **Query history is unbounded** — it is capped at 50.

**Four written down rather than changed**

- Two shapes for arrays: `ARRAY[1,2,3]` returns an array, while `ARRAY_AGG(...)` and a
  recursive CTE's `CYCLE ... USING` return a **JSON string**. Unifying them reaches too far
  across 47,451 tests, so it is recorded in DIVERGENCES.
- Table and column names fold to lowercase; the original spelling is not kept.
- `CHAR(0)` can produce a raw NUL in data.
- `CALL` returns only the last statement's result, and a `DECLARE HANDLER` body's `SELECT`
  is discarded.

**Verification**

```
real browser      53,407 / 53,407   PASS
SQL suites        47,451 / 47,451   PASS
fuzz              10,750 cases, 0 disagreements
bun run check / bun run lint        both green
coverage          239 of 283 engine functions (84%)
```

One self-inflicted break along the way: the code that writes the CSP hashes matched the
three characters `script-src` **inside the explanatory comment** first and destroyed the
`<meta>` tag, so the whole policy disappeared from the DOM. It now anchors on the meta tag,
and cannot make that mistake again.

---

### v1.47 — a third pass: Japanese data, and the write path

Fifty findings; forty-seven fixed. The two that mattered most: **the headline use
(import the CSV Excel wrote) was damaged for Japanese data**, and **write statements
never used an index**.

**Imported dates were not being treated as dates**

```
CSV: 2026/01/05, 2026/1/6, 2026/02/10
ORDER BY gives → 2026/01/05, 2026/02/10, 2026/1/6   ✗ string order
```

The import's type inference (`csvGuessType`) had **no DATE or INTEGER branch** — only
number, boolean, text. `YYYY/M/D`, which is what Excel writes, arrived as text, so
sorting was lexical and date functions did not apply. The engine reads `2026/1/6`
correctly; only the type inference was missing.

The DATE column itself was tightened to match: the column check accepted only the
zero-padded `YYYY-MM-DD`, so `SELECT DATE('2026/1/6')` worked while
`INSERT INTO t (d) VALUES ('2026/1/6')` failed — a restriction on one side only.

**Japanese headings appeared nowhere on screen**

Identifiers cannot contain Japanese, so the import renames headings to `col1` / `col2`
and keeps the original as a column comment. But **the results grid never read that
comment**, so a Japanese CSV produced a table showing only `col1 col2 col3`; the
original words were reachable only from the data dictionary. They now appear under
the column name.

The pivot builder had the same problem from the other direction, producing columns
named `v / v_2 / v_3` (sanitising `東京` to `[a-z0-9_]` leaves an empty string). The
alias stays, but the real value is shown beneath it, and the generated SQL carries
`-- 東京` so the mapping survives outside the app.

The schema editor gained a **description field**, so a name you want to read in your
own language has somewhere to live.

**Full-width punctuation gave no clue that it was the cause**

`SELECT COUNT（*）` and `name ＝ ’Alice’` come out of a Japanese IME constantly, and the
only answer was "the expression is malformed". The error hints were **looking at the
message alone**; they now also see the SQL, name the full-width characters found, and
offer a "convert to half-width" button (leaving string literals alone).

**`UPDATE` and `DELETE` never used an index**

200,000 rows, index on `g`, 20 runs each:

| | before | after |
|---|---|---|
| `SELECT ... WHERE g = 7` | 5ms | 5ms |
| `UPDATE ... WHERE g = 7` | 166ms | **8ms** |
| `DELETE ... WHERE g = …` | 1,031ms | **275ms** |
| `DELETE ... WHERE id = -1` (matches nothing) | 166ms | **7ms** |

`SELECT` used the index; writes always scanned every row. Worse, **a write that
matched nothing still copied the whole table** before checking.

DELETE had a second problem: after compacting rows it **rebuilt every index from
scratch**, re-reading each value (and re-resolving the string pool once per row for
text columns). Renumbering the existing entries is enough.

| single-row operation | before | after |
|---|---|---|
| `UPDATE` (500k rows) | 18.62ms | **0.02ms** |
| `DELETE` (200k rows) | 44.52ms | **2.88ms** |
| deleting 100 rows one at a time (100k) | 2,411ms | **121ms** |

**`NOT IN (subquery)` was 124× slower than `NOT EXISTS`**

A subquery returning 20,000 rows was **folded into the SQL text** as a value list —
a 129KB condition. Expression evaluation is text rewriting, so dozens of regexes ran
over it, and expressions above 4,000 characters are never cached. The values now go
into a per-statement registry addressed by number (condition text: 54 characters).

Correlated scalar subqueries (`(SELECT name FROM u WHERE u.id = t.id)`) still ran once
per outer row — the shape left behind when `EXISTS` was decorrelated last time. The
inner table is read once into a lookup.

| n=20,000 | before | after |
|---|---|---|
| `NOT IN (subquery)` | 730ms | **12ms** |
| correlated scalar subquery | 349ms | **13ms** |

**Returning a different answer without raising anything**

| | what changed |
|---|---|
| Qualifying a view | `SELECT vw.id FROM vw` gave `Column 'vw.id' not found`; so did `vw.*` and `JOIN vw ON vw.id`. It worked **only with an alias** — which closed off the natural way to join a view |
| Mutually recursive views | `a → b → a` could be created, then failed with `Table 'a' not found. Did you mean 'a'?`. Refused at creation |
| Alias vs DATE column | `SELECT DATE_TRUNC('month', date) AS date` became "Malformed expression" when `date` was a DATE column |
| `USING` / `NATURAL JOIN` | Returned the join column twice (`id` and `id_1`). It is one column, as in the standard |
| Character counting | `LENGTH` / `INSTR` used UTF-16 units while `SUBSTR` / `LEFT` used code points, so `SUBSTR(s, INSTR(s, x))` was off by one for `𠮷` and emoji. All code points now |
| Functions in `INSERT ... VALUES` | A failure became `Type mismatch: Cannot cast 'NEXTVAL(...)' to INTEGER` — the same expression in a `SELECT` reported the real reason |
| `JSON_EXTRACT` | `$.名前` silently returned NULL. A JSON key is not an identifier, so there was no reason to restrict it |
| `COMMENT ON` cleanup | Comments outlived `DROP TABLE`, so recreating the name **attached the old table's comments to the new columns** |
| `SHOW PROFILE` | Recorded itself as "the previous query", so opening the timings panel twice replaced what you wanted to see |
| `exportSQL()` | No leading `DROP TABLE IF EXISTS`, so re-importing into a fresh page failed on 6 of 8 statements (colliding with the three sample tables). Drop order now follows the foreign keys |
| Trigger cascades | Each level added another prefix, pushing the real cause off to the right |
| Named constraints | `DROP CONSTRAINT` would not accept the `fk_<table>_<column>` name the catalog itself prints |
| `TIME '10:00:00'` | The only typed literal that was missing |
| `LIMIT -1` | Reported as `Syntax error in FROM clause near '-1'`. Still refused, but by name |

**Work that could not be stopped, and space with no ceiling**

| | |
|---|---|
| Catastrophic regex backtracking | `'aaaa…a!' REGEXP '(a+)+$'` took 4.3 s, and `SET statement_timeout = 200` did not stop it (the limit is only checked between rows). A running match cannot be interrupted, so nested unbounded quantifiers are **refused** |
| Freezing while saving | Saving 420,000 rows left the page unresponsive for 617ms. It now yields between columns: **the longest uninterrupted block went 537ms → 153ms**, and the status bar says "Saving… (n columns)" |
| Column profile | No cap on rows or columns; 300k rows × 4 took 700ms. It samples 50,000 rows (**176ms → 23ms**) and says so |
| Undo history | Unbounded, holding a full copy of the text per step. Capped at 200 |
| Pivot filter box | Queried the real data on every keystroke |
| Saving during a transaction | Auto-save stops completely, and nothing said so |

**The reference (591 examples)**

Running every example, category by category, **44 failed**. The largest cause was in
the DDL section: `RENAME TABLE users TO renamed_tbl` **destroyed the sample table**, and
the following 12 examples failed with `Table 'users' not found`. Anyone working down
the list would conclude the engine was broken. Examples that alter the sample tables
now create a throwaway table first: **44 → 31** (the rest are order-dependent by
nature, like `COMMIT` needing `BEGIN`).

Two examples could **never** work against the shipped data
(`INSERT INTO users DEFAULT VALUES` — id is NOT NULL;
`REPLACE INTO users ... VALUES (1, …)` — orders references it).

**Tooling and docs**

- `tools/coverage.mjs` is new. It counts **which parts of the engine the 47,451 tests
  never reach** (per function; currently 84%). The three findings above about view
  qualification, `USING` join columns and `INSERT VALUES` errors were all on paths
  nothing had ever executed. `engine-io.js` stands out at 30%.
- `types/luminadb.d.ts` was 67 lines covering only `DatabaseEngine` / `Table` /
  `createDatabase`. Neither `LuminaDB.query(sql, params)` — which the README teaches —
  nor `worker` appeared at all, so from TypeScript they looked like APIs that did not exist.
- `db.executeQuery(sql, params)` leaked an internal TypeError
  (`null is not an object (evaluating 'strMap.forEach')`). The second argument is not
  a parameter object, and it now says so.
- `docs/DIVERGENCES.md` claimed backticks make `` `商品名` `` usable. **That is the
  opposite of the truth** (a line written in the previous pass). Non-ASCII identifiers
  are not supported; showing the stored column description on screen is this release's
  answer to that gap.
- lint's global-collision check explicitly skipped `js/tests/` — the suites share the
  same scope, so that was a blind spot (no actual collisions were found).

**Three left undone**

- **Allowing Japanese identifiers.** The identifier character class appears in 607
  places across the engine, and while expression evaluation is text rewriting, widening
  it all at once is not a fair trade against 47,451 tests. It belongs with the move to
  an AST. Showing the column description covers the practical gap instead.
- **The remaining 153ms of a save.** Serialising one column (`JSON.stringify` plus
  base64 of the typed arrays) is synchronous; going finer means splitting the
  serialisation itself or moving it to a worker.
- **`SUM` / `AVG` over an empty set returning 0** instead of the standard NULL —
  carried over from last time, still a decision to make.

---

### v1.46 — a second pass, about correctness rather than speed

Where v1.45 counted the slow paths, this one counted the places that return a
different answer without raising anything. Fifty findings; forty-six fixed.

**Dates came back a day early — in every timezone except UTC**

```
DATE('2026-03-01') → 2026-03-01   ← only the zero-padded ISO form was right
DATE('2026/03/01') → 2026-02-28   ✗
DATE('2026-3-1')   → 2026-02-28   ✗
DATE('03/01/2026') → 2026-02-28   ✗
```

Reproduced in Asia/Tokyo, Europe/Berlin and America/New_York; only UTC was correct.

`__date_parse` forced UTC by appending `Z`, but only for strings containing a `T`.
Everything else went to `new Date()`, whose parsing changes meaning with the spelling:
`2026-03-01` (ISO date-only) is read as **UTC**, `2026/03/01` as **local**. The readers
use `getUTCDate()`, so a local midnight became the previous day.

Nothing raised. A plausible wrong date came back. `YYYY/MM/DD` is what Excel writes and
what Japanese data mostly uses, so this surfaced as **every imported date being a day out**.

It now pulls the numbers out itself and builds with `Date.UTC()`. No date string is handed
to the host's parser, so `-` or `/`, padded or not, all mean the same day.

**`IN (:ids)` with an array silently returned nothing**

```js
LuminaDB.query('SELECT COUNT(*) c FROM w WHERE id IN (:ids)', { ids: [1, 3] })
// → [{ c: 0 }]   the array became the string '1,3', so it ran id IN ('1,3')
```

No error, no warning. After equality this is the most common parameterised shape.
Arrays now expand into a list of literals, and values with no defined conversion
(objects, functions) stop with an error that says what happened.

**Writes through `worker.exec()` were being discarded**

The worker holds a **copy** of the main thread's state, and the public API had none of
the guards the interface had. `LuminaDB.worker.exec('INSERT ...')` returned Success while
dropping the row unless `pull()` was called, and `worker.query()` answered from a stale
copy as if it were current.

- writes are refused by default; `{ allowWrites: true }` states the intent (and says `pull()` is needed)
- a query re-syncs first if the copy is behind
- but **not while the worker holds changes of its own** — syncing would erase them

**Empty catalog views lost their columns**

```
with no sequences: SELECT sequence_name FROM information_schema.sequences
                   → ERR Column 'sequence_name' not found.
create one        → 1 row
```

Real tables keep their columns when empty; `information_schema.*` was assembled from
rows, so no rows meant no columns. Three of the reference's own examples failed on this.
Each view now declares its columns and returns zero rows.

**CSV export passed formulas straight through**

A cell containing `=1+1` or `=HYPERLINK(...)` was written verbatim. The README makes
"import the CSV Excel wrote" the headline use — which means **the export lands in Excel
too**, and runs there. Strings starting `=` `+` `-` `@` now get a single leading tab.
Plain numeric text is excluded, so negative numbers stay numbers.

**Nothing reached assistive technology when a query ran**

Measured: success and failure were both **silent**. The only `aria-live` region was the
toast, which does not fire for a successful `SELECT`. Someone using a screen reader
pressed Ctrl+Enter and had to go looking for whether three rows came back or the table
was missing. A `role="status"` region now states the row count, the empty case, the
error, or the DML result in one sentence.

**Everything else**

| | what changed |
|---|---|
| `CAST(n AS BOOLEAN)` | Anything but 0 or 1 became NULL (so `CAST(COUNT(*) AS BOOLEAN)` went NULL at two rows). Non-zero is true |
| `SHOW INDEXES` | The primary key's index had an empty name. It is `PRIMARY` now (and `<table>_<col>_unique` for uniques) |
| Empty results | Lost their column headers. The engine returns `columns`; the grid was not reading it — so "wrong column name" and "genuinely no rows" looked identical |
| Completion | Needed a character typed first. **Ctrl+Space** now offers what is usable at the caret |
| Completion state | `currentSuggestions` kept the previous list after closing |
| Read-only | Nothing showed you were in it. A badge in the status bar, and the reference gained the example that turns it back off |
| Storage | Usage, quota and persistence are shown. `getStorageInfo()` existed; the interface had never read it |
| Persistence | `navigator.storage.persist()` was reachable only from the JS API. There is a button now — storage that is never requested can be evicted without warning |
| Saved queries | Names could collide. They are made unique |
| Close buttons | 13 `✕` buttons had no name; a screen reader read "✕ button" |
| Target size | 36 controls under 32px (smallest 18×12). Touch environments get a larger hit area |
| High contrast | There were no `forced-colors` / `prefers-contrast` rules at all |
| Printing | No `@media print`, so printing a result printed the sidebar and editor too |
| favicon | A 404 on every load. An SVG is embedded as a `data:` URL |
| Startup | `defer` on all 40 scripts. **DOMContentLoaded 891 ms → 416 ms** |
| English dictionary | 88 KB every Japanese reader paid for. Fetched only when English is chosen |
| Escaping | Five HTML escapers, **two of which dropped `'`**. Now one |
| Fuzzing | Dates (six spellings of the same day) and aggregates with NULLs added: **8,500 → 10,750 cases** |
| Docs | `docs/DIVERGENCES.md` (how this differs from other databases) and `docs/ARCHITECTURE.md` (a map of the internals); READMEs gained "what it is not for" and a where-to-look table |
| Tooling | `tools/i18n-prune.mjs` removes translations whose source text changed; lint watches for them, and 21 were cleared out |

**Four left undone**

- **`SUM` / `AVG` over an empty set returning 0** instead of the standard NULL.
  Moving to the standard breaks 168 tests and PIVOT's zero-fill depends on it. The harm
  is real — an outer-joined aggregate shows "no orders" as ¥0 — so it is written up in
  [docs/DIVERGENCES.md](../docs/DIVERGENCES.md) with the fix, and left as a decision.
- **`_executeSelectPlan` at 2,153 lines, `_compileConditionUncached` at 789.** What
  remains resists splitting because expression evaluation is text rewriting; that belongs
  with the move to an AST (written up in `docs/ARCHITECTURE.md`).
- **Running on other browsers.** `test/cross-browser.mjs` is in CI, but headless Firefox
  times out after 180 s on this machine, so it has not gone green yet. "Not installed" and
  "failed to launch" are now told apart.
- **Coverage measurement.** There is still no way to see what the 53,400 tests never reach
  (the empty-catalog path, for instance).

**Three findings that were simply wrong**

Three of the fifty were misreadings. Recorded so they are not chased again.

- **Reserved words unusable as column names** — they are usable. Backticks work for both
  `CREATE` and `SELECT` (and `order` works unquoted). `SELECT where FROM t` fails because
  `where` starts a clause, which is correct.
- **`<option>` labels untranslated in English** — they were always translated. They looked
  otherwise because a syntax error introduced while editing the dictionary had **emptied it
  entirely** (which is why lint now evaluates it).
- **The toast being the only notification channel** — `js/ui/console.js` wraps `showToast`
  and mirrors it into the console.

---

### v1.45 — fifty things found by reading the whole product at once

A sweep across the engine, the interface, storage, the build, the tests and the docs.
Fifty findings, fixed. Three of them are worth reading about.

**1. The artifact we ship still had the bug the source had already fixed**

`import 'luminadb'` resolves to `dist/luminadb.mjs`, which is generated from
`js/engine/*.js` and committed. Nobody regenerated it, so it sat three days behind.

| | a 4,000-row `INSERT ... VALUES` |
|---|---|
| the committed `dist` | **18,307 ms** |
| rebuilt from today's source | **21 ms** |

The quadratic multi-row INSERT (`_parseValueToken` scanned the whole `strMap` for every
value) was fixed in v1.38. **Only the build was still broken.** Source green, tests green,
and the thing we hand people 870× slower.

`bun tools/build-esm.mjs --check` now compares the bytes it would generate against the
bytes that are committed, and exits 1 when they differ. CI runs it first.

**2. Four shapes that were slow (measured on 200,000 rows)**

| shape | before | after | |
|---|---|---|---|
| `JOIN ... ON a.g = b.g AND a.id < 200` | 8,550 ms | **27 ms** | 316× |
| `WHERE g IN (…1,000 literals…)` | 4,232 ms | **24 ms** | 176× |
| `WHERE g IN (SELECT …)` | 4,293 ms | **38 ms** | 113× |
| `WHERE EXISTS (SELECT 1 … WHERE y.g = x.g AND y.v > 900)` | 17,989 ms | **39 ms** | 461× |

- **Predicates in `ON` are pushed down now.** Both the pushdown pass
  (`_splitPushdownWhere`) and index selection only ever looked at `WHERE`, so writing the
  same condition in `ON` cost you both. EXPLAIN admitted as much:
  `probe with a.g = b.g, then verify a.id < 200` — join 200,000 rows, then check.
  For an INNER join `ON` and `WHERE` mean the same thing, so single-table conjuncts move
  to `WHERE` *before* an index is chosen. Not for LEFT (its `ON` fails to match rather
  than removing rows) and not when a RIGHT/FULL join is anywhere in the query.
- **`IN` lists are hoisted out of the per-row function.** `__in` already promoted lists of
  32+ values to a `Set` keyed by the array — but the array was an **array literal inside
  the compiled expression**, rebuilt on every row. The WeakMap never hit once; a fresh Set
  was built per row. Lists made only of literals now live outside the function, so the
  machinery that was already there starts working.
- **Correlated `EXISTS` decorrelates in more shapes.** It only matched "the inner WHERE is
  exactly one equality", so one extra condition dropped it back to per-value execution.
  Real correlated EXISTS usually reads "is there a related row that also …", which means
  the shape that missed was the common one. The equality and the rest are separated now;
  the rest is answered by one inner query, and the set is built from that.
- **EXPLAIN's `Details` has a length cap.** A non-correlated `IN` subquery expands to a
  list of literals, so one cell held 1,000 values (6,000 characters).

`test/fuzz.mjs` checks the meaning did not change: 8,500 randomized cases compared against
a plain brute-force reference — joins across INNER/LEFT/RIGHT/FULL with single-side
conditions mixed into `ON`, and EXISTS across conditions, NULLs, aliases and `NOT`.
15% of values are NULL, because three-valued logic is where this breaks.

**3. Checks that looked like guards and were not**

- The last predicate of `V64Cov the command reference is translated too` was
  `![...INTENDED_JP].some(v => v.indexOf('{table}') !== -1)` — it **never looks at the
  string being checked**. If any dictionary value anywhere contains `{table}` it is always
  false, so the result was always an empty array: a test no missing translation could fail.
  One was in fact sailing through it.
- `bun run check:css` listed what was missing and then **always exited 0**, because 53 of
  our own class names show up as noise. Those are named explicitly now, and anything else
  fails the run.
- `test/run-suite.mjs` silently skipped any suite missing from its list. A suite in neither
  list now fails the run.

**Everything else**

| | what changed |
|---|---|
| License | MIT, stated (`LICENSE` added). Undecided meant nobody could legally use it |
| CI | GitHub Actions: generated-artifact drift → lint → 47,449 SQL tests → 53,400 in a real browser |
| lint | A dependency-free checker (`tools/lint.mjs`): raw control bytes, colliding globals, duplicate ids, which language an error is in, and that the English dictionary still parses |
| `?v=` | Stamped from a content hash (`tools/stamp-assets.mjs`). `js/main.js` had no version at all, so editing it left people on a cached copy |
| Binary in git | `js/ui/diff.js` held a raw NUL, so git treated it as binary — no diffs, no merges. Written as an escape now |
| CSP | `LuminaDB.html` ships one, including `connect-src 'none'`. There is no `fetch`/`XHR`/`WebSocket` anywhere in the product code, so "it never talks to the network" is now enforced rather than promised |
| Encryption, visible | The data panel says when saving has fallen back to plaintext. That happens on `http://192.168.x.x`, not on "old browsers" |
| Reset | Now also clears history, tabs, saved queries, parameter values and the key. It used to clear the snapshot store and claim it had deleted everything |
| Downloads | Stopped revoking the object URL immediately after `a.click()` (Firefox saves a 0-byte file) |
| `postMessage` | Replies go to the asking origin, never `*` |
| Report HTML | Escapes `'` as well, and carries a `default-src 'none'` CSP — it is a file people email |
| Esc | One handler (`js/ui/dismiss.js`). Five listeners used to react independently, so one Esc closed everything that was open |
| Modals | Collected from the HTML (`role="dialog"`, `data-autofocus`, `data-opens`). A modal missing from the hand-written list had no Esc and no focus trap |
| Inert background | The page behind an open modal is `inert`. `aria-modal` only declares intent; a screen reader could still walk the 500-plus elements behind it |
| Saving | Per-column encryption runs in parallel; the key is read first and only generated when absent |
| Other browsers | `test/cross-browser.mjs` (Playwright, Firefox and WebKit). The README claims four browsers; the tests only ever ran two |
| Storage errors | Go through i18n. In English they were the one place that answered in Japanese |
| Engine errors | Still English, with one line underneath in the interface language saying what to do next (13 of them) |
| Parameter values | Out of plaintext `localStorage` and into IndexedDB, encrypted with the same key as the tables. Anything an older version left in the clear is picked up and deleted on start |
| Slow queries | A query that took over 1.5 s on this machine goes to the worker automatically next time. It used to just tell you a better button existed |
| Rendered rows | Capped at 20,000. With "All" and half a million rows, scrolling to the bottom kept appending with nothing to drop them, and the tab died |
| CSV sniffing | Encoding is decided from the first 256 KB. It used to strictly decode the whole file, decode it again for real, then walk every character |
| Swallowed errors | An expression that throws still becomes NULL, but records `EXPR_EVAL_FAILED` as a warning. If you added a builtin and forgot to set `__sqlError`, its bug only ever showed as "the result is NULL" |
| Test index | `test/INDEX.md` is generated (76 suites, 811 sections). Suites are ordered by when they arrived, so there was no way to ask where a behaviour is covered |
| Long methods | `_compileConditionUncached` 858 → 789 lines, `_executeSelectPlan` 2,192 → 2,153. The stages that could be named were pulled out |

**A real defect this turned up**

In an editable grid, clicking a cell waits 220 ms before opening the detail view, so that the
first click of a double-click does not open it. That wait only checked whether editing had
started — so it survived running a different query, and **the detail for a cell that no longer
exists would rise up over whatever you were doing**. It is cancelled when the results are
redrawn now.

It had never surfaced because Esc used to close everything that was open, which cleaned it up
by accident. Fixing Esc to close one thing is what made a test fail and exposed it.

**A mine we laid ourselves, while doing this**

Collecting the modal list from the HTML changed what `topModal()` meant. It was supposed to
return the front-most modal; what it actually returned was *the last open one in the
hand-written array*, which happened to be the order we wanted. Switching to document order
put `cellModal` after `shortcutModal`, so opening the shortcut list and pressing Esc closed
`cellModal` instead. It tracks the real open order now.

---

### v1.44 — ten places real data gets stuck (one of them a defect)

If v1.43 was "can you find the feature", this is "does the work finish once you do".
Adds `test-suite-v73.js` (64 tests); 53,400 in total.

**The headline use case did not work with Japanese data**

The README says to drop a CSV in and aggregate it. With Japanese data that failed twice,
in a row, silently.

*Encoding.* Import used `reader.readAsText(file)` with no encoding. What Excel on Japanese
Windows writes for "Save as CSV" is CP932. Invalid bytes do not throw — they become U+FFFD.
So `商品名,数量 / 鉛筆,3` produced columns `___i__` / `____` holding `���M`, and the table
looked fine. `TextDecoder('shift_jis')` was in the browser all along, unused.

*Japanese headers.* Headers went through `replace(/[^a-z0-9_]/g, '_')`, so `商品名,数量,単価`
became `___,__,__` and import failed with `Duplicate column names in the CSV header.` —
they are not duplicated, there is simply not one usable character. The engine restricting
identifiers to `[A-Za-z0-9_]` is deliberate, so the interface has to bridge the gap.

Import now shows the first 20 rows **before** reading anything, with the detected encoding,
delimiter, column names and types all changeable in place. Dropped Japanese headers are kept
as `COMMENT ON COLUMN`, so the original names stay readable in the data dictionary.

Also in this release: preview what a write will change before running it; query parameters
(`:name` / `?`) with a value panel; `::` no longer mistaken for a named parameter; find and
replace, line numbers, bracket matching and typed completions in the editor; row numbers,
range selection with TSV copy, a selection summary and a NULL/empty distinction in the
result grid; pinning a result and diffing the next one against it; a pivot builder; a
self-contained HTML report; and a slow-query panel.

---

### v1.43 — rebuilding the path to the features (8 items)

Everything worked; much of it could not be reached.

- **A dark theme** (there were zero `dark:` classes). Generated mechanically from
  `css/tailwind.css` by `tools/build-dark.mjs`, so markup carries no dark variants. The few
  lines that resolve the theme run in `<head>`, before first paint, so nobody gets a white
  flash.
- **A command palette (Ctrl+K).** The symptom was an 18-line shortcut list: tables,
  actions, saved queries, history and examples are now searchable from one field.
- **Saved queries.** History holds 50 and pushes older ones out; named queries do not
  expire and travel inside the `.luminadb` file.
- **Charts.** You could write the aggregate and only ever read a column of numbers.
  Bar, line and pie over the same result, exportable as SVG or PNG.
- **Three additions to the result grid**: a per-column summary behind the `▾` (count, NULL
  rate, distinct values, min/max/mean, top values), draggable column widths, and
  right-click on a cell to filter by that value.
- **Errors say where.** A red underline on the offending token, matched at word boundaries
  so `'id'` does not underline part of `width`.

---

### v1.42 — one vocabulary, and the holes in the schema editor (8 items)

The find worth reading: **a safety net added in v1.39 misfired on exactly the most dangerous
operation.**

- **Emptying a column name in the schema editor dropped the column silently.** No error, no
  confirmation — the column and its data were simply gone after saving.
- **One long value broke the result grid.** A 400-character cell stretched its column to
  4,833px, pushing the third column off screen. Values are clipped now (`max-w-md`), with
  the full text one click away.
- **The vocabulary was not settled.** Export/エクスポート/書き出し and several others each
  appeared in more than one form. One word per concept, everywhere.

---

### v1.41 — how the screen is actually used (11 items)

- **Results had 35% of the window.** The editor was fixed-height and the grid got what was
  left.
- **The first minute had nothing in it.** Opening the page gave you an empty editor and no
  suggestion of what to type.
- **Rewriting every row looked exactly like success.** `UPDATE` without a `WHERE` returned
  the same green message as any other statement. Destructive DML now offers an undo.
- **The console looked identical** whether it held five ordinary lines, an error, or a
  whole-table delete — only the number changed.
- **Help could not be searched** by what you wanted to do, only by command name.

---

### v1.40 — a second pass over the experience (10 items), and two mines under it

- **Multi-row INSERT was quadratic** (up to 438× on this release's fixtures).
  `_parseValueToken` walked the entire `strMap` and built a `RegExp` per entry, for every
  value token: 10 columns × 400 rows = 4,000 literals took 3.2 s, 800 rows took 13.6 s.
  The same shape with numbers only took 5 ms, which is how the cause was found.
- **Sticky column headers had never worked.** They were stuck to a `div` that does not
  scroll, while the scrolling happened somewhere else.
- CSV import had a row ceiling; long operations gave no sign of progress; and an
  unfinished statement in the editor could be overwritten without warning.

---

### v1.39 — a full pass over the interface (18 items)

- **The sample data now declares types, a primary key and foreign keys**, so the ER diagram
  and the dictionary have something to show on first open.
- **Reaching the editor by keyboard took 24 tabs.** A skip link goes straight there.
- **Blue meant three different things** in the interface. It means one now.
- Text as small as 10px in Japanese, contrast failures, and focus rings suppressed by
  `outline-none` were all corrected.

---

### v1.38 — the seven items that had been left

- **An inverted index for full-text search**, so `MATCH ... AGAINST` stops scanning.
- **A cancellable background run on the worker**, so a long read does not freeze the tab.
- **Decimal arithmetic stays decimal inside expressions**, not only in `SUM`/`AVG`.
- **A correlated `EXISTS` decorrelates into a set lookup.**
- **Changed columns are saved instead of whole tables** — a 200,000-row, 4-column table
  took 86 ms and 12.3 MB to save after a one-column edit.
- **The SQL dump is built in pieces** rather than as one 5.5 MB string.
- Tailwind ships as a generated stylesheet, and an ESM build makes the engine importable.

---

### v1.37 — the work that scaled with the row count

- **Window frame aggregation was quadratic** — the largest fix here. Running totals and
  moving averages were unusable: `SUM(x) OVER (ORDER BY id)` took 101 ms at 2,000 rows,
  1,690 ms at 8,000 and **27,422 ms at 32,000**. It is 26 ms now. All 228 combinations of
  12 functions × 19 frame specifications were compared against the old implementation and
  match exactly.
- **`LIMIT` built every row and then threw them away**: 400,000 rows went from 164 ms to
  **8.8 ms**.
- **Range predicates are answered from the index**: `id > 199990` 21.4 → **2.4 ms**,
  `id BETWEEN 5 AND 20` 26.5 → **1.6 ms**.
- **`MIN`/`MAX` sorted everything** to read one end of it.
- **The string pool grew on every `UPDATE`** and never shrank, so inserts eventually failed
  at the 16.7 M entry ceiling.
- **`IN (subquery)` rebuilt its list per row.**
- **`EXPLAIN` estimates come from the indexes** instead of fixed selectivity guesses.

---

### v1.36 — query plans, numeric correctness, and payload size

Adds `test-suite-v65`–`v68` (407 tests); 53,064 in total.

**Joins and indexes — where the way you wrote it mattered by hundreds of times**

- **Composite-key equi-joins reach the hash join.** The test for it was a regular expression
  matching "exactly one `a.x = b.y`", so a single `AND` dropped the query to nested loops.
  The most ordinary join in a normalised schema took **16,330 ms** at 30,000 × 3,000 rows
  (`USING (k1, k2)`: 17,742 ms). Splitting on top-level `AND` and keeping the non-equality
  conjuncts as a verification step brings that to **81 ms / 59 ms**; a 200,000-row self-join
  with `x.id < y.id` goes 22,370 ms → **163 ms**. The hash is only a net for candidates —
  every candidate is still checked against the original `ON`, so answers do not change.
- **An index is used even when `WHERE` has conjuncts.** The index test was also anchored at
  both ends, so `WHERE id = 4242 AND g = 42` scanned 200,000 rows (23.9 → **2.3 ms**).
- **`ORDER BY ... LIMIT n` stops sorting everything** (112.9 → **44.4 ms**). `TOP n PERCENT`,
  `WITH TIES` and `DISTINCT ON` still need the full ordering.

**Numbers and time — where the answer was quietly wrong**

- **`SUM`/`AVG` add up in decimal.** 0.10 + 0.20 over a `DECIMAL(10,2)` column returned
  0.30000000000000004, so `SUM(price) = 0.30` was false. A thousand rows of 0.01 now come to
  exactly 10.00. Arithmetic inside expressions (`price * 3`) is still binary floating point.
- **Integers above 2^53 are no longer rounded silently.** `9007199254740993` was stored as
  `...992`. Anything carrying an external id — a Snowflake id, a Java long, an invoice
  number — broke the moment it arrived. Out-of-range values are refused with a pointer to
  `TEXT`, and `CAST` returns NULL rather than a rounded number.
- **`AT TIME ZONE` / `CONVERT_TZ` accept IANA names.** `'Asia/Tokyo'` used to fail with
  `Unknown time zone`. Offsets are resolved for the instant in question, so DST is right.

**Payload and operations**

- **Tests are no longer loaded by default.** All 72 suites were `<script>` tags in
  `LuminaDB.html`, so everyone who opened the page paid 62% of the payload for them
  (`js/tests` is 2.49 MB against 1.59 MB of product code). Opening the page now fetches
  **27 files / 1.53 MB** instead of 99 files / 4.02 MB.
- **Statements run from the interface get a 30-second default timeout.** JavaScript is
  single-threaded, so a Cancel button cannot interrupt a synchronous query — the click never
  gets processed. `SET statement_timeout = 0` removes it. The engine default stays 0.
- **`package.json`, type definitions and `index.mjs`** make the engine importable from
  Node/Bun. The browser path still needs no build.

**Other fixes**

- **Table options after the column list really were ignored.** The column list was cut with
  a greedy match, so `CREATE TABLE t (id INT) PARTITION BY RANGE (id)` left nothing behind
  it — which meant the warnings that say "accepted but not doing anything"
  (`NO_PARTITIONING`, `NO_SYSTEM_VERSIONING`, `TABLE_OPTIONS_IGNORED`) had never once fired.
- **Index lookups skipped type coercion for `INT` columns.** Index keys are raw values while
  the comparison coerces, and the correction only knew `'INTEGER'` and `'FLOAT'`. On a column
  declared `INT`, `WHERE g = '2'` returned 0 rows through the index and 2 rows through a scan.
- Composite-key separators written as raw NUL bytes became `\0` escapes — git decides
  text vs binary from NULs in the first 8000 bytes, and `test-suite-v18.js` had become a
  binary blob with no line history.
- Line endings normalised to LF and pinned in `.gitattributes`.

---
### v1.35 — Japanese / English UI, defaulting to Japanese

A **JP / EN** switch in the sidebar header changes the interface language.
The choice is kept in `localStorage`, so the next visit opens in the same language.
Adds `test-suite-v64.js` (34 tests); the suite now totals 52,655.

**How it works**

- **Japanese is the source text.** The HTML contains Japanese directly; English is substituted
  from a dictionary ([`js/ui/i18n-en.js`](../js/ui/i18n-en.js), 330 entries) only when English is selected.
  With JavaScript off, the page still reads.
- Dictionary keys **are the Japanese source strings**. Inventing separate key names would mean
  maintaining the HTML and the dictionary in parallel, and one of them would drift.
- Static text is picked up by walking the DOM. **An element whose children are only
  `<span>` / `<code>` / `<kbd>` is translated as a single unit (its innerHTML)**, so a sentence with
  markup in the middle never gets chopped into fragments.
- Text built in JavaScript goes through `i18nT('日本語')`. Arguments fill `{0}` placeholders —
  `i18nT('保存エラー: {0}', e.message)` — and **the translation may reorder them**
  (「{0} 表中 {1} 表を書き込み」 → "{1} of {0} tables written").
- Originals are stashed in a WeakMap before substitution, so switching back and forth is lossless.

**What is not translated**

| Subject | Reason |
| --- | --- |
| Table and column names, result cells, query history, the execution log, the ER diagram | That is the user's data, not interface text. Regions marked `data-i18n-skip` are never walked |
| SQL engine error messages | They are English already, and a database error is easier to search for when it does not change with a UI setting |
| Toasts already on screen | They are composed in the language current at the time; re-translating a past notification is meaningless |

**Traps hit along the way**

- Naming the translate function `t()` shadowed it wherever the codebase uses `t` for a table or a
  tab — a **silent `TypeError`**. `tr()` then collided with `<tr>` element variables, so it became `i18nT()`.
- An element that has been switched to English no longer looks Japanese, so **anything with a stored
  original must stay in scope regardless of its current language** — otherwise it can never go back.
- The dictionary is written with newlines for readability, but lookups use whitespace-collapsed keys.
  Without collapsed aliases, **only the multi-line SQL examples silently went untranslated**.

**New tests** (`test-suite-v64.js`) — Japanese is the default; the switch reaches `localStorage` and
`<html lang>`; **no Japanese remains in English mode** (checked mechanically across the main screen,
every modal, all five data-screen tabs, and the command reference); ja → en → ja restores the original;
five round trips leave it intact; `i18nT` argument substitution and fallback for unknown strings;
placeholder counts matching between source and translation; and table names, result cells and engine
errors staying untranslated.

### v1.34 — the save buttons moved into one screen, each with an explanation

The six buttons crowding the sidebar (`Save DB` / `Load DB` / `Clear DB` / `Open File` / `Save` / `Save As`)
moved into the data screen, where **each one now says what it does, where the data ends up, and whether it can be undone**.
Adds `test-suite-v63.js` (59 tests); the suite now totals 52,621.

**Why**

They were just names in a row, and **nothing told you which one actually keeps your data**.
`Save DB` writes inside this browser only; `Save` writes a file on disk — different lifetimes,
different portability, identical-looking buttons. Nor did the screen mention that everything
auto-saves a second later, so pressing any of them is usually unnecessary.

**What changed**

- The sidebar now has a single entry: "データ — 保存 / 読み込み / 入出力".
- The data screen went from three tabs to five; the two new ones hold what moved:
  - **This browser** — save now / load the saved state / wipe and reset. The intro explains that
    auto-save is running and that an IndexedDB store is invisible to other devices.
  - **File** — open / overwrite / save as. The open file's name is always shown, and browsers without
    the File System Access API are told the buttons fall back to a download and a file picker.
- **Save state is now visible**: a line in the sidebar turns amber while a save is pending and green once written.
  The data screen shows "いまのデータ: n tables / m rows" plus the last save's breakdown
  (how many tables were actually written, since saving is incremental).
- Because the buttons are one level deeper, there are now shortcuts: <kbd>Ctrl</kbd>+<kbd>S</kbd> saves to this
  browser, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> saves to a file (overwriting the open one).

**New tests** (`test-suite-v63.js`) — one entry point in the sidebar; all six moved controls reachable from the
modal; **every one of them carrying a heading and at least 30 characters of explanation**; the destructive action
rendered in red and stating that it cannot be undone; tabs and panes matching one-to-one; the save-state readout
tracking the actual data size; `Ctrl+S` suppressing the browser's own save dialog; and the original three tabs intact.

### v1.33 — the commands other databases have and LuminaDB was missing

Collects the spellings that stopped a real-world script with a syntax error and implements them:
**16 statements, 3 aggregates, and 18 scalar functions**.
Adds `test-suite-v62.js` (2,503 tests); the suite now totals 52,562.

```sql
-- Statements
CREATE DATABASE shop;  USE shop;  DROP DATABASE shop;        -- same namespace as SCHEMA
ALTER VIEW v_adults AS SELECT id, name FROM users WHERE age >= 18;
CREATE TEMPORARY VIEW v_tmp AS SELECT id FROM users;         -- never saved or exported
CREATE UNLOGGED TABLE staging (a INT);                       -- UNLOGGED accepted and ignored
CREATE INDEX idx ON users USING BTREE (name);                -- USING <method> accepted
EXPLAIN VERBOSE SELECT * FROM users;
SET @@session.sql_mode = 'strict';   RESET ALL;   RESET statement_timeout;
DO NEXTVAL('seq_id');                                        -- evaluate, discard the result
EXECUTE IMMEDIATE 'SELECT ? AS a' USING 7;                   -- run without PREPARE
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_daily;
PRAGMA foreign_keys = OFF;                                   -- same switch as SET FOREIGN_KEY_CHECKS
SHOW COLUMNS FROM users LIKE '%name%';   SHOW ENGINES;   SHOW CREATE INDEX idx;
DESCRIBE users age;                                          -- a single column
CHECKSUM TABLE users;   REPAIR TABLE users;
SELECT id FROM users ORDER BY age USING >;                   -- USING < / > mean ASC / DESC

-- Aggregates
SELECT EVERY(age >= 18) AS all_adult,                        -- alias of BOOL_AND (SQL standard)
       PRODUCT(qty) AS total,                                -- product of non-NULLs, else NULL
       APPROX_COUNT_DISTINCT(dept) AS depts                  -- returns the exact COUNT(DISTINCT)
  FROM users;

-- Scalar functions
SELECT BTRIM('xxhixx', 'x'), ENCODE('abc', 'base64'), ORD('あ'), UNISTR('\0041'),
       CONTAINS(name, 'a'), TIMEDIFF(t2, t1), YEARWEEK(hired), JULIAN_DAY(hired),
       PERIOD_ADD(202401, 3), PERIOD_DIFF(202406, 202401),
       CONVERT_TZ(ts, 'UTC', '+09:00'), LOCALTIME, LOCALTIMESTAMP,
       JSON_SEARCH(doc, 'one', 'alpha'), JSON_MERGE_PRESERVE(a, b),
       ARRAY_DISTINCT(xs), ARRAY_CAT(xs, ys), ARRAY_REVERSE(xs);
```

Decisions, and why:

| Decision | Reason |
| --- | --- |
| `CREATE DATABASE` / `USE` only record the name; `USE` of an unknown name is **rejected** | There is one schema, so nothing can really be created. Accepting silently would make later table references disagree with the script |
| `APPROX_COUNT_DISTINCT` returns the exact value | Everything is in memory, so approximation buys nothing. Only the spelling is offered for compatibility |
| `PRODUCT` returns `NULL` when there is no non-NULL value (unlike `SUM`, which returns 0) | "Nothing to multiply" has to stay distinguishable from a product of 1 |
| `LOCALTIME` / `LOCALTIMESTAMP` mean `NOW()` (MySQL semantics) | This differs from PostgreSQL's time-only `LOCALTIME`; the README says so explicitly |
| `BTRIM(s, NULL)` is `NULL`; `BTRIM(s)` trims whitespace | An omitted argument and an explicit NULL are different things (same strictness as PostgreSQL) |
| Keyword arguments of `ENCODE` / `JSON_SEARCH` / `CONVERT_TZ` are **validated at compile time** | A runtime throw is swallowed by the per-row catch and would silently become NULL (same treatment as `AT TIME ZONE`) |
| A `TEMPORARY VIEW` is excluded from IndexedDB saves and SQL export | Matches temporary tables. Calling it session-only and then saving it would be a lie |
| `RESET ALL` leaves `read_only` alone | Otherwise `RESET` would lift the guard that protects a publicly exposed database; only `SET read_only = OFF` may do that |

### v1.32 — the unusual-query-shape sweep, and the defect it found

Adds ~8,800 tests (`test-suite-v57.js` … `v61.js`) that mechanically build the shapes people
rarely write but the engine still has to handle: deep nesting, extreme width, degenerate data,
edge values, and colliding names. The suite now totals 50,059 tests.

| Symptom | Fix |
| --- | --- |
| Filtering a **view** with a row constructor (`SELECT ... FROM view WHERE (a, b) IN ((1, 2))`) failed with an unrelated "CTE column list has 2 names but the query returns 3 columns". After the view was inlined as `FROM (SELECT ...)`, the following `WHERE` was read as the **derived table's alias** and `(a, b)` as its **column list** | Never accept a clause keyword (`WHERE` / `GROUP` / `ORDER` / `JOIN` …) as the alias of a derived table |

**New tests**

- **v57 depth and width** — derived tables, CTE chains, functions, parentheses, `CASE` and subqueries
  nested one level at a time up to 80; select items, `IN` lists, operator chains, `WHEN` branches,
  `ORDER BY` keys and joined tables widened one at a time up to 320.
- **v58 degenerate data and boundaries** — 11 table shapes (0 rows, 1 row, all NULL, all identical,
  all duplicates, all negative, two values, one value with the rest NULL, …) against aggregates,
  grouping, a 15 × 15 `LIMIT` × `OFFSET` grid, 42 predicates, ordering, joins, set operations and
  18 window functions, with expected values from a JavaScript model.
- **v59 clause and scope interactions** — subqueries in 17 positions × 7 forms, name collisions,
  simultaneous clauses, correlation position, unusual join conditions, windows with `GROUP BY` / `QUALIFY`.
- **v60 extreme values and types** — overflow, negative zero, integer limits, tiny values, surrogate
  pairs, control characters, very long strings, dates from 1900 to 2999, mixed types, unusual JSON,
  rounding and precision.
- **v61 invariance across execution conditions** — the same 56 queries under six index configurations,
  four insertion orders, inside/outside transactions, through views / temp tables / CTEs, and with a
  warm expression cache; the answer must not change.

### v1.31 — defects found by the writing-style sweep

Written while adding ~11,200 tests (`test-suite-v51.js` … `v56.js`) that send the *same* query
in many different spellings and require the result not to change by a single character.
These are the hardest defects to notice: reformat the SQL and the answer changes.

**Silently wrong answers after nothing but reformatting**

| Symptom | Fix |
| --- | --- |
| Writing a SELECT item across lines (`SELECT id, sal *\n2 + 1 AS x`) **dropped the first half of the expression** — that example returned `3` for every row. The alias-splitting regex was not anchored at the start, and `.` does not match a newline, so it matched from after the newline | Anchor the match and accept any character |
| A **multi-line `CASE`** returned wrong values: `THEN 'hi'\nELSE 'lo'` matched no WHEN branch at all (every row got `'lo'`), and `ELSE 'lo'\nEND` lost the ELSE entirely (every row got `NULL`) | Parse `WHEN` / `ELSE` with newline-aware patterns |
| **A newline inside `OVER (...)`** raised "a window function must be the whole select item", and `ORDER BY sal\nDESC` **silently ignored the `DESC`**, changing the ordering | Parse the window call and its `PARTITION BY` / `ORDER BY` with newline-aware patterns |
| `GROUP_CONCAT(name ORDER\nBY id ...)` treated the `ORDER BY` as part of the argument | Match multi-word keywords with `\s+` between the words |
| `WHERE base-table predicate AND joined-table predicate OR other` **silently dropped rows**: predicate push-down had lost its "never split when a top-level `OR` is present" guard, because a method of the same name in another file overrode it | Give the two helpers distinct names so the guarded implementation is the one used |
| `CONSTRAINT pk_x PRIMARY KEY (id)` — a **named primary key** — was parsed as a column definition, adding a phantom `constraint` column and breaking the table (every later `INSERT` failed with "column count doesn't match") | Accept the named table-level form (`UNIQUE` / `CHECK` / `FOREIGN KEY` already did) |

**Valid SQL that was rejected**

| Spelling | Fix |
| --- | --- |
| `COUNT(*) FILTER ( WHERE c)` (whitespace or a newline after the opening parenthesis) | Only take a `WHERE` at paren depth 0 as the statement's `WHERE` |
| `ABS (x)` / `COUNT (\n *\n )` (space between the function name and the parenthesis), which produced the nonsensical "Function 'ABS' does not exist. Did you mean 'ABS'?" | Close the gap before mapping names, except after syntax keywords (`IN` / `EXISTS` / `NOT` …) |
| `name LIKE '%' \|\| key \|\| '%'` / `LIKE CONCAT('A', '%')` / `LIKE pat_col` / `LIKE ('A%')` | Allow an expression on the right of `LIKE` / `ILIKE` (previously only a string literal or a subquery) |
| `CAST(SUBSTRING(CAST(d AS TEXT), 1, 4) AS INT)` (casts nested more than one level deep) | Fold from the inside out using balanced-parenthesis scanning instead of a depth-limited regex |
| `WHERE x IS NOT DISTINCT FROM e.col` inside a correlated subquery | Blank out the `FROM`s that are not clause separators (`IS DISTINCT FROM`, `EXTRACT(… FROM …)`, `TRIM(… FROM …)`) before looking for outer references |
| `FROM t, cte` (a CTE in a comma-separated FROM list) | Resolve CTE references in the comma-separated items of the FROM clause too |
| `WHERE d BETWEEN '2021-01-01' AND '2022-12-31'` on a joined table's column | Do not count the `AND` of `BETWEEN … AND …` as a separator when splitting for push-down |
| `RANK() OVER (PARTITION BY c.tier …) … GROUP BY c.tier` (qualified partition key) | Aggregated rows only carry unqualified output names, so drop the qualifier |
| `OVER (ORDER BY SUM(x) DESC NULLS LAST)` over `GROUP BY` results | Strip a trailing `NULLS FIRST\|LAST` as well before taking the expression |

**Test-side cleanup**

- The scaffolding every suite had been repeating (test registration, result extraction, value
  comparison, literal-safe text transforms, model builders, fixture teardown) now lives in
  [`js/tests/test-helpers.js`](../js/tests/test-helpers.js) as `makeTestKit()`.
  **45 of the 60 suites now use it**, removing over 400 lines of copied helpers. Older suites take
  the helpers under their original names (`const { T, check: push, err, t: fn } = makeTestKit('V20');`),
  so their bodies read exactly as before. Deliberately different implementations (v16's `sum`,
  v23's `val`, v35's `col`, v40's `expectNear`) stay local to their suites.
- For the suites that list their tests as array literals (`test-suite.js`, `v2`–`v12`, …), the same file
  now provides the factories `errCase` / `okCase` / `successCase` / `valCase`. **232 definitions** for
  "this statement must be rejected" and "this statement returns `Result: 'Success'`" collapsed into
  one-line calls, so error-message matching (case-insensitive substring) is now uniform across suites.
- Added a permanent single-suite runner, [`test/run-suite.mjs`](../test/run-suite.mjs)
  (`bun test/run-suite.mjs v51` / `all`). SQL-only suites finish in tens of seconds — about a second for
  a single suite — so the loop is: touch the engine, run this, confirm in the real browser at the end.

### v1.30 — defects found by the full-command sweep

Written while adding ~9,900 tests (`test-suite-v43.js` … `v50.js`) that sweep every implemented
command — the 296 functions `SHOW FUNCTIONS` reports plus every statement-level command.
Regressions live in `test-suite-v49.js`.

**Silently wrong answers**

| Symptom | Fix |
| --- | --- |
| `NULL AND FALSE` returned NULL and `NULL OR FALSE` returned FALSE (SQL says FALSE and NULL). `AND`/`OR` compiled straight to JS `&&`/`||`, so the answer diverged **only when the left operand was NULL**. Wrapped in `NOT`, the truth flipped and rows that should have been excluded passed `WHERE` | Added `__and3` / `__or3` and fold both operators as three-valued logic. The right operand is passed as a function so it is not evaluated when the left one already decides (correlated subqueries are not run needlessly) |
| `-1 BETWEEN 0 AND 10` returned `-1` and `-1 IN (0,1,2)` returned `-1`. A signed, parenthesised, or arithmetic left operand produced a number instead of a boolean — and in `WHERE`, `-1` is truthy, so the row passed | `BETWEEN` / `IN` now take their left operand as a chain of operands joined by arithmetic operators |
| `SQRT(-1)`, `ASIN(2)`, `MOD(1,0)`, `EXP(1000)` returned **NaN or Infinity**. Those serialize as `null` in JSON yet are not caught by `IS NULL`, are counted by `COUNT`, and are skipped by `SUM` | Non-finite numbers are normalized to NULL, as every real database does. A `FLOAT` column also rejects an overflowing value |
| `ROUND(x, NULL)` / `TRUNC` / `TRUNCATE` returned a rounded value; `LEFT(s, NULL)` / `RIGHT` / `LPAD` / `RPAD` returned an empty string | A NULL scale or length yields NULL |
| A column declared `DATE` kept the time part and read back as `'2024-03-15 00:00:00'`, while `CAST(x AS DATE)` returns the date only — the same date appeared in two spellings | A `DATE` column truncates to the day on write and reads back as a date. Use `TIMESTAMP` / `DATETIME` when the time matters |
| `INT` / `BIGINT` / `SMALLINT` columns skipped type checking entirely and accepted fractions and text (only the exact spelling `INTEGER` was checked). `''` stored into a `VARCHAR` column became NULL, while `TEXT` kept `''` | The declared type is normalized to a canonical kind before checking |
| `COUNT(a, b)` silently dropped the extra argument and `NTILE()` put every row in bucket 1. Functions missing from the arity table (e.g. `WIDTH_BUCKET(1,0,10)`) returned NULL instead of reporting the wrong count | Arity checks added for `COUNT` and window functions, plus 60+ entries added to the table |
| `TO_CHAR(ts, 'DD')` alone returned NULL (`'DD-MM'` worked). `D` and `G` are also numeric-format characters, so `'DD'` was routed to the number formatter | A non-numeric value is formatted as a date |
| `CAST(x AS INTEGR)` and other misspellings **succeeded without converting anything** | Unknown type names are rejected (names from `CREATE DOMAIN` / `CREATE TYPE` resolve to their base type) |
| `INITCAP('a,b,c')` gave `'A,b,c'` and `INITCAP('foo-bar')` gave `'Foo-bar'` | Words are separated by any non-alphanumeric character, as in PostgreSQL and Oracle |
| `SET NEW.col = ...` in a `BEFORE INSERT` / `BEFORE UPDATE` trigger **did nothing** — the left side was substituted with the current value and the statement discarded | The assignment is applied to the row about to be written |
| `CREATE TABLE t (a INT, a INT)` succeeded and produced a table with fewer columns than declared | Duplicate column names are rejected |
| An empty `CREATE TABLE AS SELECT` / `SELECT INTO` **lost its columns** | Columns are created from the output column names even with zero rows |
| An `OVER` clause nested two levels deep (`PARTITION BY CONCAT(a, CAST(x AS TEXT))`) was cut short, and `OVER (ORDER BY CAST(x AS TEXT))` reported unbalanced parentheses | `OVER (...)` is extracted by counting parenthesis depth, and `ORDER BY` items inside it are no longer split on whitespace — only a trailing `ASC`/`DESC`/`NULLS ...` is stripped |

**Errors that are now reported**

| Symptom | Fix |
| --- | --- |
| Every runtime error inside an expression was flattened to NULL — **including errors raised deliberately** | Exceptions marked `__sqlError`, and the statement timeout, propagate instead of being flattened |
| `DATE_TRUNC('fortnight', d)` and `DATE_PART('dayofyear', d)` silently returned NULL | An unrecognized unit is reported along with the units that are accepted |
| `DATEPART(bogus, d)` produced "Function 'DATEPART' does not exist. Did you mean 'DATEPART'?" — suggesting itself | The offending unit is named |
| `LAG(id)` without `OVER` reported "Column 'lag' not found" | Window functions report that an `OVER` clause is required |
| `INSERT INTO t (cols) WITH c AS (...) SELECT ...` reported "more than 1 row" | A `WITH` clause placed after `INSERT` is expanded too |

### v1.29 — defects found by the exhaustive test sweep

Found while adding ~10,000 generated tests (`test-suite-v36.js` – `v41.js`) built from column × operator × literal
matrices. Regressions live in `test-suite-v42.js` (44 cases).

| Symptom | Fix |
| --- | --- |
| String literals inside a `CROSS APPLY` / `LATERAL` body were lost, so the predicate failed at runtime and the query silently returned 0 rows (numeric-only predicates worked, which made it hard to spot) | Run the body with the same string table used to mask the statement, and mask substituted correlation values that are strings |
| `SELECT a.id AS id FROM a JOIN b ON …` was rejected as an ambiguous column. An alias is an output name, not a column reference | Check ambiguity against the select list with aliases stripped, and exempt output names in `HAVING` / `ORDER BY` / `QUALIFY` |
| `ROWS` frames were refused over `GROUP BY` output, so the classic running total over group sums (`SUM(SUM(v)) OVER (ORDER BY g ROWS UNBOUNDED PRECEDING)`) could not be written | Evaluate `ROWS` frames over the aggregated rows too. `RANGE` / `GROUPS` still need peer logic and remain refused (with a message that says so) |
| A derived table or CTE that returned no rows lost its columns, so `SELECT SUM(v) FROM (SELECT v FROM t WHERE false) z` failed with "column v not found" | Carry the projected column names on the result and create the columns even when there are no rows |

---

### Added in v1.14

In a browser, a query blocks the UI thread and the database shares the page's privilege space. These five features address exactly that.

| Feature | Why it matters | SQL | JS API |
|---------|----------------|-----|--------|
| **Statement timeout** | A runaway query can no longer freeze the page | `SET statement_timeout = 500` | `LuminaDB.timeout(500)` |
| **Read-only mode** | Expose the database safely to an iframe or third-party script | `SET read_only = ON` | `LuminaDB.readOnly(true, { lock: true })` |
| **Snapshots** | In-memory time travel — get back to a known good state | `CREATE / RESTORE / DROP SNAPSHOT s` | `LuminaDB.snapshot('s')` / `restore('s')` |
| **Live queries** | Keep the UI in sync with writes | — | `LuminaDB.subscribe(sql, rows => ...)` |
| **Profile & slow-query log** | See which queries actually cost you | `SHOW PROFILE` / `SHOW SLOW QUERIES` | `LuminaDB.profile()` / `slowQueries()` |

### Added in v1.15 — the three things a browser database really needs

| Feature | Problem it solves | API |
|---------|-------------------|-----|
| **Worker execution** | Queries own the UI thread; a heavy aggregate freezes the page | `LuminaDB.worker.*` — runs on a replica in a separate thread, optionally written back |
| **Schema migrations** | Old schemas live forever on users' devices | `LuminaDB.migrate([...])` + `PRAGMA user_version` |
| **Backup import/export** | IndexedDB disappears with the browser profile | `LuminaDB.download()` / `backup()` / `restoreBackup()` |

```js
// 1. Run the heavy query off the UI thread — the page stays responsive
await LuminaDB.worker.start();
await LuminaDB.worker.sync();                        // copy the current DB into the worker
const r = await LuminaDB.worker.query('SELECT g, COUNT(*) FROM big GROUP BY g');
await LuminaDB.worker.pull();                        // write worker-side changes back
LuminaDB.worker.stop();

// 2. Apply only what is missing; a failure rolls the whole run back via a snapshot
LuminaDB.migrate([
  { version: 1, up: 'CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)' },
  { version: 2, up: 'ALTER TABLE notes ADD COLUMN tag TEXT' },
  { version: 3, up: api => api.exec("INSERT INTO notes (id, body) VALUES (1, 'hello')") }
]);
// → { applied: [1, 2, 3], from: 0, to: 3 }

// 3. Round-trip the complete state (schema, data, views, functions, version) as one file
LuminaDB.download('mydb.json');
LuminaDB.restoreBackup(await file.text());
```

Saves are now serialized with the **Web Locks API**; optimistic locking alone still left a
window between reading the version and writing it back.

### Added in v1.16 — three more browser-database essentials

| Feature | Problem it solves | API |
|---------|-------------------|-----|
| **Incremental persistence** | Changing one row re-serialized and re-encrypted the entire database | Automatic, per table (`LuminaDB.saveStats()` shows the breakdown) |
| **Batched reads** | `rows()` materializes everything, which breaks on large tables | `LuminaDB.eachBatch()` / `LuminaDB.cursor()` |
| **Cross-tab follow & unload guard** | You never notice another tab's writes; you close with unsaved work | `LuminaDB.autoReload(true)` plus an automatic `beforeunload` guard |

Each table carries a `version:rowCount:capacity` fingerprint, and tables whose fingerprint is
unchanged are not rewritten. Measured on a 60,000-row database: a full first save takes 25 ms,
while a save after touching one small table takes **2 ms** (a no-op save is 1 ms, 0 tables written).

### v1.26 — quoted identifiers, nested GROUPING SETS, complete dumps

This release closes the two items v1.25 listed as unsupported, and fixes a gap in the SQL dump.

```sql
-- 1. Backticks make reserved words usable as identifiers (MySQL style)
CREATE TABLE t (`order` INTEGER, `select` TEXT);
SELECT `order`, `select` FROM t WHERE `order` = 1;
-- Up to v1.25 backticks passed straight through, so a column really named `order`
-- was created, and `col name` was truncated to `col — silently wrong either way
CREATE TABLE t (`col name` INTEGER);   -- names that cannot be identifiers are now refused
CREATE TABLE "my tbl" (a INT);         -- double quotes are strings; the error points at backticks

-- 2. GROUPING SETS may contain ROLLUP / CUBE / nested GROUPING SETS
SELECT a, SUM(v) FROM t GROUP BY GROUPING SETS (ROLLUP(a));
SELECT a, b, SUM(v) FROM t GROUP BY GROUPING SETS ((a,b), ROLLUP(a));
-- Up to v1.25 this failed with "Function 'ROLLUP' does not exist."
```

**3. The SQL dump is now a complete schema backup.** `Export SQL` emitted only tables, data, indexes,
views and sequences — it **silently dropped triggers, user-defined functions, procedures and comments**.
All of them are now included, indexes are written under their registered names, and implicit
PRIMARY KEY / UNIQUE indexes are no longer duplicated. A test replays a dump into an empty database
and checks every object came back.

**UI: a right-click menu on the schema tree.** Actions that previously required hand-written SQL are now
one click away — browse the first 100 rows, count rows, show the DDL, list columns, open the column
profile, edit the schema, copy the table name, or drop the table. Dropping only stages the statement in
the editor rather than running it, since it cannot be undone.

### v1.25 — NULL in arithmetic, DATE vs DATETIME, default window frames

This release clears the three items v1.24 explicitly left open. All three produced **wrong values without any error**.

```sql
-- 1. Arithmetic propagates NULL (up to v1.24, JS turned NULL into 0)
SELECT amt * qty, amt - qty, -qty FROM s;   -- every one is NULL when qty is NULL
SELECT AVG(amt*qty), MIN(amt*qty), COUNT(amt*qty) FROM s;
--   old: 366.67 / 0 / 3   ← a NULL-derived 0 won MIN and inflated the AVG denominator
--   new: 550    / 200 / 2
SELECT 10 / 0, 10 % 0;    -- old: Infinity / NaN → new: NULL (as MySQL does)

-- 2. DATE is date-only; DATETIME / TIMESTAMP keep the time
SELECT CAST('2026-01-02 13:45:00' AS DATE);       -- 2026-01-02 (the time used to survive)
SELECT CAST('2026-01-02 13:45:00' AS DATETIME);   -- 2026-01-02 13:45:00
SELECT CAST(at AS DATE) AS d, COUNT(*) FROM events GROUP BY CAST(at AS DATE);  -- daily grouping works
-- Comparisons use the instant rather than the string, so different spellings still match
SELECT DATE '2026-01-02' = TIMESTAMP '2026-01-02 00:00:00';   -- true

-- 3. An OVER clause with only ORDER BY defaults to RANGE ... CURRENT ROW (the standard)
SELECT day, SUM(amt) OVER (ORDER BY day) FROM sales;
--   old: 10, 30, 35 (row-by-row, i.e. ROWS — partial totals showed inside a day)
--   new: 30, 30, 35 (peer rows share one value)
-- Ask for the whole partition explicitly, as you would in any other database
SELECT LAST_VALUE(x) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) FROM t;
```

Also fixed:

```sql
-- ON DELETE / ON UPDATE SET DEFAULT was not recognised and silently degraded to RESTRICT
CREATE TABLE c (id INT, pid INT DEFAULT 9, FOREIGN KEY (pid) REFERENCES p(id) ON DELETE SET DEFAULT);
DELETE FROM p WHERE id = 1;   -- c.pid returns to 9 (the delete used to be rejected)

-- COMMENT ON was missing from the undo log and survived a ROLLBACK
BEGIN; COMMENT ON TABLE t IS 'x'; ROLLBACK;   -- the previous comment is restored
```

**UI: a per-statement time limit** (30 s by default). A query holds the UI thread in a browser database,
so one mistyped join can freeze the tab forever. Change or remove it from the transaction bar; the choice is remembered.

### v1.24 — three-valued NULL logic, and a tidier data panel

The heart of v1.24 is **NULL handling**. Up to v1.23 SQL expressions compiled straight to JavaScript
operators, and JS coerces `null` to 0 in numeric contexts and makes `null === null` true — so queries
**returned the wrong rows without raising anything**.

```sql
-- behaviour up to v1.23 → behaviour in v1.24
SELECT * FROM t WHERE v < 100;      -- NULL rows were returned      → they are not
SELECT * FROM t WHERE v >= 0;       -- same                          → they are not
SELECT * FROM t WHERE v = NULL;     -- matched the NULL rows         → 0 rows (UNKNOWN)
SELECT * FROM t WHERE v <> 10;      -- included NULL rows            → excludes them
SELECT * FROM t WHERE NOT (v = 10); -- included NULL rows            → excludes them
SELECT * FROM t WHERE v BETWEEN -5 AND 5;   -- NULL rows leaked in   → 0 rows
SELECT * FROM t WHERE v NOT IN (10, NULL);  -- returned rows         → 0 rows (per the standard)
SELECT * FROM t WHERE s NOT LIKE 'x';       -- included NULL rows    → excludes them
SELECT NULL = NULL, 1 = NULL;               -- true, false           → NULL, NULL

-- CHECK constraints are three-valued too: UNKNOWN is not a violation
CREATE TABLE t (a INT, b INT CHECK (b > 0));
INSERT INTO t (a) VALUES (1);   -- always failed up to v1.23 → accepted
INSERT INTO t VALUES (2, -1);   -- a real violation is still rejected

-- Anti-joins no longer collapse on NULL
SELECT o.id FROM orders o WHERE NOT EXISTS (SELECT 1 FROM coupons c WHERE c.code = o.coupon);
```

`IS NULL`, `IS NOT NULL` and `IS UNKNOWN` are predicates rather than comparisons, so they still return booleans.

Other fixes:

```sql
-- Outer joins dropped the unmatched side's columns entirely (rows with different shapes)
SELECT * FROM a LEFT JOIN b ON a.k = b.bk;   -- unmatched rows now carry NULLs

-- ALTER TABLE accepts parameterised types and dialect aliases
ALTER TABLE t MODIFY COLUMN a VARCHAR(50);   -- was a syntax error up to v1.23
ALTER TABLE t MODIFY COLUMN b DECIMAL(12,4);

-- Table names starting with '__' are reserved (they used to be created and then silently
-- swallowed by the internal catalog on save)
CREATE TABLE __secret (a INT);   -- explicitly refused
```

JS API:

- `LuminaDB.transaction()` given an **async** callback committed before the callback's writes ran (no atomicity, exceptions lost). It is now refused with a clear message.
- `LuminaDB.insert()` / `upsert()` / `importJSON()` used **only the first row's keys** as the column list and silently dropped fields that appeared later. They now use the union of every row's keys.

UI: the four unlabelled sidebar buttons (**Export SQL / Import SQL / Import CSV / Test Data**) are now a
single **Data** button opening a tabbed panel that explains each operation (`Ctrl+Shift+D`). SQL import
lists the statements that failed and why; CSV import uses the RFC 4180 parser (quoted commas and
newlines), can create a new table from the header, can replace existing rows, and accepts drag & drop.

### Fixed in v1.23 — silently wrong results

v1.23 is mostly about places that **returned a wrong answer instead of raising an error**.

```sql
-- Aliases: trailing alias without AS, and quoted aliases (both used to leak a raw JS error)
SELECT id x, COUNT(*) c FROM users GROUP BY id;
SELECT id AS "row id", name AS "名前" FROM users;   -- the column used to be named __STR_0__

-- Qualified star
SELECT u.* FROM users u JOIN orders o ON u.id = o.user_id;

-- Duplicate output names: later columns used to silently overwrite earlier ones (data was lost)
SELECT u.name, p.name FROM users u JOIN products p ON 1=1;   -- name, name_1
SELECT * FROM users u JOIN products p ON 1=1;                -- id, name, age, id_1, name_1, ...

-- Parenthesised set-operation branches (previously a syntax error)
(SELECT id FROM users WHERE id < 3) UNION (SELECT id FROM users WHERE id > 8);

-- Scalar functions that used to return a wrong value without complaining
SELECT LTRIM('xxhixx', 'x');        -- hixx   (the second argument was ignored)
SELECT SUBSTRING('abcdef', -3);     -- def    (negative start positions did nothing)
SELECT LPAD('abcdef', 3, '-');      -- abc    (longer strings were not truncated)
SELECT HEX('あ');                    -- E38182 (UTF-16 units were squeezed into one byte)
SELECT UNHEX(HEX('あ'));             -- あ     (the round trip was broken)
SELECT TO_TIMESTAMP(1700000000);    -- 2023-11-14 (the argument was read as milliseconds)
SELECT AGE(DATE '2020-01-01');      -- positive interval (the sign was inverted)
SELECT REGEXP_SUBSTR('a1b2c3', '[0-9]', 1, 2);   -- 2 (position/occurrence were ignored)

-- SHA-2 family added
SELECT SHA256('abc'), SHA224('abc'), SHA2('abc', 256);

-- Schema changes: metadata now follows a rename
CREATE TABLE t (a INT, b INT, c INT GENERATED ALWAYS AS (b * 2), CHECK (b > 0));
ALTER TABLE t RENAME COLUMN b TO b2;   -- generated expression, CHECK text, column order and
                                       -- index names all follow. Previously they did not, and
                                       -- the table became impossible to insert into.

-- A composite UNIQUE INDEX constrains the tuple, not each column
CREATE UNIQUE INDEX ux ON t (a, b2);   -- (1,2) and (1,3) can now coexist

-- Unknown columns in an INSERT list are rejected (they used to be created silently)
INSERT INTO users (id, nmae) VALUES (1, 'x');   -- Column 'nmae' not found. Did you mean 'name'?

-- Multiple ALTER TABLE actions / INSERT OR <action>
ALTER TABLE t ADD COLUMN d INT, ADD COLUMN e TEXT;
INSERT OR REPLACE INTO t (a) VALUES (1);   -- REPLACE / IGNORE / ABORT / FAIL / ROLLBACK
```

Error messages improved too:

| Input | Up to v1.22 | v1.23 |
|-------|-------------|-------|
| `SELECT LENGHT('abc')` | `Column 'lenght' not found.` | `Function 'LENGHT' does not exist. Did you mean 'LENGTH'?` |
| `SELECT (1+2 FROM t` | `Unexpected token ';'. Expected ')' to end a compound expression.` (raw JS wording) | `Malformed expression: (1+2 — check for unbalanced parentheses, an unclosed quote, or a missing operand.` |

UI changes in v1.23:

| Feature | Problem it solves | How |
|---------|-------------------|-----|
| **Schema search** | With many tables the sidebar could only be scanned by eye, and columns were not searchable at all | Search box in the sidebar. Substring match on table and column names; tables matched by a column expand automatically. `Esc` clears |
| **Resizable editor** | The editor was fixed at 128 px, so long statements showed only a few lines | Drag the divider below the editor (arrow keys work too). Double-click restores the default. The height is remembered |
| **Explain button** | Seeing a plan meant typing `EXPLAIN` every time | `Explain` above the editor (`Ctrl+Shift+E`). Plans the statement under the cursor without modifying data |
| **Copy TSV** | There was no way to paste results into a spreadsheet | `Copy TSV` in the result toolbar |
| **Row selection reset** (bug) | Selecting a row and then sorting or filtering made `− Row` **delete a different row** | Selection is cleared whenever the display order changes |
| **Exports follow the filter** (bug) | CSV / JSON / Markdown / INSERT exports ignored the active filter | Only the rows on screen are exported |
| **CSV null handling** (bug) | Every value was quoted, so NULL and the empty string were indistinguishable | Quote only when required; NULL is an empty field, the empty string is `""` |

### Added in v1.22 — date arithmetic, hierarchical queries, analytic functions

```sql
-- Date arithmetic (previously string concatenation or NULL)
SELECT DATE '2026-01-01' + 30                AS due;      -- 2026-01-31
SELECT CURRENT_DATE - 7                      AS week_ago;
SELECT DATE '2026-03-01' - DATE '2026-01-01' AS days;     -- 59
SELECT nm, hire + 90 AS probation_end FROM emp;           -- works on DATE columns too

-- Oracle hierarchical queries
SELECT nm, LEVEL, SYS_CONNECT_BY_PATH(nm, '/') AS path, CONNECT_BY_ISLEAF AS leaf
FROM emp
START WITH mgr IS NULL
CONNECT BY PRIOR id = mgr
ORDER SIBLINGS BY nm;

SELECT name FROM users WHERE ROWNUM <= 3;                 -- the classic top-n idiom
SELECT nm FROM (SELECT nm FROM emp ORDER BY sal DESC) WHERE ROWNUM <= 3;

-- Analytic functions
SELECT nm, RATIO_TO_REPORT(sal) OVER (PARTITION BY dept)          AS share FROM emp;
SELECT DISTINCT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY sal) OVER () AS median FROM emp;
SELECT NTH_VALUE(nm, 2) FROM LAST OVER (ORDER BY id)              AS second_last FROM emp;
SELECT MAX(sal) KEEP (DENSE_RANK FIRST ORDER BY hire)             AS earliest_hire_sal FROM emp;

-- DDL fixes and additions
TRUNCATE TABLE t1, t2;                                    -- previously only the first table was emptied
ALTER TABLE t ADD COLUMN len INTEGER GENERATED ALWAYS AS (LENGTH(nm)) STORED;
CREATE INDEX ix ON t (nm) INCLUDE (v);
CREATE INDEX CONCURRENTLY ix2 ON t (v);
SET CONSTRAINTS ALL IMMEDIATE;
SHOW SCHEMAS;
SHOW TRANSACTION ISOLATION LEVEL;

-- RETURNING now works with upserts (only rows actually written come back)
INSERT INTO t (id, nm) VALUES (1, 'a') ON CONFLICT (id) DO NOTHING RETURNING id;
INSERT INTO t (id, nm) VALUES (1, 'b') ON CONFLICT (id) DO UPDATE SET nm = 'b' RETURNING id, nm;

-- PostgreSQL match operators
SELECT * FROM t WHERE nm ~  '^A';      -- regex
SELECT * FROM t WHERE nm ~* '^a';      -- case-insensitive
SELECT * FROM t WHERE nm !~~ 'A%';     -- NOT LIKE
SELECT CURRENT_CATALOG AS db;
```

**Fixed**: `DATE '2026-01-01' + 1` concatenated into `'2026-01-01 00:00:001'` and `date - date`
returned NULL — both are real arithmetic now, including on DATE-typed columns.
`TRUNCATE TABLE t1, t2` reported success but only emptied the first table.
`CREATE INDEX ... INCLUDE (...)` and `MAX(x) KEEP (DENSE_RANK ...)` failed with a raw
JavaScript parse error instead of being supported. `CREATE TABLE ... WITH SYSTEM VERSIONING`
and other trailing table options were silently discarded; they are accepted with a warning,
and `FOR SYSTEM_TIME` now says plainly that it is unsupported.

UI additions:

| Feature | Problem it solves | How to use |
|---------|-------------------|------------|
| **Column profile** | Answering "what is actually in this column" meant writing SQL every time | The chart icon on a table row. Lists row count, nulls and their share, distinct values, min/max, average, length range and the three most common values. Click a column name to load a distribution query |
| **ER diagram** | Foreign-key relationships were nowhere on screen | The `ER図` button at the top of the sidebar. Parents on top, children below, foreign keys drawn as arrows. Click a table for a `SELECT`, `Copy SVG` to copy the drawing |

### Added in v1.21 — windows over groups, real COLLATE, statement warnings

```sql
-- Window functions over GROUP BY output (percent of total, group ranking, running totals)
SELECT dept,
       SUM(salary)                                            AS total,
       ROUND(SUM(salary) * 100.0 / SUM(SUM(salary)) OVER (), 1) AS pct,
       RANK() OVER (ORDER BY SUM(salary) DESC)                AS rk,
       SUM(SUM(salary)) OVER (ORDER BY dept)                  AS running
FROM emp GROUP BY dept;

-- Column-level COLLATE now actually applies (comparison, IN, BETWEEN,
-- ORDER BY, GROUP BY, DISTINCT, UNIQUE / PK)
CREATE TABLE m (id INTEGER PRIMARY KEY, nm TEXT COLLATE NOCASE UNIQUE);
SELECT * FROM m WHERE nm = 'APPLE';        -- matches 'Apple'
SELECT DISTINCT nm FROM m ORDER BY nm;     -- folds case for both

-- ORDER BY ALL / GROUPING_ID
SELECT region, product FROM sales ORDER BY ALL DESC;
SELECT region, product, SUM(amt), GROUPING_ID(region, product) AS gid
FROM sales GROUP BY CUBE(region, product);

-- Standard ALTER COLUMN spellings, a conversion expression, and constraint renaming
ALTER TABLE t ALTER COLUMN amt SET DATA TYPE FLOAT;
ALTER TABLE t ALTER COLUMN s TYPE INTEGER USING LENGTH(s);
ALTER TABLE t RENAME CONSTRAINT uq_old TO uq_new;

-- Choose what happens to a value written into an identity column
INSERT INTO t (id, nm) OVERRIDING SYSTEM VALUE VALUES (99, 'a');  -- keep the given value
INSERT INTO t (id, nm) OVERRIDING USER VALUE   VALUES (99, 'b');  -- discard it, auto-number

-- JOIN LATERAL ... ON TRUE (LEFT / INNER / CROSS)
SELECT u.name, x.c FROM users u
JOIN LATERAL (SELECT COUNT(*) AS c FROM orders o WHERE o.user_id = u.id) x ON TRUE;

-- Subscripts and slices, 1-based as SQL requires (arrays, strings, JSON)
SELECT ARRAY[10, 20, 30, 40][2]    AS second;   -- 20
SELECT ARRAY[10, 20, 30, 40][2:3]  AS slice;    -- [20, 30]
SELECT ('hello')[2:4]              AS sub;      -- 'ell'

-- Non-fatal problems are recorded as warnings; the statement still runs
UPDATE emp SET salary = 0;      -- whole-table update with no WHERE
SHOW WARNINGS;                  -- read what the previous statement reported
SHOW COUNT(*) WARNINGS;
```

**Fixed**: a column-level `COLLATE` was parsed and stored but never applied, so
`WHERE nm = 'APPLE'` silently missed `'Apple'` and a `NOCASE UNIQUE` column happily accepted
both spellings. Collated columns now also bypass the hash-index fast path (indexes are built
on raw values, so an index lookup would miss the folded match). Array subscripts leaked
JavaScript's 0-based indexing; they are now 1-based, with slices. Window functions over
`GROUP BY` output are evaluated after `HAVING`, so filtered-out groups no longer affect
percentages or rankings.

UI additions:

| Feature | Problem it solves | How to use |
|---------|-------------------|------------|
| **Editor tabs** | Trying another query meant either discarding the draft or piling everything into one editor | Tabs above the editor. `+` (`Ctrl+Alt+T`) adds, `x` (`Ctrl+Alt+W`) closes, `Alt+1`-`9` switches. Names are derived from the SQL and can be renamed by double-clicking. Text and undo history are per tab and are saved in the browser, so they survive a reload |
| **Warnings in the console** | A no-op `IF EXISTS` DDL or a `WHERE`-less full-table update only ever reported "Success" | They appear as `WRN` lines in the execution log console (``Ctrl+` ``); `SHOW WARNINGS` reads them from SQL |

### Added in v1.20 — ordered aggregates, domains, set-returning functions

```sql
-- Ordered concat aggregates (the PostgreSQL / Oracle spelling)
SELECT STRING_AGG(name, ',' ORDER BY salary DESC) AS names FROM emp;
SELECT ARRAY_AGG(name ORDER BY id) AS arr FROM emp;

-- Window functions are allowed in ORDER BY (and rejected in WHERE / GROUP BY with a reason)
SELECT name FROM emp ORDER BY ROW_NUMBER() OVER (ORDER BY salary DESC);

-- Bulk update from a literal list — the usual migration-script shape
UPDATE emp SET salary = v.s FROM (VALUES (1, 111), (2, 222)) AS v(i, s) WHERE emp.id = v.i;
DELETE FROM emp USING (VALUES (9)) AS d(i) WHERE emp.id = d.i;

-- Set-returning functions in the SELECT list, and infix integer division
SELECT UNNEST(ARRAY[1, 2, 3]) AS v;
SELECT GENERATE_SERIES(1, 12) AS month;
SELECT salary DIV 1000 AS band FROM emp;

-- Domains and enums, enforced as column constraints
CREATE DOMAIN pos_int AS INTEGER CHECK (VALUE > 0);
CREATE TYPE mood AS ENUM ('sad', 'ok', 'happy');
CREATE TABLE survey (id INTEGER, score pos_int, m mood);

-- Users and roles (privileges are not enforced, but the scripts run)
CREATE ROLE reporting;  GRANT SELECT ON emp TO reporting;  SHOW GRANTS;

-- Empty the table but keep the numbering
TRUNCATE TABLE audit CONTINUE IDENTITY;

-- Recursive traversal order and cycle detection
WITH RECURSIVE t(id, nm) AS (
  SELECT id, nm FROM tree WHERE pid IS NULL
  UNION ALL SELECT e.id, e.nm FROM tree e JOIN t s ON e.pid = s.id
) SEARCH DEPTH FIRST BY id SET ord
SELECT id, ord FROM t ORDER BY ord;

WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT g.b FROM g JOIN t ON g.a = t.n)
CYCLE n SET is_cycle USING path
SELECT n, is_cycle, path FROM t;
```

**Performance**: `IN (value, ...)` now uses the hash index instead of a full scan;
`EXPLAIN` reports it as `Index lookup of N value(s)`.

**Fixed**: unaliased constant columns (`SELECT id, name, 0`) got integer-like keys and were
reordered to the front of the result, so **the output column order did not match the SELECT
list**; string constants leaked the internal `__STR_0__` token as a column name. Both now
become `columnN`. Constructs real databases reject — nested aggregates, window functions in
`WHERE` — now fail with an explanatory message instead of an internal one.

UI additions:

| Feature | Problem it solves | How to use |
|---------|-------------------|------------|
| **Row add / delete in the grid** | Cell editing worked, but adding or removing a row still meant writing SQL | Click a cell to select its row, then `− Row` to delete or `+ Row` to append a defaults-only row. Editable grids only; key values are parameter-bound |
| **Query history panel** | `Ctrl+↑↓` cycling could not reach "that statement from a while back" | The `History` button lists past statements; search to narrow, click to load into the editor, `Run` to execute immediately |

### Added in v1.19 — composite keys, sequences, MERGE and an editable grid

```sql
-- Composite foreign keys (the usual shape against a composite primary key)
CREATE TABLE order_line (
  order_id INTEGER, line_no INTEGER, sku TEXT,
  FOREIGN KEY (order_id, line_no) REFERENCES shipment(order_id, line_no) ON DELETE CASCADE
);
ALTER TABLE order_line ADD CONSTRAINT fk_ship FOREIGN KEY (order_id, line_no) REFERENCES shipment(order_id, line_no);

-- Sequence options and ALTER
CREATE SEQUENCE ticket START WITH 100 INCREMENT BY 10 MINVALUE 1 MAXVALUE 999 CYCLE;
ALTER SEQUENCE ticket RESTART WITH 500;

-- DEFAULT accepts expressions, evaluated per inserted row
CREATE TABLE audit (
  id  INTEGER DEFAULT NEXTVAL('ticket'),
  tag TEXT    DEFAULT UUID(),
  n   INTEGER DEFAULT (1 + 2)
);

-- Conditional MERGE clauses and actions on rows the source does not cover
MERGE INTO target t USING source s ON t.id = s.id
  WHEN MATCHED AND t.qty <> s.qty THEN UPDATE SET qty = s.qty
  WHEN MATCHED AND s.qty = 0      THEN DELETE
  WHEN NOT MATCHED AND s.qty > 0  THEN INSERT (id, qty) VALUES (s.id, s.qty)
  WHEN NOT MATCHED BY SOURCE      THEN DELETE;

-- Upsert additions
INSERT INTO counter (id, hits) VALUES (1, 5) ON DUPLICATE KEY UPDATE hits = hits + VALUES(hits);
INSERT INTO counter (id, hits) VALUES (1, 5)
  ON CONFLICT (id) DO UPDATE SET hits = EXCLUDED.hits WHERE counter.hits < EXCLUDED.hits;

-- View column lists (the view stays updatable)
CREATE VIEW v_user (uid, uname) AS SELECT id, name FROM users;
UPDATE v_user SET uname = 'Bobby' WHERE uid = 2;

-- DDL and metadata
ALTER INDEX ix_old RENAME TO ix_new;
SHOW TABLE STATUS LIKE 'user%';
CREATE TABLE snapshot_shape AS SELECT * FROM users WITH NO DATA;
CREATE GLOBAL TEMPORARY TABLE scratch (a INTEGER);
```

Nested aggregates (`MAX(SUM(x))`) used to fail with a confusing "column not found"; they now
report that aggregates cannot be nested and suggest computing the inner one in a subquery.

UI additions:

| Feature | Problem it solves | How to use |
|---------|-------------------|------------|
| **Editable result grid** | Fixing one value meant writing an `UPDATE` | **Double-click** a cell to edit; Enter commits, Esc cancels. Enabled only for a single-table SELECT whose result carries a key column (PK / UNIQUE) — the toolbar badge shows whether it is editable and why not. Values are always parameter-bound, so quotes and semicolons are stored as data |
| **Copy as Markdown / INSERT** | Moving results into a ticket or another database was manual | `Copy MD` copies a Markdown table (escaping `\|` and newlines); `Copy INSERT` copies `INSERT` statements (doubling quotes) |
| **Shortcut reference** | Nothing on screen listed the available keys | The `?` button in the toolbar, or press `?`. Esc closes any open modal |

### Added in v1.18 — commercial-SQL parity and client-grade UI

```sql
-- Type conversion with precision (DECIMAL rounds to scale; VARCHAR/CHAR truncate to length)
SELECT CAST(1.005 AS DECIMAL(10,2)) AS rounded;   -- 1.01, matching MySQL's rounding
SELECT CAST(12345 AS VARCHAR(3)) AS truncated;    -- '123'
SELECT CONVERT(DECIMAL(5,1), 3.14159) AS s;       -- SQL Server argument order also accepted

-- Updatable views: a projection + selection over one table accepts INSERT / UPDATE / DELETE
CREATE VIEW v_active AS SELECT id, name FROM users WHERE age >= 30 WITH CHECK OPTION;
UPDATE v_active SET name = 'Bobby' WHERE id = 2;  -- rewritten against the base table
INSERT INTO v_active (id, name) VALUES (99, 'x'); -- CHECK OPTION rejects rows outside the view

-- Aggregate views become writable through an INSTEAD OF trigger
CREATE TRIGGER tg_sum INSTEAD OF INSERT ON v_totals FOR EACH ROW
  INSERT INTO orders (user_id, amount) VALUES (NEW.user_id, NEW.total);

-- Column-level foreign keys (previously the constraint was silently dropped)
CREATE TABLE child (id INTEGER, pid INTEGER REFERENCES parent(id) ON DELETE CASCADE);
CREATE TABLE child2 (id INTEGER, pid INTEGER REFERENCES parent);  -- resolves to the PK

-- JSON access operators and partial updates
SELECT payload ->> 'name' AS name, payload -> 'tags' AS tags FROM events;
SELECT payload #>> '{addr,city}' AS city FROM events;
SELECT COUNT(*) FROM events WHERE payload @> '{"kind":"click"}';
SELECT JSON_INSERT(payload, '$.seen', TRUE) FROM events;    -- writes missing paths only
SELECT JSON_REPLACE(payload, '$.seen', FALSE) FROM events;   -- writes existing paths only

-- Boolean predicates (three-valued: NULL is neither TRUE nor FALSE)
SELECT * FROM users WHERE (age > 30) IS NOT TRUE;

-- Named constraints and table aliases in DML
ALTER TABLE orders ADD CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE orders DROP CONSTRAINT fk_user;
UPDATE orders o SET o.amount = o.amount + 1 WHERE o.order_id = 1001;
DELETE FROM orders o WHERE o.amount = 0;

-- Row-constructor IN with a subquery
SELECT * FROM orders WHERE (user_id, product_id) IN (SELECT user_id, product_id FROM archive);

-- Index key ordering, expression keys, and array-to-rows
CREATE INDEX ix_price ON products (price DESC, name ASC NULLS LAST);
CREATE INDEX ix_lname ON users (LOWER(name));
SELECT SUM(v) FROM UNNEST(ARRAY[1, 2, 3]) AS t(v);
SELECT v, n FROM UNNEST(ARRAY['a','b']) WITH ORDINALITY AS t(v, n);
```

New metadata views: `INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS`, `CHECK_CONSTRAINTS`,
`STATISTICS`, `TRIGGERS`, `PARAMETERS`, plus `SHOW INDEX` / `SHOW KEYS` (MySQL spellings
of `SHOW INDEXES`).

UI additions, matching what DBeaver / pgAdmin / SSMS give you day to day:

| Feature | Problem it solves | How to use |
|---------|-------------------|------------|
| **Result grid filter** | Finding one row in thousands meant editing the SQL's `WHERE` every time | Filter box above the grid (substring match across all columns; the footer shows filtered / total) |
| **Cell detail view** | Long text and JSON were clipped inside the cell | Click a cell for its type, length and raw value — JSON pretty-prints and copies in one click |
| **Expandable schema tree** | Checking columns and constraints required typing `DESCRIBE` | The ▶ next to a table expands it; each column shows its type and `PK` / `FK` / `UQ` / `NN` / `AI` / `GEN` badges, and clicking inserts the column name at the caret |
| **More object sections** | Only views and triggers were listed | Indexes / Sequences / Procedures / Functions sections (views show their `CHECK OPTION`) |
| **Transaction bar** | `BEGIN` / `COMMIT` / `ROLLBACK` were typed by hand and nothing showed uncommitted state | Begin / Commit / Rollback buttons with a live indicator and pending-change count (auto-save pauses inside a transaction) |
| **Run the statement at the caret** | You could not try one statement from a scratchpad of many | `Ctrl+Enter` runs only the statement under the cursor (`Ctrl+Shift+Enter` still runs everything); semicolons inside string literals are not treated as separators |

### Added in v1.17

| Feature | Problem it solves | API |
|---------|-------------------|-----|
| **Expression compile cache** | Hundreds of small queries make compilation, not execution, the bottleneck | Automatic (`LuminaDB.cacheStats()`) |
| **CSV import / export** | No JS API path from a `File` or a fetched string into a table | `LuminaDB.importCSV()` / `exportCSV()` |
| **Leader-tab election** | Every open tab runs the same periodic job | `LuminaDB.onLeader(cb)` / `isLeader()` |

The cache is an LRU keyed by expression text (500 entries by default). Expressions that fold
run-time state into the generated code — user variables, `LAST_INSERT_ID()`, sequences, user-defined
functions — are never cached. Repeating the same query measures about **2× faster**.

```js
// RFC 4180 CSV: quoted commas, embedded newlines and doubled quotes; blanks become NULL,
// column types are inferred per column
LuminaDB.importCSV(await file.text(), 'sales', { create: true });
const csv = LuminaDB.exportCSV('sales');

// Only the leader tab runs the background job; another tab takes over when it closes
const handle = LuminaDB.onLeader(() => startBackgroundSync());
handle.release();

LuminaDB.cacheStats();  // { hits: 204, misses: 1, size: 1, max: 500, hitRate: 0.995 }
```

```js
LuminaDB.saveStats();   // { tables: 5, written: 1, skipped: 4, removed: 0, full: false }

// Process a large result a page at a time — peak memory stays at one batch
LuminaDB.eachBatch('SELECT * FROM big ORDER BY id', [], 1000, rows => render(rows));
for (const row of LuminaDB.cursor('SELECT * FROM big ORDER BY id')) { /* ... */ }

// Follow other tabs automatically (only when this tab has no unsaved changes)
LuminaDB.autoReload(true);
```

```js
// Live query: fires only when the result actually changes (unrelated writes do not trigger it)
const sub = LuminaDB.subscribe('SELECT COUNT(*) AS c FROM users', rows => render(rows[0].c));
sub.unsubscribe();

// Publish read-only. With lock: true, SQL's SET read_only = OFF cannot re-enable writes.
LuminaDB.readOnly(true, { lock: true });

// Snapshot before a risky operation, roll back if it fails
LuminaDB.snapshot('before_import');
try { LuminaDB.importJSON('users', rows); } catch (e) { LuminaDB.restore('before_import'); }

// JSON I/O and a deterministic RAND() seed (reproducible test data)
LuminaDB.importJSON('metrics', [{ id: 1, v: 10 }], { create: true });
const dump = LuminaDB.exportJSON(['metrics']);
LuminaDB.query("SET seed = 0.42");
```

```js
await LuminaDB.storage();
// { supported: true, usage: 12345678, quota: 9876543210, usagePercent: 0.12,
//   persisted: false, estimatedBytes: 4096, tables: 3, rows: 20 }

await LuminaDB.persist();   // { granted: true | false }
```

```sql
SHOW STORAGE;    -- tables / rows / string_pool_bytes / estimated_bytes / estimated_mb ...
SHOW SETTINGS;   -- session settings and the effective isolation level
```
