# 業務データの例（3 分でひととおり）

**CSV を取り込む → 突き合わせる → 集計する → グラフにする → 書き出す**を、
実際にありそうなデータで一周します。3 分ほどです。

| ファイル | 中身 | 行数 |
|---|---|---|
| `sales.csv` | 受注（受注番号・日付・地域・販路・商品・数量・単価・値引率） | 600 |
| `payments.csv` | 入金（受注番号・入金日・入金額） | 587 |

**わざと合っていません。** 入金の無い受注が **13 件**、金額の合わない受注が **1 件**あります。
「突き合わせて、合わないものを見つける」ところまでが例です。

見出しは英字、値には日本語（地域名・商品名）が入っています。
Excel が書く CSV に合わせて **CRLF** 改行です。

---

## 1. 取り込む（30 秒）

`LuminaDB.html` を開き、サイドバーの **データ**（`Ctrl+Shift+D`）→ **読み込み** で
`sales.csv` をドラッグ&ドロップします。

- 先頭 20 行が出るので、**文字コード**（UTF-8）と**区切り**（カンマ）を確かめます
- 表の名前を `sales` にします
- 型は推定されます。`qty` / `unit_price` / `discount_pct` が**数値**、
  `order_date` が**日付**になっているか見てください（違えばその場で直せます）

同じ手順で `payments.csv` を `payments` として取り込みます。

## 2. まず全体を見る（20 秒）

```sql
SELECT COUNT(*) AS 受注件数,
       MIN(order_date) AS 最初,
       MAX(order_date) AS 最後,
       SUM(qty * unit_price) AS 額面合計
FROM sales;
```

> 別名に日本語は使えません（識別子は英数字と `_` だけ）。上の例は動きません——
> **これは実際に踏む間違い**なので、そのまま残してあります。次のように書きます。

```sql
SELECT COUNT(*) AS orders,
       MIN(order_date) AS first_day,
       MAX(order_date) AS last_day,
       SUM(qty * unit_price) AS gross
FROM sales;
```

## 3. 突き合わせる（40 秒）

**入金が無い受注**を出します。

```sql
SELECT s.order_id, s.order_date, s.region, s.product_name,
       s.qty * s.unit_price * (100 - s.discount_pct) / 100 AS billed
FROM sales s
  LEFT JOIN payments p ON p.order_id = s.order_id
WHERE p.order_id IS NULL
ORDER BY s.order_date;
```

**金額が合わない受注**を出します。

```sql
SELECT s.order_id,
       s.qty * s.unit_price * (100 - s.discount_pct) / 100 AS billed,
       p.paid_amount,
       p.paid_amount - s.qty * s.unit_price * (100 - s.discount_pct) / 100 AS diff
FROM sales s
  JOIN payments p ON p.order_id = s.order_id
WHERE p.paid_amount <> s.qty * s.unit_price * (100 - s.discount_pct) / 100
ORDER BY ABS(diff) DESC;
```

`diff` の列見出しを押すと並べ替えられます。セルを囲むと合計と平均が出ます。

## 4. 集計してグラフにする（60 秒）

地域 × 月の売上。

```sql
SELECT region,
       DATE_FORMAT(order_date, '%Y-%m') AS month,
       SUM(qty * unit_price * (100 - discount_pct) / 100) AS net
FROM sales
GROUP BY region, month
ORDER BY month, net DESC;
```

結果バーの **グラフ** を押すと棒グラフになります。軸は自動で決まり、選び直せます。
SVG / PNG で書き出せます。

SQL を書かずに同じことをするなら、サイドバーの **集計**（クロス集計）で
行に `region`、列に `month`、値に `net` を選びます。組み立てた SQL は
エディタに入るので、そこから手で書き足せます。

## 5. 書き出す（30 秒）

結果バーの **書き出し** から CSV / Markdown / JSON / `INSERT` 文で出せます。
`Ctrl+Shift+S` でデータベース全体をファイルへ保存できます
（**ブラウザのサイトデータを消すと中身は消えます。控えはこれだけです**）。

---

## 気づくこと

一周すると、この道具の性格が分かります。

- **取り込みは画面から**。文字コードと見出しの割り当てがそこにあります
- **識別子は英数字だけ**。値の日本語は自由ですが、列名や別名には使えません
- **合わないものを見つける**のが得意です。`LEFT JOIN ... IS NULL` と
  差分の列を出すだけで、突き合わせの大半は片付きます
- **外へは出ません**。この一周のあいだ、ネットワーク要求は 1 件も出ていません
  （`bun test/no-network.mjs` が毎回それを確かめています）

## 同じことを JavaScript から

```js
import { createDatabase } from 'luminadb';
const db = createDatabase();

db.executeQuery('CREATE TABLE sales (order_id TEXT, region TEXT, qty INT, unit_price INT, discount_pct INT)');
// …CSV を読んで INSERT（画面の取り込みと違い、文字コードの判定は自分で）

const r = db.query(`
    SELECT region, SUM(qty * unit_price * (100 - discount_pct) / 100) AS net
    FROM sales GROUP BY region ORDER BY net DESC`);
if (r.error) throw new Error(r.error);
console.table(r.data);
```

入口の一覧は [docs/API.md](../docs/API.md) に。
