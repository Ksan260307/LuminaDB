# Security

日本語版は [SECURITY.md](SECURITY.md) です。

## The premise

LuminaDB runs **entirely inside the browser**. Data never leaves for the network. There
is no server and no endpoint it talks to, so the attack surface has a different shape
from an ordinary web application's.

## What to know before adopting it

### `'unsafe-eval'` is required

Expressions are evaluated with `new Function` (six places across two files). Whether you
embed the whole UI or pull the engine from npm, **your CSP needs `'unsafe-eval'`**.

```
Content-Security-Policy: script-src 'self' 'unsafe-eval'
```

It will not run where `unsafe-eval` is forbidden. This is kept as a design constraint —
moving the expression engine to an AST interpreter is possible, but it is 5,607 lines
and 47,000-odd tests' worth of work, so it is not being started for now.

The bundled `LuminaDB.html` is closed down in every other respect.

- `script-src` does **not** contain `'unsafe-inline'`. The three inline scripts are
  allowed individually by sha256 hash (`tools/stamp-assets.mjs` computes them)
- `default-src 'self'`. Nothing external is referenced
- `'unsafe-inline'` appears only in `style-src`, for `style` attributes on elements

**Editing the HTML after you receive it breaks the hashes, and the inline scripts stop
running silently** (theme initialisation and a style check live there). If you edit it,
run `bun tools/stamp-assets.mjs`.

### How to pass values

Never let a user assemble the SQL text. Pass values as parameters.

```js
db.query('SELECT * FROM t WHERE id = ?', [id]);          // yes
db.query('SELECT * FROM t WHERE id = :id', { id });      // yes
db.executeQuery(`SELECT * FROM t WHERE id = ${id}`);     // no
```

**Positional (`?`) and named (`:name` / `@name`) parameters cannot be mixed.** Pick one
within a statement; mixing them is refused with a message saying exactly what is wrong. A
name may be used any number of times in one statement, and names you pass but do not use
are ignored, so one bag of values can serve several queries.

Table and column names cannot be passed as values. Put them through `quoteIdent`.

```js
db.query(`SELECT * FROM ${db.quoteIdent(table)} WHERE id = ?`, [id]);
```

`query` does **not** use real bound parameters. It escapes each value, substitutes it
into the SQL as a literal, and then parses. The type and shape are checked (strings,
numbers, booleans, Date, null, and arrays of those — nothing else), but mechanically it
is string assembly.

### Read-only has two levels

```js
LuminaDB.readOnly(true);                  // SQL can turn it off
LuminaDB.readOnly(true, { lock: true });  // SQL cannot
```

`SET read_only = ON` and `LuminaDB.readOnly(true)` are **equally strong**, and both are
lifted by `SET read_only = OFF`. That is a lock against your own slip of the hand, **not
protection from someone you do not trust**.

If you open `postMessage` or `lumina://` to the outside, embed the UI in an `iframe`, or
let users write arbitrary SQL, use `{ lock: true }`. A locked lock can only be opened by
`LuminaDB.readOnly(false)` in JavaScript — `RESET ALL` will not do it.

Locked is not the default. The first way this tool gets used is "look at my own data",
and a read-only default would mean nothing can be written the moment it opens.

### A backup file is untrusted input

`LuminaDB.restoreBackup()` and the "load a DB file" button on screen accept **a file
that reached you from somebody else**. It is JSON, and the file decides the table and
column names.

Until v2.0 there was no name check here. A doctored backup could create a table
**named** `x<img src=x onerror=…>`, and since the sidebar puts table names into
`innerHTML`, **that element really did enter the DOM**. Worse, once it was in,
`DROP TABLE` refused it under the same name check — it **could not be removed**.

The refusal happens at the door now. One unusable name rejects the whole file
(`errorCode: 'INVALID_BACKUP'`). Restoring replaces the database, so refusing is safer
than letting part of it in, and the file is still yours after a refusal.

**Even so, look inside a backup that arrived from someone you do not know.** The names
are checked; the data itself is not, because data is SQL values, not code.

### The CSP on this page is not decoration

The hole above stayed at "the HTML entered, nothing ran" **because the CSP stopped it**.
The browser console said so during testing:

```
Executing inline event handler violates the following Content Security Policy
directive 'script-src 'self' 'unsafe-eval' 'sha256-…''. … The action has been blocked.
```

The `<meta http-equiv="Content-Security-Policy">` in `LuminaDB.html` closes three doors:

| Directive | What it stops |
|---|---|
| no `'unsafe-inline'` in `script-src` | **JavaScript written in an attribute**, like `onerror=` |
| `img-src 'self' data: blob:` | outbound image requests (exfiltration disguised as a picture) |
| `connect-src 'none'` | `fetch`, `XHR` and WebSocket traffic |

**Do not remove that meta tag, and do not add `'unsafe-inline'` to it.** If you are going
to, come back here first and see what was being defended twice.
`bun test/no-network.mjs` watches all three.

### Share links carry the SQL

"Share this query" puts the SQL in the URL **fragment** (`#sql=...`). Fragments are not
sent to a server — they are not part of the HTTP request line — but they do persist in:

- **the browsing history of whoever receives the link**
- the body of the chat message or email (searchable, and kept)
- browser session restore

SQL like `WHERE customer_id = 12345` **is distributed with that value in it**. Redact
before you share. On opening, the fragment is stripped from the URL immediately
(`history.replaceState`), but **it is still in what you sent**.

There is a warning about length. There is **no** judgement about whether the content is
personal data.

### Stored data

It sits in this browser's IndexedDB, encrypted with AES-GCM (256-bit).

- **Where the key lives**: the `keys` store of the same IndexedDB database (`LuminaDB`).
  It is created by `crypto.subtle.generateKey` and stored as a **non-extractable** key
  (`extractable: false`); JavaScript cannot read the key material either
- **How long it lives**: it is bound to that browser and that origin. It is created once,
  at the first save, and reused after that
- **When it disappears**: clearing site data takes the key and the data together. **There
  is no backup of the key anywhere** — lose it and the stored data does not come back.
  Export what matters as SQL or CSV
- **What it protects against**: only "another application on this machine reads the file
  off disk". **JavaScript running on the same origin in the same browser can read it**,
  because the permission to use the key belongs to that origin. Other people and other
  machines cannot see it at all
- In contexts without Web Crypto (an `http://` LAN address, say) it is stored in the
  clear, and the storage row on screen says so

### Opening the same database in several tabs

Each tab holds **its own engine with its own copy in memory**. All they share is the
storage (IndexedDB). The rules:

| What happens | Result |
|---|---|
| Two tabs write separately | **The last save wins** — a whole overwrite, with no row-level merge |
| Someone saves | The other tabs hear about it over `BroadcastChannel`, and the storage row says so |
| A tab that hears about it | Does **not** reload by default (that would discard your unsaved work). `LuminaDB.autoReload(true)` follows along |
| The day a new version ships | A new tab waits while an old one holds the database open; the wait is shown on screen (`onblocked`) |
| Which tab is in charge | `LuminaDB.onLeader()` elects exactly one (for work that should run once) |

**The design assumes a single writer.** It is not built for several people, or several
tabs, writing at once ([docs/LIMITS.en.md](docs/LIMITS.en.md)).

### There are no dependencies

There is no `node_modules`. Runtime dependencies are zero, and the build output
(`dist/`) is a concatenation of `js/engine/*.js`. Nothing arrives through a supply chain.

## Reporting

If you find a vulnerability, tell us privately rather than in a public issue. Contact the
maintainer of this repository directly.

The following are **not treated as vulnerabilities** — they are how it is designed:

- that `'unsafe-eval'` is required (above)
- that `LuminaDB.query` does not use real bound parameters (above)
- that SQL can read this browser's data (it runs on the same origin)
- that adding an origin to the `postMessage` allowlist lets that origin query
- that an unlocked read-only mode can be lifted with `SET read_only = OFF` (that is what
  the lock is for)
- that share links carry the SQL (whether to share is the decision of whoever clicks)
- that same-origin JavaScript can read the stored data (the permission to use the key
  belongs to that origin — **other origins and other machines cannot**)
