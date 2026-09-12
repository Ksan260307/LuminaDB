# Every limit on one page

**So that whoever decides whether to adopt this can finish reading in one place.**
These used to be scattered across the end of the README, `DIVERGENCES`, `SECURITY` and
`PERFORMANCE`. The reasoning behind each row is behind the link at the end of it.

日本語版は [LIMITS.md](LIMITS.md) です。

## Scale

| Thing | Limit | More |
|---|---|---|
| Rows | Tens of thousands to a few hundred thousand (200,000 × 6 columns ≈ 120MB) | [PERFORMANCE](PERFORMANCE.md) |
| Columns | Around 100 (tested at 81) | |
| Rows drawn on screen | 20,000 (about 2.5 seconds of rendering) | [PERFORMANCE](PERFORMANCE.md) |
| Length of one statement | 1,000,000 characters | |
| Loops in a procedure | 1,000,000 iterations, or 5 seconds | |
| Regex pattern | 1,000 characters. Nested quantifiers are refused | [DIVERGENCES](DIVERGENCES.md) |
| Concurrent writers | **One** (everything happens inside a single browser) | |

## Where it runs

| Thing | Limit |
|---|---|
| Browsers | Recent Chrome / Edge / Firefox / Safari |
| CSP | **`'unsafe-eval'` is required** (expressions are evaluated with `new Function`) |
| Opening as `file://` | No worker, no encrypted storage, no `postMessage` ([DEPLOY](DEPLOY.md)) |
| Node / Bun | Engine only — the UI and the worker are not included ([API](API.md)) |

## As SQL

| Thing | This implementation | More |
|---|---|---|
| Identifier characters | **Letters, digits and `_` only.** Japanese table, column and alias names cannot be created | [TYPES](TYPES.md) |
| Identifier case | Matched in lower case. The spelling you wrote is remembered and returned by `SELECT *` and by exports | [DIVERGENCES](DIVERGENCES.md) |
| Sorting | Code-point order. `COLLATE KANA` aligns width and kana, but **there is no reading order for kanji** | [TYPES](TYPES.md) |
| Integer range | ±(2^53−1). Beyond that values round, with a warning | [TYPES](TYPES.md) |
| `7 / 0` | `NULL` (`SET division_by_zero = error` for the standard behaviour) | [DIVERGENCES](DIVERGENCES.md) |
| Empty `PIVOT` cells | `0` for `SUM` only, `NULL` otherwise | [DIVERGENCES](DIVERGENCES.md) |
| `LIMIT` / `OFFSET` | A plain number or `ALL`. A fraction is truncated **with a warning**; a negative value is refused | |
| FROM aliases | Each table needs its own name. `FROM t a JOIN t a` is refused | |
| An ambiguous column in a join | An error across different tables; **only a self-join** resolves to the left | [DIVERGENCES](DIVERGENCES.md) |
| Bound parameters | **Not real ones.** Values are escaped and substituted into the text | [SECURITY](../SECURITY.md) |
| `?` and `:name` | Cannot be mixed within one statement | [SECURITY](../SECURITY.md) |
| Error messages | **Always English** (with an `errorCode` for machines) | [API](API.md) |
| Connecting to an external database | Not possible. Move data as CSV or a SQL dump | |

Smaller differences (`LIKE` and case, `CONCAT` with NULL, `SUBSTR(s,0,3)` and so on) are
listed in [DIVERGENCES.md](DIVERGENCES.md) alongside which database each one follows.

## Storage and data

| Thing | Limit |
|---|---|
| Where it lives | This browser's IndexedDB (AES-GCM, with a non-extractable key) |
| Key backup | **There is none.** Clearing site data takes the key with it |
| What it protects against | Other applications on the same machine. **Not** other JavaScript on the same origin |
| Contexts with no Web Crypto | Stored in the clear, and the storage row says so |
| Read-only | `SET read_only = OFF` lifts it. Pass `{ lock: true }` to make it unliftable |
| Share links | The SQL travels in the URL fragment (and lands in the recipient's history) |
| Several tabs | **The last save wins.** There is no row-level merge |

Details in [SECURITY.md](../SECURITY.md).

## Speed

| Thing | How it stands |
|---|---|
| N aggregates | One pass when the argument expression is the same; one per distinct expression otherwise |
| Peeking at the top of a table | `LIMIT` stops the scan itself (10 rows out of 50,000 in 0.2ms) |
| Join build side | Always the right-hand table (the "build from the smaller side" rule of thumb is **slower** here) |
| Sending to the worker | The whole table goes across, not a delta |
| `exportSQL` | 260ms for 200,000 rows |

All measured, and all **left as they are** on purpose. The reasoning is in
[PERFORMANCE.md](PERFORMANCE.md).

## What the tests do not cover

| Not covered | Why |
|---|---|
| Branch coverage | What is counted is "was this function entered at least once" (99%) |
| Where the tests are thick | Whether the weight sits where things actually break is not measured |
| Memory over a long session | Nothing checks that ten minutes of continuous use does not grow without bound |
| The UI in other time zones | Date expressions are checked in six zones; the UI only in `Asia/Tokyo` |

Details in [TESTING.md](TESTING.md).

## What will deliberately not be fixed

Removing `unsafe-eval` / case-sensitive identifiers / gojūon ordering / Japanese
identifiers / a compatibility switch for aggregates / Japanese error messages /
concurrent writers / millions of rows.

Each one has its reasoning, in a table, in
[CONTRIBUTING.md](../CONTRIBUTING.md). **Please read that before reopening any of them.**
