# Changelog

Per-release additions and fixes for LuminaDB. Documentation for the current feature set lives in [README.en.md](README.en.md).

---

### v2.0 — The answers change. "No rows" is no longer written as zero

**This release changes the result of existing queries.** Check these four before upgrading.

| What changes | Through v1.53 | v2.0 |
|---|---|---|
| `SUM` / `AVG` over an empty set or all-NULLs | `0` | `NULL` (as the standard says) |
| `STDDEV` / `VARIANCE` / `CORR` / `REGR_*` | rounded to 4 decimals | not rounded |
| `1 IN ('1', '2')` | `false` | `true` (now matches `=`) |
| `SELECT *` headings | folded to lowercase | kept as written |

#### "No rows" was showing up as the number 1

```sql
SELECT SUM(amount) + 1 FROM orders WHERE 1 = 0;
-- v1.53: 1     ← zero rows matched, and a number came out
-- v2.0:  NULL
```

`SUM` / `AVG` returned 0 over an empty set because **PIVOT's zero-filled cells** rode on
that behaviour. The cost was too high: an outer-joined customer with no orders showed
"0 yen" on a report, `SUM(x) + 1` wrote "no rows" as 1, and since `MIN` / `MAX` /
`STDDEV` / `GROUP_CONCAT` all return NULL in the same situation, **two of the seven
aggregates disagreed with the other five**.

Aggregates now follow the standard, and only `PIVOT`'s empty cells get
`COALESCE(..., 0)` — for `SUM` alone, because writing 0 for an empty `AVG` or `MIN` cell
means something else entirely ("average of zero").

**What to change when you upgrade**: add `COALESCE(..., 0)` wherever you use the result
of `SUM` / `AVG` as a number.

```sql
SELECT c.name, COALESCE(SUM(o.amount), 0) AS total
FROM customers c LEFT JOIN orders o ON c.id = o.customer_id
GROUP BY c.name;
```

#### A standard deviation of 0.00005 came out as 0

`STDDEV` / `VARIANCE` / `CORR` / `COVAR_*` / `REGR_*` rounded to four decimals. For
quality control or unit-price spread, four decimals collapse the answer to zero.
Rounding is the caller's decision — write `ROUND(STDDEV(x), 4)`.

#### `1 = '1'` was true but `1 IN ('1','2')` was false

Comparison operators coerce across types; `IN` alone used strict equality. Columns that
came from a CSV hold numbers as strings, so **rows that `=` would find were silently
dropped by `IN`**. `IN` now follows the same rule as `=` (the fast path for lists of 32
or more is unchanged when the list holds a single type).

Implicit conversion, NULL handling and the `COLLATE` list are now collected in
[docs/TYPES.md](docs/TYPES.md). All 32 claims in it were measured against the engine.

#### Only `SELECT *` lowercased the column names

```
CSV: OrderID,CustName  →  import  →  export  →  orderid,custname
```

`SELECT OrderID` kept the spelling; `SELECT *` did not. Table and column names still
match case-insensitively, but the **spelling as written is remembered** and returned by
`SELECT *`, `DESCRIBE`, `SHOW CREATE TABLE`, `information_schema` and CSV export. It
survives saving and reloading.

#### Now selectable

- **`SET division_by_zero = null | error`** — the default stays `NULL` (the MySQL rule).
  Accounting work, where a blank instead of a division is unacceptable, can pick `error`.
  It applies to `%` and `DIV` too (`SAFE_DIVIDE` always returns NULL, as its name says).
- **`COLLATE KANA`** — folds width and hiragana/katakana, so a Japanese name list stops
  scattering the same name across three places. Reading order for kanji (ICU's `ja`
  collation) is not available; add a reading column for that.

#### Failing quietly until now

- **Integer literals beyond 2^53** raise a warning. Values are doubles, so
  `9007199254740993` becomes `...992`. Keep 18-digit order numbers in a `TEXT` column.
- **A cell containing `CHAR(0)` exported to CSV** makes Excel truncate the cell there.
  The value is left alone and you are told how many cells were affected.
- **`information_schema.statistics` was the only catalog view dropping primary keys** —
  index structures are built on first use, so a declared-but-unused primary key never
  appeared. For the same table, `columns` said `PRI` and `table_constraints` said
  `PRIMARY KEY`, while `statistics` said there was no index at all.
- **`EXPLAIN`'s `GROUP BY` estimate** was a guess of "halves the rows". A query folding
  1,000 rows into 10 groups reported 500 — off by 50x. It now uses the index key count,
  or the distinct count of the first 1,000 rows.
- **A misspelled collation** (`ORDER BY s COLLATE ja_JP`) was reported as
  "Column 's COLLATE ja_JP' not found." — a different problem entirely.

#### A bug this release introduced, and the fuzzer caught

**Writing the same shape of expression a second time returned the first one's answer.**

```sql
SELECT YEAR('1972-06-20');   -- 1972
SELECT YEAR('1988-11-16');   -- 1972  <- the first answer
SELECT YEAR('1999-01-02');   -- 1999  (correct from the third onwards)
```

The cause was adding the divide-by-zero setting **to the object the expression library
returns**. That list of names becomes the destructuring line at the top of every
generated function, so adding one entry changes the shape of the generated code. The
setting now lives outside the library.

**All 53,519 tests and all 47,556 stayed green.** The fuzzer found it — and not with the
default seed (987654), which never hits it, but on the **first run with seed 2**. That is
the concrete case for rotating the seed (#69 in this release).

`test/fuzz.mjs` now takes a seed (`all 12345` / `all random`) and prints the command to
reproduce a failure. Six checks pinning "same shape, different literal" were added to
`test-suite-v74.js`.

#### The test suite, explained

`docs/TESTING.md` is new: the breakdown, the runtime, where things run, and the **four
things that are not covered** (branch coverage, whether test weight sits where breakage
happens, memory over long sessions, and the UI in other time zones).

| Run | Tests | Time |
|---|---|---|
| Real browser | 53,519 | 56 s |
| SQL only | 47,556 | 41 s |
| Fuzz | 10,750 cases | 4 s |
| Everything | | **about 2 minutes** |

Of 74 suites, **34 (5,963 tests, about 11%) need a real browser**.

#### A timing-dependent test made stable

`V21Pf incremental save beats full` compared speeds from a single measurement and failed
whenever a GC landed inside it (it really did fail once and pass twice). It now takes the
median of three. The claim is unchanged; only the verdict is steadier.

#### Mixed parameter styles are named

```js
db.query('SELECT * FROM t WHERE a = ? AND b = :b', [1]);
// Parameter binding failed: the statement mixes '?' with named parameters
// (found ':b' left over). Use one style for the whole statement.
```

Previously this surfaced as "Malformed expression: a = 1 AND b = :b", which says nothing
about the real problem. A `?` or `:name` inside a string literal is not mistaken for a
placeholder.

#### Security facts that were never written down

Added to `SECURITY.md`:

- **Read-only has two levels.** `SET read_only = ON` can be undone with
  `SET read_only = OFF`. Anywhere untrusted input reaches (`postMessage`, an `iframe`, a
  screen where users write SQL) needs `LuminaDB.readOnly(true, { lock: true })`.
- **Share links carry the SQL.** The URL fragment never reaches a server, but it does
  reach the recipient's history and the chat message. A statement with values in it is
  distributed values and all.
- **Where the storage key lives and how long.** In the same IndexedDB, in the `keys`
  store, as a **non-extractable** key. Clearing site data destroys it, and there is **no
  backup**. It protects against another application on the same machine reading the files
  — not against JavaScript on the same origin.

#### Someone who only has data had no way in

The one place you could drop a file was a dashed box behind the "Data" dialog's
"Import" tab. **Reaching that screen requires already knowing you can drop things** —
the order is backwards. A file can be dropped anywhere on the page now, and **pasting
tab-separated text** copied from a spreadsheet works too (accepted only when it looks
like a table: two or more lines, a header that splits into two or more columns, and
body rows that agree on that count — prose and SQL are left alone).

Dropping an `.xlsx` used to do nothing at all; it now says to save it as CSV first. The
two buttons both labelled "Choose a file" were given distinct names.

#### The first screen had fifty-five controls

And not one sentence saying which to start with (`Help` is a **command reference**, not
instructions). The empty-database guidance is good, but the first run ships with sample
data, so **nobody ever sees it**.

There is a short strip on the first run only: **"This page runs entirely inside your
browser. Nothing is sent anywhere."** plus three choices — load my own data, try the
sample, see how to write it. Dismiss it and it never returns. The starting query went
from a three-table JOIN to one statement, with the JOIN moved to "try the sample" behind
the strip (pressing it runs, so you see something work before reading anything).

`Begin` / `Commit` / `Rollback` are folded away — everything works on the default, so
nobody needs them on the first run. Implementation names are gone as well (the old terms
stay in `title` attributes and in the command palette's search keywords).

**Visible controls on first run: 55 → 37.**

#### Some controls were waiting for a hover

In the result grid, the sort `⇅` and the column-summary `▾` were `opacity-0` — **invisible
until the pointer arrives**. A touch device has no hover, so they may as well not exist.
They sit at low opacity now and darken on approach.

"Unavailable" is expressed differently too. Setting `disabled` means pressing does
nothing, leaving `title` as the only route to the reason — and nobody hovers a greyed-out
button to read an explanation. The buttons stay pressable and say why.

#### After something drastic, the record stays on screen

The warning for a whole-table `UPDATE` or `DELETE` appeared only in a toast and in the
console, **which is closed by default**. Dismiss the toast and no record of what happened
remained anywhere. It stays above the result now.

A table nothing references was dropped by `DROP TABLE` with no confirmation, and
auto-save committed that a second later. It rides the same snapshot mechanism as
unguarded DML now. **No confirmation dialog** — that only teaches people to click "yes";
being able to undo is what actually helps.

Undo went from one step to **five**. Two drastic statements in a row used to overwrite
the first snapshot with the second, putting the first `DELETE` permanently out of reach —
and running them in a row is exactly what people do when they are panicking.

#### Avoiding the jargon went too far

The rename table above (`Explain` → `Dry run`, and the rest) removed the jargon and
left **names that never say what pressing them does**. "Dry run", "Run in background",
"Relationships", "Apply as a batch", "Widen results" — each was a coinage used nowhere
outside this tool. The plain words are back, and each one now carries a one-line
description instead.

| Part-way through v2.0 | Now | Why |
|---|---|---|
| Dry run | Check without running | Nothing says what is being tried, or read |
| ⧉ Run in background | Run in the background | "background" needed the explanation, not the hiding |
| Relationships / Schema diagram | ER / ER diagram | One diagram under two invented names |
| Apply as a batch… | Transaction… | It is `BEGIN` / `COMMIT` / `ROLLBACK` and nothing else |
| ⤢ Widen results | ⤢ Fold the editor | The editor is what moves; "widen" read as "show more rows" |
| More | More ▾ | The spelling, and how it opens (below) |
| Keep / kept | Pin / pinned | "keep a result" is not what anyone calls it |
| 手続き (sidebar, Japanese only) | プロシージャ | Matches `CREATE PROCEDURE` and the help text |
| Limit (time) | Time limit | "Rows to draw" sat next to it, so it read as a row count |
| From | Statement run | What it shows is the SQL that produced the table |
| ✓ Reads as valid SQL | ✓ The syntax parses | Readable to whom? |

**Check without running** and **Run in the background** moved into the **`▾` next to
`Run`**. Both are ways of running, so next to Run is where they belong, and inside a
menu each can say what it does (the same treatment as `Export ▾`).

`More` and the result bar fold differently now. A `<details>` **grows sideways in
place**, so on a row without the width to spare the summary and its contents split
across two lines and pushed "Rows to draw" out with them. They are floating menus now,
so opening one does not change the height of the row.

#### The button you pressed and the screen it opened had different names

`Pivot` opened "Cross-tabulation", `Columns` opened "Data dictionary", and `Help`
opened "Command reference". **The name you pressed appeared nowhere on the screen
that came up**, so there was no way to tell at a glance whether you had opened what
you meant to. The headings now match the buttons.

| Entry point (unchanged) | Heading it opened | Now |
|---|---|---|
| Pivot | Cross-tabulation | Pivot |
| Columns | Data dictionary | Columns |
| Help | Command reference | Help |

In Japanese the entry point was the English word `Help` sitting next to `⚙ 設定`; it
is `ヘルプ` now, and what it holds is said in the tooltip ("find the SQL commands and
functions by example"). The old names still work in the command palette, for anyone
who remembers them.

One name also pointed at two different places. The table right-click menu had
`列の一覧` (a `DESCRIBE` of that one table), one character away from the sidebar's
`列一覧` (every table on one page); it is **列の定義（DESCRIBE）** now.

A few phrasings that drifted apart are aligned again: the Explain tooltip now says
"check without running" like its menu entry does; the three export tooltips name the
setting as it is labelled ("rows to draw"); the selection metric says "Selected range"
rather than "Selected"; the table picker in Help says "table used in the examples";
and the Japanese text keeps a space between Latin and Japanese (`SQL を整形`,
`JSON 整形`, `5 秒`).

One line of Japanese also survived in the English interface, in the middle of the
screen: the result area is redrawn by JS, so it is excluded from the language sweep —
and **the screen before you have run anything**, the first thing anyone looks at, sat
just outside it. It says "Run a query to see results here." now.

#### A panel opened from a panel appeared behind it

**"Open the full list"** in Settings → Keys opened the shortcut list *behind* Settings.
To the person who pressed it, nothing appeared to happen — just a second backdrop
making the screen slightly darker.

The cause was how front-to-back order was decided. Every modal is `z-50`, and when the
positioning matches, **the one written later in the HTML wins** — so the order came from
the HTML, not from what was opened last, and Settings sits at the very end of the file.
Esc and the focus trap read the actual open order (`openOrder`) and pointed at the right
panel all along; **only the painting was wrong**. Z-indexes are now assigned in open
order (`syncBackgroundInert` in `js/ui/modals.js`), which also fixes
**Settings → the data screen**, which was hidden the same way.

#### The shortcut list is no longer hidden

The list itself is unfolded too. Settings → Keys showed "the six you will use" and put
the rest in a separate modal (`#shortcutModal`) — but **a list of shortcuts is reading
material**, and there is no reason to hide it. Cutting it to six only tells the reader
that there is more somewhere else. All 25 rows moved into that tab and the modal is
gone (`?`, `More ▾` and the command palette all open the tab now).

While moving it, the single column became two ("key / what it does") grouped under
**Running a query / Writing SQL / Result grid / Editor tabs / Saving and panels**. The
markup said `grid-cols-[auto_1fr]`, but **no such rule exists in the generated CSS**
(the build does not emit arbitrary values, and a missing class is silently ignored) —
with only six rows stacked, nobody noticed.

#### The sidebar was fixed at 256px

The longer a table name, the more of it was cut off on the right, with no way to widen
the pane — reading the rest meant opening the context menu or inserting the name into
the editor. In the other direction, the only way to give the result grid more room was
to fold the sidebar away entirely.

**Drag its right edge** to change the width (left and right arrows move it 16px at a
time; double-click resets it; the cap is half the window and the floor is 180px). The
width is remembered.

The default is now 288px, because `+ Table` / `Pivot` / `Columns` / `ER` did not fit on
one line at 256px — **the last one alone spilled onto a second row**. (English is the
wider of the two languages, so the headroom is measured there.)

#### Also

- The table you are looking at is marked in the sidebar (`aria-current`, and it survives
  a redraw)
- Errors lead with the Japanese explanation; the English engine message follows as detail
- The storage row is now a button leading to where data lives and when it disappears
- A shadow on the edge shows that the result grid scrolls sideways
- Five of the result bar's thirteen controls fold into "More ▾"

#### Aggregates over the same argument ran once each

`SELECT SUM(f), AVG(f) FROM t` walked `f` twice and then called
`LUMINA_EXACT_SUM` — which reads decimal digits to add exactly — twice.

**Caching only the collected values changed nothing.** The cost is in the sum, and
caching that as well is what made the difference. 200,000 rows, with "one aggregate"
as 1.00 within the same run:

| Query | Before | After |
|---|---|---|
| `SUM(f), AVG(f)` | ×1.45 | **×0.89** |
| four aggregates over the same expression | ×2.65 | **×0.86** |
| `GROUP BY` with `SUM, AVG` | ×4.58 | **×2.20** (same as `SUM` alone) |
| `SUM(f), SUM(id)` (different expressions) | — | ×1.27 (**not shared**) |

Since this **shares values**, the shapes that must not share are pinned thoroughly:
`DISTINCT`, `FILTER`, and a different argument expression each run on their own; nothing
carries across groups; and a group of nothing but NULL still returns NULL.

#### Peeking at the top of a table cost as much as counting all of it

The `LIMIT` cut-off reached as far as "before building row objects", but **building one
row pointer per row** ran to the end.

| 50,000 rows, 6 columns | Before | After |
|---|---|---|
| `SELECT * FROM t LIMIT 10` | 8.1ms | **0.2ms** |
| `SELECT * FROM t LIMIT 100` | — | 0.6ms |
| (for reference) `SELECT COUNT(*) FROM t` | 8.3ms | unchanged |

Opening a table and looking at the top of it is the most common thing anyone does here.
The conditions for stopping early are deliberately narrow — **getting it wrong silently
drops rows** — so only shapes where "the first k are provably enough" qualify (no join,
no WHERE, no ordering, not a single parenthesis in the select list, and so on). With an
`ORDER BY` it reads everything. Nine shapes that must *not* stop early are pinned by tests.

#### The typo hint only appeared for the first keyword

```
before:  SELECT id FROM t GROPU BY id   -> Syntax error in FROM clause near 'BY id'.
after:   SELECT id FROM t GROPU BY id   -> ... near 'BY id'. Did you mean 'GROUP'?
```

`FORM`, `WEHRE`, `GROPU`, `ORDR` and `HAVNG` all fell through. The first attempt aimed
the hint at **the leftover text**, which produced "Did you mean 'ON'?" for
`FROM users WEHRE id = 1` — the misspelled word had been **swallowed as an alias** and
the leftover was `id = 1`. **A wrong hint is worse than none**, so the hint now looks at
the word that was consumed as the alias.

#### Test names were colliding

A failure report gives you the name and nothing else, so two tests with one name leave
you unable to tell **which one**. Counting statically makes constructed names like
`t('... ' + n + ')')` look duplicated, so the check counts **assembled** names
(`Meta: test names are unique`). It found 11; all are fixed.

While there, a string returned by an `fn`-style test is now used as the failure reason.
Everything used to collapse into "UI or Local Storage Test Failed", which meant
**throwing was the only way an `fn` test could say why it failed**.

#### Thirteen index rows named only a version

`test/INDEX.md` exists to be read by "where is this guarded", not "when did it arrive",
and yet 13 of its 78 rows said nothing but `regression tests for v1.9 additions`. They
are rewritten from what the suites actually contain (e.g. *conditional functions like
DECODE / NVL2, dates, numbers, strings, the run log*). The titles live in the suite files
themselves, so that is what changed.

#### lint watches for names going raw into innerHTML

The six places that interpolated a table name raw are fixed, but **the next person will
do it again**. The check reads only the right-hand side of an `innerHTML` assignment and
fails when a **data-derived name** — `tbl`, `table`, `col`, `name` — is not passed
through `escapeHtml` (#18).

The first attempt looked "within 40 lines of an innerHTML line" and mistook a **SQL
template** just below it (`SELECT * FROM ${table}`) for HTML, producing two false
positives. A check that cries wolf stops being read.

#### Also

- The error for an unusable CSV header was showing **the first data row**, because it
  read after `shift()` (`column 1 gives ''`). The header is kept aside now, and the
  message shows what was written plus a `columns` value you can paste straight back
- The delta-save breakdown (`saveStats`) had the numbers and showed them nowhere. The
  storage row now adds "The last save wrote 1 of 5 tables."
- Runtime errors being English is by design, but that was only written down inside
  `docs/`. It is at the top of the command reference now

#### A contrast test went in, and found one

What prompted writing it was **getting the measurement wrong**. Measuring right after
`luminaSetTheme()` catches `transition-colors` mid-flight, and `getComputedStyle` returns
the colour it is passing through. That nearly produced the conclusion "Help is at
1.96:1" (it is 7.56:1). The waiting is now part of the test.

With it in place, one real failure surfaced: **the console's count badge, in its error
state, sat at 3.76:1** (`bg-red-500` with white, 10px; AA wants 4.5:1).

```
n log lines   bg-gray-700  + text-gray-200   8.33  ok
n warnings    bg-amber-400 + text-amber-900  5.43  ok
n errors      bg-red-500   + text-white      3.76  no  <- the one you most need read
```

The badge that says "there are errors" was the hardest one to read. It is `bg-red-600`
now (4.90:1).

#### A modal added later escaped the watch

The list of modals is gathered from the declaration (`role="dialog"`), but **only the
observer watching for class changes was pinned to whatever existed at load**. A modal
added to the DOM afterwards got no Esc, no focus trap and no background `inert` — exactly
the "one of them behaves differently because someone forgot to register it" state this
design was meant to rule out. `body` is watched now, and anything added joins the list.

#### A ratchet on unprefixed globals

Opening this page adds **515 names** to `window`, of which 104 carry the `lumina`
prefix. The other 411 do not, and 251 of those are short ordinary names —
`saveDB`, `loadDB`, `showToast`, `escapeHtml`, `setLang`, `applyTheme`, `formatSql`,
`addTab`. Collide with an embedding page and **whichever loaded second wins, silently**.

Renaming 411 of them is not happening now (there are thousands of call sites). Growing
past today's count is what stops (lint #17): a new name either takes the `lumina` prefix
or the budget gets raised deliberately.

#### Two numbers both called an estimate

`est_memory_kb` in `SHOW STATUS` counts **allocated capacity**; `estimated_bytes` in
`SHOW TABLE STATS` counts **the rows actually present**. Capacity doubles as it grows, so
at 50,031 rows the two read **5,984KB and 2,409KB** — a factor of 2.5. Both are right and
they measure different things. What each one counts is now written next to both, and in
[PERFORMANCE.md](docs/PERFORMANCE.md), so neither gets read as the other failing to add up.

#### The English front door led into Japanese rooms

All 21 document links from `README.en.md` pointed at Japanese-only files. The three you
need in order to decide whether to adopt this are translated now.

| Translated | What for |
|---|---|
| [SECURITY.en.md](SECURITY.en.md) | `unsafe-eval`, passing values, stored data, **backups as untrusted input** |
| [docs/LIMITS.en.md](docs/LIMITS.en.md) | Scale, SQL, storage, speed, what is untested, what will not be fixed |
| [docs/API.en.md](docs/API.en.md) | The engine's 17 methods vs. the UI layer's 60 |

The rest stay Japanese, but the links in `README.en.md` are marked **JA** and there is a
table of which documents exist in English. The point is to stop **quietly** sending an
English reader into a Japanese room.

#### Failure codes were piling up under `OTHER`

`errorCode` exists for machines to branch on, and yet "no such function", "aggregates
nested", "ORDER BY position out of range" and "subquery returned the wrong number of
columns" were all `OTHER`. Nothing to branch on.

| Query | Before | Now |
|---|---|---|
| `SELECT SUM(COUNT(*)) FROM t` | `OTHER` | `AGGREGATE` |
| `SELECT * FROM t WHERE COUNT(*) > 1` | `OTHER` | `AGGREGATE` |
| `SELECT nosuchfn(1)` | `OTHER` | `ROUTINE_NOT_FOUND` |
| `ORDER BY 99` | `OTHER` | `LIMIT` |
| `LIMIT -1` / `OFFSET -1` / `LIMIT 1+1` | `OTHER` / accepted / SYNTAX | `LIMIT` |
| `FROM t a JOIN t a` | (was accepted) | `SYNTAX` |
| `IN (SELECT id, name ...)` | `OTHER` | `TYPE` |
| restoring a doctored backup | (was accepted) | `INVALID_BACKUP` |

`ROUTINE_NOT_FOUND` was a spelling miss: `'X' not found` was matched, but functions say
`'X' does not exist` and fell through.

#### Selecting a column that is not in `GROUP BY` was undocumented

```sql
SELECT k, v FROM t GROUP BY k;     -- v comes from the group's first row
SELECT name, COUNT(*) FROM users;  -- name comes from the table's first row
```

This matches MySQL's default; PostgreSQL errors. It means **an arbitrary row is returned
without saying so**, which now appears in [DIVERGENCES.md](docs/DIVERGENCES.md). The
behaviour stays — refusing it would break existing queries all at once.

#### One connection to storage, not one per call

`initDB()` called `indexedDB.open()` every time it ran — from five places, one of which
is the auto-save that fires every few seconds — and never closed what it opened. The
pile-up matters less than what it does the day a version is bumped: IndexedDB makes a
new-version `open` **wait** while an old-version connection is still held, and that wait
is only observable through `onblocked`. Without it the `await` never returns, so saving
and loading simply stop answering, silently.

The connection is kept and reused now, with `onblocked` and `onversionchange` in place.
The first says "close the other tabs"; the second **gets out of the way** — not closing
is what leaves the other tab hanging. A dropped connection clears the cached handle.

#### macOS was told "Ctrl" the whole time

All 24 shortcuts already accept `metaKey`; Cmd + Enter has always worked. What was wrong
was the **labelling**: "Ctrl +" appears in 146 places, Cmd / ⌘ in one.

Rewriting 146 places was not the fix. The Japanese source text *is* the dictionary key,
so branching on the platform there would need one dictionary per platform. Instead the
rendering pass swaps "Ctrl" and "Alt" inside `<kbd>` elements and `title` /
`aria-label` attributes once everything is drawn (`js/ui/platform-keys.js`), and it is
on the `i18nRerender` list so a language switch re-applies it. It does nothing off macOS.

#### On a narrow screen, Run was off the edge

At 375px wide (an iPhone held upright), the Run button's right edge sat at x=397 — **the
button you press most could not be pressed**. The outer row wrapped; the inner group
holding the run controls was still `nowrap`.

#### The denominator was unreachable

```
before:  Showing 50 of 50,000 (display cap 100)
after:   Showing 50 of 100 (of 5,000)
```

With the row limit set to 100, scrolling never gets past 100. The unreachable 50,000 was
the denominator and the reachable 100 was in the parentheses. When two numbers are being
counted, the one you can walk toward belongs on the bottom.

#### Nobody had checked that Node could read it

`package.json` claims `engines.node >= 18`, and CI ran only bun. "Works on Node 18" was
a promise nobody verified. Node 18 and current now both run `import` (ESM) and `require`
(CommonJS) against the package entries.

`bun tools/bench.mjs` runs in CI too — **not to fail anything**. CI machines are slower
than a desk and vary run to run, so a threshold there produces false red. The value is
the record: when the numbers in `PERFORMANCE.md` drift from reality, you can see when it
started.

The version lives in `package.json` and in `LUMINA_VERSION`, with nothing comparing
them. lint does now (#16, reaching 16 checks).

#### Things that were never written down

Two additions to `SECURITY.md`: **a backup file is untrusted input**, and **the CSP on
this page is not decoration** — the hole above stayed at "HTML entered, nothing ran"
because the CSP stopped it, and adding `'unsafe-inline'` removes that. The rules for
opening the same database in several tabs are written out too: **the last save wins**,
there is no row-level merge, and other tabs do not reload unless asked.

#### A backup from outside was not treated as coming from outside

Backup files get passed around. `restoreBackup` read them without checking, so a
doctored backup could create a table **named** `x<img src=x onerror=...>`. The sidebar
puts table names into `innerHTML`, so **that element really did enter the DOM** — the
CSP was what stopped it from running, which means the CSP was the only thing stopping
it. And once such a table was in, `DROP TABLE` refused it under the same name check, so
it **could not be removed**.

The refusal now happens at the door (`importFromIDB`). Restoring replaces the database,
so a single unusable name **rejects the whole file** — letting part of it in is the more
dangerous option, and refusing costs nothing since the file is still there. Loading from
storage does not refuse; it skips those tables and records their names, so an already
poisoned store is not a total loss. The skip is announced rather than silent: the next
auto-save drops them from storage too, so it has to be said before that happens.

The sidebar also escapes table names now. Closing the door does not remove the habit of
**leaning on an identifier rule that lives three layers away**.

#### CSVs were assumed to use commas

`importCSV` and `inspectCSVHeader` hard-coded the comma, so **the `;` CSVs written by
Excel in German and French locales**, TSVs and pipe-separated files all collapsed into a
single column — and the collapsed column came back as `usable: true`, so checking the
result showed green. The import screen had detection; the API did not, so **the same
file gave different answers depending on which one you used**.

There is one detector now, in the API, and the screen calls it. The screen's own
"count the delimiters on line one" version is fooled by **a header that contains the
delimiter while the body does not** (`a;b` as a header over single-column rows). The new
one parses with each candidate and keeps only the delimiter whose header splits into two
or more columns *and* whose data rows agree on that count. When you pass a delimiter
explicitly and get one column, the result carries a `delimiterHint`.

#### `LIMIT` and `OFFSET` were quietly reinterpreted

| written | before | now |
|---|---|---|
| `LIMIT 2.5` | silently 2 rows | 2 rows plus a `LIMIT_TRUNCATED` warning |
| `OFFSET 1.5` | silently truncated | same, plus `OFFSET_TRUNCATED` |
| `OFFSET -1` | accepted as 0 | error |
| `LIMIT -1` | error | error (unchanged) |
| `LIMIT 1+1` | `Syntax error in FROM clause near '+1'` | `LIMIT takes a plain number or ALL` |

Refusing `LIMIT -1` while waving `OFFSET -1` through was the asymmetry. `LIMIT 1+1`
consumed the `1` and left `+1` behind, and that leftover fell into the FROM-clause check
— **an error pointing at somewhere unrelated**.

#### The same alias could be used twice

```
SELECT * FROM t a JOIN t a ON 1 = 1
```

returned 25 rows (5 × 5) with **only the left table's three columns**. The right-hand
table affected the join but none of its columns could be named. MySQL and PostgreSQL
both refuse with `Not unique table/alias`; so does this now.

#### Moving a query to the worker changed the answer

`sync()` sent **only the tables**. The worker holds a fresh engine, so its settings
stayed at their defaults:

```
SET division_by_zero = error;  SELECT 7/0;
    main thread   error (DIVISION_BY_ZERO)
    worker        NULL              <- same query, different answer

SET @greeting = 'hi';  SELECT @greeting;
    main thread   'hi'
    worker        NULL
```

There is a "run in the worker" button on screen. Pressing it changed the answer. The
divide-by-zero setting, user variables, foreign-key checks and session settings travel
with the copy now, and the freshness fingerprint includes them — without that, changing
only a setting leaves the fingerprint still and the stale copy answers.

#### The types had drifted 37 members behind

`window.LuminaDB` exposes 60 public members; `LuminaDBAPI` in `types/luminadb.d.ts`
declared 23. `rows()`, `row()`, `value()`, `pluck()`, `csv()`, `explain()`, `prepare()`,
`backup()`, `restoreBackup()`, `subscribe()`, `migrate()`, `snapshot()`, `eachBatch()`,
`cursor()` and 23 more **existed but failed to type-check**.

The cause was plain: lint check #12 **asks you in prose** to add the name to
`types/luminadb.d.ts`, and never checked. It counts now instead of asking (#15), in both
directions, so a declaration with no implementation fails too. lint reaches 15 checks.

#### The tooltips stayed Japanese in English

`data-i18n-skip` marks a container whose **text** is redrawn by JS — leave it alone.
The walk, however, turned back at the element itself, so every
`title` / `placeholder` / `aria-label` **below** one of the 68 marked containers was
missing from the sweep along with it.

With tables and a result on screen, **135 attributes** stayed Japanese in English mode,
and most of them already had a translation sitting unused in the dictionary: the find
and replace boxes, the table list, the editor tabs, the palette suggestions — **the
names a screen reader reads out**. Only the text is skipped now; attributes are
collected inside the mark too, taking it from **135 to 11**. What is left is the
language switch's own tooltip (deliberately bilingual) and things that need a redraw,
like the result's column headers.

#### Two of the redraws on a language switch were hitting nothing

`i18nRerender()` calls 14 render functions **by name**, guarded with
`typeof window[fn] === 'function'` so it survives being called before they load.
`renderConsole` and `renderEditorTabs` were **not the names of any global** — the real
ones live inside console.js and are called `renderTabs` — so the guard quietly skipped
both, every time. That is why the log and the editor tabs stayed Japanese. Calling by
name means **a call that never happened says nothing**.

#### Ctrl + ` was the one shortcut that did not work on macOS

All 24 shortcuts accept `metaKey`. One place — `js/ui/console.js` — checked only
`ctrlKey`, so on macOS the console toggle alone was dead.

#### Auto-save was filling the console

`console.log("Database auto-saved.")` fired every few seconds. It buries whatever the
user is actually reading, and that one line was hard-coded English (it never went
through `idbT()`). When the write landed is already shown in the storage row, so it is
gone.

#### `errorCode` was lost only when the worker actually threw

Engine failures carry a machine-readable `errorCode`. **Ordinary failures come back as
a `{ error, errorCode }` result**, so the code already survived the worker hop. What
lost it was the separate path where an exception genuinely propagates. Structured clone
drops an Error's own properties, so the worker now sends the code alongside and the
main thread puts it back. That path is rare, but "the shape of a failure depends on
where it ran" is not a difference worth keeping.

#### CI was running 4 of the 7 suites

`test/timezone.mjs` (six zones), `test/esm-smoke.mjs` (the shipped form) and
`test/no-network.mjs` (no traffic) were written and never wired in. Each takes seconds,
so they ride along in the job that already has a browser.

**The fuzz seed is now rotated.** While it was one default seed, CI was structurally
incapable of finding the failures that only appear under a different one — the
`__divCfg` bug fixed in this release (an expression returning the previous answer on
its second call) never once hit under the default and showed up on the first run of
seed 2. It stayed green while it was broken. The seeds are fixed values (1 / 2 / 3), so
a failing run reproduces verbatim.

The jobs now have a `concurrency` group; pushing twice used to let the run whose result
nobody wants finish anyway.

**The counts are gone from ci.yml.** They read 47,451 / 53,413 — stale along with the
note beside them saying they would go stale. They live in the generated files now.

#### Only the index's preamble had stopped moving

`test/INDEX.md` is generated, but the line just above the table — "suites are in the
order they arrived (`v2` … `v73`)" — was written by hand. The table moved and that one
line did not, so it said v73 while v75 existed. It is counted now (`v2` … `v75`,
78 suites, 4,669 cases).

#### An input with no name, and a publish with no gate

The name prompt's input had no accessible name; a screen reader called it "edit text".
It is tied to the heading and the hint now, and the two hidden file inputs got names
too. `package.json` had no `prepublishOnly`, so it could be published without `check`
or `lint` — and `files` was missing `CHANGELOG.en.md`.

#### lint reaches 14 checks

`14. Unclosed HTML` is new. `LuminaDB.html` is 1,300 lines and 500+ elements; a browser
silently repairs an unclosed `div`, so you find out when the layout breaks.

---

#### Every limit on one page

Deciding whether to adopt this meant walking the end of the README, `DIVERGENCES`,
`SECURITY` and `PERFORMANCE` to assemble the picture. [docs/LIMITS.md](docs/LIMITS.md)
now lists **scale, where it runs, SQL, storage, speed, what the tests do not cover, and
what will deliberately not be fixed** in one place, each row linking to the reasoning.

#### The changelog had outgrown itself

3,590 lines across 52 releases meant opening it did not get you to the current one. The
three most recent stay in `CHANGELOG.en.md`; the other 49 moved to
`docs/CHANGELOG-archive.en.md`. `CONTRIBUTING.md` records the rule: adding a fourth moves
the oldest out.

#### The sample CSVs had become LF

`examples/*.csv` are written with CRLF to look like an Excel export, and `.gitattributes`
was normalising them to LF — **quietly undoing the very thing they demonstrate**. They
are marked `-text` so their bytes survive.

#### Temp tables do not survive a failed statement

`PIVOT`, derived tables, CTEs, `APPLY`, `VALUES` and `information_schema` all materialise
into `__tmp_` tables first. The names are fixed, so anything left behind is picked up by
**the next statement**. Nine cases, succeeding and failing, now pin that count at zero.

#### "Just open it" — with nowhere to open it

The README had no screenshot and no place to try it. Prose alone is a poor basis for a
decision.

- **Screenshots** (Japanese and English), regenerated by `bun tools/screenshot.mjs`. It
  drives a headless browser, runs one query and captures the result, so **the contents of
  the picture are built from source every time**.
- **How to publish a demo** in [docs/DEPLOY.md](docs/DEPLOY.md), with
  `.github/workflows/pages.yml` included — one setting in GitHub Pages turns it on, and
  nothing is published by default. The published site includes the test suites, so
  **a visitor can run all 53,519 tests from that page**.
- **What stops working over `file://`** (workers, encrypted storage, `postMessage`) is now
  a table. Those are browser restrictions, not gaps in this project.

#### A walkthrough with realistic data

The three sample tables exist so you can write SQL the moment you open the page. They are
**not shaped like real work**.

```
examples/sales.csv      600 orders (region, channel, product, qty, unit price, discount)
examples/payments.csv   587 payments
```

**They deliberately do not agree** — 13 unpaid orders and one wrong amount. Importing,
reconciling, aggregating, charting and exporting takes about three minutes
([examples/README.md](examples/README.md)).

The walkthrough leaves a genuine mistake in place — a Japanese column alias, which the
engine rejects — because people really do write that.

#### Who it is for, and what it competes with

Both now sit at the top of the README.

- **The reader**: someone who can write SQL and would rather not stand up a server.
- **The comparison**: not SQLite, but DB Browser for SQLite, DBeaver, sql.js,
  DuckDB-Wasm and spreadsheets. It runs where **you cannot install software** (unlike the
  first two) and **ships a screen** (unlike the next two). For analytics past a few
  million rows, DuckDB-Wasm is the better tool — and the README says so.
- **The three things the name refers to** (the app, the engine, `window.LuminaDB`) are
  now distinguished. The app is the primary one.

#### How far you can rely on it

| | Guideline |
|---|---|
| Rows | tens of thousands to a few hundred thousand (200k x 6 ≈ 120MB) |
| One query | 5–50ms over 200k rows |
| People at once | **one** |

Followed by what is reasonable today and what is not. **Not as the only copy of a record
that matters** — clearing site data destroys the key with it, and there is no backup.

#### The full SQL surface is readable from the repository

All 592 examples lived inside the app. Anyone evaluating it looks at the repository first,
so that was backwards. `docs/SQL.md` is now **generated** from `js/ui/help.js`
(`bun run check` catches drift — writing it twice guarantees divergence, so it is copied).

Alongside it: `docs/API.md` (the entry points, separating the engine's 17 from the app's
50-plus) and `docs/FEATURES.md` (an inventory of the 15 dialogs, with a place to mark one
for removal).

#### "It never leaves the machine" is now a test

```
bun test/no-network.mjs
  static : no external host referenced across 42 js/ files, the HTML or the CSS
  CSP    : default-src 'self' / connect-src 'none' / form-action 'none' / object-src 'none'
  running: 44 requests, every one to its own origin
```

Until now that claim was the author's word for it. It is checked statically *and* while
driving the real UI.

#### One person is a single point of failure

`CONTRIBUTING.md` now lists **eight jobs suited to a first contribution** — each half a
day's work, each with a defined way to check it.

#### A bug found while taking the screenshot

Switching the interface language left **the results footer ("10 / 10 rows") in Japanese**.
Re-rendering after everything is drawn returns early ("nothing left to add"), so it never
reached the code that rewrites the footer. That update is now its own function, called
when the language changes.

---

#### "About 26ms" was off by a factor of four

The README said "scanning 200k rows with a `LIKE` filter measures about 26ms" without
saying **on what machine, over what shape of row, or across how many runs**. Made
reproducible and measured, `LIKE '%word%'` took **112ms**.

`bun tools/bench.mjs` now exists. It prints the environment (CPU, runtime, row count)
first and takes the median of 3–7 runs. The README's numbers were replaced with that
output, environment included.

Measuring it turned up two things worth fixing:

| Operation (200k rows) | v1.53 | v2.0 |
|---|---|---|
| `LIKE '%word%'` | 112 ms | **31 ms** |
| `LIKE 'word%'` | 95 ms | **44 ms** |
| Filter on a date range | 210 ms | **51 ms** |

Both were "rebuilding the same thing once per row". A `LIKE` pattern does not change
between rows, yet a `RegExp` was **compiled 200,000 times**. Date comparison built two
`Date` objects per row, when ISO timestamps written the same way sort identically as
plain strings.

#### The result says whether an index was used

```js
db.executeQuery("SELECT * FROM sales WHERE region = 'R3'").indexUsed
// -> 'sales(region)'   an index served it; absent means a full scan
```

"Is this slow because there is no index, or because there are a lot of rows?" previously
meant rewriting the query as `EXPLAIN`.

Note that `scannedRows`, despite the name, is **the number of rows in the result** (or
rows changed, for DML) — not rows examined. Rows examined is not counted anywhere,
because counting them would slow the scan itself. The type definitions now say so.

#### The limits were measured

The 20,000-row rendering cap was a number with no reasoning behind it. Measured on the
real page, appending `<tr>` with six `<td>`s costs:

| Rows | Time |
|---|---|
| 1,000 | 159 ms |
| 5,000 | 497 ms |
| **20,000** | **2,539 ms** |
| 100,000 | 13,838 ms |

About 0.13ms per row. 2.5 seconds at 20,000 rows is where "waiting" turns into "frozen".
(In practice rows are added as you scroll, so the first paint is 50 rows.)

#### Where nothing changed, that was measured too

- **N aggregates mean N passes** (one costs 9ms, four cost 43ms). A single pass would be
  4x faster, but aggregate evaluation branches for `FILTER`, `DISTINCT` and windows, so
  merging them means rebuilding aggregate execution. 43ms over 200k rows is fine.
- **The hash join always builds on the right-hand table.** "Build on the smaller side" is
  the textbook rule, and measurement says **the opposite is faster here**
  (`big JOIN small` 14.5ms, `small JOIN big` 9.2ms) — the number of probes dominates.
  Following the rule would make it slower.
- **Whether memory grows over ten minutes of continuous use** is still not tested. What
  is not known is written down as not known.

Method, the reasoning behind each limit, and what is still slow:
[docs/PERFORMANCE.md](docs/PERFORMANCE.md).

---

#### Housekeeping for maintainability

An entire feature — writing through a view — **was never reached by any of the 53,000
tests**. Fixing how coverage counts (it treated `if (` as a function, and listed
functions covered by other suites as unreached) left 31 genuinely unreached functions,
most of them updatable views and INSTEAD OF triggers.

`js/tests/test-suite-v75.js` (50 checks) closes that: **83% → 98%**. The two that remain
are things like a guard that only trips after a million iterations, where reaching it
proves nothing.

Two findings fell out of that work:

- **`_atomicStatement` was called by nobody.** It survived as "a wrapper that runs a
  statement atomically" while the callers had inlined the same three steps. Removed.
- **A runaway stored-procedure loop froze the tab for two minutes.** The guard only
  counted to a million iterations, and a near-empty `LOOP SET i = i + 1` takes four
  minutes to get there (measured: 19,456 iterations in 5.2 seconds). The default
  `statement_timeout` is 0, so nothing else stopped it. It **now stops on elapsed time**
  as well, at five seconds.

#### The public surface goes from 26 methods to 17

`compileCondition`, `splitSelectClause`, `expandSubqueries` and six other
statement-assembly internals sat on the prototype without an underscore, indistinguishable
from things you may call. They moved behind `_` (195 call sites; only the engine itself
was calling them).

#### A 5,666-line file becomes two

`engine-expression.js` splits into **the tools for evaluating a row**
(`engine-expr-lib.js`, 3,245 lines) and **the code that assembles SQL text into
JavaScript** (2,438 lines). They share one scope, so nothing changes at runtime.

#### Failures now carry a code

```js
const r = db.query(sql, params);
if (r.errorCode === 'CONSTRAINT_UNIQUE') { ... }
```

The message (`error`) stays English and unchanged; a short code arrives in a **separate
field** (`TABLE_NOT_FOUND`, `CONSTRAINT_PRIMARY_KEY`, `TIMEOUT` — 28 of them). Rather
than editing 500 inline message strings, the code is derived from the message at the one
place that returns `{error}`.

#### lint goes from 8 checks to 13

The five added here all come from holes this project actually fell into.

| Check | What it stops |
|---|---|
| 9. Files that never load | The engine's file list lives in five places; missing one breaks that entry point alone (splitting out `engine-expr-lib.js` in this release missed the SQL runner's list and failed 47,053 tests) |
| 10. Internals nobody calls | Leftovers like `_atomicStatement` |
| 11. Generated-code targets | Rewriting to `__abs(` when the library has no `__abs` — that function alone returns NULL, silently |
| 12. A widening public surface | Fails when a method without `_` appears |
| 13. Missing function registration | Adding one SQL function touches five places; miss one and it fails |

Instead of "put registration in one place", the guarantee is "miss it and the build fails".

#### Things that were never written down

- A **which-dialect-did-this-follow** table in `docs/DIVERGENCES.md` (24 rows). There is
  no runtime dialect switch, so that table is the behaviour.
- **What comes next** (features are done; stabilisation from here) and a **non-goals**
  table in `CONTRIBUTING.md` — what could be fixed but deliberately will not be, with the
  reason, so it does not get re-litigated.
- The nested-quantifier check that refuses `(a+)+` is **itself a linear character scan**
  and cannot go exponential (measured 0.8–7.7ms at the 1,000-character limit). The
  measurement is now in the code.

#### 61% of the screen was everything except the answer

Measured at 1280x800, the result grid had **308px — 39% of the window, nine rows**.
Above it sat the header (61), the first-run strip (51), the editor (313), the
transaction bar (37) and the result bar (91).

The editor was the largest, and it was **208px even with three lines in it**.
Now it fits the number of lines — unless you have set a height yourself by dragging
the splitter, in which case nothing changes. The editor does not wrap, so the number
of lines is exactly the number of newlines: no estimating.

| | Before | Now |
|---|---|---|
| Editor (a 3-line query) | 208px | **139px** |
| Result bar | 91px | 75px |
| Transaction bar | 37px | 33px |
| Left for the result | 308px (39%) | **393px (49%)** |
| Rows visible | 9 | **13** |

There is also a **Fold the editor** button: one press folds it away for
**62% and 17 rows**, and pressing it again restores the height it had. Setting
*Row height* to *Tight* takes a row from 29px to 22px — **18 rows**.

The splitter was an 8px hit area with a single 2px line drawn in it, which **did not
look like something you could grab**. It is 12px now, with a longer, thicker grip.

#### A footnote with three numbers, and an empty result with no lead

"Showing 50 of 100 rows (500 in total)" put the rendered count, the render cap and
the total side by side. **Two numbers at a time** is the limit now.

```
while loading:  Showing 50 of 100 rows — scroll down to load more
at the cap:     Showing the first 100 rows (500 in total) — raise "Rows on screen" to see more
```

An empty result said only "No rows returned." That does not separate **an empty
table** from **a condition that is too strict**, so the row count of the table the
statement reads is now added.

```
No rows returned. users has 500 rows. Try loosening the WHERE condition.
No rows returned. users has no rows at all. Put some data in first.
```

Column widths could be dragged, but **every reload started over**. They are
remembered per column name. Aggregated results keep no primary key, so hovering the
row number now describes what is in that row.

The pin button showed its state through colour and label, but the button itself is
folded inside **More ▾**, so **you had to open it to see**. While something is pinned,
a marker appears where nothing is folded (pressing it goes straight to the diff).

#### A typo always cost one failed run

Whether the statement you are typing even parses was only knowable by running it.
`SELECT`-shaped statements now go through `EXPLAIN` (which plans without reading
rows) and the verdict appears beside the editor heading. **Anything that cannot be
judged is not painted green** — write statements get no seal of approval, just a
statement count.

```
SELECT * FROM ordrs        ⚠ Not readable yet   (the engine's message in the tooltip)
SELECT * FROM orders       ✓ The syntax parses
SELECT 1; SELECT 2;        2 statements · ✓ The syntax parses
UPDATE t SET a = 1         (says nothing)
```

Completions appeared, but **how to accept one was written nowhere**. The suggestion
list now carries "Tab to insert · ↑↓ to choose · Esc to close" along its foot.

*Check without running* shows a query plan for `SELECT` and the affected rows for `UPDATE` /
`DELETE`. One name, two outcomes — so the tooltip now says which one you will get.

Undo said "Undo", **the same words as the editor's `Ctrl+Z` for a different thing**.
It is "Undo the data change" now, and afterwards it says the table contents were
rolled back and the text in the editor was left alone.

#### The only data to try things with was a column of numbers

Test data meant "generate dummy rows". The business-shaped CSVs in `examples/`
(600 orders, 587 payments) were mentioned only in the README — and could not be
fetched anyway, because this page runs under `connect-src 'none'`. **The same shape
is now built in place**, from a fixed seed, so it is the same table every time.

```sql
-- the 13 orders with no payment (they do not match on purpose)
SELECT s.* FROM sales s LEFT JOIN payments p ON p.order_id = s.order_id
WHERE p.order_id IS NULL;
```

Export offered six ways (CSV, JSON, report, Markdown, TSV, INSERT) with **nothing to
choose by**. Each now names where it is going ("Open in Excel or a spreadsheet",
"Into a ticket, chat or review").

The five tabs of the data screen were flat, so **the fact that saving was split
across two of them** did not read. They are grouped: `Keep in: This browser / DB
file` | `Move: Import / Export` | `Sample & test data` (import first — the order
was backwards too).

#### "Settings" alone does not tell you whether to go in

The settings screen from the previous release stacked everything on one page, so
**you had to open it to find out what was there** (on a phone the data button was
two screens down). Tabs put three names in front of you the moment it opens.

```
Display … language, colour scheme, row height, log entry point · reset to defaults
Data    … save / load / import / export · when the last backup was taken
Keys    … the six you will use, and the way to the full list
```

**Anywhere you can change something, you need a way back.** *Reset display settings*
is there for the person who made the colours unreadable and cannot remember which
switch did it.

There are 16 panels now, and the browser tab says which one is open. The **browser's
Back button closes it** — until now Back left the page entirely, taking the
half-written query and your place in the app with it. (Where history cannot be
pushed, nothing changes: closing without the push would leave panels that cannot be
closed.)

The sidebar search matched tables and columns only; it matches **saved queries** now.
53 places take `Tab`, and the first ten are the sidebar — there was a skip link to
the editor but **no way to the results or back to the table list**, so both were added.

#### A number with no denominator is not progress

Saving said "Saving… (12 columns)". You could see it moving but not whether it was
nearly done. The storage layer had been passing `(done, total)` all along and
**the receiving side was reading only `done`** ("12 of 40 columns").

The only moving thing during a long run was the elapsed second count. The worker
(*Run in the background*) now reports after each statement: "14.2s · statement 3 of 8".
The main thread runs synchronously and cannot repaint mid-run — the worker is the
path built for long work, so that is where the progress comes from.

Creating a table said "done" and left you to **find where it appeared in the list**.
New and imported tables now flash once in place.

#### For what cannot be undone, saying so is not enough

Reset (erase everything) is outside the five-step undo — after erasing everything
there is nowhere to go back to. That cannot change, so **the way to take a backup
first** now sits in the confirmation itself. When the last backup was taken is shown
there and in settings (the colour changes after seven days). Autosave lives inside
this browser only, so it goes when the machine does.

Storage crossing 80% changed colour but never said **what to do next**. It now names
the tables taking the most room.

The log window could already be resized by its corner (CSS `resize`), but **reopening
it went back to 420x45vh**. The size is remembered. The position is remembered per
screen width — a corner chosen on a desktop, reused on a phone, only ends up clamped
against an edge.

#### Measured, then withdrawn (8 of them)

Eight of the fifty points turned out to be **already done**, or to be my own
measurement error.

| | The claim | What is actually there |
|---|---|---|
| 4 | The splitter position is not remembered | It is, under `luminadb_editor_height` |
| 11 | No ellipsis when a value is cut | Cells and headers both use `truncate` |
| 13 | Numeric and text columns look alike | Numbers are blue and right-aligned |
| 14 | No sum for a selected range | Two cells or more gives sum / average / count |
| 18 | No way to see which statement failed | Failed statements show ⚠ in red on their tab |
| 22 | History is the only way back to a statement | `Ctrl + ↑ / ↓` cycles through it |
| 38 | `Ctrl+S` gives no feedback | It raises "Saved the data to IndexedDB." |
| 46 | The sidebar does not close on a phone | Any button inside it folds the drawer |

---

#### New tests

- `js/tests/test-suite-v74.js` (48 checks) pins the semantics above.
- `test/timezone.mjs` evaluates 64 date expressions in **six time zones** and fails if a
  single character differs (320 comparisons). All 53,463 tests run in the author's
  `Asia/Tokyo`, so nothing was watching for the class of bug where a terminal west of UTC
  counts "January 1st" as the previous day.

---

### v1.53 — A release for the people who install it. Passing values, and the shape of what ships

A hundred findings were raised across the whole product; this release fixes the
**eighteen about packaging and the API** (plus two related). The rest are untouched.

**Installed from npm, there was no safe way to pass a value**

`LuminaDB.query(sql, params)` was implemented in `js/api/api.js` — a screen file, and
**not part of `dist/luminadb.mjs`**, which is what npm installs. So anyone who wrote
`import { createDatabase } from 'luminadb'` got `executeQuery(sql)` and nothing else:
to put a value in a statement, you had to build the string yourself.

The implementation moved to `js/engine/engine-params.js`, and the engine now carries the
entry points itself.

```js
db.query('SELECT * FROM t WHERE id = ?', [id]);
db.query('SELECT * FROM t WHERE id IN (:ids)', { ids: [1, 3] });
db.query(`SELECT * FROM ${db.quoteIdent(table)} WHERE id = ?`, [id]);
db.queryOrThrow(sql, params);        // throws instead of letting you miss `error`
```

`quoteIdent` rejects anything but letters, digits and `_`, because table and column names
cannot be passed as values. `query` is **not a real bind variable** — it escapes each value
and substitutes it as a literal. That warning now appears in the type definitions, the
README and `SECURITY.md`.

**And then that new file was never loaded by the screen**

`js/engine/engine-params.js` was added but listed neither in `LuminaDB.html`'s `<script>`
tags nor in the worker's `importScripts`. The SQL suite (47,451 cases), `bun run check`
and `lint` all stayed green; only the real-browser suite caught it, failing 15 cases with
`luminaBindParams is not defined`.

There are three places the same omission can happen — the screen, the worker, and the ESM
bundle — so lint gained a ninth check that verifies every implementation file under `js/`
appears in all three. Removing the file from each list in turn confirmed all three reports.

**`createDatabase()` handed back three sample tables nobody asked for**

```js
const db = createDatabase();
db.executeQuery('CREATE TABLE users (id INT, name TEXT)');
// → { error: "Table 'users' already exists." }
db.executeQuery('SELECT * FROM users');
// → Alice, Bob, Charlie ... ten rows you never wrote
```

The constructor seeds `users`, `products` and `orders`. The screen needs them so you can
write SQL the moment you open it; a library consumer only finds them surprising.
`createDatabase()` now returns **an empty database**. The screen and the 53,413 tests use
the constructor directly, so nothing there changes. Pass
`createDatabase({ sampleData: true })` if you want the samples.

**And the way it dropped them silently broke correlated subqueries**

The first attempt replaced the dictionary: `db.tables = {}`. But `tables` carries a
**non-enumerable back-reference** (`__engine__`) that correlated subqueries and sequence
functions use to reach the engine. Replacing the object drops it. The statement still
parses; the expression throws; the throw collapses to NULL — so:

```
SELECT id FROM o WHERE EXISTS (SELECT 1 FROM i WHERE i.g = o.g)
→ 0 rows, no error, no warning
```

The 47,451-case SQL suite and `bun run check` stayed green. **Only the fuzzer caught it.**
The samples are now cleared in place, and `executeQuery` checks the reference at the top of
every statement and reattaches it if it has gone — so it survives anyone replacing the
dictionary.

**Nothing tested the shape that actually ships**

All 53,413 tests exercise the engine loaded through `<script>` tags; none go through
`dist/`, `index.mjs` or `index.cjs`. Both of this release's escapes lived there.
`test/esm-smoke.mjs` (25 checks) now covers it: version agreement, starting empty, the
`query` / `quoteIdent` surface, correlated subqueries, the minified bundle, and the
`require()` entry. Run it with `bun run test:esm`.

**Both links in `package.json` pointed at nothing**

`homepage` was `./README.md` and `bugs.url` was `./docs/DIVERGENCES.md`; npm treats both
as URLs, so neither could be followed. They are gone, and the shape of the package is
drawn properly:

- an `exports` map (`luminadb`, `luminadb/min`, `luminadb/package.json`)
- `index.cjs`, so `require('luminadb')` works
- `files` no longer carries the screen (`js/`, `css/`, `LuminaDB.html`), the tests or the
  tools. npm gets **the engine only** — not the 1.2MB screen or the 2.7MB of tests
- a minified build, `dist/luminadb.min.mjs` (505 KB, 151 KB gzipped)

**The sizes are measured now, not assumed**

`tools/build-esm.mjs` reported "1175 KB" by counting characters. The comments are in
Japanese, so the real figure is 1328 KB — it had been understating itself by 12%. Both
build tools now count bytes, and the README carries the measured table:

| Entry | Raw | gzip | brotli |
|---|---|---|---|
| `luminadb` | 1,328 KB | 336 KB | 247 KB |
| `luminadb/min` | 505 KB | 151 KB | 124 KB |

`sideEffects: false` is set, but **you cannot take only part of it**. The bundle wraps the
whole engine in a single function, so importing `LUMINA_VERSION` alone costs the same as
importing everything. The documentation now says so instead of implying otherwise.

`bun tools/sri.mjs` prints sizes and sha384 subresource-integrity values for CDN users.
Those change with every release, so they are printed on demand rather than written down.

**Promises that were never written down**

- `SECURITY.md` — that `unsafe-eval` is required (and is **kept as a design constraint**:
  the expression engine is 5,607 lines with 47,451 tests against it), that the CSP hashes
  break silently if you edit the HTML at the destination, how to pass values, how storage
  is encrypted, and a list of what is **not** treated as a vulnerability
- `CONTRIBUTING.md` — the generated-artifact table, the five commands to run before a
  commit, the versioning policy (anything that changes the result of an existing query is
  MAJOR), the `files` boundary, and what is deliberately not being fixed
- `.gitattributes` / `.editorconfig` — to stop the CRLF/LF mixture growing any further
  (it is what broke the CSP hashes in v1.50)

**Also**

npm, CDN and packaging sections in `README.md` / `README.en.md`, including that worker
execution needs the repository rather than the package, that `js/worker/` and `js/engine/`
must keep their relative positions, and that workers do not run from `file://`. Four new
entry points in the type definitions, plus a note that `QueryResult` has a different shape
on success and failure. A broken relative link in `CHANGELOG.en.md`. `SECURITY.md` added
to the npm package.

---

### v1.52 — Eighth pass. A lock that did not look locked, and a wait I built myself

Fifty findings, forty-five fixed. Five were **my own measurement errors** (listed at the end).

**The lock was on, and the screen neither showed it nor honoured it**

With `SET read_only = ON`:

```
[Read-only]  [✎ Editable: users]      ← two contradictory badges on one bar
+ Row                                   ← still pressable (disabled: false)
double-click a cell → editor opens → Enter → value unchanged, nothing said
```

`analyzeEditableSelect` looked only at the shape of the result, never at the lock.
The lock now sits **above** that question. The badge reads "Not directly editable —
the database is read-only", the row actions are disabled, and each says why.

**A queue I added was making errors wait twelve seconds**

v1.50 fixed toasts overwriting each other by queueing them — and queued **errors** too.
An undo-bearing toast stays up for 12 seconds, so an error behind it waited a measured
12,143ms: you press something, nothing happens, and the reason arrives long after you
have moved on. The outcome of a press no longer waits: errors and action-bearing toasts
displace whatever is showing (measured 12,143ms → under 200ms).

**Nothing could undo a half-applied script**

When statement 3 of 4 fails, statements 1, 2 and 4 stay applied. That is correct for a
non-transactional script, but the notice only said "3 of 4 succeeded" — never that the
data had changed — offered no way back although the snapshot machinery exists, and told
you to "switch with the tabs" when there were zero tabs. A snapshot is now taken before
any script that writes, and the notice says "The 2 statements that succeeded are already
applied. [Back to before the run]".

**While the worker ran, the previous answer looked current**

For 17.8 seconds the results area kept the previous query's table, the Run button kept
its label (the synchronous path says "Running…"), and nothing moved. The area now dims,
an elapsed-seconds line appears, and both paths label the button the same way.

| | Fixed |
|---|---|
| The cell dialog | Stayed open across a new query, describing a value that was gone |
| The selection stat | Carried into the next result: "10 cells · sum 15" beside a one-cell result |
| Disabled controls | Commit / Rollback / +Row / −Row said what they do, never why they were off |
| Prepared statements | Never appeared anywhere in the UI |
| The data dictionary | Claimed "every table and column on one page" while omitting views and indexes |
| Section headings | INDEXES / SEQUENCES / PROCEDURES in English, directly under the Japanese "表" |
| Sequences | Showed the word `null` before anything had been drawn |
| The reference | 41,723px and 58 sections, and the category select reset the moment it jumped |
| Headings | One for the whole app (`H1: LuminaDB`) |
| Landmarks | An unnamed `<header>` and no `<nav>` around the schema list |
| Decorative icons | All 21 visible SVGs lacked `aria-hidden` |
| `aria-rowcount` | Reported 50,000 when only 20,000 rows can be reached |
| Float rounding | `0.1+0.2` gave 0.3 while `1/3.0` gave 0.3333333333333333 |
| Lost precision | `12345678901234567890` silently became `…567000`; it is now marked and explained |
| Notation | `1e+21` and `1e-9` were the odd ones out in a column of decimals |
| Booleans | `true` and the string `'true'` differed only by colour (now `✓ true`) |
| JSON cells | Nothing said a value was JSON until you opened the dialog |
| Elapsed time | 17,807.10 ms and 0.20 ms shared a format and a digit count |
| Long column names | An 80-character name made a 957px column (cells truncate; headers did not) |
| The result filter | No case sensitivity, though the editor's search has it |
| Reports | Always titled "LuminaDB の実行結果", and always light |
| Share links | Carried whatever query string the page happened to have |
| History search | Full-width input never matched |
| The schema diagram | Zoom reset on close, and "Fit" left the view scrolled to the left edge |
| The console | No "info" or "success" filter, and the count ignored the filter |
| The undo window | 12 seconds even after rewriting 200,000 rows (now 30) |
| The schema editor | Previewed a `CREATE TABLE` that an edit never runs |
| "Did you mean" | Answered `o.id` with `id` from a different table — the name as typed |

**I broke it myself, and added a check**

I declared `const area` twice in one function. With plain scripts on the page, that makes
**the whole file's globals disappear**. lint passed, the SQL suites passed, and the real
browser run surfaced it as "runQuery is not defined" — a symptom nowhere near the cause.
lint now parses each file and reports the syntax error directly (verified against
`Cannot declare a let variable twice`).

**Five points that were measurement errors**

- **Descending sort does not work** — it does; I read the DOM before the re-render.
- **Ctrl+C copies nothing from a selection** — my synthetic events did not satisfy the `activeElement` guard.
- **Compare does nothing for mismatched columns** — it explains the mismatch and names both column lists.
- **The SQL import shows no detail** — through the data screen it lists each failed statement with its error.
- **The cell editor ignores the column width** — the column was simply wide; it stays within `cell − 8px`.

**Verification**

```
real browser      53,413 / 53,413   PASS
SQL suites        47,451 / 47,451   PASS
randomized        10,750 shapes / 0 mismatches
bun run check / bun tools/lint.mjs   both green
coverage          241 of 287 engine functions (84%)
```

---

**v1.51 and earlier** are in
[docs/CHANGELOG-archive.en.md](docs/CHANGELOG-archive.en.md) (49 releases). This file
keeps the three most recent; older entries move there.
