# LuminaDB

**日本語** | [English](README.en.md)

ブラウザで開くだけで使える SQL データベースです。インストールもサーバーも要りません。`LuminaDB.html` をブラウザで開くと、SQL を書いて実行する画面がそのまま立ち上がります。

- **準備がいらない** — ダウンロードして開くだけ。アカウント登録も、インストールも、ビルドも不要です。
- **データが外に出ない** — 外部への通信は一切ありません。オフラインでも、外に繋がらない社内の端末でも同じように動きます。
- **本物の SQL** — 結合・集計・ウィンドウ関数・トランザクションまで、実務で書く SQL がそのまま通ります。MySQL / PostgreSQL / Oracle / SQL Server でよく使う書き方にも寄せてあります。
- **書いたものは残る** — 変更はブラウザへ自動保存され、ファイルに書き出して持ち運ぶこともできます。

![LuminaDB の画面](docs/images/screen-ja.png)

<!-- 公開デモを出したら、次の行のコメントを外して URL を書いてください。
     出し方は docs/DEPLOY.md に（GitHub Pages の設定を 1 か所変えるだけです）。
**[▶ 公開デモ](https://<ユーザー名>.github.io/<リポジトリ名>/)** — 何も入れずに、その場で触れます。来訪者がその場で 53,519 件の検査も回せます。
-->

> 自己完結テスト **53,519 件**が全て通っています。追加・修正の履歴は [CHANGELOG.md](CHANGELOG.md)（直近 3 版。それ以前は [まとめ](docs/CHANGELOG-archive.md)）にあります。
> 写真は `bun tools/screenshot.mjs` で撮り直せます（中身も毎回ソースから作ります）。

### 誰のための道具か

**SQL は書けるが、そのためにサーバーを立てたくない人**のためのものです。

- 手元の CSV を SQL で集計したい業務担当者・分析担当者
- 持ち出せないデータを扱うので、外へ出す道具を使えない人
- SQL を試したい・覚えたい人（環境構築なしで書いて動かせます）
- サーバーを持たない Web アプリに、データの置き場が要る開発者

**向いていないのは**、複数人で同時に書き込む用途と、数百万行を超える規模です
（理由は[向いていないこと](#向いていないこと)に）。

### ほかの道具との違い

「SQLite の代わり」ではありません。**比べる相手はこちらです。**

| | 準備 | データの置き場 | SQL を書く画面 | 外へ出るか |
|---|---|---|---|---|
| **LuminaDB** | HTML を 1 つ開く | ブラウザの中 | **付属** | 出ない |
| DB Browser for SQLite | アプリを入れる | ファイル | 付属 | 出ない |
| DBeaver | アプリ + JDBC | 接続先のDB | 付属 | 接続先へ |
| sql.js（SQLite の Wasm） | npm + 自分で画面を書く | メモリ / ファイル | 無い | 出ない |
| DuckDB-Wasm | npm + 自分で画面を書く | メモリ / ファイル | 無い | 出ない |
| Google スプレッドシート | ブラウザ | クラウド | 関数のみ | **出る** |

- **アプリを入れられない端末**でも動くのが、DB Browser / DBeaver との違いです
- **画面が付いている**のが、sql.js / DuckDB-Wasm との違いです（あちらは部品なので、
  問い合わせを打つ画面は自分で作ります）
- **数百万行を超える分析**なら DuckDB-Wasm のほうが向いています。列指向なのは同じですが、
  あちらは分析エンジンとして作られています

### 名前が指すもの

「LuminaDB」は 3 つを指します。README では次のように呼び分けます。

| 呼び方 | 何を指すか | 入手 |
|---|---|---|
| **画面**（アプリ） | `LuminaDB.html` を開いて使う道具一式 | リポジトリを取得 |
| **エンジン** | SQL を実行する部分だけ | `npm i luminadb` |
| `window.LuminaDB` | 画面の中から使う JavaScript の入口 | 画面に含まれる |

**主はどちらか**——画面です。エンジンだけを配っているのは「画面で作った処理を
自分のアプリへ持って行けるように」であって、部品として使うことを第一には
考えていません（[docs/API.md](docs/API.md) に、どちらで何が使えるかの表があります）。

### この文書の歩き方

| 目的 | 読む場所 |
|---|---|
| **5 分で動かす** | [使ってみる](#使ってみる)（開く → 書く → 自分のデータを入れる） |
| 画面のどこに何があるか | [画面の使い方](#画面の使い方) |
| どんな SQL が通るか | [どんな SQL が書けるか](#どんな-sql-が書けるか) / [docs/SQL.md](docs/SQL.md)（592 例の全量） |
| **業務データで一周する** | [examples/](examples/README.md)（CSV → 突き合わせ → 集計 → グラフ・3 分） |
| 自分のアプリへ組み込む | [アプリから使う](#アプリから使うjavascript) / [docs/API.md](docs/API.md)（入口の一覧） |
| **採用してよいか判断する** | [docs/LIMITS.md](docs/LIMITS.md)（制限の一覧・1 ページ） / [向いていないこと](#向いていないこと) / [他DBとの違い](docs/DIVERGENCES.md) |
| **導入前に安全面を見る** | [SECURITY.md](SECURITY.md)（`unsafe-eval`・値の渡し方・保存） |
| **速さと容量を見積もる** | [docs/PERFORMANCE.md](docs/PERFORMANCE.md)（実測・上限の根拠） |
| 検査の中身を見る | [docs/TESTING.md](docs/TESTING.md)（内訳・時間・**見ていないもの**） |
| 中身を直す | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [CONTRIBUTING.md](CONTRIBUTING.md) |
| 人に見せる場所を作る | [docs/DEPLOY.md](docs/DEPLOY.md)（公開デモ・`file://` の制限） |
| 画面の機能を見渡す | [docs/FEATURES.md](docs/FEATURES.md)（15 のモーダルの棚卸し） |

---

## こんなときに

- **SQL を試したい・覚えたい** — 環境構築ゼロで、その場で書いて動かせます。画面の中にカテゴリ別の例文集があり、ワンクリックでエディタに入ります。
- **手元のデータを集計したい** — CSV を放り込めば表になり、SQL で集計できます。データが外に出ないので、持ち出せない情報でもそのまま扱えます。
- **ブラウザだけで動くアプリを作りたい** — アプリの JavaScript から呼び出せます。サーバーを立てずにデータを持てます。

---

## 使ってみる

### 1. 開く

`LuminaDB.html` をブラウザで開きます。これだけで動きます。

保存や暗号化まで含めて本来の動きを確かめるなら、ローカルサーバー経由で開いてください。`file://` で直接開くと、ブラウザ側の制限で保存まわりの一部が使えません。

```bash
python -m http.server 8788
# → http://localhost:8788/LuminaDB.html
```

### 2. 書いて動かす

`users` / `products` / `orders` のサンプル表が最初から入っています。エディタに SQL を書いて **実行**（または `Ctrl+Enter`）を押してください。

```sql
SELECT name, age FROM users WHERE age >= 25 ORDER BY age DESC;
```

表をまたいだ集計もそのまま書けます。

```sql
SELECT u.name, COUNT(*) AS orders, SUM(o.amount) AS total
FROM users u
JOIN orders o ON u.id = o.user_id
GROUP BY u.name
ORDER BY total DESC;
```

書き方が思い出せないときは **ヘルプ**を開いてください。やりたいこと（「結合」「並べ替え」など日本語でも探せます）で絞り込むと、動く例文が出てきます。

### 3. 自分のデータを入れる

サイドバーの **データ**（`Ctrl+Shift+D`）→ **読み込み** を開き、CSV ファイルをドラッグ&ドロップするか選んで開いてください。

取り込む前に**先頭 20 行を表示**します。そこで確かめられるのは 4 つです。

- **文字コード** — Excel が「CSV として保存」で書くのは Shift_JIS です。自動で判定しますが、化けていたらその場で切り替えられます。
- **区切り文字** — カンマ / タブ / セミコロン / 縦棒。
- **列名** — 日本語の見出しはそのままでは列名にできないので、`col1` … を割り当てます。好きな名前に直せますし、**元の見出しは列の説明として残る**ので、あとから[列一覧](#画面の使い方)で読めます。
- **型** — 推定した型（文字列 / 数値 / 真偽）を列ごとに上書きできます。

SQL ダンプの読み込みや、逆に SQL / JSON への書き出しも同じ画面です。

### 4. SQL を書かずに集計する

サイドバーの **集計** を押すと、行・列・値・集計方法を選ぶだけでクロス集計ができます。組み立てた SQL はエディタに入るので、そこから手で書き足していけます。

### 5. 業務データで一周する（3 分）

見本の 3 表ではなく、**ありそうな形のデータ**で一周する例を同梱しています。

```
examples/sales.csv      受注 600 行（地域・販路・商品・数量・単価・値引率）
examples/payments.csv   入金 587 行
```

**わざと合っていません。** 入金の無い受注が 13 件、金額の合わない受注が 1 件。
取り込む → 突き合わせる → 集計する → グラフにする → 書き出す、までを
[examples/README.md](examples/README.md) が案内します。

突き合わせはこの 1 本で片が付きます。

```sql
SELECT s.order_id, s.order_date, s.region, s.product_name
FROM sales s
  LEFT JOIN payments p ON p.order_id = s.order_id
WHERE p.order_id IS NULL
ORDER BY s.order_date;
```

---

## 画面の使い方

**どこに何があるか分からなくなったら <kbd>Ctrl</kbd>+<kbd>K</kbd>** を押してください。表・操作・保存済みクエリ・履歴・例文を、打った言葉から横断して探せます。

| 場所 | できること |
|------|-----------|
| **コマンドパレット**（`Ctrl+K`） | 1 つの検索欄から、表を開く・保存する・書き出す・図を見る…といった操作にまとめて辿り着けます。`>` で操作コマンドだけに絞れます。 |
| **クエリ入力欄** | 色分け・行番号・入力補完（`Tab`。表 / 列 / 関数の区別と引数つき）・検索と置換（`Ctrl+F` / `Ctrl+H`）・履歴（`Ctrl+↑/↓`）・整形（`Ctrl+Shift+F`）。`Ctrl+Enter` で実行。エラーが出るとその箇所に赤い波線が付き、括弧の閉じ忘れもその場で判ります。 |
| **実行せずに確認する**（`実行 ▾` の中 / `Ctrl+Shift+E`） | 実行せずに確かめます。`SELECT` は実行計画、`UPDATE` / `DELETE` は**これから変わる行**が出ます。 |
| **パラメータ** | SQL に `:name` や `?` を書くと入力欄が出て、値だけ差し替えて実行できます。保存済みクエリと組み合わせると「日付だけ変えて毎回同じ集計」が回せます。 |
| **結果の表** | 行番号つき。列見出しをクリックして並べ替え、`▾` で列の要約（NULL 率・相異なり数・多い値）、右端をドラッグして列幅の調整。セルを直接編集、右クリックでその値による絞り込み、**セルを囲むと合計と平均**が出て `Ctrl+C` で表計算へ貼れます。 |
| **📌 / 比較**（`その他 ▾` の中） | 結果をピン留めしておいて、次に出した結果と行単位で突き合わせます（追加 / 削除 / 変更）。 |
| **グラフ**（結果バーの「グリッド / グラフ」） | 同じ結果を棒・折れ線・円で見られます。軸は自動で決まり、あとから選び直せます。SVG / PNG で書き出せます。 |
| **左のツリー** | 表と列の一覧。右端をドラッグすると幅を変えられます（長い表名が切れるとき）。**＋表**で列と型を決めて新しい表を作れます。⚙ から表の設計（列の追加・削除・並べ替え・型・主キーなど）を画面上で変更でき、変更内容は実行前に `CREATE TABLE` の形で確認できます。 |
| **集計** | SQL を書かずにクロス集計。行・列・値を選ぶと SQL を組み立て、それをエディタへ入れて実行します。 |
| **列一覧 / ER図** | **列一覧**は全部の表と列を 1 枚に並べた一覧（型・制約・参照先・`COMMENT ON` の説明つき、Markdown でコピー可）。**ER図**は外部キーの関係図です。 |
| **保存済みクエリ**（左下 / `Ctrl+Shift+K`） | よく使うクエリに名前を付けて残せます。履歴と違って押し出されず、`.luminadb` ファイルにも一緒に入るので別の端末へ持って行けます。 |
| **ヘルプ** | カテゴリ別の例文集。コマンド名でも SQL の中身でも検索でき、ワンクリックでエディタへ入ります。 |
| **コンソール**（左下） | 実行した SQL・件数・所要時間・エラーの記録。行をクリックすると、その SQL をもう一度エディタに呼び戻せます。<kbd>Ctrl</kbd>+<kbd>&#96;</kbd> で開閉。 |
| **データ**（設定の中 / `Ctrl+Shift+D`） | 保存・読み込み・書き出し・初期化・**見本の業務データ**とテストデータ生成。操作ごとに「何が起きるか・どこに残るか・戻せるか」を画面上で説明します。見本は受注 600 行と入金 587 行で、わざと突き合わないところがあります。 |
| **⚙ 設定**（見出しの右） | **表示**（言語・配色・結果の行の高さ・実行ログの入口）、**データ**（上の画面と、最後にバックアップを取った日時）、**キー操作**（ショートカットの全一覧。`?` でも開きます）。既定へ戻すボタンもここです。 |

書いたクエリを人に渡したいときは、パレットの **「共有リンクをコピー」** を使ってください。`LuminaDB.html#sql=...` という 1 本のリンクになり、開いた人のエディタにその SQL が入ります（データは載りませんし、開いても自動では実行しません）。

この道具を持っていない人へ**結果**を渡すなら、**書き出し → レポート (HTML)** です。SQL・表・グラフを 1 枚の自己完結した HTML にまとめます（外部への参照はゼロなので、メールに添付しても共有フォルダに置いてもそのまま開けます）。

どのクエリが重いのかは、パレットの **「実行時間を見る」** で一覧できます。

---

## データはどこに残るか

書いたデータは**そのブラウザの中だけ**に残ります。どこかのサーバーへ送られることはありません。

- **自動保存** — 変更の 1 秒後にブラウザの保存領域（IndexedDB）へ自動で書き込みます。`Ctrl+S` ですぐ保存することもできます。
- **暗号化** — 保存時に AES-GCM で暗号化します（Web Crypto が使えない古い環境では、暗号化せずに保存します）。
- **ファイルとして持ち運ぶ** — `Ctrl+Shift+S` で `.luminadb` ファイルへ保存。別の端末で開き直せます。**大事なデータはこちらにも残してください**（ブラウザの「サイトデータを削除」を実行すると、ブラウザ側の保存は消えます）。
- **タブを複数開いても壊れない** — 別のタブが先に保存していた場合は上書きを止めて知らせます。保存すると他のタブにも通知が飛びます。
- **容量が足りないとき** — 保存に失敗した理由（容量上限など）を、そのまま読める日本語で表示します。

---

## どんな SQL が書けるか

普段書いている SQL は、だいたいそのまま通ります。

- **問い合わせ** — `SELECT` / `WHERE` / `GROUP BY` / `HAVING` / `ORDER BY` / `LIMIT`、各種の `JOIN`、`UNION` などの集合演算、サブクエリ、`WITH`（再帰も）
- **集計と分析** — 多数の集計関数、`ROLLUP` / `CUBE` / `GROUPING SETS`、`ROW_NUMBER` / `RANK` / `LAG` / `LEAD` などのウィンドウ関数とフレーム指定
- **更新** — `INSERT` / `UPDATE` / `DELETE`、`MERGE`、`ON CONFLICT`（UPSERT）、`RETURNING`、トランザクションとセーブポイント
- **表の定義** — `CREATE` / `ALTER` / `DROP`、ビュー・索引・トリガー・プロシージャ・シーケンス・ユーザー定義関数、主キーや外部キーなどの制約
- **320 以上の組み込み関数** — 文字列・数値・日付時刻・JSON・正規表現・ハッシュ。`DECODE`（Oracle）、`ISNULL`（SQL Server）、`SPLIT_PART`（PostgreSQL）のような方言もそのまま書けます。`SHOW FUNCTIONS` で一覧できます。

<details>
<summary><b>対応している構文と関数の全一覧（クリックで開く）</b></summary>

| 分類 | 対応内容 |
|------|----------|
| **DQL** | `SELECT` / `WHERE` / `GROUP BY` / `HAVING` / `ORDER BY`（序数・式・`NULLS FIRST/LAST`）/ `LIMIT`・`OFFSET`・`FETCH FIRST`（**`WITH TIES`** 対応）/ `TOP n [PERCENT]`（SQL Server）/ `DISTINCT` / **`DISTINCT ON (...)`**（PostgreSQL）/ **`SELECT * EXCLUDE (...)`・`* REPLACE (expr AS col)`** |
| **結合** | `INNER` / `LEFT` / `RIGHT` / **`FULL OUTER`** / `CROSS` / カンマ結合 / `USING` / `NATURAL` / **`CROSS APPLY`・`OUTER APPLY`・`LATERAL`** |
| **集合演算** | `UNION` / `INTERSECT` / `EXCEPT` / **`MINUS`**（Oracle）（いずれも `ALL` 対応） |
| **サブクエリ** | スカラー / `IN` / `EXISTS` / 相関サブクエリ / **量化比較 `= ANY`・`> ALL`・`SOME`** / **派生表の列リスト（`(SELECT ...) AS t(a, b)`）** / **`FROM (VALUES ...) AS t(a, b)`** |
| **CTE** | `WITH` / `WITH RECURSIVE`（列リスト対応） |
| **ウィンドウ関数** | `ROW_NUMBER` / `RANK` / `LAG` / `LEAD` / フレーム指定（**`ROWS` / `RANGE` / `GROUPS`**、**`EXCLUDE CURRENT ROW\|GROUP\|TIES\|NO OTHERS`**）/ named window（`WINDOW` 句）/ `QUALIFY`（**ウィンドウ関数の直書き可**）/ **`IGNORE NULLS`・`RESPECT NULLS`** / **`FILTER (WHERE ...) OVER (...)`** |
| **集計** | 多数の集計関数（**`EVERY`（`BOOL_AND` の別名）・`PRODUCT`（総乗）・`APPROX_COUNT_DISTINCT`（厳密値を返す）** を含む）/ **式に内包した集計（`ROUND(AVG(x), 2)`・`100.0 * SUM(a) / SUM(b)`）** / `FILTER (WHERE ...)` / `GROUP BY ... WITH ROLLUP` / **`CUBE`・`GROUPING SETS`** / **`GROUP BY ALL`** / `GROUPING()` / **`WITHIN GROUP (ORDER BY ...)`** / `GROUP_CONCAT` |
| **DML** | `INSERT`（複数行・`SELECT`・`SET`・`DEFAULT`・**`DEFAULT VALUES`**）/ `UPDATE` / `DELETE`（`ORDER BY`・`LIMIT`）/ `REPLACE` / `INSERT IGNORE` / `ON DUPLICATE KEY UPDATE` / `ON CONFLICT DO NOTHING`・`DO UPDATE`（PostgreSQL・`EXCLUDED`）/ `MERGE INTO ... USING ... WHEN MATCHED/NOT MATCHED`（Oracle/SQL Server）/ **複数表 `UPDATE ... FROM`・`UPDATE ... JOIN`・`DELETE ... USING`・`DELETE t FROM t JOIN s`** / `RETURNING` |
| **DDL** | `CREATE / ALTER / DROP TABLE`（**`CASCADE`・`RESTRICT`**） / `VIEW` / **`MATERIALIZED VIEW`（`REFRESH` 付き）** / `INDEX`（**複合列・`UNIQUE`・名前指定の `DROP INDEX`**）/ `TRIGGER` / `PROCEDURE` / `SEQUENCE` / **`FUNCTION`（ユーザー定義スカラー関数）** / `CREATE TABLE AS`・`LIKE` / **`SELECT ... INTO`** / **`COMMENT ON`** / `TEMPORARY` |
| **制約** | `PRIMARY KEY`（複合可）/ `UNIQUE` / `NOT NULL` / `DEFAULT`（`CURRENT_TIMESTAMP` 含む）/ **`ON UPDATE CURRENT_TIMESTAMP`** / `CHECK` / `FOREIGN KEY`（`ON DELETE/UPDATE` 参照アクション）/ `AUTO_INCREMENT` / **識別列（`GENERATED ALWAYS AS IDENTITY`・`IDENTITY(1,1)`）** / 生成列（`GENERATED ALWAYS AS`） |
| **トランザクション** | `BEGIN` / `COMMIT` / `ROLLBACK` / `SAVEPOINT` / `ROLLBACK TO` / `RELEASE` |
| **行変換** | **`PIVOT` / `UNPIVOT`**（縦横変換。`UNPIVOT` は NULL 行を除外） |
| **NULL 安全比較** | **`IS [NOT] DISTINCT FROM`** / **`<=>`** / **`IS [NOT] UNKNOWN`** |
| **演算子・述語** | **`\|\|`（文字列連結）** / **`::`（キャスト）** / **`ILIKE`** / **`SIMILAR TO`** / **行コンストラクタ `(a, b) = (c, d)`・`(a, b) IN ((1,2), (3,4))`** / **`COLLATE`（`NOCASE`・`BINARY`・`NOACCENT`・`NUMERIC`）** / **`LIKE ANY`・`LIKE ALL`** / **日付 ± `INTERVAL`** |
| **全文検索** | **`MATCH (col, ...) AGAINST ('語' [IN BOOLEAN\|NATURAL LANGUAGE MODE])`**（`+`必須 / `-`除外 / `"句"` / `語*` 前方一致・スコア取得可） |
| **表関数** | `GENERATE_SERIES`（**数値だけでなく「時刻 + `INTERVAL` 刻み」も生成**）/ `STRING_SPLIT(str, sep)` / `UNNEST(a, b, ...)` / **`JSON_TABLE`（JSON → 行）** / **`WITH ORDINALITY`** |
| **配列** | **`ARRAY[...]` コンストラクタ** / **`ARRAY_LENGTH`・`ARRAY_POSITION`・`ARRAY_CONTAINS`・`ARRAY_APPEND`・`ARRAY_PREPEND`・`ARRAY_REMOVE`・`ARRAY_SORT`・`ARRAY_TO_STRING`・`STRING_TO_ARRAY`・`ARRAY_DISTINCT`・`ARRAY_CAT`・`ARRAY_REVERSE`** / **`= ANY(ARRAY[...])`** |
| **サンプリング** | **`TABLESAMPLE [BERNOULLI\|SYSTEM] (n PERCENT\|n ROWS) [REPEATABLE (seed)]`** |
| **期間・時系列** | **`(s1, e1) OVERLAPS (s2, e2)`** / **`BETWEEN SYMMETRIC`** / **`DATE_BIN`・`TIME_BUCKET`**（時刻の区間丸め）/ **`AGE(a, b)`** / **`EXTRACT(EPOCH\|DOW\|DOY FROM ...)`** / **`AT TIME ZONE`・`CONVERT_TZ`** / **`TIMEDIFF`・`YEARWEEK`・`PERIOD_ADD`・`PERIOD_DIFF`・`JULIAN_DAY`** / **`LOCALTIME`・`LOCALTIMESTAMP`**（MySQL と同じく `NOW()` と同義） |
| **統計集計** | **`REGR_SLOPE`・`REGR_INTERCEPT`・`REGR_R2`・`REGR_COUNT`・`REGR_AVGX`・`REGR_AVGY`・`REGR_SXX`・`REGR_SYY`・`REGR_SXY`**（単回帰）/ **`MODE() WITHIN GROUP (ORDER BY x)`** |
| **あいまい照合** | **`LEVENSHTEIN`（`EDIT_DISTANCE`）** / **`SIMILARITY`（0〜1）** / **`DIFFERENCE`（SOUNDEX 一致度）** / **`REGEXP_MATCHES`・`REGEXP_SPLIT_TO_ARRAY`** |
| **JSON 述語** | **`<expr> IS [NOT] JSON [VALUE\|OBJECT\|ARRAY\|SCALAR]`** / **`JSON_EXISTS`** / **`JSON_QUERY`** |
| **手続き型** | **`DECLARE` / `SET` / `IF`・`ELSEIF`・`ELSE` / `WHILE`・`DO` / `LOOP`・`LEAVE`・`ITERATE` / `REPEAT`・`UNTIL` / `CASE`文 / `RETURN`**（`CREATE PROCEDURE` 本体。引数付き `CALL p(1, 2)` 可） |
| **カーソル** | **`DECLARE <名> CURSOR FOR` / `OPEN` / `FETCH ... INTO` / `CLOSE`**（複数列 `FETCH` 可） |
| **例外処理** | **`DECLARE {CONTINUE\|EXIT} HANDLER FOR {NOT FOUND\|SQLEXCEPTION\|SQLSTATE 'xxxxx'}`** / **`SIGNAL`・`RESIGNAL`**（`SET MESSAGE_TEXT`） |
| **カタログ** | **`INFORMATION_SCHEMA.TABLES / COLUMNS / VIEWS / TABLE_CONSTRAINTS / KEY_COLUMN_USAGE / ROUTINES / SEQUENCES / SCHEMATA`** / **`PRAGMA table_info`・`table_list`・`index_list`・`foreign_key_list`・`user_version`** / **`sqlite_master`** |
| **互換構文** | **スキーマ修飾 `main.t`・`public.t`** / **`CREATE`・`DROP SCHEMA`・`CREATE`・`DROP DATABASE`・`USE`** / **部分インデックス `CREATE INDEX ... WHERE`** / **`CREATE INDEX ... USING BTREE\|HASH`**（受理のみ）/ **`CREATE UNLOGGED TABLE`**（受理のみ）/ **`SELECT ... FOR UPDATE\|SHARE [NOWAIT\|SKIP LOCKED]`** / **`WITH ... AS [NOT] MATERIALIZED`** / **`EXPLAIN QUERY PLAN`・`EXPLAIN VERBOSE`** / **`REINDEX`・`CHECKPOINT`・`FLUSH`・`CLUSTER`・`REPAIR TABLE`**（受理のみ）/ **`CHECKSUM TABLE`**（実際に算出）/ **`SHOW CREATE FUNCTION`・`SHOW CREATE INDEX`・`SHOW ENGINES`・`SHOW COLUMNS ... LIKE`** / **`DESCRIBE <表> <列>`** / **`PRAGMA foreign_keys`** / **`SET @@var`・`RESET ALL`** / **`DO <式>`** / **`EXECUTE IMMEDIATE '<sql>' [USING ...]`** / **`ALTER VIEW`・`CREATE TEMPORARY VIEW`** / **`REFRESH MATERIALIZED VIEW CONCURRENTLY`** / **`ORDER BY x USING <\|>`** |
| **セッション文** | **`SET TRANSACTION ISOLATION LEVEL`** / **`LOCK`・`UNLOCK TABLES`** / **`GRANT`・`REVOKE`** / **`DISCARD`**（スクリプト互換のため受理）/ **`SET statement_timeout`・`read_only`・`seed`・`slow_query_threshold`** / **システム変数 `@@version`・`@@identity`** |
| **スナップショット** | **`CREATE / RESTORE / DROP SNAPSHOT`**・**`SHOW SNAPSHOTS`**（メモリ内タイムトラベル） |
| **その他** | プリペアドステートメント（`PREPARE`/`EXECUTE`/`DEALLOCATE`）/ ユーザー変数（`SET @x`・**`DECLARE @x`**）/ `EXPLAIN`（**`(FORMAT JSON)`**）・`EXPLAIN ANALYZE` / `VALUES` 文 / `TABLE` 文 / `SHOW *`（**`STORAGE`・`SETTINGS`・`COMMENTS`・`MATERIALIZED VIEWS`・`SNAPSHOTS`・`PROFILE`・`SLOW QUERIES`** 含む）・`DESCRIBE`・`CHECK TABLE`・`ANALYZE TABLE` |

#### 組み込み関数（320 以上）

文字列・数値・日付/時刻・JSON・正規表現・ハッシュ/エンコード・条件/NULL 処理・集計・ウィンドウ・シーケンス・メタ情報の各カテゴリを網羅。`SHOW FUNCTIONS` で一覧・検索できます。

商用 DB でよく使われる関数も実装しています（一部）:

- **Oracle**: `DECODE` / `NVL` / `NVL2` / `ADD_MONTHS` / `MONTHS_BETWEEN` / `NEXT_DAY` / `WIDTH_BUCKET` / `INITCAP` / `LISTAGG` / `TO_NUMBER` / `TO_CHAR` / `TO_DATE` / `NANVL` / `REMAINDER` / `SYS_GUID`
- **SQL Server**: `ISNULL` / `IIF` / `CHOOSE` / `CHARINDEX` / `PATINDEX` / `LEN` / `STUFF` / `QUOTENAME` / `PARSENAME` / `REPLICATE` / `TRY_CAST` / `TRY_CONVERT` / `DATEADD` / `DATEPART` / `DATENAME` / `NEWID` / `EOMONTH`
- **PostgreSQL**: `DATE_PART` / `SPLIT_PART` / `STARTS_WITH` / `ENDS_WITH` / `STRPOS` / `OVERLAY` / `TO_HEX` / `QUOTE_IDENT` / `QUOTE_LITERAL` / `GCD` / `LCM` / `MAKE_DATE` / `CHR` / `BTRIM` / `ENCODE` / `EVERY`
- **MySQL**: `ORD` / `CONTAINS` / `TIMEDIFF` / `YEARWEEK` / `PERIOD_ADD` / `PERIOD_DIFF` / `CONVERT_TZ` / `LOCALTIME` / `LOCALTIMESTAMP` / `JSON_SEARCH` / `JSON_MERGE_PRESERVE`
- **共通/その他**: `SHIFTLEFT` / `SHIFTRIGHT` / `LOG(base, x)` / `USER` / `CURRENT_USER` / `CURRENT_SCHEMA` / `POW` / `BITAND` / `BITOR` / `BITXOR` / `UNISTR` / `JULIAN_DAY` ほか多数

```sql
-- スカラー関数の例
SELECT TO_CHAR(1234.5, '9,999.99')        AS money,
       DATEADD(MONTH, 1, DATE('2026-01-31')) AS next_eom,
       TRY_CAST('abc' AS INTEGER)          AS safe_cast,   -- 変換不可なら NULL
       NEXT_DAY(DATE('2026-07-23'), 'Monday') AS next_mon;

-- MERGE（UPSERT）の例
MERGE INTO target t USING source s ON (t.id = s.id)
  WHEN MATCHED THEN UPDATE SET val = s.val
  WHEN NOT MATCHED THEN INSERT (id, val) VALUES (s.id, s.val);

-- PostgreSQL 風 UPSERT
INSERT INTO target (id, val) VALUES (1, 100)
  ON CONFLICT (id) DO UPDATE SET val = EXCLUDED.val;

-- SQL Server 風 TOP
SELECT TOP 3 * FROM users ORDER BY age DESC;
```


</details>

---

## アプリから使う（JavaScript）

自分の Web アプリの中に、サーバーなしのデータ置き場として組み込めます。画面ごと使う場合は `LuminaDB.html` を開き、部品として使う場合は `import` します。

```
npm i luminadb
```

```js
import { createDatabase } from 'luminadb';   // Node / Bun / バンドラ / <script type="module">
```

<details>
<summary><b>配布物の中身と大きさ / CDN から読む</b></summary>

npm へ出しているのは**エンジンだけ**です。画面（`LuminaDB.html`、`js/ui/`、
`css/`）と検査は入っていません。画面ごと使う場合はリポジトリを取得してください。

`createDatabase()` は**表が 1 つも無い状態**で返ります。画面が持っている見本の 3 表
（`users` / `products` / `orders`）は入りません。要るときは `createDatabase({ sampleData: true })`。

| 入口 | 中身 | そのまま | gzip | brotli |
|---|---|---|---|---|
| `luminadb` | `dist/luminadb.mjs`（注釈を残した読める形） | 1,328 KB | 336 KB | 247 KB |
| `luminadb/min` | `dist/luminadb.min.mjs` | 505 KB | 151 KB | 124 KB |
| `require('luminadb')` | `index.cjs`（`dist/luminadb.mjs` を読む） | — | — | — |

この数字は `bun tools/sri.mjs` でいつでも出せます（版ごとに変わります）。

**一部だけ取り寄せることはできません。** `sideEffects: false` を付けていますが、
生成物はエンジン全体を 1 つの関数に包んだ形です。どの export を使っても
エンジンは丸ごと入ります（`LUMINA_VERSION` だけのために import しても同じ）。
SQL を解釈する部分を分けられないためで、これは当面変わりません。

CDN から `<script src>` で読む場合は `integrity` を付けてください。
値は版ごとに変わるので、使う版で出します。

```
bun tools/sri.mjs        # 大きさと sha384 を出す（--json もあり）
```

</details>

アプリの JavaScript から 3 通りの方法で DB を操作できます。

### 1. `window.LuminaDB`（JS API）

```js
// パラメータバインド（位置・名前付き両対応）
LuminaDB.query('SELECT * FROM users WHERE age > ?', [25]);
LuminaDB.query('SELECT * FROM users WHERE age BETWEEN :min AND @max', { min: 24, max: 31 });

// CRUD ヘルパー
LuminaDB.insert('users', { id: 11, name: 'Ken', age: 20 });   // 配列で複数行も可
LuminaDB.select('users', { columns: ['id', 'name'], where: { age: 25 }, orderBy: 'id DESC', limit: 5 });
LuminaDB.update('users', { age: 26 }, { id: 1 });
LuminaDB.remove('users', { id: 1 });
LuminaDB.upsert('users', { id: 1, name: 'Alice2', age: 26 });
LuminaDB.count('users', { age: 25 }).count;

// スクリプト・トランザクション・その他
LuminaDB.exec('CREATE TABLE t (id INTEGER); INSERT INTO t VALUES (1);');
LuminaDB.transaction(api => { api.insert('t', {/* ... */}); });  // 例外で自動 ROLLBACK
LuminaDB.status().status.total_rows;
LuminaDB.explain('SELECT * FROM users');
LuminaDB.each('SELECT * FROM users', [], row => console.log(row));
const stmt = LuminaDB.prepare('SELECT * FROM users WHERE id = ?');
```

### 2. `fetch`（`lumina://` インターセプト）

```js
fetch('lumina://query?sql=' + encodeURIComponent('SELECT * FROM users'));
fetch('lumina://query', { method: 'POST', body: JSON.stringify({ sql: 'SELECT * FROM users WHERE id = ?', params: [1] }) });
fetch('lumina://tables').then(r => r.json());
```

### 3. `postMessage`

`iframe` などから `postMessage` 経由でクエリを送信し、結果を受け取れます。受け付けるのは
`LuminaDB.allowedOrigins` に入れたオリジンだけで、既定は自分自身のオリジンのみです。
返信も問い合わせ元のオリジンへ限定して送ります。

### 組み込む前に知っておくこと

- **`'unsafe-eval'` が要ります。** 式の評価は、SQL を JavaScript へ組み立てて `new Function` で
  実行しています。`script-src` に `'unsafe-eval'` を許していないページには埋め込めません。
  `LuminaDB.html` 自身には `connect-src 'none'` を含む CSP を入れてあるので、
  「外へ通信しない」はブラウザ側でも保証されます。
- **パラメータは文字列として埋め込まれます。** `LuminaDB.query(sql, params)` は値を
  エスケープして SQL の中へ差し込みます（エンジンにバインド変数の仕組みが無いため）。
  アプリの利用者が打った文字列をそのまま渡しても壊れないように書いてありますが、
  「本物のバインド変数と同じ強さ」ではありません。**SQL 文そのものを利用者に
  組み立てさせない**でください。
- **エンジンのエラーは常に英語です。** 表示言語の設定にかかわらず英語で返します
  （他のデータベースのメッセージと見比べられるように）。画面まわりの文言だけが
  日本語・英語で切り替わります。
- **ワーカー実行はリポジトリを取得した場合だけです。** `LuminaDB.worker` は
  `js/worker/lumina-worker.js` を起動し、その中で `../engine/*.js` を読みます。
  npm の配布物には入っていません。置き場所を変える場合は `js/worker/` と
  `js/engine/` の位置関係を保ったまま移し、ページから見た URL を
  `LuminaDB.worker.start(url)` へ渡します。`file://` では Worker を使えません。


アプリとして運用するための機能も揃えています。UI を止めないワーカー実行、変更のあった表だけ書き直す差分保存、スキーマ・マイグレーション、文単位のタイムアウト、読み取り専用モード、メモリ内スナップショット（時点への巻き戻し）、ライブクエリの購読、実行プロファイルと遅いクエリの記録など。

---

## 品質について

自己完結テストが **53,519 件**あり、全て通っています。7 つの層に分けてあり、
**「何を見ていて、何を見ていないか」まで [docs/TESTING.md](docs/TESTING.md) に
書いてあります。**

| 層 | 件数 | 何を見るか |
|----|------|-----------|
| 土台と全網羅 | 約 16,700 | 実装した機能が一通り動くか |
| 大きなデータでの総当たり | 11,672 | 数千行の表と機械生成の組み合わせでしか出ない欠陥 |
| 書き味 | 11,216 | 書き方を変えても答えが変わらないか |
| 特殊なクエリ構成 | 8,804 | 深い入れ子・0 行・極端な値など、端の条件 |
| セキュリティと性能 | 1,112 | 攻撃文字列が値のままであること、計算量が想定どおりであること |
| 画面と運用機能 | 208 | DOM・IndexedDB・ワーカーを本物のまま動かした検査 |
| 回帰 | 3,072 | 一度直した欠陥が戻っていないこと |

加えて、

- **乱択** 10,750 通り（参照実装と突き合わせ。種を変えて回せます）
- **時間帯** 6 つで日付の式 64 個（320 通り）
- **配る形** `dist/` と `index.cjs` を通す 32 件
- **外向きの通信 0 件**を静的にも実行中にも確かめる検査（`bun test/no-network.mjs`）
- **lint** 15 種類（この形だからこそ起きる事故を、汎用の linter の前に見る）

全部で **2 分ほど**です。

```
bun test/browser-test.mjs      # 実ブラウザ 53,519 件（56 秒）
bun test/run-suite.mjs all     # SQL だけ 47,556 件（41 秒・DOM 不要）
bun test/fuzz.mjs              # 乱択 10,750 通り（4 秒）
bun test/no-network.mjs        # 外へ出ないこと
bun test/timezone.mjs          # 時間帯に左右されないこと
bun test/esm-smoke.mjs         # 配る形
bun tools/lint.mjs && bun run check
```

**見ていないもの**（分岐の網羅・検査の偏り・長時間のメモリ・他の時間帯での画面）は
[docs/TESTING.md](docs/TESTING.md) に明記してあります。

---


## 仕組み

データは行ではなく**列ごと**に持っています（`Float64Array` などの型付き配列に詰める列指向ストレージ）。同じ列の値がメモリ上で連続するため、走査と集計が速く、メモリも小さく収まります。

SQL は実行のたびに解釈し直すのではなく、式を JavaScript の関数へコンパイルして使い回します。画面を止めたくない処理はワーカースレッドへ逃がせます。

### 速さ（実測）

**20 万行 6 列**（`id INT PK, region TEXT, qty INT, amount FLOAT, d DATE, note TEXT`）を
AMD Ryzen 7 8840HS / 16 コア / Windows 11 / bun 1.3.14 で測ったものです。
どれも同じ問い合わせを 3〜7 回流した中央値。

| すること | 時間 |
|---|---|
| 全件 `COUNT(*)` | 5 ms |
| 整数の列で絞る（索引なし） | 6 ms |
| 整数の列で絞る（**索引あり**） | 0.2 ms |
| 文字列の列で絞る（索引なし） | 20 ms |
| 文字列の列で絞る（**索引あり**） | 1.0 ms |
| 主キーで 1 行 | 0.07 ms |
| `LIKE '%語%'` | 31 ms |
| 日付の範囲で絞る | 51 ms |
| `SUM` 1 列 | 9 ms |
| `GROUP BY`（6 群） | 26 ms |
| 20 万行 × 6 行のハッシュ結合 | 16 ms |
| 20 万行の取り込み（5,000 行ずつ） | 1.7 秒 |
| 保存用に書き出す / 読み戻す | 2 ms / 103 ms |
| **占有メモリ** | **120 MB**（1 行あたり 628 バイト） |

測り方・上限の根拠・遅いままのところは [docs/PERFORMANCE.md](docs/PERFORMANCE.md) に。

自分の環境で出し直せます。**この表の数字はそのままでは当てになりません**
——CPU も、行の形も、値の散らばり方も違うからです。

```
bun tools/bench.mjs                  # 上の表と同じ項目
bun tools/bench.mjs --rows 500000    # 行数を変える
bun tools/bench.mjs --json           # 機械が読む形
```

メモリの内訳は、型付き配列が 14MB で、残り 106MB は**文字列プール**です
（この計測の `note` 列は 20 万個すべてが違う値なので、文字列の最悪の形になっています）。
同じ値が繰り返す列なら、プールは相異なる値の数までしか増えません。

索引が効いたかどうかは、`EXPLAIN` を書かなくても結果に出ます。

```js
db.executeQuery("SELECT * FROM sales WHERE region = 'R3'").indexUsed
// -> 'sales(region)'  索引が効いた。付かなければ全表走査
```

外部ホストへの参照はゼロです。スタイルシートも生成済みのものを同梱しているので、オフラインでも `file://` でも、外部通信を禁じた環境でも見た目が崩れません。

<details>
<summary><b>ファイル構成（クリックで開く）</b></summary>


単一の `LuminaDB.html` が UI とスクリプト読み込みを担い、ロジックは `js/` 以下のモジュールに分割されています。

```
LuminaDB.html            エントリポイント（UI・モーダル・スクリプト読込順）
js/
├── engine/              SQL エンジン（DatabaseEngine を prototype 拡張で分割）
│   ├── engine-core.js       コンストラクタ / 初期データ / クエリディスパッチ / バージョン
│   ├── engine-expression.js 式→JS関数コンパイル・組み込み関数ライブラリ
│   ├── engine-select.js     SELECT 実行計画
│   ├── engine-subquery.js   サブクエリ / CTE / テーブル関数展開
│   ├── engine-dml.js        INSERT / UPDATE / DELETE / トリガー
│   ├── engine-ddl.js        CREATE / ALTER / DROP / プロシージャ / 関数レジストリ
│   ├── engine-transaction.js トランザクション / セーブポイント
│   ├── engine-io.js         SQL ダンプ入出力 / IndexedDB シリアライズ
│   └── table.js             列指向テーブル（TypedArray ストレージ）
├── storage/idb.js       IndexedDB 永続化（AES-GCM 暗号化・Web Locks 排他・バックアップ）
├── worker/              ワーカースレッド版エンジン（UI を止めない実行）
├── ui/                  画面（state / editor / results / table-tree / schema-editor /
│                        help / modals / data-io / query-runner / console）
├── api/api.js           外部 API（window.LuminaDB / fetch / postMessage）
└── tests/               自己完結テストスイート（test-suite*.js）
```


</details>

---

## よくある質問

**インターネットに繋がっていないと使えませんか。**
いいえ。むしろ通信は一切しません。最初にファイルを入手した後は、オフラインでも同じように動きます。

**入力したデータはどこかに送られますか。**
送られません。データはブラウザの中だけに保存され、外部ホストへの参照も持ちません。

**どのくらいの量のデータを扱えますか。**
すべてメモリ上で処理するので、目安は数万〜数十万行です。20 万行 6 列で**約 120MB** 使い、
走査は 5〜50ms（上の[速さ（実測）](#速さ実測)を参照）。それ以上になるとブラウザのメモリが上限になります。

**どのブラウザで動きますか。**
Chrome / Edge / Firefox / Safari の最近の版で動きます。テストは毎回ヘッドレスの Chrome / Edge で流しています。

**データが消えることはありますか。**
ブラウザの「サイトデータを削除」を実行すると、ブラウザ側に保存した内容は消えます。大事なデータは `Ctrl+Shift+S` でファイルにも保存してください。

**既存の MySQL や PostgreSQL に接続できますか。**
できません。LuminaDB は単体で完結するデータベースです。ただし SQL ダンプや CSV の読み込み・書き出しでデータを行き来させることはできます。

**エラーメッセージが英語で出ます。**
SQL エンジンが返すエラーは、表示言語の設定にかかわらず英語です（他のデータベースのメッセージと見比べられるようにしています）。その下に、表示言語で「次にどうするか」を 1 行添えます。画面の文言は日本語・英語を切り替えられます。

**日付はどう書けばよいですか。**
`2026-03-01` でも `2026/3/1` でも、時刻付き（`2026-03-01 12:34:56`）でも同じ日として読みます。末尾に `Z` や `+09:00` を付けた形はその時間帯として解釈します。それ以外の書き方（`March 1, 2026` など）は環境まかせになるので避けてください。

---

## 向いていないこと

先に知っておいたほうがよい制約です。詳しくは [docs/DIVERGENCES.md](docs/DIVERGENCES.md) にあります。

- **数十万行を超える規模** — すべてメモリの上なので、目安は数万〜数十万行です。それ以上はブラウザのメモリが先に尽きます。
- **複数人で同時に書く** — 1 つのブラウザの中で完結する道具です。共有はファイルの受け渡しで行います。
- **`'unsafe-eval'` を禁じたページへの埋め込み** — 式の評価が `new Function` を使うため動きません。
- **本物のバインド変数** — `LuminaDB.query(sql, params)` は値をエスケープして SQL へ埋め込みます。値を渡すのは安全ですが、**SQL 文そのものを利用者に組み立てさせない**でください。
- **ワーカーでの書き込み** — `LuminaDB.worker` は既定で参照専用です。書き込むときは `{ allowWrites: true }` を明示し、`worker.pull()` で書き戻してください（呼ばないとその変更は捨てられます）。
- **五十音順の並べ替え** — 漢字の読みは字の中に無いので、`ORDER BY` はコードポイント順になります。`COLLATE KANA` で全角・半角とひらがな・カタカナは揃いますが、読み順が要るなら読み仮名の列を作ってください。
- **日本語の表名・列名** — 識別子に使えるのは英数字と `_` だけです。
- **2^53 を超える整数** — 値は倍精度なので正確に持てません（書くと警告が出ます）。ID は `TEXT` 列へ。

暗黙の型変換・NULL の扱い・`COLLATE` の一覧は [docs/TYPES.md](docs/TYPES.md) に、
**制限のすべて**は [docs/LIMITS.md](docs/LIMITS.md) に 1 ページでまとめてあります。

### どのくらいの量までか（実測）

| | 目安 |
|---|---|
| 行数 | 数万〜**数十万行**（20 万行 6 列で約 120MB） |
| 列数 | 100 列程度まで（81 列の表で検査しています） |
| 1 回の問い合わせ | 20 万行の走査で 5〜50ms（[実測](docs/PERFORMANCE.md)） |
| 画面に出す行 | 20,000 行まで（それ以上は `LIMIT` か CSV へ） |
| 同時に触る人 | **1 人**（1 つのブラウザの中で完結します） |

自由文の列があると、その列の**相異なる値の数**がそのままメモリになります。
数値ばかりの表なら 100 万行でも 100MB 前後で収まります。

### 業務で使ってよい範囲

**使ってよいと考えている形**

- 手元のデータを見る・集計する・書き出す（1 人が自分の端末で）
- 持ち出せないデータの一次集計。外へ出ないことは
  [検査で確かめています](docs/TESTING.md)（`bun test/no-network.mjs`）
- 自分の Web アプリの中の、**再構築できるデータ**の置き場
- SQL の練習・検証・他DBへ持っていく前の下ごしらえ

**まだ勧めない形**

- **唯一の control 記録**としての保管。ブラウザのサイトデータを消せば
  鍵ごと消え、バックアップはありません。書き出したファイルを別に持ってください
- **複数人が同時に書く**業務。1 つのブラウザの中で完結する前提で作ってあります
- **信用していない相手が SQL を書ける**画面。読み取り専用を
  `{ lock: true }` でロックしたうえで（[SECURITY.md](SECURITY.md)）
- `unsafe-eval` を禁じたページへの埋め込み（式の評価が `new Function` を使うため）

---

## ライセンス

MIT ライセンスです。全文は [LICENSE](LICENSE) にあります。

再配布・改変・商用利用・自分の製品への組み込みができます。条件は「著作権表示と
このライセンス文を残すこと」だけで、無保証です。

同梱している生成物についても同じです。

- `css/tailwind.css` / `css/dark.css` — Tailwind CSS（MIT）の規則から必要なぶんだけを
  抜き出して生成したものです。Tailwind 本体は含みません（生成の道具も同梱していません）
- `dist/luminadb.mjs` / `dist/luminadb.min.mjs` — `js/engine/*.js` の連結です

**外部の依存はありません。** `node_modules` を持たないので、他所のライセンスが
混ざることもありません。
