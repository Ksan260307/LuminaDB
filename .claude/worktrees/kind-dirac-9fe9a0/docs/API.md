# API リファレンス

English: [API.en.md](API.en.md)

入口は 2 つあります。**どちらを使っているかで、できることが違います。**

| | 何が使えるか | 何から |
|---|---|---|
| **エンジン** | SQL を流す・保存用に書き出す。17 個 | `npm i luminadb` / `import` |
| **画面まわり込み** | 上に加えて CRUD ヘルパ・CSV・スナップショット・購読など 50 個超 | リポジトリを取得して `LuminaDB.html` |

`window.LuminaDB` は `js/api/api.js` にあり、**npm の配布物には入っていません**
（画面と一緒に使うものなので）。npm から使う人はエンジンの 17 個だけです。

---

## エンジン（npm から使う）

```js
import { createDatabase } from 'luminadb';
const db = createDatabase();          // 表は 1 つも無い状態
```

`createDatabase(options?)`

| 選択肢 | 既定 | 何をするか |
|---|---|---|
| `statementTimeoutMs` | `0`（無制限） | 1 文の実行時間上限（ミリ秒） |
| `readOnly` | `false` | 参照だけ受け付ける |
| `sampleData` | `false` | 画面と同じ見本の 3 表を入れて始める |

### 問い合わせ

```js
db.query('SELECT * FROM t WHERE id = ?', [1]);        // 位置指定
db.query('SELECT * FROM t WHERE id = :id', { id: 1 }); // 名前指定
db.query('SELECT * FROM t WHERE id IN (:ids)', { ids: [1, 3] });
db.executeQuery('SELECT * FROM t');                    // 値を埋めない
db.executeScript('CREATE TABLE t (id INT); INSERT INTO t VALUES (1);');
```

| メソッド | 戻り |
|---|---|
| `query(sql, params?)` | `{ data, executionTime, scannedRows, indexUsed? }` か `{ error, errorCode }` |
| `queryOrThrow(sql, params?)` | 同じ。失敗したら例外 |
| `executeQuery(sql)` | 同じ（値は埋めない） |
| `executeQueryOrThrow(sql)` | 同じ。失敗したら例外 |
| `executeScript(sql)` | `{ results: [...] }`（`;` 区切りを順に実行） |
| `splitStatements(sql)` | `string[]`（文字列リテラル内の `;` を数えない） |

**戻りは成功と失敗で形が違います。** `data` を触る前に `error` を見てください
（見忘れたら止めたい場合は `queryOrThrow`）。

```js
const r = db.query(sql, params);
if (r.error) {
    if (r.errorCode === 'CONSTRAINT_UNIQUE') { /* 重複 */ }
    throw new Error(r.error);
}
for (const row of r.data) { /* ... */ }
```

`errorCode` の一覧は [types/luminadb.d.ts](../types/luminadb.d.ts) の
`QueryErrorCode` にあります（28 種類）。

### 名前を SQL へ入れる

値はパラメータで渡せますが、**表名・列名は値になりません**。

```js
db.query(`SELECT * FROM ${db.quoteIdent(table)} WHERE id = ?`, [id]);
db.quoteIdent('users');            // '"users"'
db.quoteIdent('u; DROP TABLE x');  // 例外（英数字と _ 以外は通しません）
```

### 保存と書き出し

```js
const dump = db.exportForIDB();     // 構造化複製で渡せる形（IndexedDB / Worker 用）
const other = createDatabase();
other.importFromIDB(dump);          // 復元

db.exportSQL();                     // CREATE + INSERT の文字列
db.exportSQLParts();                // 同じものを断片の配列で（大きい表向け）
db.buildCreateTableSQL('t');        // 1 表の CREATE TABLE
```

20 万行 6 列で `exportForIDB` が 2ms、`importFromIDB` が 103ms、`exportSQL` が 260ms
（[PERFORMANCE.md](PERFORMANCE.md)）。

### そのほか

| メソッド | 何をするか |
|---|---|
| `insertRows(table, cols, values)` | SQL を通さず行を積む（`cols` は列名の配列、`values` は行の配列） |
| `generateDummyData(table, n)` | 検査用の行を作る |
| `tableLabel(name)` | 書かれたとおりの表名（照合は小文字） |
| `cleanupTempTables()` | `__tmp_` の一時表を捨てる（通常は文ごとに自動） |
| `analyzeEditableSelect(sql)` | その結果が直接編集できるかを返す（画面が使う） |

`db.tables` は表の辞書です。**丸ごと差し替えないでください**——相関サブクエリ用の
非列挙の後方参照が張ってあります（消すときは中身だけ消す）。

---

## 画面まわり込み（`window.LuminaDB`）

リポジトリを取得して `LuminaDB.html` を開いた場合に使えます。
`db` はエンジンのインスタンスで、`LuminaDB` はその上の薄い層です。

### 読む

```js
LuminaDB.rows('SELECT * FROM sales WHERE amount > ?', [1000]);  // 行の配列
LuminaDB.row('SELECT * FROM sales WHERE id = ?', [1]);          // 先頭 1 行 or null
LuminaDB.value('SELECT SUM(amount) FROM sales');                // 1 つの値
LuminaDB.pluck('sales', 'region', { distinct: true });          // 1 列を配列で
LuminaDB.get('sales', { id: 1 });                               // 主キー等で 1 行
LuminaDB.select('sales', { columns: ['id'], where: { region: 'R1' },
                           orderBy: 'id DESC', limit: 10 });
LuminaDB.count('sales', { region: 'R1' });
```

### 書く

```js
LuminaDB.insert('sales', { id: 1, amount: 100 });      // 配列で複数行も可
LuminaDB.upsert('sales', { id: 1, amount: 200 });
LuminaDB.update('sales', { amount: 300 }, { id: 1 });
LuminaDB.remove('sales', { id: 1 });
LuminaDB.exec('...; ...;');                            // 複数文
LuminaDB.transaction(api => { api.insert(...); });     // 例外で自動 ROLLBACK
```

### 大きい結果を刻んで扱う

```js
LuminaDB.each('SELECT * FROM sales', [], row => { /* 1 行ずつ */ });
await LuminaDB.eachBatch('SELECT * FROM sales', [], 5000, rows => { /* 5,000 行ずつ */ });
```

### CSV / JSON

```js
LuminaDB.csv('SELECT * FROM sales');                   // CSV 文字列
LuminaDB.exportCSV('sales');
LuminaDB.inspectCSVHeader(text);                       // 見出しが列名に使えるか
LuminaDB.importCSV(text, 'sales', { create: true });
LuminaDB.exportJSON(['sales']);
LuminaDB.importJSON('sales', rows, { create: true });
```

CSV は**取り込み画面を通すのが確実**です（文字コードの判定と見出しの割り当てが
そこにあります）。API から入れる場合は `inspectCSVHeader` で確かめてください。

### 時点への巻き戻し・退避

```js
LuminaDB.snapshot('before-import');    // メモリ内の写し
LuminaDB.restore('before-import');
LuminaDB.snapshots();
LuminaDB.dropSnapshot('before-import');

LuminaDB.backup();                     // 文字列（ファイルへ保存できる形）
LuminaDB.download('backup.lumina');
LuminaDB.restoreBackup(text);
```

### 変更の購読

```js
const sub = LuminaDB.subscribe('SELECT COUNT(*) FROM sales', [], rows => render(rows));
LuminaDB.unsubscribe(sub);
LuminaDB.on('change', e => console.log(e.sql));
```

### 運用

```js
LuminaDB.readOnly(true, { lock: true });   // SQL からは外せない読み取り専用
LuminaDB.timeout(3000);                    // 1 文の上限（ミリ秒）
LuminaDB.status();                         // 表数・行数・容量
LuminaDB.schema('sales');                  // 列定義
LuminaDB.tables();
LuminaDB.explain('SELECT ...');
LuminaDB.profile();                        // 直前の文の実行プロファイル
LuminaDB.slowQueries();
LuminaDB.cacheStats(); LuminaDB.clearCache();
LuminaDB.saveStats();                      // 差分保存で何表書いたか
LuminaDB.schemaVersion(3);                 // 版数を読む / 立てる
LuminaDB.migrate([{ to: 2, up: 'ALTER TABLE ...' }]);
LuminaDB.autoReload(true);                 // 他タブの保存を取り込む
LuminaDB.isLeader(); LuminaDB.onLeader(cb);// 複数タブで 1 つだけ働かせる
```

### ワーカー（重い問い合わせを別スレッドへ）

```js
await LuminaDB.worker.start();
await LuminaDB.worker.sync();                        // いまの DB を転送
const r = await LuminaDB.worker.query('SELECT ...');
await LuminaDB.worker.pull();                        // 書いた場合は書き戻す
LuminaDB.worker.stop();
```

既定は参照専用です。書くなら `{ allowWrites: true }` を渡し、**`pull()` を呼ぶこと**
（呼ばないとその変更は捨てられます）。npm の配布物にワーカーは入っていません。

### `fetch` と `postMessage`

```js
fetch('lumina://query?sql=' + encodeURIComponent('SELECT * FROM sales'));
fetch('lumina://query', { method: 'POST',
    body: JSON.stringify({ sql: 'SELECT * FROM sales WHERE id = ?', params: [1] }) });
fetch('lumina://tables').then(r => r.json());
```

`postMessage` は `LuminaDB.allowedOrigins` に入れたオリジンからだけ受け付けます
（既定は自分自身のみ）。返信も問い合わせ元のオリジンへ限定して送ります。
**外へ開けるなら読み取り専用をロックしてください**（[SECURITY.md](../SECURITY.md)）。

---

## 関連

- 書ける SQL の全量 — [SQL.md](SQL.md)（自動生成・592 例）
- 型と暗黙の変換 — [TYPES.md](TYPES.md)
- 標準・他DBとの違い — [DIVERGENCES.md](DIVERGENCES.md)
- 速さと容量 — [PERFORMANCE.md](PERFORMANCE.md)
- 型定義 — [types/luminadb.d.ts](../types/luminadb.d.ts)
