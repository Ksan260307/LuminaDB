# 中身の作り

直す前に読む用の地図です。使い方は [README.md](../README.md)、
他DBとの違いは [DIVERGENCES.md](DIVERGENCES.md) にあります。

---

## 全体の形

ビルド工程がありません。`LuminaDB.html` が素の `<script>` を順番に読み、
すべてが**ひとつのグローバルスコープ**を共有します。この前提が、以下ほとんどの
判断の理由になっています。

```
LuminaDB.html          画面の骨組み + <head> の配色決定 + CSP
  ├ css/tailwind.css   使っているクラスだけを生成したもの（tools/build-tailwind.mjs）
  ├ css/dark.css       上から機械的に写した暗い配色（tools/build-dark.mjs）
  ├ js/engine/*.js     SQL エンジン。DOM に依存しない
  ├ js/storage/idb.js  IndexedDB への保存（AES-GCM、列単位の差分）
  ├ js/ui/*.js         画面。engine と storage を呼ぶ
  ├ js/api/api.js      外向けの窓口（window.LuminaDB / fetch / postMessage）
  └ js/main.js         起動（保存データの読み込み・共有リンク・?autotest=1）

js/worker/lumina-worker.js   engine だけを importScripts で読む別スレッド
dist/luminadb.mjs            engine を 1 本にまとめた ES モジュール（生成物）
```

---

## エンジン

| ファイル | 受け持ち |
|---|---|
| `table.js` | 列指向の記憶域。`Float64Array` + `Uint32Array`（型 8bit + 文字列プールの添字 24bit） |
| `engine-core.js` | 文の振り分け、実行、警告、`LUMINA_VERSION` |
| `engine-expression.js` | **式の評価**。SQL の式を JavaScript へ書き換えて `new Function` で実行する |
| `engine-select.js` | `SELECT` の解析・最適化・実行 |
| `engine-dml.js` | `INSERT` / `UPDATE` / `DELETE` / `MERGE` |
| `engine-ddl.js` | `CREATE` / `ALTER` / `DROP`、`SHOW`、`information_schema` |
| `engine-subquery.js` | CTE・派生表・相関サブクエリの実体化 |
| `engine-transaction.js` | トランザクションとセーブポイント |
| `engine-io.js` | ダンプの書き出し・読み込み |

### 式の評価が「テキストの書き換え」である、ということ

`engine-expression.js` の `_compileConditionUncached` は、SQL の式を
段階的に JavaScript の式へ書き換え、最後に `new Function` でコンパイルします。

```
WHERE age > 30 AND name LIKE 'a%'
  → 文字列を __STR_0__ へ退避
  → LIKE / BETWEEN / IN … を関数呼び出しへ
  → 比較と論理を三値論理の関数（__gt / __and3）へ
  → 列参照を __resolve('age', ptrs, dbTables, aliases) へ
  → new Function で 1 行ぶんの評価関数にする
```

**この構造が、いくつかの不具合の共通の根です。** AST を作らないので、
書き方の違いが解析の違いになって現れます（日付の書式・演算子の優先順位・
括弧の入れ子など）。直すときは、まず [DIVERGENCES.md](DIVERGENCES.md) の
「直したもの」を見てください。同じ形の間違いが繰り返し出ています。

`'unsafe-eval'` が要るのもここが理由です。

### 最適化の考え方

「速くするための書き換え」は、書いていない形でだけ答えが変わります。
そのため `test/fuzz.mjs` が**素直な参照実装**と突き合わせます。
最適化を足したら、必ずそこにも一手加えてください。

現在入っているもの: 索引による等値・範囲の絞り込み / ハッシュ結合（複合キー可） /
`ON` 句の単一表述語を `WHERE` へ押し下げ / 非相関 `IN` のリテラル展開 /
`IN` リストの Set 化 / 相関 `EXISTS` の脱相関 / `ORDER BY ... LIMIT` の上位 k /
ウィンドウフレームの累積和 / 全文検索の転置索引。

---

## 画面

すべての `js/ui/*.js` が同じグローバルスコープに居ます。
そのため **名前がぶつかると、後に読まれた側が黙って勝ちます**。
`tools/lint.mjs` がこの衝突を検出します（現在 0 件）。

覚えておくと迷わない約束:

- **Esc は `js/ui/dismiss.js` が 1 か所で捌く。** 自分で `keydown` を拾わず、
  `luminaRegisterDismiss({ name, priority, isOpen, close })` で登録する。
- **モーダルは HTML から集める。** `role="dialog" aria-modal="true"` を書き、
  初期フォーカスは `data-autofocus="<id>"`、開くボタンは `data-opens="<id>"`。
  `js/ui/modals.js` に一覧を足す必要はない。
- **文言は `i18nT('日本語')` を通す。** 日本語が原文で、英語は辞書
  （`js/ui/i18n-en.js`）で差し替える。辞書は**英語を選んだときだけ**取り寄せる。
  実行時に中身が変わる領域は `data-i18n-skip` を付け、そこは JS 側で文言を入れる。
- **エスケープは `escapeHtml` だけ。** 各ファイルで自前のものを書かない。
- **エンジンのエラーは英語のまま出し**、その下に表示言語の補足を 1 行添える
  （`renderErrorHintHtml`）。

---

## 保存

- IndexedDB の `snapshots` ストアへ、**列ごと**に分けて書く。
  指紋（`fp`）が変わった列だけを暗号化して書き直す。
- 暗号化は AES-GCM。鍵は抽出不能な `CryptoKey` として `keys` ストアに置く。
  セキュアコンテキストでないと `crypto.subtle` が無いので**平文へ落ちる**
  （そのことは画面に出す）。
- 複数タブは楽観ロック（世代番号）+ Web Locks + BroadcastChannel。
- `localStorage` に置くのは**画面の状態だけ**（履歴・タブ・保存済みクエリ）。
  パラメータの値は実データなので IndexedDB 側へ暗号化して置く。
  キーを増やしたら `idb.js` の `LOCAL_KEYS_CLEARED` / `LOCAL_KEYS_KEEP` に足す
  （`tools/lint.mjs` が入れ忘れを見つける）。

---

## 生成物

コミットする生成物が 5 つあります。**どれも手で書き換えない**でください。

| 生成物 | 作る道具 | 確認 |
|---|---|---|
| `dist/luminadb.mjs` | `bun tools/build-esm.mjs` | `bun run check:esm` |
| `css/tailwind.css` | `bun tools/build-tailwind.mjs` | `bun run check:css` |
| `css/dark.css` | `bun tools/build-dark.mjs` | 同上 |
| `?v=`（HTML と manifest） | `bun tools/stamp-assets.mjs` | `bun run check:version` |
| `test/INDEX.md` | `bun tools/test-index.mjs` | `bun run check:index` |

`bun run check` が 5 つまとめて見ます。**`dist` は一度 3 日ぶん取り残され、
`import 'luminadb'` した人だけが 870 倍遅い INSERT を踏んでいました。**
この検査はそのために在ります。

---

## 直す前に

```bash
bun run check      # 生成物がソースとずれていないか（数秒）
bun run lint       # このリポジトリ固有の検査（数秒）
bun test/run-suite.mjs all   # SQL スイート 47,556 件（約 1 分）
bun test/fuzz.mjs            # 乱択 10,750 通り（十数秒）
bun test/browser-test.mjs    # 実ブラウザ 53,519 件（数分）
bun run coverage             # エンジンのどこを一度も通っていないか（関数単位）
bun test/cross-browser.mjs   # Firefox / WebKit（Playwright。未導入なら飛ばす）
```

どこで何を守っているかは [test/INDEX.md](../test/INDEX.md) から引けます。

### この環境の罠

- **ヒアドキュメントがバックスラッシュを潰します。** 正規表現やエスケープを含む
  コードを差し込むときは、いったんファイルへ逐語的に書いてから読み込んでください。
  `\b` が backspace（0x08）になった状態で書き込むと、正規表現が黙って別物になります
  （`tools/lint.mjs` の「生の制御文字」検査がこれを捕まえます）。
- **`js/ui/i18n-en.js` の訳文に素の `'` を入れると辞書が丸ごと空になります。**
  画面は日本語のまま何事も無く動くので気づけません（同じく lint が見ます）。
