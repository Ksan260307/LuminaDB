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
