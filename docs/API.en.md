# API reference

There are two ways in. **What you can do depends on which one you took.**

| | What you get | From where |
|---|---|---|
| **The engine** | Run SQL, export for storage. 17 methods | `npm i luminadb` / `import` |
| **The engine plus the UI layer** | The above, plus CRUD helpers, CSV, snapshots, subscriptions — 60-odd | Clone the repo and open `LuminaDB.html` |

`window.LuminaDB` lives in `js/api/api.js` and **is not part of the npm package** — it
belongs with the UI. From npm you get the engine's 17 methods.

日本語版は [API.md](API.md) です。

---

## The engine (from npm)

```js
import { createDatabase } from 'luminadb';
const db = createDatabase();          // no tables yet
```

`createDatabase(options?)`

| Option | Default | What it does |
|---|---|---|
| `statementTimeoutMs` | `0` (no limit) | Time limit for one statement, in milliseconds |
| `readOnly` | `false` | Accept reads only |
| `sampleData` | `false` | Start with the same three sample tables the UI has |

### Querying

```js
db.query('SELECT * FROM t WHERE id = ?', [1]);         // positional
db.query('SELECT * FROM t WHERE id = :id', { id: 1 });  // named
db.query('SELECT * FROM t WHERE id IN (:ids)', { ids: [1, 3] });
db.executeQuery('SELECT * FROM t');                     // no substitution
db.executeScript('CREATE TABLE t (id INT); INSERT INTO t VALUES (1);');
```

| Method | Returns |
|---|---|
| `query(sql, params?)` | `{ data, executionTime, scannedRows, indexUsed? }` or `{ error, errorCode }` |
| `queryOrThrow(sql, params?)` | The same, but throws on failure |
| `executeQuery(sql)` | The same, without substitution |
| `executeQueryOrThrow(sql)` | The same, but throws on failure |
| `executeScript(sql)` | `{ results: [...] }` — `;`-separated statements, run in order |
| `splitStatements(sql)` | `string[]` (a `;` inside a string literal does not count) |

**Success and failure have different shapes.** Look at `error` before you touch `data`
(or use `queryOrThrow` if you would rather stop than forget).

```js
const r = db.query(sql, params);
if (r.error) {
    if (r.errorCode === 'CONSTRAINT_UNIQUE') { /* duplicate */ }
    throw new Error(r.error);
}
for (const row of r.data) { /* ... */ }
```

The list of `errorCode` values is `QueryErrorCode` in
[types/luminadb.d.ts](../types/luminadb.d.ts) (28 of them).

### Putting a name into SQL

Values go through parameters, but **table and column names are not values**.

```js
db.query(`SELECT * FROM ${db.quoteIdent(table)} WHERE id = ?`, [id]);
db.quoteIdent('users');            // '"users"'
db.quoteIdent('u; DROP TABLE x');  // throws — nothing but letters, digits and _
```

### Storing and exporting

```js
const dump = db.exportForIDB();     // structured-clone friendly (IndexedDB / Worker)
const other = createDatabase();
other.importFromIDB(dump);          // restore

db.exportSQL();                     // one string of CREATE + INSERT
db.exportSQLParts();                // the same as an array of chunks (for big tables)
db.buildCreateTableSQL('t');        // the CREATE TABLE for one table
```

At 200,000 rows by 6 columns: `exportForIDB` 2ms, `importFromIDB` 103ms, `exportSQL`
260ms ([PERFORMANCE.md](PERFORMANCE.md)).

`importFromIDB(dump, { strict: true })` refuses the whole dump if any table or column
name is not a usable identifier. Without `strict` it skips those tables and lists them in
`db.importSkippedNames`. **Pass `strict` for anything that came from outside** — that is
what `LuminaDB.restoreBackup()` does ([SECURITY.en.md](../SECURITY.en.md)).

### The rest

| Method | What it does |
|---|---|
| `insertRows(table, cols, values)` | Append rows without going through SQL (`cols` is an array of names, `values` an array of rows) |
| `generateDummyData(table, n)` | Make rows for testing |
| `tableLabel(name)` | The table name as it was written (matching is lower-case) |
| `cleanupTempTables()` | Drop the `__tmp_` temporaries (normally automatic, per statement) |
| `analyzeEditableSelect(sql)` | Whether that result can be edited in place (the UI uses this) |

`db.tables` is the table dictionary. **Do not replace it wholesale** — a non-enumerable
back-reference for correlated subqueries is attached to it. Clear the keys instead.

---

## The UI layer (`window.LuminaDB`)

Available when you have cloned the repository and opened `LuminaDB.html`. `db` is the
engine instance; `LuminaDB` is a thin layer over it.

### Reading

```js
LuminaDB.rows('SELECT * FROM sales WHERE amount > ?', [1000]);  // array of rows
LuminaDB.row('SELECT * FROM sales WHERE id = ?', [1]);          // first row or null
LuminaDB.value('SELECT SUM(amount) FROM sales');                // a single value
LuminaDB.pluck('sales', 'region', { distinct: true });          // one column as an array
LuminaDB.get('sales', { id: 1 });                               // one row by key
LuminaDB.select('sales', { columns: ['id'], where: { region: 'R1' },
                           orderBy: 'id DESC', limit: 10 });
LuminaDB.count('sales', { region: 'R1' });
```

### Writing

```js
LuminaDB.insert('sales', { id: 1, amount: 100 });      // an array works too
LuminaDB.upsert('sales', { id: 1, amount: 200 });
LuminaDB.update('sales', { amount: 300 }, { id: 1 });
LuminaDB.remove('sales', { id: 1 });
LuminaDB.exec('...; ...;');                            // several statements
LuminaDB.transaction(api => { api.insert(...); });     // a throw rolls back
```

### Taking a big result in pieces

```js
LuminaDB.each('SELECT * FROM sales', [], row => { /* one row at a time */ });
LuminaDB.eachBatch('SELECT * FROM sales', [], 5000, rows => { /* 5,000 at a time */ });
for (const rows of LuminaDB.cursor('SELECT * FROM sales', [], 5000)) { /* ... */ }
```

### CSV and JSON

```js
LuminaDB.csv('SELECT * FROM sales');                   // a CSV string
LuminaDB.exportCSV('sales');
LuminaDB.inspectCSVHeader(text);                       // can the header be column names?
LuminaDB.importCSV(text, 'sales', { create: true });
LuminaDB.exportJSON(['sales']);
LuminaDB.importJSON('sales', rows, { create: true });
```

The delimiter is detected when you do not pass one — comma, semicolon, tab and pipe are
tried, and the one whose header splits *and* whose rows agree wins.
`inspectCSVHeader` reports it as `delimiter`, and if you forced one that yields a single
column it suggests another in `delimiterHint`.

**Going through the import screen is still the sure path** for CSV: character-encoding
detection and header assignment live there. From the API, check with
`inspectCSVHeader` first.

### Going back in time, and keeping copies

```js
LuminaDB.snapshot('before-import');    // an in-memory copy
LuminaDB.restore('before-import');
LuminaDB.snapshots();
LuminaDB.dropSnapshot('before-import');

LuminaDB.backup();                     // a string you can write to a file
LuminaDB.download('backup.lumina');
LuminaDB.restoreBackup(text);          // refuses unusable table / column names
```

### Subscribing to changes

```js
const sub = LuminaDB.subscribe('SELECT COUNT(*) FROM sales', [], rows => render(rows));
LuminaDB.unsubscribe(sub);
LuminaDB.on('change', e => console.log(e.sql));
```

### Operating it

```js
LuminaDB.readOnly(true, { lock: true });   // read-only that SQL cannot lift
LuminaDB.timeout(3000);                    // per-statement limit, milliseconds
LuminaDB.status();                         // tables, rows, size
LuminaDB.schema('sales');                  // column definitions
LuminaDB.tables();
LuminaDB.explain('SELECT ...');
LuminaDB.profile();                        // the profile of the last statement
LuminaDB.slowQueries();
LuminaDB.cacheStats(); LuminaDB.clearCache();
LuminaDB.saveStats();                      // how many tables the last delta save wrote
LuminaDB.schemaVersion(3);                 // read / set the version
LuminaDB.migrate([{ version: 2, up: 'ALTER TABLE ...' }]);
LuminaDB.autoReload(true);                 // follow saves from other tabs
LuminaDB.isLeader(); LuminaDB.onLeader(cb);// let exactly one tab do the work
await LuminaDB.storage();                  // usage, quota, whether it persists
await LuminaDB.persist();                  // ask the OS not to evict it
```

### The worker (heavy queries on another thread)

```js
await LuminaDB.worker.start();
await LuminaDB.worker.sync();                        // send the current DB across
const r = await LuminaDB.worker.query('SELECT ...');
await LuminaDB.worker.pull();                        // write back if you wrote
LuminaDB.worker.stop();
```

Read-only by default. To write, pass `{ allowWrites: true }` and **call `pull()`** —
without it the changes are discarded. `sync()` carries the session across as well (the
divide-by-zero setting, user variables, foreign-key checks), so the worker answers the
same way the main thread does. The worker is not part of the npm package.

### `fetch` and `postMessage`

```js
fetch('lumina://query?sql=' + encodeURIComponent('SELECT * FROM sales'));
fetch('lumina://query', { method: 'POST',
    body: JSON.stringify({ sql: 'SELECT * FROM sales WHERE id = ?', params: [1] }) });
fetch('lumina://tables').then(r => r.json());
```

`postMessage` is accepted only from origins listed in `LuminaDB.allowedOrigins` (by
default, only itself), and replies go back to the asking origin alone. **If you open it
outward, lock read-only** ([SECURITY.en.md](../SECURITY.en.md)).

---

## See also

- Every SQL statement it accepts — [SQL.md](SQL.md) (generated, 592 examples, Japanese)
- Types and implicit conversion — [TYPES.md](TYPES.md) (Japanese)
- Differences from the standard and from other databases — [DIVERGENCES.md](DIVERGENCES.md) (Japanese)
- Speed and size — [PERFORMANCE.md](PERFORMANCE.md) (Japanese)
- Every limit on one page — [LIMITS.en.md](LIMITS.en.md)
- Type definitions — [types/luminadb.d.ts](../types/luminadb.d.ts)
