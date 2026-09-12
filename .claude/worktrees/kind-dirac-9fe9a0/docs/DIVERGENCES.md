# 標準 SQL・他DBとの違い

LuminaDB が**意図して**他のデータベースと違う振る舞いをする箇所と、
**まだ直っていない**箇所の一覧です。

この表がリポジトリの外（作業者の手元のメモ）にしか無かったため、
同じ差異を「新しい不具合」として何度も報告し直す、ということが起きていました。
挙動を変えるときは、まずここを見てください。

方言の基本方針は **MySQL 寄り**です。迷ったら MySQL の振る舞いに合わせています。

## どの DB に倣ったか（一覧）

**実行時に方言を切り替える仕組みはありません。** 「MySQL モード」のような設定は
無く、下の表が確定した振る舞いです。個々の判断の由来をここへ集めてあるので、
「なぜこうなっているのか」はまずここを見てください。

| 領域 | 倣った先 | 中身 |
|---|---|---|
| `LIKE` の大小文字 | MySQL | 区別しない（既定の照合に合わせる） |
| `ORDER BY` 昇順の NULL | MySQL | 先頭 |
| `7 / 2` | MySQL | `3.5`（整数除算にしない） |
| `7 / 0` | MySQL / SQLite | `NULL`（`SET division_by_zero = error` で標準へ） |
| `WEEK()` | MySQL モード 0 | `WEEKOFYEAR()` は ISO 週 |
| `CAST('' AS INTEGER)` | MySQL / SQLite | `0` |
| `CAST('12abc' AS INTEGER)` | **どちらでもない** | `NULL`（MySQL は 12、PostgreSQL はエラー） |
| `CONCAT` の NULL | Oracle / SQL Server | 読み飛ばす（MySQL は NULL を返す） |
| `\|\|` の NULL | SQL 標準 / PostgreSQL | 伝播する |
| `CONCAT_WS` の NULL | MySQL | 区切りごと詰める |
| `LEN` の末尾空白 | SQL Server | 数えない |
| `SUBSTR(s, 0, 3)` | **どちらでもない** | 先頭から 3 文字（SQLite / PostgreSQL は 2 文字） |
| `STDDEV` / `VARIANCE` | MySQL | 母集団の定義（`*_SAMP` が n−1） |
| 集約の空集合 | SQL 標準 | `NULL`（v2.0 で MySQL 風の 0 から戻した） |
| `PIVOT` の空セル | **どちらでもない** | `SUM` だけ 0 で埋める（SQL Server は NULL） |
| `ISNUMERIC(NULL)` | SQL Server | `0` |
| `REMAINDER` | IEEE 754 | 半数偶数丸め |
| 識別子の畳み方 | MySQL（Windows） | 小文字で照合し、綴りは覚えておく |
| 文字数の単位 | SQL 標準 | コードポイント（絵文字は 1 文字） |
| `RESET` | PostgreSQL | セッション変数を既定へ |
| `SET FOREIGN_KEY_CHECKS` | MySQL | 戻すときに全表を検査し直す（MySQL より厳しい） |
| `MERGE` | SQL 標準 | `WHEN MATCHED` / `WHEN NOT MATCHED` |
| `CONNECT BY` / `LEVEL` | Oracle | 階層問い合わせ |
| `PIVOT` / `UNPIVOT` | SQL Server | 構文 |
| `LIMIT` / `OFFSET` | MySQL | `TOP`（SQL Server）と `FETCH FIRST`（標準）も受ける |
| エラーの言語 | — | **常に英語**（他DBのメッセージと見比べられるように） |

「どちらでもない」の 3 つは、他のどの DB とも違う独自の判断です。理由は下の各節に
あります。

---

## 意図して維持しているもの

変えると既存のクエリが壊れる、あるいは他DBの慣習に合わせた結果です。

### 集計

| 事項 | LuminaDB | 標準 / 他DB |
|---|---|---|
| 空集合・全 NULL の `SUM` / `AVG` | NULL | NULL（**一致**。v2.0 で 0 から戻した） |
| 空集合の `MIN` / `MAX` / `COUNT(col)` | NULL / NULL / 0 | 同じ（一致） |
| ウィンドウの空フレームの `SUM` | NULL | NULL（一致） |
| `STDDEV` / `VARIANCE` / `CORR` / `COVAR` | 丸めない | 丸めない（**一致**。v2.0 で 4 桁丸めをやめた） |
| `AVG` | 丸めない | 丸めない（一致） |
| `PIVOT (SUM(x) ...)` の空セル | **0** | SQL Server は NULL |
| `GROUP BY` に無い裸の列 | **通る**（群の**先頭行**の値） | PostgreSQL はエラー / MySQL は `ONLY_FULL_GROUP_BY` 次第 |
| 集約と裸の列の混在（`GROUP BY` 無し） | **通る**（表の先頭行の値） | 同上 |

集計はすべて標準どおり NULL を返します。v1.53 まで `SUM` / `AVG` だけが 0 を返して
いましたが、`SUM(x) + 1` が「該当なし」なのに 1 という数字になって帳票へ出るため、
v2.0 で戻しました。

`GROUP BY` に書いていない列を選べる点は、**黙って任意の 1 行を返す**という意味です。

```sql
SELECT k, v FROM t GROUP BY k;     -- v は群の先頭行のもの。どの行かは並び順しだい
SELECT name, COUNT(*) FROM users;  -- name は表の先頭行のもの
```

MySQL の既定（`ONLY_FULL_GROUP_BY` を外した状態）と同じふるまいです。PostgreSQL は
エラーにします。**この実装では通ってしまうので、意図した行が欲しいなら
`MIN()` / `MAX()` / 窓関数で明示してください。** 断る側へ寄せると既存の問い合わせが
一斉に落ちるため、いまは維持しています（`SET only_full_group_by = on` のような
切り替えは用意していません）。

0 で埋めたい集計表のために `PIVOT` の空セルだけは `COALESCE(..., 0)` を掛けています
（`SUM` のみ。`AVG` や `MIN` の空セルを 0 と書くと「平均 0 円」という別の意味に
なってしまうので、そちらは NULL のままです）。

自分のクエリで 0 が欲しいときは `COALESCE` を書いてください。

```sql
-- 注文の無い顧客を 0 円として出す
SELECT c.name, COALESCE(SUM(o.amount), 0) AS total
FROM customers c LEFT JOIN orders o ON c.id = o.customer_id
GROUP BY c.name;
```

### 結合で列名がぶつかったとき

**別の表どうしなら、修飾していない曖昧な列は断ります**（他の DB と同じ）。

```sql
SELECT tag FROM zl a JOIN zr b ON a.id = b.id;
-- Column 'tag' is ambiguous: it exists in zl and zr. Qualify it with a table name or alias.
```

ただし **同じ表を自己結合したときだけ**、判定が表名で行われるため曖昧と見なされず、
左（先に書いたほう）の列が返ります。

```sql
SELECT name FROM users a JOIN users b ON a.id = b.id;   -- a.name が返る（断らない）
```

| 事項 | LuminaDB | 標準 / 他DB |
|---|---|---|
| 別の表どうしの曖昧な列 | **エラー**（一致） | PostgreSQL / MySQL もエラー |
| 同じ表の自己結合の曖昧な列 | **左の表の列**を使う | PostgreSQL / MySQL はエラー |
| `USING (col)` / `NATURAL JOIN` の共通列 | 1 本に畳む（曖昧ではない） | 同じ（一致） |
| `SELECT *` の同名列 | 右側に `_1` を付けて両方返す | 実装により異なる |

自己結合のほうは維持します。左を採るのは「先に書いたものが主」という読み方に沿って
いて、`SELECT *` が `name` / `name_1` として両方返すのとも辻褄が合うためです。
**どちらの列なのかが意図と食い違うことはあるので、自己結合では `a.name` のように
修飾してください。**

### 比較・文字列

| 事項 | LuminaDB | 備考 |
|---|---|---|
| `LIKE` の大小文字 | **区別しない** | MySQL の既定照合に合わせる |
| `ORDER BY` 昇順の NULL | **先頭** | MySQL 方式 |
| `CONCAT` の NULL 引数 | **読み飛ばす** | Oracle / SQL Server 方式（MySQL は NULL を返す）。`\|\|` は標準どおり NULL を伝播するので、**同じ連結でも規則が違う**（意図した差。[docs/TYPES.md](TYPES.md) に理由） |
| `LEN` の末尾空白 | **数えない** | SQL Server 方式 |
| `CAST('' AS INTEGER)` | **0** | MySQL / SQLite。ただし列への `INSERT` では `''` は NULL |
| `''` の算術 | `'' + 1` = 1 | 上と同じ規則。ただし `'' = 0` は false（**内部で不揃い**） |
| `ISNUMERIC(NULL)` | 0 | SQL Server 方式 |
| `REMAINDER` | IEEE の半数偶数丸め | |
| `7 / 2` | **3.5** | MySQL 方式（PostgreSQL / SQLite は 3） |
| `SUBSTR(s, 0, 3)` | 先頭から **3 文字** | SQLite / PostgreSQL は 2 文字（0 を 1 文字ぶんとして数える） |
| `CAST('12abc' AS INTEGER)` | **NULL** | MySQL / SQLite は 12、PostgreSQL はエラー |
| 文字数の単位 | **コードポイント** | `LENGTH` / `CHAR_LENGTH` / `SUBSTR` / `INSTR` / `LOCATE` / `LEFT` / `RIGHT` はすべて同じ数え方（絵文字・`𠮷` は 1 文字）。`OCTET_LENGTH` / `BIT_LENGTH` だけがバイト数 |
| 日本語の `ORDER BY` | **コードポイント順** | ひらがな → カタカナ → 漢字 の順に並び、五十音順にはならない。`COLLATE KANA` で全角・半角とひらがな・カタカナは揃うが、**漢字の読み順（ICU の `ja` 照合）は無い**。読み仮名の列を作って `ORDER BY` するのが確実 |
| 表名・列名の綴り | **小文字へ畳む** | `CREATE TABLE Foo (Bar INT)` は `foo` / `bar` になり、`SHOW TABLES` も結果の見出しも小文字。元の綴りは保たない |
| `CHAR(0)` | 生の NUL を作れる | データとしては持てる。CSV へ書き出すとそのまま出る（Excel はそこでセルを切る）ので、書き出したあとに何セルあったかを知らせる |
| `7 / 0` | **NULL** | MySQL / SQLite 方式。標準はエラー。`SET division_by_zero = error` で切り替えられる |
| 2^53 を超える整数リテラル | 丸めたうえで**警告** | 値は倍精度なので正確には持てない。ID は `TEXT` 列へ |
| `REGEXP` の入れ子量指定 | **拒否** | `(a+)+` のような形は指数時間になり得て、走り出すと止められない（`statement_timeout` も効かない）ため断る |

### 日付・時刻

| 事項 | LuminaDB | 備考 |
|---|---|---|
| `WEEK()` | MySQL モード 0 | `WEEKOFYEAR()` は ISO 週。**別物** |
| `DATE` 列 | 時刻を保持する | |
| 受け付ける日付書式 | `YYYY-M-D` / `YYYY/M/D`（+任意の時刻）、末尾に `Z` や `±HH:MM` が付く形 | それ以外は JS の解釈に委ねる |

日付は**必ず UTC の壁時計として組み立てます**（`Date.UTC`）。
これを揃えていなかったころ、`2026/03/01` が実行環境の時間帯によって前日になっていました。

### 型・スキーマ

- 識別子は `[A-Za-z0-9_]` **だけ**です。**日本語の列名・表名は作れません**
  — バッククォートで囲んでも通りません
  (`` CREATE TABLE t (`商品名` TEXT) `` → `Quoted identifier '商品名' is not usable`)。
  バッククォートの用途は「予約語を識別子として使う」ことです
  (`` CREATE TABLE t (`order` INT) ``)。
  日本語の見出しを持つ CSV は、取り込み画面が `col1` / `col2` へ置き換えたうえで、
  **元の見出しを列の説明（`COMMENT ON COLUMN`）として保存**します。
  結果グリッドはその説明を列見出しの下に出すので、画面上では元の言葉で読めます。
- 未知の型名は `ANY` として受けます（`CREATE TABLE` を通すため）。
- ビュー本体・`CREATE PROCEDURE` の空本体は寛容に受けます。
- 2^53 を超える整数は、**型を宣言した列への書き込みでは拒否**します（黙って丸めない）。
  ただし `SELECT 9007199254740993` のような裸のリテラルと、型を宣言していない
  （`ANY` の）列は、64 ビット浮動小数の丸めがそのまま出ます。桁を保つなら `TEXT` へ。

### JSON・配列

- JSON 型が無いので `JSON_ARRAY(JSON_OBJECT(...))` は内側が文字列として引用されます。
  入れ子は `JSON_SET` / `JSON_MERGE_PATCH` で作ってください。
- `UNNEST(a, b, ...)` は 1 列に平らにします。
- `REGEXP_LIKE` は 1 / 0 を返します（真偽値ではありません）。

### 制限

- 相関サブクエリの**入れ子**は非対応。
- **利用者定義関数は再帰できません**（呼び出し箇所へ式として展開する作りのため）。
  `CREATE FUNCTION` の時点で断ります。繰り返しが要るときは再帰 CTE を使ってください。
- 配列の見え方が 2 通りあります: `ARRAY[1,2,3]` は配列そのもの、`ARRAY_AGG(...)` と
  再帰 CTE の `CYCLE ... USING p` は **JSON 文字列**を返します。
- `LATERAL` / `APPLY` の右側に左と同じ名前の列があると、`v` / `v_1` と付け替えます
  （そのままだと左の値を黙って上書きするため）。`SELECT x.v AS v` と書けば `v` で受け取れます。
- 文字列を作る関数（`REPEAT` / `SPACE` / `LPAD` / `RPAD`）は 1 つの値につき
  **16,777,216 文字**まで。行ごとに評価される式に置くとメモリを使い切れるための上限です。
- `statement_timeout` は**行の切れ目でしか見ません**。1 回の正規表現の照合のように
  途中で止められない処理は上限を超えても走り切ります（入れ子の量指定子を断るのはそのため）。
- 再帰 CTE は **500 反復**で打ち切り。連番や日付の並びを作る用途では
  500 行が上限になります（1,000 日ぶんの日付は作れません）。
  それより多い並びが要るときは、`INSERT` で表を作るか `UNNEST` を使ってください。
- `~` 演算子 / `GLOB` / `RLIKE` / `SELECT ALL` は未実装
  （`BITNOT()` / `REGEXP` を使ってください）。
- ワーカー実行は**参照系のみ**です。`worker.query()` は書き込みを断り、
  `worker.exec(sql, { allowWrites: true })` だけが写しの上で書けます（`worker.pull()` を
  呼ばないとその変更は捨てられます）。読み取り専用のときは写しの上でも書けません。
- ワーカーが持っているのは `sync()` した時点の**複製**です。文の時間上限と
  読み取り専用の設定は `sync()` が一緒に運びます。
- パラメータは**文字列としてエスケープ**して埋め込みます。本物のバインド変数ではないので、
  **SQL 文そのものを利用者に組み立てさせない**でください。

---

## エラーメッセージ

- **エンジンのエラーは常に英語**です（表示言語にかかわらず）。他のデータベースの
  メッセージと見比べられるようにするためです。画面はその下に、表示言語で
  「次にどうするか」を 1 行添えます。
- 画面・保存まわりのメッセージは i18n を通ります。

---

## 直したもの（過去に違っていた箇所）

同じ報告を繰り返さないための記録です。詳細は [CHANGELOG.md](../CHANGELOG.md) にあります。

- **三値論理**: `NULL AND FALSE` / `NULL OR FALSE` が JS の `&&` / `||` のままだった。
- **`BETWEEN` / `IN` の左辺**: 符号つき・括弧つき・算術式が数値を返していた。
- **定義域外の数値**: NaN / Infinity が `IS NULL` に捕まらないまま残っていた。
- **日付の解析**: `2026/03/01` が UTC 以外のすべての時間帯で前日になっていた。
- **空のカタログビュー**: 行が無いと列も消え、列名を指定すると 0 件ではなくエラーになっていた。
- **`CAST(n AS BOOLEAN)`**: 0 と 1 以外が NULL になっていた（2 以上は真であるべき）。
- **多行 INSERT**: 値の数に対して二乗だった。
- **`ON` 句の押し下げ**: `JOIN ... ON a.g = b.g AND a.id < 200` が結合後に検算していた。
- **`IN` のリスト**: コンパイル結果の配列リテラルが行ごとに作り直され、Set 化が効いていなかった。
- **相関 `EXISTS`**: 条件が 1 つ増えると脱相関が外れていた。
- **ビューの修飾**: `SELECT vw.id FROM vw` が `Column 'vw.id' not found` で落ちていた
  （別名を付けたときだけ通る、という一貫しない状態だった）。
- **ビューの相互参照**: `a → b → a` が作れてしまい、引くと
  `Table 'a' not found. Did you mean 'a'?` という意味の通らないエラーになっていた。
- **別名と DATE 列の衝突**: `SELECT DATE_TRUNC('month', date) AS date` のように
  DATE 列と同じ名前へ別名を付けると "Malformed expression" になっていた。
- **`USING` / `NATURAL JOIN`**: 結合列が 2 本（`id` と `id_1`）返っていた。標準どおり 1 本にした。
- **文字数の単位**: `LENGTH` / `INSTR` が UTF-16 の符号単位、`SUBSTR` / `LEFT` が
  コードポイントで、`SUBSTR(s, INSTR(s, x))` が絵文字や `𠮷` を含む文字列で 1 文字ずれていた。
- **`INSERT ... VALUES` の中の関数**: 評価に失敗すると、原因ではなく
  `Type mismatch: Cannot cast 'NEXTVAL(...)' to INTEGER` という型エラーに化けていた。
- **書き込みが索引を使わない**: `UPDATE` / `DELETE` は常に全行を走査していた
  （20 万行・索引つきの `DELETE` が同じ条件の `SELECT` の 206 倍）。
- **当たらない書き込みの費用**: 1 件も該当しない `UPDATE` / `DELETE` でも、
  判定の前に表を丸ごと複製していた。
- **`NOT IN (副問い合わせ)`**: 値を SQL 文へ畳み込んでいたため、2 万件で 129KB の
  式になり、コンパイルが毎回走っていた（`NOT EXISTS` の 124 倍）。
- **相関スカラー副問い合わせ**: 外側 1 行ごとに実行していた。
- **`COMMENT ON` の後始末**: 表を消しても説明が残り、同じ名前で作り直すと
  前の表の説明が新しい列に付いていた。
- **`SHOW PROFILE`**: 自分自身を「直前のクエリ」として記録していた。
- **`exportSQL()`**: 先頭に `DROP TABLE IF EXISTS` が無く、書き出した SQL を
  新しいページへ読み戻すと同梱の 3 表と衝突して大半が失敗していた。
- **ハッシュ結合と時間上限**: 入れ子ループと `CROSS JOIN` は上限どおり止まるのに、
  ハッシュ結合だけが期限を見ていなかった（500ms の設定で 6 万行の自己結合が 23.1 秒）。
- **ワーカーと上限・錠**: `sync()` が文の時間上限も読み取り専用の錠も運ばず、
  「重いクエリを逃がした先だけ無制限」「錠を掛けても写しの上では書ける」状態だった。
- **`worker.query()` の書き込み**: ガードが `exec` にしか無く、
  `worker.query('DELETE FROM users')` が通っていた。
- **`worker.pull()`**: 読み取り専用（＋錠）の本体へ書き戻せていた。
- **`executeScript` の警告**: 1 文ずつなら出る `NO_WHERE` が、
  スクリプトにすると消えていた（まとめて流すときこそ要る警告だった）。
- **利用者定義関数の再帰**: `Function 'f' does not exist` という
  「在るのに無い」と言うエラーになっていた。
- **手続きの入れ子エラー**: 接頭辞が階層ぶん積まれ、原因が右端へ押し出されていた。
- **`DROP TABLE` とマテリアライズドビュー**: 表は消えるのに登録が残り、
  作り直すと「already exists」、`REFRESH` すると復活していた。
- **平文で残っていた覚え書き**: クエリ履歴・エディタタブ・保存済みクエリが
  localStorage に平文で残っていた（表は暗号化されているのに）。
- **CSP のインライン許可**: `script-src 'unsafe-inline'` を書いていたので、
  注入されたスクリプトも同じ資格で走った。インライン 3 か所はハッシュで許可する。
