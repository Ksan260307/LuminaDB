# 書ける SQL の一覧

**この文書は自動生成です。** 直すのは `js/ui/help.js` の `helpData` で、
`bun tools/sql-reference.mjs` で作り直します（`bun run check` がずれを見ます）。

LuminaDB 2.0.0 — 58 分類 / 592 の例。
画面の「リファレンス」に出るものと同じ中身です。

例の中の表名は `sales` にしてあります（画面ではいま開いている表に変わります）。

標準や他DBと違うところは [DIVERGENCES.md](DIVERGENCES.md)、
型と暗黙の変換は [TYPES.md](TYPES.md) にあります。

## 分類

- [Basic DQL](#basic-dql)（9）
- [String Functions](#string-functions)（20）
- [Hash & Encoding](#hash-encoding)（4）
- [Sequences & Prepared Statements](#sequences-prepared-statements)（9）
- [Math & Date Functions](#math-date-functions)（27）
- [JSON Functions](#json-functions)（12）
- [Advanced DQL](#advanced-dql)（67）
- [Data Manipulation (DML)](#data-manipulation-dml)（22）
- [Data Definition (DDL)](#data-definition-ddl)（42）
- [Metadata / Introspection](#metadata-introspection)（21）
- [Tools & Transactions](#tools-transactions)（14）
- [Commercial SQL (Oracle / SQL Server / PostgreSQL)](#commercial-sql-oracle-sql-server-postgresql)（19）
- [Operators & Predicates](#operators-predicates)（8）
- [Query Shorthands](#query-shorthands)（11）
- [Multi-table DML](#multitable-dml)（5）
- [Catalog & Functions](#catalog-functions)（8）
- [Browser DB Operations](#browser-db-operations)（15）
- [Operators & Search](#operators-search)（10）
- [Tables from JSON & Sampling](#tables-from-json-sampling)（5）
- [Stored Procedure Logic](#stored-procedure-logic)（6）
- [Introspection & Schema Ops](#introspection-schema-ops)（11）
- [Browser DB Essentials](#browser-db-essentials)（6）
- [Cursors & Error Handling](#cursors-error-handling)（6）
- [Ranges, JSON & Time Buckets](#ranges-json-time-buckets)（8）
- [Schema & Planner Compatibility](#schema-planner-compatibility)（6）
- [Persistence & Streaming](#persistence-streaming)（4）
- [Arrays & Fuzzy Matching](#arrays-fuzzy-matching)（10）
- [Statistics & Time Series](#statistics-time-series)（7）
- [Window Extras](#window-extras)（4）
- [CSV, Cache & Coordination](#csv-cache-coordination)（5）
- [Type Conversion with Precision](#type-conversion-with-precision)（5）
- [Updatable Views](#updatable-views)（6）
- [Constraints & Keys](#constraints-keys)（8）
- [JSON Operators](#json-operators)（9）
- [Predicates, Aliases & Indexes](#predicates-aliases-indexes)（10）
- [Composite Keys & Sequences](#composite-keys-sequences)（8）
- [MERGE & Upsert](#merge-upsert)（4）
- [Views, Indexes & Catalog](#views-indexes-catalog)（8）
- [Date Arithmetic](#date-arithmetic)（7）
- [Hierarchical Queries (Oracle)](#hierarchical-queries-oracle)（7）
- [Analytic Functions](#analytic-functions)（5）
- [Match Operators (PostgreSQL)](#match-operators-postgresql)（5）
- [DDL & Upsert Extras](#ddl-upsert-extras)（7）
- [Windows over Groups](#windows-over-groups)（4）
- [Collation, ORDER BY ALL & GROUPING_ID](#collation-order-by-all-groupingid)（6）
- [DDL, Identity & LATERAL](#ddl-identity-lateral)（7）
- [Subscripts & Warnings](#subscripts-warnings)（6）
- [Ordered Aggregates & Windows](#ordered-aggregates-windows)（5）
- [Derived Sources & SRFs](#derived-sources-srfs)（5）
- [Domains, Types & Roles](#domains-types-roles)（7）
- [Recursive SEARCH & CYCLE](#recursive-search-cycle)（4）
- [Quoted Identifiers & Grouping Sets](#quoted-identifiers-grouping-sets)（7）
- [NULL in Arithmetic & Date Types](#null-in-arithmetic-date-types)（10）
- [NULL & Three-Valued Logic](#null-threevalued-logic)（9）
- [Aliases, Stars & Set Operations](#aliases-stars-set-operations)（6）
- [SHA-2 & Regexp Options](#sha2-regexp-options)（9）
- [Schema Changes](#schema-changes)（4）
- [External API](#external-api)（13）

---

## Basic DQL

### Select All

```sql
SELECT * FROM sales
```

### Where & Limit

```sql
SELECT * FROM sales WHERE id BETWEEN 1 AND 5 LIMIT 3
```

### Limit Offset (MySQL)

```sql
SELECT * FROM sales ORDER BY id LIMIT 2, 3
```

### Comments

```sql
SELECT * FROM sales /* ブロックコメント */ LIMIT 3 -- 行コメント
```

### Multi Order By

```sql
SELECT * FROM sales ORDER BY id ASC, name DESC
```

### Order By Ordinal

```sql
SELECT name, age FROM sales ORDER BY 2 DESC, 1 ASC
```

### Order By Expression

```sql
SELECT name FROM sales ORDER BY LENGTH(name) DESC, id
```

### Not Between

```sql
SELECT * FROM sales WHERE id NOT BETWEEN 2 AND 8
```

### Distinct

```sql
SELECT DISTINCT name FROM sales
```

---

## String Functions

### Concat & Replace

```sql
SELECT CONCAT(id, '-', name), REPLACE(name, 'a', '@') FROM sales
```

### Trim & Substr

```sql
SELECT TRIM(name), SUBSTRING(name, 1, 3) FROM sales
```

### Case & Padding

```sql
SELECT UPPER(name), LOWER(name), LPAD(id, 5, '0'), RPAD(id, 5, '-') FROM sales
```

### Left / Right / Instr

```sql
SELECT LEFT(name, 3), RIGHT(name, 3), INSTR(name, 'a') FROM sales
```

### Reverse & Repeat

```sql
SELECT REVERSE(name), REPEAT('ab', 3) FROM sales
```

### Concat WS & Locate

```sql
SELECT CONCAT_WS('-', id, name), LOCATE('a', name) FROM sales
```

### Substring Index

```sql
SELECT SUBSTRING_INDEX('a.b.c', '.', 2), SUBSTRING_INDEX('a.b.c', '.', -1) FROM sales LIMIT 1
```

### Format & Space

```sql
SELECT FORMAT(1234567.891, 2), SPACE(3), STRCMP('a', 'b')
```

### Elt / Field / Mid

```sql
SELECT ELT(2, 'a', 'b', 'c'), FIELD('b', 'a', 'b', 'c'), MID('abcdef', 2, 3)
```

### Initcap & Case Alias

```sql
SELECT INITCAP('hello world'), UCASE(name), LCASE(name) FROM sales
```

### Position & Locate Pos

```sql
SELECT POSITION('ll' IN 'hello'), LOCATE('l', 'hello', 4)
```

### Hex / Bin / Oct / Conv

```sql
SELECT HEX(255), BIN(5), OCT(8), CONV('ff', 16, 10)
```

### Regexp Functions

```sql
SELECT REGEXP_REPLACE('a1b2', '[0-9]', '#'), REGEXP_SUBSTR('abc123', '[0-9]+'), REGEXP_LIKE('abc', '^a')
```

### Split Part & Quote

```sql
SELECT SPLIT_PART('a,b,c', ',', 2), QUOTE(name) FROM sales
```

### Trim Extended

```sql
SELECT TRIM(LEADING 'x' FROM 'xxhi'), TRIM(BOTH ' ' FROM '  hi  ')
```

### Substring (SQL Standard)

```sql
SELECT SUBSTRING(name FROM 2 FOR 3) FROM sales
```

### Translate & Insert

```sql
SELECT TRANSLATE('abc-def', '-', '_'), INSERT('Quadratic', 3, 4, 'What')
```

### Soundex

```sql
SELECT SOUNDEX('Robert'), SOUNDEX('Rupert') -- 発音が近い名前は同じコードになる
```

### Btrim / Encode

```sql
SELECT BTRIM('xxhixx', 'x') AS trimmed, ENCODE('abc', 'base64') AS b64, ENCODE('abc', 'hex') AS hx
```

### Ord / Unistr / Contains

```sql
SELECT ORD('あ') AS code, UNISTR(CONCAT(CHAR(92), '0041')) AS ch, CONTAINS(name, 'a') AS has_a FROM sales
```

---

## Hash & Encoding

### MD5 & SHA1 & CRC32

```sql
SELECT MD5(name), SHA1(name), CRC32(name) FROM sales LIMIT 3
```

### Base64 Roundtrip

```sql
SELECT TO_BASE64('Hello'), FROM_BASE64(TO_BASE64('Hello'))
```

### Hex & Byte Length

```sql
SELECT UNHEX(HEX('abc')), OCTET_LENGTH('こんにちは'), BIT_LENGTH('ab')
```

### IPv4 Conversion

```sql
SELECT INET_ATON('192.168.1.1'), INET_NTOA(3232235777)
```

---

## Sequences & Prepared Statements

### Create Sequence

```sql
CREATE SEQUENCE order_seq START WITH 100 INCREMENT BY 1
```

### Nextval / Currval

```sql
SELECT NEXTVAL('order_seq'), CURRVAL('order_seq')
```

### Insert With Sequence

```sql
INSERT INTO orders (order_id, user_id, product_id, amount) VALUES (NEXTVAL('order_seq'), 1, 101, 1)
```

### Show / Drop Sequence

```sql
SHOW SEQUENCES -- 削除: DROP SEQUENCE IF EXISTS order_seq
```

### Prepare & Execute

```sql
PREPARE find_user FROM 'SELECT * FROM users WHERE age > ?'
```

### Execute With Values

```sql
EXECUTE find_user USING 25
```

### Execute With Variables

```sql
SET @min = 30; EXECUTE find_user USING @min
```

### Show / Deallocate

```sql
SHOW PREPARED -- 解放: DEALLOCATE PREPARE find_user
```

### Execute Immediate

```sql
EXECUTE IMMEDIATE 'SELECT ? AS answer' USING 42
```

---

## Math & Date Functions

### Math Basic

```sql
SELECT ABS(age), CEIL(age), FLOOR(age), ROUND(age) FROM sales
```

### Math Advanced

```sql
SELECT MOD(age, 100), POWER(age, 2), SQRT(age), SIGN(age), RAND() FROM sales
```

### Exp / Log / Pi

```sql
SELECT EXP(1), LOG(10), LOG10(1000), PI() FROM sales LIMIT 1
```

### Truncate & Ceiling

```sql
SELECT TRUNCATE(3.14159, 2), CEILING(1.2) FROM sales LIMIT 1
```

### Greatest & Least

```sql
SELECT GREATEST(age, 30, 40), LEAST(age, 30, 40) FROM sales
```

### Date & Null

```sql
SELECT NOW(), YEAR(NOW()), MONTH(NOW()), DAY(NOW()), COALESCE(name, 'Unknown') FROM sales
```

### Time Parts & Diff

```sql
SELECT HOUR(NOW()), MINUTE(NOW()), SECOND(NOW()), DATEDIFF(NOW(), '2026-01-01') FROM sales LIMIT 1
```

### Null Handling

```sql
SELECT IFNULL(name, 'none'), NULLIF(age, 25), IF(age >= 30, 'senior', 'junior') FROM sales
```

### Round Precision

```sql
SELECT ROUND(3.14159, 2), ROUND(1234.5678, -2), LOG2(8), COT(1)
```

### Date Format

```sql
SELECT DATE_FORMAT(NOW(), '%Y/%m/%d %H:%i:%s'), DATE_FORMAT(NOW(), '%W, %M %D')
```

### Date Names

```sql
SELECT MONTHNAME(NOW()), DAYNAME(NOW()), WEEKDAY(NOW())
```

### Week numbers: WEEK is NOT WEEKOFYEAR

```sql
-- WEEK() is MySQL mode 0: weeks start on Sunday, and the days before the
-- first Sunday are week 0. WEEKOFYEAR() is the ISO 8601 week (Monday, 1-53).
-- They disagree for most of the year, and at the turn of the year by a lot.
SELECT d,
       WEEK(d)        AS week_mysql,
       WEEKOFYEAR(d)  AS week_iso
FROM (SELECT '2025-12-29' AS d UNION ALL SELECT '2026-01-03'
      UNION ALL SELECT '2026-01-05' UNION ALL SELECT '2026-06-15') t
```

### Unix Time

```sql
SELECT UNIX_TIMESTAMP(), UNIX_TIMESTAMP('2026-01-01'), FROM_UNIXTIME(86400)
```

### Extract & Diff

```sql
SELECT EXTRACT(YEAR FROM NOW()), TIMESTAMPDIFF(DAY, '2026-01-01', NOW())
```

### Interval Arithmetic

```sql
SELECT DATE_ADD(NOW(), INTERVAL 1 MONTH), DATE_SUB(NOW(), INTERVAL 2 WEEK)
```

### Meta Functions

```sql
SELECT UUID(), VERSION(), DATABASE(), LAST_INSERT_ID()
```

### Bit Count & Time Conv

```sql
SELECT BIT_COUNT(255), SEC_TO_TIME(3661), TIME_TO_SEC('01:01:01'), MAKEDATE(2026, 200)
```

### Str To Date

```sql
SELECT STR_TO_DATE('16/07/2026', '%d/%m/%Y'), STR_TO_DATE('July 16, 2026', '%M %d, %Y')
```

### Date Literal

```sql
SELECT * FROM orders WHERE order_id > 1000 AND DATE '2026-01-01' <= NOW()
```

### Timestamp Add

```sql
SELECT TIMESTAMPADD(MONTH, 2, '2026-01-31'), TIMESTAMPADD(HOUR, -5, NOW())
```

### Days Conversion

```sql
SELECT TO_DAYS('2026-07-17'), FROM_DAYS(TO_DAYS('2026-07-17'))
```

### Time Builders

```sql
SELECT MAKETIME(9, 30, 0), CURTIME(), UTC_DATE
```

### Hyperbolic & Aliases

```sql
SELECT COSH(0), TANH(0), TRUNC(3.987, 2), RANDOM(), NVL(NULL, 'fallback')
```

### Format Bytes

```sql
SELECT FORMAT_BYTES(1536), FORMAT_BYTES(1073741824)
```

### Timediff

```sql
SELECT TIMEDIFF('2026-01-02 03:04:05', '2026-01-01 01:00:00') AS gap
```

### Yearweek / Julian Day

```sql
SELECT YEARWEEK(NOW()) AS yw, JULIAN_DAY(NOW()) AS jd
```

### Localtime

```sql
-- MySQL と同じく NOW() と同義
SELECT LOCALTIME AS a, LOCALTIMESTAMP AS b
```

---

## JSON Functions

### Extract Path

```sql
SELECT JSON_EXTRACT('{"a": 1, "b": {"c": [10, 20]}}', '$.b.c[1]')
```

### Build Array / Object

```sql
SELECT JSON_ARRAY(1, 'a', TRUE), JSON_OBJECT('k', 1, 'm', 'x')
```

### Length & Keys

```sql
SELECT JSON_LENGTH('{"a": 1, "b": 2}'), JSON_KEYS('{"a": 1, "b": 2}')
```

### Valid & Type

```sql
SELECT JSON_VALID('{"a": 1}'), JSON_TYPE('[1, 2]'), JSON_TYPE('{"a": 1}', '$.a')
```

### Contains

```sql
SELECT JSON_CONTAINS('{"a": 1, "b": 2}', '{"a": 1}'), JSON_CONTAINS('[1, 2, 3]', '2')
```

### Set & Remove

```sql
SELECT JSON_SET('{"a": 1}', '$.b', 99), JSON_REMOVE('{"a": 1, "b": 2}', '$.a')
```

### Quote & Unquote

```sql
SELECT JSON_QUOTE('ab"c'), JSON_UNQUOTE('"hello"')
```

### Pretty & Depth

```sql
SELECT JSON_PRETTY('{"a": [1, 2]}'), JSON_DEPTH('{"a": [1, 2]}')
```

### Array Append

```sql
SELECT JSON_ARRAY_APPEND('{"tags": [1, 2]}', '$.tags', 3)
```

### Merge Patch (RFC 7396)

```sql
SELECT JSON_MERGE_PATCH('{"a": 1, "b": 2}', '{"b": null, "c": 3}')
```

### JSON Search

```sql
SELECT JSON_SEARCH('{"a": "x", "b": "xy"}', 'all', 'x%') AS paths
```

### JSON Merge Preserve

```sql
-- 同キーは配列へまとめる（MERGE_PATCH は上書き）
SELECT JSON_MERGE_PRESERVE('{"a": 1}', '{"a": 2, "b": 3}')
```

---

## Advanced DQL

### Aggregates

```sql
SELECT COUNT(*), SUM(age), AVG(age), MAX(age), MIN(age) FROM sales
```

### Count Distinct

```sql
SELECT COUNT(DISTINCT user_id) FROM orders
```

### Stats Aggregates

```sql
SELECT STDDEV(age), VARIANCE(age), MEDIAN(age) FROM sales
```

### Sample Stats

```sql
SELECT STDDEV_SAMP(age), VAR_SAMP(age), STDDEV_POP(age), VAR_POP(age) FROM sales
```

### Bit Aggregates

```sql
SELECT BIT_AND(id), BIT_OR(id), BIT_XOR(id), ANY_VALUE(name) FROM sales
```

### Every / Product / Approx Count

```sql
SELECT EVERY(age > 18) AS all_adult, PRODUCT(id) AS prod, APPROX_COUNT_DISTINCT(name) AS names FROM sales
```

### Group By Having

```sql
SELECT age, COUNT(*) as c FROM sales GROUP BY age HAVING c > 0
```

### Having Aggregate

```sql
SELECT age FROM sales GROUP BY age HAVING COUNT(*) >= 1 ORDER BY COUNT(*) DESC
```

### Joins

```sql
SELECT u.name, o.amount FROM users u JOIN orders o ON u.id = o.user_id
```

### Join USING / NATURAL

```sql
SELECT * FROM t1 JOIN t2 USING (id) -- 共通列すべてなら: t1 NATURAL JOIN t2
```

### Intersect All / Except All

```sql
SELECT v FROM t1 INTERSECT ALL SELECT v FROM t2 -- 多重集合演算（重複を保持）
```

### Comma Join (Implicit)

```sql
SELECT u.name, o.amount FROM users u, orders o WHERE u.id = o.user_id
```

### Right Join

```sql
SELECT u.name, o.amount FROM orders o RIGHT JOIN users u ON o.user_id = u.id
```

### Subqueries

```sql
SELECT * FROM sales WHERE id IN (SELECT user_id FROM orders)
```

### Correlated EXISTS

```sql
SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id)
```

### Correlated Scalar

```sql
SELECT u.name, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count FROM users u
```

### Recursive CTE

```sql
WITH RECURSIVE seq AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM seq WHERE n < 10) SELECT * FROM seq
```

### Window Functions

```sql
SELECT id, ROW_NUMBER() OVER(PARTITION BY age ORDER BY id) FROM sales
```

### Case When

```sql
SELECT id, CASE WHEN age > 30 THEN 'Senior' ELSE 'Junior' END FROM sales
```

### Simple Case

```sql
SELECT id, CASE age WHEN 25 THEN 'young' WHEN 30 THEN 'mid' ELSE 'other' END FROM sales
```

### Regexp Match

```sql
SELECT * FROM sales WHERE name REGEXP '^A'
```

### Union

```sql
SELECT id, name FROM sales WHERE id <= 3 UNION SELECT id, name FROM sales WHERE id >= 3
```

### Intersect / Except

```sql
SELECT id FROM sales WHERE id <= 5 INTERSECT SELECT id FROM sales WHERE id >= 3
```

### Cross Join

```sql
SELECT u.name, p.name FROM users u CROSS JOIN products p LIMIT 10
```

### Rank & Dense Rank

```sql
SELECT id, RANK() OVER(ORDER BY age DESC), DENSE_RANK() OVER(ORDER BY age DESC) FROM sales
```

### Lag & Lead

```sql
SELECT id, age, LAG(age) OVER(ORDER BY id), LEAD(age) OVER(ORDER BY id) FROM sales
```

### Aggregate Over

```sql
SELECT id, age, AVG(age) OVER(), SUM(age) OVER(ORDER BY id) FROM sales
```

### Cast

```sql
SELECT CAST(id AS TEXT), CAST(age AS FLOAT) FROM sales
```

### Group Concat

```sql
SELECT age, GROUP_CONCAT(name SEPARATOR ', ') FROM sales GROUP BY age
```

### Group Concat Ordered

```sql
SELECT GROUP_CONCAT(name ORDER BY age DESC SEPARATOR ' > ') FROM sales
```

### JSON Aggregates

```sql
SELECT JSON_ARRAYAGG(name ORDER BY id), JSON_OBJECTAGG(name, age) FROM sales
```

### Count Distinct Multi

```sql
SELECT COUNT(DISTINCT user_id, product_id) FROM orders
```

### Group By Ordinal / Alias

```sql
SELECT age >= 30 AS senior, COUNT(*) FROM sales GROUP BY senior
```

### Filter (Conditional Agg)

```sql
SELECT COUNT(*) FILTER (WHERE age >= 30) AS senior, COUNT(*) FILTER (WHERE age < 30) AS junior FROM sales
```

### Filter Per Group

```sql
SELECT user_id, COUNT(*) FILTER (WHERE amount > 1) AS big FROM orders GROUP BY user_id
```

### Generate Series

```sql
SELECT value FROM GENERATE_SERIES(1, 10)
```

### Generate Series (Step / Alias)

```sql
SELECT n FROM GENERATE_SERIES(0, 100, 10) AS s(n)
```

### Named Window

```sql
SELECT id, ROW_NUMBER() OVER w AS rn, RANK() OVER w AS rk FROM sales WINDOW w AS (ORDER BY age DESC)
```

### Fetch First (SQL Standard)

```sql
SELECT * FROM sales ORDER BY id OFFSET 2 ROWS FETCH FIRST 3 ROWS ONLY
```

### Exists

```sql
SELECT * FROM sales WHERE EXISTS (SELECT 1 FROM orders WHERE amount > 1)
```

### CTE (WITH)

```sql
WITH adults AS (SELECT * FROM users WHERE age >= 30) SELECT COUNT(*) FROM adults
```

### Ntile

```sql
SELECT id, NTILE(4) OVER(ORDER BY age DESC) FROM sales
```

### First / Last Value

```sql
SELECT id, FIRST_VALUE(name) OVER(ORDER BY age DESC), LAST_VALUE(name) OVER(ORDER BY age DESC) FROM sales
```

### Percent Rank & Cume Dist

```sql
SELECT id, PERCENT_RANK() OVER(ORDER BY age), CUME_DIST() OVER(ORDER BY age) FROM sales
```

### Window Frame (Moving Avg)

```sql
SELECT id, AVG(age) OVER(ORDER BY id ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) FROM sales
```

### Window Frame (Running)

```sql
SELECT id, SUM(age) OVER(ORDER BY id ROWS 2 PRECEDING), LAST_VALUE(name) OVER(ORDER BY id ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING) FROM sales
```

### Table Statement

```sql
TABLE sales
```

### Nth Value

```sql
SELECT id, NTH_VALUE(name, 2) OVER(ORDER BY age DESC) FROM sales
```

### Nulls First / Last

```sql
SELECT * FROM sales ORDER BY age DESC NULLS LAST
```

### Select Without FROM

```sql
SELECT 1 + 1 AS calc, NOW() AS now_time
```

### From Dual (MySQL)

```sql
SELECT 1 + 1, VERSION() FROM DUAL
```

### Values Statement

```sql
VALUES (1, 'one'), (2, 'two'), (3, 'three')
```

### Min By / Max By

```sql
SELECT MAX_BY(name, age) AS oldest, MIN_BY(name, age) AS youngest FROM sales
```

### Count If

```sql
SELECT COUNT_IF(age >= 30) AS seniors, COUNT_IF(age < 30) AS juniors FROM sales
```

### Percentile

```sql
SELECT PERCENTILE_CONT(age, 0.5) AS p50, PERCENTILE_DISC(age, 0.9) AS p90 FROM sales
```

### Group By Rollup

```sql
SELECT user_id, COUNT(*) AS c, SUM(amount) AS total FROM orders GROUP BY user_id WITH ROLLUP
```

### Grouping Flag (Rollup)

```sql
SELECT user_id, GROUPING(user_id) AS is_total, SUM(amount) FROM orders GROUP BY user_id WITH ROLLUP
```

### CTE Column List

```sql
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 5) SELECT * FROM seq
```

### Qualify (Window Filter)

```sql
SELECT id, name, ROW_NUMBER() OVER(PARTITION BY age ORDER BY id) AS rn FROM sales QUALIFY rn = 1
```

### Like Escape

```sql
SELECT '100%' LIKE '100!%' ESCAPE '!' AS pct, 'abc' LIKE 'a!_c' ESCAPE '!' AS us
```

### Expression In Like / In

```sql
SELECT * FROM sales WHERE UPPER(name) LIKE 'A%' AND LENGTH(name) IN (3, 5)
```

### String Agg / Array Agg

```sql
SELECT STRING_AGG(name, ' / '), ARRAY_AGG(name ORDER BY id) FROM sales
```

### Bool Aggregates

```sql
SELECT BOOL_AND(age > 18) AS all_adult, BOOL_OR(age > 35) AS any_senior FROM sales
```

### Correlation & Covariance

```sql
SELECT CORR(id, age), COVAR_POP(id, age), COVAR_SAMP(id, age) FROM sales
```

### Date Trunc

```sql
SELECT DATE_TRUNC('month', NOW()), DATE_TRUNC('week', NOW())
```

### Explain Analyze

```sql
EXPLAIN ANALYZE SELECT * FROM sales WHERE id > 3 ORDER BY age
```

### Typeof

```sql
SELECT TYPEOF(1), TYPEOF(1.5), TYPEOF('a'), TYPEOF(NULL), TYPEOF(TRUE)
```

---

## Data Manipulation (DML)

### Insert

```sql
INSERT INTO sales (id, name) VALUES (99, 'Test'), (100, 'Test2')
```

### Insert (No Columns)

```sql
INSERT INTO users VALUES (999, 'NoCols', 20)
```

### Insert Select

```sql
INSERT INTO sales (id, name) SELECT id+10, name FROM sales LIMIT 5
```

### Update

```sql
UPDATE sales SET name = 'Updated', age = 30 WHERE id = 1
```

### Update Limit

```sql
UPDATE sales SET age = age + 1 WHERE age > 0 LIMIT 3
```

### Delete

```sql
DELETE FROM sales WHERE id = 99
```

### Delete Limit

```sql
DELETE FROM sales WHERE id > 90 LIMIT 2
```

### Insert Default Values

```sql
CREATE TABLE IF NOT EXISTS ref_defaults (id INTEGER DEFAULT 1, memo TEXT DEFAULT '-');
INSERT INTO ref_defaults DEFAULT VALUES -- 既定値だけで 1 行作る（sales は id が NOT NULL なので通らない）
```

### Replace Into (Upsert)

```sql
CREATE TABLE IF NOT EXISTS ref_repl (id INTEGER PRIMARY KEY, name TEXT);
REPLACE INTO ref_repl (id, name) VALUES (1, 'Replaced') -- 消してから入れ直すので、参照されている行には使えない
```

### Insert Ignore

```sql
INSERT IGNORE INTO sales (id, name) VALUES (1, 'SkipIfExists')
```

### On Duplicate Key Update

```sql
INSERT INTO sales (id, name) VALUES (1, 'New') ON DUPLICATE KEY UPDATE name = 'Updated'
```

### Insert Set (MySQL)

```sql
INSERT INTO sales SET id = 999, name = 'ViaSet'
```

### Insert Expressions

```sql
INSERT INTO sales (id, name) VALUES (100 + 1, UPPER('bob'))
```

### Insert DEFAULT Keyword

```sql
INSERT INTO full_tbl (id, name, status) VALUES (DEFAULT, 'Ken', DEFAULT)
```

### Upsert From Select

```sql
INSERT INTO sales (id, name) SELECT id + 100, name FROM sales ON DUPLICATE KEY UPDATE name = 'dup'
```

### User Variables

```sql
SET @min = 25, @label = 'senior'
```

### Use Variables

```sql
SELECT @label, name FROM sales WHERE age >= @min
```

### Insert Returning

```sql
CREATE TABLE IF NOT EXISTS ref_ret (id INTEGER PRIMARY KEY, name TEXT);
INSERT INTO ref_ret (id, name) VALUES (101, 'Ret') RETURNING *
```

### Update Returning

```sql
UPDATE sales SET age = age + 1 WHERE id = 1 RETURNING id, age
```

### Delete Returning

```sql
DELETE FROM sales WHERE id = 101 RETURNING id, name
```

### Update Order By Limit

```sql
UPDATE sales SET age = age + 1 ORDER BY age ASC LIMIT 2
```

### Delete Order By Limit

```sql
DELETE FROM sales ORDER BY id DESC LIMIT 1
```

---

## Data Definition (DDL)

### Create Table

```sql
CREATE TABLE new_table (id INTEGER, name TEXT, flag BOOLEAN, dt DATE)
```

### Create If Not Exists

```sql
CREATE TABLE IF NOT EXISTS new_table (id INTEGER, name TEXT)
```

### Create Table As Select

```sql
CREATE TABLE sales_copy AS SELECT * FROM sales
```

### Create Table Like

```sql
CREATE TABLE sales_clone LIKE sales
```

### Drop If Exists

```sql
DROP TABLE IF EXISTS old_table
```

### Create Or Replace View

```sql
CREATE OR REPLACE VIEW my_view AS SELECT * FROM sales LIMIT 5
```

### Create with FK

```sql
CREATE TABLE child_tbl (id INTEGER, p_id INTEGER, FOREIGN KEY (p_id) REFERENCES sales(id))
```

### PK & Unique

```sql
CREATE TABLE strict_tbl (id INTEGER PRIMARY KEY, email TEXT UNIQUE)
```

### Composite Keys

```sql
CREATE TABLE line_items (order_id INTEGER, line_no INTEGER, qty INTEGER, PRIMARY KEY (order_id, line_no))
```

### Add Composite Unique

```sql
ALTER TABLE line_items ADD UNIQUE (order_id, qty)
```

### Temporary Table

```sql
CREATE TEMPORARY TABLE work_tbl AS SELECT * FROM sales WHERE id <= 5
```

### Change Column

```sql
CREATE TABLE IF NOT EXISTS ref_chg (id INTEGER, name TEXT);
ALTER TABLE ref_chg CHANGE COLUMN name full_name TEXT -- 名前と型を同時に変える（MySQL）
```

### Create Trigger (Audit)

```sql
CREATE TRIGGER audit_ins AFTER INSERT ON sales FOR EACH ROW INSERT INTO audit_log (op, detail) VALUES ('INSERT', NEW.name)
```

### Create Trigger (Update)

```sql
CREATE TRIGGER audit_upd AFTER UPDATE ON sales FOR EACH ROW INSERT INTO audit_log (op, detail) VALUES ('UPDATE', CONCAT(OLD.name, ' -> ', NEW.name))
```

### Drop Trigger

```sql
DROP TRIGGER IF EXISTS audit_ins
```

### Constraints

```sql
CREATE TABLE full_tbl (id INTEGER PRIMARY KEY AUTO_INCREMENT, name TEXT NOT NULL, status TEXT DEFAULT 'active')
```

### Default Current Timestamp

```sql
CREATE TABLE logs_tbl (id INTEGER PRIMARY KEY AUTO_INCREMENT, msg TEXT, created_at DEFAULT CURRENT_TIMESTAMP)
```

### Generated Column

```sql
CREATE TABLE rect (w INTEGER, h INTEGER, area GENERATED ALWAYS AS (w * h) STORED)
```

### Generated Column (Short)

```sql
CREATE TABLE person (first TEXT, last TEXT, full AS (CONCAT(first, ' ', last)))
```

### Add / Drop Column If Exists

```sql
ALTER TABLE sales ADD COLUMN IF NOT EXISTS memo TEXT
```

### Modify Column Type

```sql
CREATE TABLE IF NOT EXISTS ref_mod (id TEXT);
ALTER TABLE ref_mod MODIFY COLUMN id INTEGER
```

### Create View

```sql
CREATE VIEW my_view AS SELECT * FROM sales LIMIT 5
```

### Drop View

```sql
DROP VIEW my_view
```

### Add Column

```sql
ALTER TABLE sales ADD COLUMN new_col INTEGER
```

### Add Column + Default

```sql
ALTER TABLE sales ADD COLUMN status TEXT DEFAULT 'active' NOT NULL
```

### Rename Column

```sql
CREATE TABLE IF NOT EXISTS ref_rencol (id INTEGER, memo TEXT);
ALTER TABLE ref_rencol RENAME COLUMN id TO new_id -- この名前を使うビューやトリガーは追随しない
```

### Rename Table

```sql
CREATE TABLE IF NOT EXISTS ref_rentbl (id INTEGER);
ALTER TABLE ref_rentbl RENAME TO ref_renamed
```

### Rename Table (MySQL)

```sql
CREATE TABLE IF NOT EXISTS ref_old (id INTEGER);
RENAME TABLE ref_old TO ref_new -- 見本の表を消さないよう、使い捨ての表で試す
```

### Drop Column

```sql
CREATE TABLE IF NOT EXISTS ref_drop (id INTEGER, memo TEXT);
ALTER TABLE ref_drop DROP COLUMN memo -- 列の値は戻らない。見本の表では試さない
```

### Add / Drop Primary Key

```sql
ALTER TABLE sales ADD PRIMARY KEY (id)
```

### Add Unique

```sql
ALTER TABLE sales ADD UNIQUE (name)
```

### Add Foreign Key

```sql
ALTER TABLE child_tbl ADD FOREIGN KEY (p_id) REFERENCES sales(id)
```

### Set Default

```sql
ALTER TABLE sales ALTER COLUMN name SET DEFAULT 'N/A'
```

### Set Not Null

```sql
ALTER TABLE sales ALTER COLUMN name SET NOT NULL
```

### Create Index

```sql
CREATE INDEX idx_col ON sales (id)
```

### Create Index If Not Exists

```sql
CREATE INDEX IF NOT EXISTS idx_col ON sales (id)
```

### Drop Index

```sql
DROP INDEX idx_col ON sales (id)
```

### Drop Index If Exists

```sql
DROP INDEX IF EXISTS ON sales (id)
```

### Add Column Positioned

```sql
ALTER TABLE sales ADD COLUMN new_col INTEGER AFTER id
```

### Drop Multiple Tables

```sql
DROP TABLE IF EXISTS tmp_a, tmp_b, tmp_c
```

### Truncate/Drop

```sql
CREATE TABLE IF NOT EXISTS ref_trunc (id INTEGER);
TRUNCATE TABLE ref_trunc -- 全行を消す。参照されている表は CASCADE が要る
```

### Database & Use

```sql
-- 単一スキーマなので名前を記録するだけ
CREATE DATABASE shop; USE shop; USE main; DROP DATABASE shop
```

---

## Metadata / Introspection

### Show Tables

```sql
SHOW TABLES
```

### Show Tables Like

```sql
SHOW TABLES LIKE 'use%'
```

### Show Views

```sql
SHOW VIEWS
```

### Show Procedures

```sql
SHOW PROCEDURES
```

### Show Indexes

```sql
SHOW INDEXES
```

### Show Create Table

```sql
SHOW CREATE TABLE sales
```

### Show Create View

```sql
SHOW CREATE VIEW my_view
```

### Show Columns

```sql
SHOW COLUMNS FROM sales
```

### Show Columns Like

```sql
SHOW COLUMNS FROM sales LIKE '%name%'
```

### Show Create Procedure

```sql
SHOW CREATE PROCEDURE my_proc
```

### Show Status

```sql
SHOW STATUS
```

### Show Checks

```sql
SHOW CHECKS FROM sales
```

### Show Triggers / Variables

```sql
SHOW TRIGGERS
```

### Show Triggers From Table

```sql
SHOW TRIGGERS FROM sales
```

### Show Functions

```sql
SHOW FUNCTIONS LIKE 'JSON%'
```

### Show Engines

```sql
SHOW ENGINES
```

### Check Table (Integrity)

```sql
CHECK TABLE sales
```

### Analyze Table (Statistics)

```sql
ANALYZE TABLE sales
```

### Checksum / Repair Table

```sql
CHECKSUM TABLE sales
```

### Describe Table

```sql
DESCRIBE sales
```

### Describe one column

```sql
DESCRIBE sales name
```

---

## Tools & Transactions

### Explain Query

```sql
EXPLAIN SELECT * FROM sales WHERE id = 1
```

### Do (evaluate & discard)

```sql
DO 1 + 1
```

### Create Procedure

```sql
CREATE PROCEDURE my_proc AS BEGIN SELECT * FROM sales LIMIT 3 END
```

### Replace Procedure

```sql
CREATE OR REPLACE PROCEDURE my_proc AS SELECT COUNT(*) FROM sales
```

### Vacuum / Optimize

```sql
VACUUM
```

### Call Procedure

```sql
CALL my_proc
```

### Drop Procedure

```sql
DROP PROCEDURE my_proc
```

### Begin Tx

```sql
BEGIN
```

### Start Transaction

```sql
START TRANSACTION
```

### Commit Tx

```sql
COMMIT
```

### Rollback Tx

```sql
ROLLBACK
```

### Savepoint

```sql
SAVEPOINT sp1
```

### Rollback to Savepoint

```sql
ROLLBACK TO SAVEPOINT sp1
```

### Release Savepoint

```sql
RELEASE SAVEPOINT sp1
```

---

## Commercial SQL (Oracle / SQL Server / PostgreSQL)

### Decode (Oracle)

```sql
SELECT id, DECODE(age, 25, 'young', 30, 'mid', 'other') AS grp FROM sales
```

### Nvl2 (Oracle)

```sql
SELECT name, NVL2(name, 'has name', 'no name') AS chk FROM sales
```

### IsNull / ZeroIfNull / NullIfZero

```sql
SELECT ISNULL(NULL, 'N/A'), ZEROIFNULL(NULL), NULLIFZERO(0)
```

### Choose (SQL Server)

```sql
SELECT CHOOSE(2, 'gold', 'silver', 'bronze') AS medal
```

### Starts With / Ends With

```sql
SELECT name FROM sales WHERE STARTS_WITH(name, 'A') OR ENDS_WITH(name, 'e')
```

### CharIndex / Len / Stuff (SQL Server)

```sql
SELECT CHARINDEX('l', 'hello') AS pos, LEN('abc   ') AS ln, STUFF('abcdef', 2, 3, 'XY') AS s
```

### Regexp Instr

```sql
SELECT REGEXP_INSTR('order#123', '[0-9]+') AS pos
```

### Square / Pow

```sql
SELECT SQUARE(7) AS sq, POW(2, 10) AS p
```

### Gcd / Lcm / Factorial

```sql
SELECT GCD(12, 18) AS g, LCM(4, 6) AS l, FACTORIAL(5) AS f
```

### Width Bucket (Histogram)

```sql
SELECT id, age, WIDTH_BUCKET(age, 20, 40, 4) AS bucket FROM sales ORDER BY age
```

### Add Months / Months Between (Oracle)

```sql
SELECT ADD_MONTHS('2026-01-31', 1) AS nx, MONTHS_BETWEEN('2026-03-15', '2026-01-15') AS diff
```

### Date Part / GetDate

```sql
SELECT DATE_PART('year', NOW()) AS yr, DATE_PART('dow', NOW()) AS dow, GETDATE() AS now_ts
```

### Listagg (Oracle Aggregate)

```sql
SELECT LISTAGG(name, ', ') AS names FROM sales
```

### To Number / To Date / To Timestamp

```sql
SELECT TO_NUMBER('1,234.5') AS n, TO_DATE('2026-07-23 10:00:00') AS d, TO_TIMESTAMP('2026-07-23') AS ts
```

### Eomonth / Make Date (Date Builders)

```sql
SELECT EOMONTH('2026-02-10') AS eom, EOMONTH('2026-02-10', 1) AS next_eom, MAKE_DATE(2026, 7, 23) AS md
```

### Make Timestamp

```sql
SELECT MAKE_TIMESTAMP(2026, 7, 23, 14, 30, 0) AS ts
```

### Bitwise (BITAND / BITOR / BITXOR)

```sql
SELECT BITAND(12, 10) AS a, BITOR(12, 10) AS o, BITXOR(12, 10) AS x, BITNOT(0) AS n
```

### IsNumeric / Chr / Strpos

```sql
SELECT ISNUMERIC('123') AS n1, ISNUMERIC('ab') AS n2, CHR(65) AS c, STRPOS('hello', 'll') AS p
```

### QuoteName / PatIndex / Replicate

```sql
SELECT QUOTENAME('col name') AS q, PATINDEX('%[0-9]%', 'abc123') AS pos, REPLICATE('ab', 3) AS r
```

---

## Operators & Predicates

### String Concat (||)

```sql
SELECT name || ' (' || age || ')' AS label FROM sales
```

### Cast Operator (::)

```sql
SELECT '42'::INTEGER + 1 AS n, age::TEXT AS s FROM sales LIMIT 3
```

### ILIKE (case-insensitive)

```sql
SELECT * FROM sales WHERE name ILIKE 'a%'
```

### SIMILAR TO (SQL standard)

```sql
SELECT * FROM sales WHERE name SIMILAR TO '(A|B)%'
```

### IS [NOT] UNKNOWN

```sql
SELECT id FROM sales WHERE (age > 100) IS NOT UNKNOWN
```

### Row Constructor Compare

```sql
SELECT * FROM sales WHERE (id, age) = (1, 25)
```

### Row Constructor IN

```sql
SELECT * FROM sales WHERE (id, age) IN ((1, 25), (2, 30))
```

### System Variables (@@)

```sql
SELECT @@version AS ver, @@identity AS last_id
```

---

## Query Shorthands

### DISTINCT ON (PostgreSQL)

```sql
SELECT DISTINCT ON (user_id) user_id, amount FROM orders ORDER BY user_id, amount DESC
```

### SELECT * EXCLUDE

```sql
SELECT * EXCLUDE (age) FROM sales
```

### SELECT * REPLACE

```sql
SELECT * REPLACE (age * 2 AS age) FROM sales
```

### GROUP BY ALL

```sql
SELECT age, COUNT(*) AS c FROM sales GROUP BY ALL
```

### FETCH FIRST ... WITH TIES

```sql
SELECT * FROM sales ORDER BY age DESC FETCH FIRST 3 ROWS WITH TIES
```

### MINUS (Oracle)

```sql
SELECT id FROM sales MINUS SELECT 1
```

### Derived Table Columns

```sql
SELECT a, b FROM (SELECT id, name FROM sales) AS d(a, b)
```

### FROM (VALUES ...)

```sql
SELECT * FROM (VALUES (1, 'a'), (2, 'b')) AS t(id, label)
```

### STRING_SPLIT (table fn)

```sql
SELECT value FROM STRING_SPLIT('a,b,c', ',')
```

### UNNEST (table fn)

```sql
SELECT n FROM UNNEST(10, 20, 30) AS u(n)
```

### Order By Using

```sql
-- USING > は DESC、USING < は ASC
SELECT id, age FROM sales ORDER BY age USING >, id
```

---

## Multi-table DML

### UPDATE ... FROM (PostgreSQL)

```sql
UPDATE orders SET amount = amount + 1 FROM users WHERE orders.user_id = users.id AND users.age > 30
```

### UPDATE ... JOIN (MySQL)

```sql
UPDATE orders o JOIN users u ON o.user_id = u.id SET o.amount = 9 WHERE u.age > 30
```

### DELETE ... USING (PostgreSQL)

```sql
DELETE FROM orders USING users WHERE orders.user_id = users.id AND users.age > 90
```

### DELETE t FROM t JOIN s (MySQL)

```sql
DELETE o FROM orders o JOIN users u ON o.user_id = u.id WHERE u.age > 90
```

### INSERT DEFAULT VALUES

```sql
CREATE TABLE IF NOT EXISTS ref_defaults2 (id INTEGER DEFAULT 1);
INSERT INTO ref_defaults2 DEFAULT VALUES
```

---

## Catalog & Functions

### Create Function

```sql
CREATE OR REPLACE FUNCTION tax(amount) RETURNS FLOAT AS RETURN ROUND(amount * 1.1, 2)
```

### Use Function

```sql
SELECT price, tax(price) AS with_tax FROM products
```

### Drop Function

```sql
DROP FUNCTION IF EXISTS tax
```

### Information Schema (Tables)

```sql
SELECT TABLE_NAME, TABLE_TYPE, TABLE_ROWS FROM information_schema.tables
```

### Information Schema (Columns)

```sql
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_KEY FROM information_schema.columns WHERE TABLE_NAME = 'sales'
```

### Information Schema (Constraints)

```sql
SELECT * FROM information_schema.table_constraints
```

### Unique / Multi-column Index

```sql
CREATE UNIQUE INDEX idx_name ON sales (name)
```

### Drop Index by Name

```sql
DROP INDEX IF EXISTS idx_name
```

---

## Browser DB Operations

### Statement Timeout

```sql
SET statement_timeout = 500
```

### Read-only Mode

```sql
-- 解除するまで書き込みは全部断られる（戻すのは下の 1 行）
SET read_only = ON
```

### Read-only Off

```sql
SET read_only = OFF
```

### Reset session vars

```sql
SET statement_timeout = 500; RESET statement_timeout; RESET ALL
```

### Set @@var

```sql
SET @@session.sql_mode = 'strict'
```

### Deterministic RAND

```sql
SET seed = 0.42; SELECT ROUND(RAND() * 100) AS r
```

### Create Snapshot

```sql
CREATE SNAPSHOT before_import
```

### Restore Snapshot

```sql
RESTORE SNAPSHOT before_import
```

### List / Drop Snapshots

```sql
SHOW SNAPSHOTS
```

### Last Query Profile

```sql
SHOW PROFILE   -- SHOW PROFILE 10 で直近 10 本
```

### Slow Query Log

```sql
SHOW SLOW QUERIES
```

### JS API (Live Query)

```sql
// const sub = LuminaDB.subscribe('SELECT COUNT(*) AS c FROM users', rows => console.log(rows)); sub.unsubscribe()
```

### JS API (Read-only / Timeout)

```sql
// LuminaDB.readOnly(true); LuminaDB.timeout(500)
```

### JS API (Snapshot / Restore)

```sql
// LuminaDB.snapshot('p1'); LuminaDB.restore('p1')
```

### JS API (JSON I/O)

```sql
// LuminaDB.importJSON('t', [{ id: 1 }], { create: true }); LuminaDB.exportJSON(['t'])
```

---

## Operators & Search

### Date + INTERVAL

```sql
SELECT DATE '2026-01-31' + INTERVAL 1 MONTH AS next_month, NOW() - INTERVAL 7 DAY AS week_ago
```

### Interval (string form)

```sql
SELECT DATE '2026-01-01' + INTERVAL '2 weeks' AS d
```

### COLLATE (case-insensitive)

```sql
SELECT * FROM sales WHERE name COLLATE NOCASE = 'alice'
```

### COLLATE (natural sort)

```sql
SELECT name FROM sales ORDER BY name COLLATE NUMERIC
```

### COLLATE (accent-insensitive)

```sql
SELECT ('がぎ' COLLATE NOACCENT = 'かき') AS same
```

### Full-text MATCH ... AGAINST

```sql
SELECT * FROM sales WHERE MATCH(name) AGAINST('alice bob')
```

### Full-text (boolean mode)

```sql
SELECT * FROM sales WHERE MATCH(name) AGAINST('+alice -bob' IN BOOLEAN MODE)
```

### Full-text (relevance score)

```sql
SELECT name, MATCH(name) AGAINST('alice bob') AS score FROM sales ORDER BY score DESC
```

### LIKE ANY / ALL

```sql
SELECT * FROM sales WHERE name LIKE ANY ('A%', 'B%')
```

### IGNORE NULLS (window)

```sql
SELECT id, LAG(age) IGNORE NULLS OVER (ORDER BY id) AS prev FROM sales
```

---

## Tables from JSON & Sampling

### JSON_TABLE (array to rows)

```sql
SELECT * FROM JSON_TABLE('[{"id":1,"nm":"a"},{"id":2,"nm":"b"}]', '$[*]' COLUMNS (id INT PATH '$.id', nm TEXT PATH '$.nm')) t
```

### JSON_TABLE (nested key)

```sql
SELECT * FROM JSON_TABLE('{"items":[{"v":1}]}', '$.items[*]' COLUMNS (v INT PATH '$.v')) t
```

### TABLESAMPLE (percent)

```sql
SELECT * FROM sales TABLESAMPLE (25 PERCENT)
```

### TABLESAMPLE (fixed rows)

```sql
SELECT * FROM sales TABLESAMPLE (100 ROWS)
```

### TABLESAMPLE (reproducible)

```sql
SELECT * FROM sales TABLESAMPLE (50 PERCENT) REPEATABLE (42)
```

---

## Stored Procedure Logic

### IF / ELSEIF / ELSE

```sql
CREATE OR REPLACE PROCEDURE grade(s) AS BEGIN
  DECLARE g TEXT;
  IF s >= 90 THEN SET g = 'A';
  ELSEIF s >= 70 THEN SET g = 'B';
  ELSE SET g = 'C';
  END IF;
  RETURN g;
END
```

### WHILE loop

```sql
CREATE OR REPLACE PROCEDURE total(n) AS BEGIN
  DECLARE i INT DEFAULT 1;
  DECLARE s INT DEFAULT 0;
  WHILE i <= n DO SET s = s + i; SET i = i + 1; END WHILE;
  RETURN s;
END
```

### LOOP with LEAVE

```sql
CREATE OR REPLACE PROCEDURE countdown(n) AS BEGIN
  DECLARE i INT DEFAULT 0;
  lp: LOOP SET i = i + 1; IF i >= n THEN LEAVE lp; END IF; END LOOP;
  RETURN i;
END
```

### REPEAT ... UNTIL

```sql
CREATE OR REPLACE PROCEDURE step2(n) AS BEGIN
  DECLARE i INT DEFAULT 0;
  REPEAT SET i = i + 2; UNTIL i >= n END REPEAT;
  RETURN i;
END
```

### Call with arguments

```sql
CALL grade(85)
```

### Procedure that writes rows

```sql
CREATE OR REPLACE PROCEDURE seed(n) AS BEGIN
  DECLARE i INT DEFAULT 0;
  WHILE i < n DO INSERT INTO sales (id) VALUES (1000 + i); SET i = i + 1; END WHILE;
END
```

---

## Introspection & Schema Ops

### PRAGMA table_info

```sql
PRAGMA table_info(sales)
```

### PRAGMA table_list

```sql
PRAGMA table_list
```

### PRAGMA foreign_key_list

```sql
PRAGMA foreign_key_list(sales)
```

### PRAGMA foreign_keys

```sql
PRAGMA foreign_keys
```

### PRAGMA user_version

```sql
PRAGMA user_version
```

### sqlite_master

```sql
SELECT type, name, sql FROM sqlite_master ORDER BY type, name
```

### ON UPDATE CURRENT_TIMESTAMP

```sql
CREATE TABLE audit_demo (id INTEGER PRIMARY KEY, v INTEGER, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)
```

### DECLARE @var (T-SQL)

```sql
DECLARE @min INT = 25; SELECT * FROM sales WHERE age > @min
```

### EXPLAIN (FORMAT JSON)

```sql
EXPLAIN (FORMAT JSON) SELECT * FROM sales
```

### EXPLAIN VERBOSE

```sql
EXPLAIN VERBOSE SELECT * FROM sales
```

### DROP TABLE ... CASCADE

```sql
DROP TABLE IF EXISTS parent_demo CASCADE
```

---

## Browser DB Essentials

### JS API (run off the UI thread)

```sql
// await LuminaDB.worker.start(); await LuminaDB.worker.sync();
// const r = await LuminaDB.worker.query('SELECT COUNT(*) FROM big'); await LuminaDB.worker.pull();
```

### JS API (worker timeout)

```sql
// await LuminaDB.worker.timeout(2000)   // ワーカー側の文単位タイムアウト
```

### JS API (schema migration)

```sql
// LuminaDB.migrate([
//   { version: 1, up: 'CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)' },
//   { version: 2, up: api => api.exec('ALTER TABLE notes ADD COLUMN tag TEXT') }
// ])
```

### JS API (schema version)

```sql
// LuminaDB.schemaVersion()      // PRAGMA user_version と同じ値
```

### JS API (backup to file)

```sql
// LuminaDB.download('mydb.json')          // ダウンロード
// LuminaDB.restoreBackup(await file.text()) // 復元
```

### JS API (backup as string)

```sql
// const text = LuminaDB.backup()
```

---

## Cursors & Error Handling

### Cursor loop (row by row)

```sql
CREATE OR REPLACE PROCEDURE walk() AS BEGIN
  DECLARE done INT DEFAULT 0;
  DECLARE v INT;
  DECLARE c CURSOR FOR SELECT id FROM sales;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;
  OPEN c;
  read_loop: LOOP
    FETCH c INTO v;
    IF done = 1 THEN LEAVE read_loop; END IF;
  END LOOP;
  CLOSE c;
END
```

### Catch errors (CONTINUE HANDLER)

```sql
CREATE OR REPLACE PROCEDURE safe() AS BEGIN
  DECLARE st TEXT DEFAULT 'ok';
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION SET st = 'failed';
  SELECT * FROM missing_table;
  RETURN st;
END
```

### Abort on error (EXIT HANDLER)

```sql
CREATE OR REPLACE PROCEDURE guarded() AS BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION SELECT 'aborted' AS status;
  INSERT INTO sales (id) VALUES (1);
END
```

### Raise an error (SIGNAL)

```sql
CREATE OR REPLACE PROCEDURE check_positive(n) AS BEGIN
  IF n < 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'n must be >= 0'; END IF;
  RETURN n;
END
```

### Handle a specific SQLSTATE

```sql
// DECLARE CONTINUE HANDLER FOR SQLSTATE '45000' SET msg = 'business rule hit';
```

### CASE statement

```sql
CREATE OR REPLACE PROCEDURE label(n) AS BEGIN
  CASE n
    WHEN 1 THEN RETURN 'one';
    WHEN 2 THEN RETURN 'two';
    ELSE RETURN 'many';
  END CASE;
END
```

---

## Ranges, JSON & Time Buckets

### OVERLAPS (period intersection)

```sql
SELECT (DATE '2026-01-01', DATE '2026-06-01') OVERLAPS (DATE '2026-03-01', DATE '2026-09-01') AS conflicts
```

### BETWEEN SYMMETRIC

```sql
SELECT * FROM sales WHERE age BETWEEN SYMMETRIC 30 AND 25
```

### IS JSON

```sql
SELECT * FROM sales WHERE '{"a":1}' IS JSON OBJECT
```

### JSON_EXISTS / JSON_QUERY

```sql
SELECT JSON_EXISTS('{"a":{"b":1}}', '$.a.b') AS has_it, JSON_QUERY('{"a":{"b":1}}', '$.a') AS sub
```

### DATE_BIN / TIME_BUCKET

```sql
SELECT DATE_BIN(INTERVAL 1 HOUR, NOW()) AS hour_bucket
```

### Bucketed time series

```sql
SELECT TIME_BUCKET(INTERVAL 1 HOUR, NOW()) AS bucket, COUNT(*) AS n FROM sales GROUP BY TIME_BUCKET(INTERVAL 1 HOUR, NOW())
```

### AGE (interval between dates)

```sql
SELECT AGE(DATE '2028-03-15', DATE '2026-01-20') AS gap
```

### EXTRACT EPOCH / DOW / DOY

```sql
SELECT EXTRACT(EPOCH FROM NOW()) AS unix_ts, EXTRACT(DOW FROM NOW()) AS weekday
```

---

## Schema & Planner Compatibility

### Schema-qualified names

```sql
SELECT COUNT(*) FROM main.sales
```

### CREATE / DROP SCHEMA

```sql
CREATE SCHEMA app
```

### Partial index

```sql
CREATE INDEX idx_active ON sales (age) WHERE age > 25
```

### SELECT ... FOR UPDATE

```sql
SELECT * FROM sales WHERE id = 1 FOR UPDATE
```

### CTE materialization hint

```sql
WITH c AS MATERIALIZED (SELECT id FROM sales) SELECT COUNT(*) FROM c
```

### EXPLAIN QUERY PLAN

```sql
EXPLAIN QUERY PLAN SELECT * FROM sales WHERE id = 1
```

---

## Persistence & Streaming

### JS API (batched read)

```sql
// LuminaDB.eachBatch('SELECT * FROM big ORDER BY id', [], 1000, rows => render(rows))
```

### JS API (row cursor)

```sql
// for (const row of LuminaDB.cursor('SELECT * FROM big ORDER BY id')) { /* ... */ }
```

### JS API (incremental save stats)

```sql
// LuminaDB.saveStats()   // { tables, written, skipped, removed } — 差分保存が効いているかの確認
```

### JS API (follow other tabs)

```sql
// LuminaDB.autoReload(true)   // 他タブの保存を自動で読み直す
```

---

## Arrays & Fuzzy Matching

### ARRAY constructor

```sql
SELECT ARRAY_TO_STRING(ARRAY[1, 2, 3], '-') AS joined, ARRAY_LENGTH(ARRAY[1, 2, 3]) AS n
```

### Array membership

```sql
SELECT * FROM sales WHERE id = ANY(ARRAY[1, 2, 3])
```

### String ↔ array

```sql
SELECT ARRAY_TO_STRING(STRING_TO_ARRAY('a,b,c', ','), ' | ') AS s
```

### Array edit helpers

```sql
SELECT ARRAY_TO_STRING(ARRAY_REMOVE(ARRAY_APPEND(ARRAY[1, 2], 3), 1), ',') AS s
```

### Fuzzy search (LEVENSHTEIN)

```sql
SELECT name FROM sales WHERE LEVENSHTEIN(name, 'Alise') <= 2
```

### Rank by SIMILARITY

```sql
SELECT name, SIMILARITY(name, 'Alise') AS score FROM sales ORDER BY score DESC LIMIT 5
```

### Sounds-like (DIFFERENCE)

```sql
SELECT DIFFERENCE('Robert', 'Rupert') AS closeness
```

### REGEXP_MATCHES / SPLIT

```sql
SELECT ARRAY_TO_STRING(REGEXP_MATCHES('a1b2', '[0-9]', 'g'), ',') AS digits
```

### DIV / SAFE_DIVIDE

```sql
SELECT DIV(7, 2) AS whole, SAFE_DIVIDE(1, 0) AS no_error
```

### Array Distinct / Cat / Reverse

```sql
SELECT ARRAY_DISTINCT(ARRAY[1, 2, 2]) AS d, ARRAY_CAT(ARRAY[1], ARRAY[2]) AS c, ARRAY_REVERSE(ARRAY[1, 2, 3]) AS r
```

---

## Statistics & Time Series

### Linear regression

```sql
SELECT REGR_SLOPE(price, stock) AS slope, REGR_INTERCEPT(price, stock) AS intercept, REGR_R2(price, stock) AS r2 FROM products
```

### Regression detail

```sql
SELECT REGR_COUNT(price, stock) AS n, REGR_AVGX(price, stock) AS avg_x, REGR_AVGY(price, stock) AS avg_y FROM products
```

### MODE (most common value)

```sql
SELECT MODE() WITHIN GROUP (ORDER BY age) AS most_common FROM sales
```

### Hourly buckets (gap-free)

```sql
SELECT value AS hour FROM GENERATE_SERIES(TIMESTAMP '2026-01-01 00:00:00', TIMESTAMP '2026-01-01 23:00:00', INTERVAL 1 HOUR)
```

### Daily series + LEFT JOIN

```sql
SELECT d.value AS day, COUNT(o.order_id) AS n
FROM GENERATE_SERIES(DATE '2026-01-01', DATE '2026-01-07', INTERVAL 1 DAY) d
LEFT JOIN orders o ON 1 = 0
GROUP BY d.value ORDER BY day
```

### WITH ORDINALITY

```sql
SELECT v, n FROM GENERATE_SERIES(10, 30, 10) WITH ORDINALITY AS t(v, n)
```

### AT TIME ZONE

```sql
SELECT NOW() AT TIME ZONE '+09:00' AS tokyo, NOW() AT TIME ZONE 'UTC' AS utc
```

---

## Window Extras

### Running total excluding self

```sql
SELECT id, SUM(age) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW EXCLUDE CURRENT ROW) AS others FROM sales
```

### EXCLUDE GROUP / TIES

```sql
SELECT id, COUNT(*) OVER (ORDER BY age RANGE BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE TIES) AS c FROM sales
```

### Window FILTER

```sql
SELECT id, SUM(age) FILTER (WHERE age > 25) OVER () AS adults_total FROM sales
```

### Window FILTER by partition

```sql
SELECT id, COUNT(*) FILTER (WHERE age > 25) OVER (PARTITION BY age) AS n FROM sales
```

---

## CSV, Cache & Coordination

### JS API (import CSV text)

```sql
// LuminaDB.importCSV(await file.text(), 'sales', { create: true })
// opts: { create, header, delimiter, replace }
```

### JS API (export a table as CSV)

```sql
// LuminaDB.exportCSV('sales')
```

### JS API (compile cache stats)

```sql
// LuminaDB.cacheStats()   // { hits, misses, size, hitRate } — 同じ形のクエリの再コンパイルを省けているか
```

### JS API (leader tab election)

```sql
// const h = LuminaDB.onLeader(() => startBackgroundSync());
// h.release();   // 別タブが自動的に昇格する
```

### Maintenance no-ops

```sql
REINDEX
```

---

## Type Conversion with Precision

### CAST AS DECIMAL(p, s)

```sql
SELECT CAST(1.005 AS DECIMAL(10,2)) AS rounded
```

### CAST AS VARCHAR(n) (truncates)

```sql
SELECT CAST(12345 AS VARCHAR(3)) AS truncated
```

### CAST AS BIGINT / DOUBLE PRECISION

```sql
SELECT CAST(3.7 AS BIGINT) AS i, CAST('1.25' AS DOUBLE PRECISION) AS d
```

### CONVERT (SQL Server order)

```sql
SELECT CONVERT(DECIMAL(5,1), 3.14159) AS s
```

### CAST AS TIME

```sql
SELECT CAST('2020-05-06 13:14:15' AS TIME) AS t
```

---

## Updatable Views

### CREATE VIEW ... WITH CHECK OPTION

```sql
CREATE VIEW v_upd AS SELECT id, name, age FROM sales WHERE age >= 30 WITH CHECK OPTION
```

### UPDATE through a view

```sql
UPDATE v_upd SET name = 'Bobby' WHERE id = 2
```

### INSERT through a view

```sql
INSERT INTO v_upd (id, name, age) VALUES (99, 'New', 40)
```

### DELETE through a view

```sql
DELETE FROM v_upd WHERE id = 99
```

### INSTEAD OF trigger (writable aggregate view)

```sql
CREATE TRIGGER tg_io INSTEAD OF INSERT ON v_upd FOR EACH ROW INSERT INTO sales (id, name, age) VALUES (NEW.id, NEW.name, NEW.age)
```

### Check updatability

```sql
SELECT table_name, is_updatable, check_option FROM information_schema.views
```

---

## Constraints & Keys

### Column-level REFERENCES

```sql
CREATE TABLE fk_child (id INTEGER, pid INTEGER REFERENCES sales(id) ON DELETE CASCADE)
```

### REFERENCES without a column (uses PK)

```sql
CREATE TABLE fk_child2 (id INTEGER, pid INTEGER REFERENCES sales)
```

### ADD CONSTRAINT name FOREIGN KEY

```sql
ALTER TABLE orders ADD CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES users(id)
```

### ADD CONSTRAINT name UNIQUE

```sql
ALTER TABLE sales ADD CONSTRAINT uq_name UNIQUE (name)
```

### DROP CONSTRAINT by name

```sql
ALTER TABLE orders DROP CONSTRAINT fk_user
```

### DROP FOREIGN KEY by name (MySQL)

```sql
ALTER TABLE orders DROP FOREIGN KEY fk_user
```

### Referential actions

```sql
SELECT constraint_name, delete_rule, update_rule FROM information_schema.referential_constraints
```

### CHECK constraint expressions

```sql
SELECT constraint_name, check_clause FROM information_schema.check_constraints
```

---

## JSON Operators

### -> (keeps JSON)

```sql
SELECT '{"a":{"b":2}}' -> 'a' AS v
```

### ->> (as text)

```sql
SELECT '{"a":1}' ->> 'a' AS v
```

### -> chained

```sql
SELECT '{"a":{"b":7}}' -> 'a' ->> 'b' AS v
```

### #> / #>> (path array)

```sql
SELECT '{"a":{"b":2}}' #>> '{a,b}' AS v
```

### @> / <@ (containment)

```sql
SELECT ('{"a":1,"b":2}' @> '{"a":1}') AS contains
```

### JSON_INSERT (missing paths only)

```sql
SELECT JSON_INSERT('{"a":1}', '$.b', 2) AS v
```

### JSON_REPLACE (existing paths only)

```sql
SELECT JSON_REPLACE('{"a":1}', '$.a', 5) AS v
```

### JSON_ARRAY_INSERT

```sql
SELECT JSON_ARRAY_INSERT('[1,2]', '$[0]', 9) AS v
```

### JSON_CONTAINS_PATH

```sql
SELECT JSON_CONTAINS_PATH('{"a":1}', 'one', '$.a', '$.z') AS v
```

---

## Predicates, Aliases & Indexes

### IS [NOT] TRUE / FALSE

```sql
SELECT COUNT(*) AS c FROM sales WHERE (age > 30) IS NOT TRUE
```

### UPDATE with a table alias

```sql
UPDATE sales t SET t.age = t.age + 1 WHERE t.id = 1
```

### DELETE with a table alias

```sql
DELETE FROM sales t WHERE t.id = 99999
```

### Row constructor IN (SELECT ...)

```sql
SELECT COUNT(*) AS c FROM orders WHERE (user_id, product_id) IN (SELECT user_id, product_id FROM orders)
```

### CREATE INDEX with ordering

```sql
CREATE INDEX ix_v18 ON products (price DESC, name ASC NULLS LAST)
```

### CREATE INDEX on an expression

```sql
CREATE INDEX ix_v18e ON sales (LOWER(name))
```

### SHOW INDEX / SHOW KEYS

```sql
SHOW INDEX FROM sales
```

### Index metadata

```sql
SELECT index_name, seq_in_index, column_name, expression, collation FROM information_schema.statistics
```

### UNNEST an array

```sql
SELECT SUM(v) AS s FROM UNNEST(ARRAY[1, 2, 3]) AS t(v)
```

### UNNEST WITH ORDINALITY

```sql
SELECT v, n FROM UNNEST(ARRAY['a','b']) WITH ORDINALITY AS t(v, n)
```

---

## Composite Keys & Sequences

### Composite FOREIGN KEY

```sql
CREATE TABLE pair_parent (a INTEGER, b INTEGER, PRIMARY KEY (a, b));
CREATE TABLE pair_child (id INTEGER, pa INTEGER, pb INTEGER, FOREIGN KEY (pa, pb) REFERENCES pair_parent(a, b) ON DELETE CASCADE)
```

### ALTER ADD composite FOREIGN KEY

```sql
ALTER TABLE pair_child ADD CONSTRAINT fk_pair FOREIGN KEY (pa, pb) REFERENCES pair_parent(a, b)
```

### DROP composite FOREIGN KEY

```sql
ALTER TABLE pair_child DROP FOREIGN KEY (pa, pb)
```

### CREATE SEQUENCE with range

```sql
CREATE SEQUENCE ticket_seq START WITH 100 INCREMENT BY 10 MINVALUE 1 MAXVALUE 999 CYCLE
```

### ALTER SEQUENCE RESTART

```sql
ALTER SEQUENCE ticket_seq RESTART WITH 500
```

### Sequence metadata

```sql
SELECT sequence_name, minimum_value, maximum_value, cycle_option FROM information_schema.sequences
```

### DEFAULT NEXTVAL

```sql
CREATE TABLE ticket_tbl (id INTEGER DEFAULT NEXTVAL('ticket_seq'), v TEXT)
```

### DEFAULT with an expression

```sql
CREATE TABLE default_demo (a INTEGER, u TEXT DEFAULT UUID(), n INTEGER DEFAULT (1 + 2))
```

---

## MERGE & Upsert

### MERGE with a condition

```sql
MERGE INTO sales t USING (SELECT 1 AS id, 'x' AS nm) s ON t.id = s.id
  WHEN MATCHED AND t.name <> s.nm THEN UPDATE SET name = s.nm
  WHEN NOT MATCHED THEN INSERT (id, name) VALUES (s.id, s.nm)
```

### MERGE ... WHEN NOT MATCHED BY SOURCE

```sql
MERGE INTO sales t USING (SELECT 1 AS id) s ON t.id = s.id WHEN NOT MATCHED BY SOURCE THEN DELETE
```

### ON DUPLICATE KEY UPDATE with VALUES()

```sql
INSERT INTO sales (id, name) VALUES (1, 'x') ON DUPLICATE KEY UPDATE name = VALUES(name)
```

### ON CONFLICT ... DO UPDATE ... WHERE

```sql
INSERT INTO sales (id, age) VALUES (1, 40) ON CONFLICT (id) DO UPDATE SET age = EXCLUDED.age WHERE sales.age < EXCLUDED.age
```

---

## Views, Indexes & Catalog

### CREATE VIEW with a column list

```sql
CREATE VIEW user_view (uid, uname) AS SELECT id, name FROM sales
```

### ALTER INDEX RENAME

```sql
CREATE INDEX IF NOT EXISTS ix_old ON sales (id);
ALTER INDEX ix_old RENAME TO ix_new
```

### SHOW TABLE STATUS

```sql
SHOW TABLE STATUS
```

### SHOW TABLE STATUS LIKE

```sql
SHOW TABLE STATUS LIKE 'user%'
```

### CREATE TABLE AS ... WITH NO DATA

```sql
CREATE TABLE shape_only AS SELECT * FROM sales WITH NO DATA
```

### CREATE GLOBAL TEMPORARY TABLE

```sql
CREATE GLOBAL TEMPORARY TABLE scratch_tbl (a INTEGER)
```

### Alter View

```sql
CREATE VIEW v_tmp AS SELECT id FROM sales; ALTER VIEW v_tmp AS SELECT id, name FROM sales
```

### Temporary View

```sql
-- 保存・書き出しの対象外（セッション限り）
CREATE TEMPORARY VIEW v_session AS SELECT id FROM sales
```

---

## Date Arithmetic

### 日付 + 日数

```sql
SELECT DATE '2026-01-01' + 30 AS due
```

### 日付 - 日数

```sql
SELECT CURRENT_DATE - 7 AS week_ago
```

### 日付 - 日付（日数差）

```sql
SELECT DATE '2026-03-01' - DATE '2026-01-01' AS days
```

### 日付列の演算

```sql
-- 日付型の列にもそのまま効く
-- SELECT nm, hire + 90 AS probation_end FROM emp
```

### INTERVAL 版（従来どおり）

```sql
SELECT DATE '2026-01-31' + INTERVAL 1 MONTH AS d
```

### Period Add / Diff

```sql
-- 期間は YYYYMM（または YYMM）
SELECT PERIOD_ADD(202401, 3) AS moved, PERIOD_DIFF(202406, 202401) AS months
```

### Convert Timezone

```sql
-- 'UTC' / 'JST' / '+09:00' 形式（IANA 名は非対応）
SELECT CONVERT_TZ('2026-01-01 12:00:00', 'UTC', '+09:00') AS jst
```

---

## Hierarchical Queries (Oracle)

### START WITH ... CONNECT BY

```sql
-- 組織図をたどる
-- SELECT nm, LEVEL FROM emp START WITH mgr IS NULL CONNECT BY PRIOR id = mgr
```

### SYS_CONNECT_BY_PATH

```sql
-- SELECT SYS_CONNECT_BY_PATH(nm, '/') AS path FROM emp
--   START WITH mgr IS NULL CONNECT BY PRIOR id = mgr
```

### CONNECT_BY_ROOT / ISLEAF

```sql
-- SELECT nm, CONNECT_BY_ROOT nm AS top, CONNECT_BY_ISLEAF AS leaf FROM emp
--   START WITH mgr IS NULL CONNECT BY PRIOR id = mgr
```

### ORDER SIBLINGS BY

```sql
-- 同じ親の子どもの並び順を決める
-- ... CONNECT BY PRIOR id = mgr ORDER SIBLINGS BY nm
```

### CONNECT BY NOCYCLE

```sql
-- データが循環していても止まる
-- ... CONNECT BY NOCYCLE PRIOR id = mgr
```

### ROWNUM で上位 n 件

```sql
SELECT name FROM sales WHERE ROWNUM <= 3
```

### ROWNUM を列として

```sql
SELECT ROWNUM AS rn, name FROM sales
```

---

## Analytic Functions

### RATIO_TO_REPORT

```sql
-- ウィンドウ関数は選択項目そのものである必要があるので、加工は副問い合わせの外で行う
SELECT name, ROUND(r * 100, 1) AS pct FROM (SELECT name, RATIO_TO_REPORT(age) OVER () AS r FROM sales) q
```

### PERCENTILE_CONT OVER

```sql
SELECT DISTINCT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY age) OVER () AS median FROM sales
```

### NTH_VALUE ... FROM LAST

```sql
SELECT NTH_VALUE(name, 2) FROM LAST OVER (ORDER BY id) AS v FROM sales
```

### KEEP (DENSE_RANK FIRST)

```sql
SELECT MAX(name) KEEP (DENSE_RANK FIRST ORDER BY age) AS youngest FROM sales
```

### KEEP (DENSE_RANK LAST)

```sql
SELECT MAX(name) KEEP (DENSE_RANK LAST ORDER BY age) AS oldest FROM sales
```

---

## Match Operators (PostgreSQL)

### ~ 正規表現

```sql
SELECT * FROM sales WHERE name ~ '^A'
```

### ~* 大小無視の正規表現

```sql
SELECT * FROM sales WHERE name ~* '^a'
```

### !~ 否定

```sql
SELECT COUNT(*) AS c FROM sales WHERE name !~ 'a'
```

### ~~ / ~~* (LIKE / ILIKE)

```sql
SELECT * FROM sales WHERE name ~~* 'a%'
```

### CURRENT_CATALOG

```sql
SELECT CURRENT_CATALOG AS db, CURRENT_SCHEMA AS schema
```

---

## DDL & Upsert Extras

### TRUNCATE 複数表

```sql
-- 指定した表をすべて空にする
-- TRUNCATE TABLE t1, t2
```

### ADD COLUMN の生成列

```sql
-- ALTER TABLE t ADD COLUMN len INTEGER GENERATED ALWAYS AS (LENGTH(nm)) STORED
```

### CREATE INDEX ... INCLUDE

```sql
-- CREATE INDEX ix ON t (nm) INCLUDE (v)
```

### SET CONSTRAINTS

```sql
SET CONSTRAINTS ALL IMMEDIATE
```

### SHOW SCHEMAS

```sql
SHOW SCHEMAS
```

### SHOW TRANSACTION ISOLATION LEVEL

```sql
SHOW TRANSACTION ISOLATION LEVEL
```

### ON CONFLICT ... RETURNING

```sql
-- 実際に書き込んだ行だけが返る
-- INSERT INTO t (id, nm) VALUES (1, 'a') ON CONFLICT (id) DO NOTHING RETURNING id
```

---

## Windows over Groups

### Percent of total

```sql
SELECT age, COUNT(*) AS n,
       ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 1) AS pct
FROM sales GROUP BY age ORDER BY age
```

### Rank the groups

```sql
SELECT age, COUNT(*) AS n, RANK() OVER (ORDER BY COUNT(*) DESC) AS rk FROM sales GROUP BY age
```

### Running total over groups

```sql
SELECT age, SUM(COUNT(*)) OVER (ORDER BY age) AS running FROM sales GROUP BY age
```

### Partitioned rank over groups

```sql
SELECT age, COUNT(*) AS n, ROW_NUMBER() OVER (PARTITION BY age % 2 ORDER BY age) AS rn FROM sales GROUP BY age
```

---

## Collation, ORDER BY ALL & GROUPING_ID

### Column-level COLLATE NOCASE

```sql
CREATE TABLE ci_names (id INTEGER PRIMARY KEY, nm TEXT COLLATE NOCASE UNIQUE)
```

### Case-insensitive lookup

```sql
-- 'Apple' も 'APPLE' も一致する
-- SELECT * FROM ci_names WHERE nm = 'APPLE'
```

### COLLATE NUMERIC (自然順)

```sql
CREATE TABLE natural_order (v TEXT COLLATE NUMERIC)
```

### ORDER BY ALL

```sql
SELECT name, age FROM sales ORDER BY ALL
```

### ORDER BY ALL DESC

```sql
SELECT name, age FROM sales ORDER BY ALL DESC
```

### GROUPING_ID over CUBE

```sql
SELECT age, id, COUNT(*) AS n, GROUPING_ID(age, id) AS gid FROM sales GROUP BY CUBE(age, id)
```

---

## DDL, Identity & LATERAL

### ALTER COLUMN ... SET DATA TYPE

```sql
CREATE TABLE IF NOT EXISTS ref_type2 (age INTEGER);
ALTER TABLE ref_type2 ALTER COLUMN age SET DATA TYPE FLOAT
```

### ALTER COLUMN ... TYPE ... USING

```sql
CREATE TABLE IF NOT EXISTS ref_type (name TEXT);
ALTER TABLE ref_type ALTER COLUMN name TYPE INTEGER USING LENGTH(name) -- 変換できない値は失われる
```

### ALTER TABLE RENAME CONSTRAINT

```sql
-- ALTER TABLE sales RENAME CONSTRAINT uq_old TO uq_new
```

### OVERRIDING SYSTEM VALUE

```sql
-- 識別列に与えた値をそのまま使う
-- INSERT INTO t (id, nm) OVERRIDING SYSTEM VALUE VALUES (99, 'a')
```

### OVERRIDING USER VALUE

```sql
-- 与えた値を捨てて自動採番させる
-- INSERT INTO t (id, nm) OVERRIDING USER VALUE VALUES (99, 'b')
```

### JOIN LATERAL ... ON TRUE

```sql
SELECT u.name AS name, x.c AS c FROM users u
JOIN LATERAL (SELECT COUNT(*) AS c FROM orders o WHERE o.user_id = u.id) x ON TRUE
```

### LEFT JOIN LATERAL

```sql
SELECT u.name AS name, x.oid AS oid FROM users u
LEFT JOIN LATERAL (SELECT order_id AS oid FROM orders o WHERE o.user_id = u.id) x ON TRUE
```

---

## Subscripts & Warnings

### Array subscript (1-based)

```sql
SELECT ARRAY[10, 20, 30, 40][2] AS second
```

### Array slice

```sql
SELECT ARRAY_TO_STRING(ARRAY[10, 20, 30, 40][2:3], '-') AS slice
```

### String slice

```sql
SELECT ('hello')[2:4] AS sub
```

### JSON element by subscript

```sql
SELECT ('[5,6,7]')[2] AS v
```

### SHOW WARNINGS

```sql
DROP TABLE IF EXISTS not_here;
SHOW WARNINGS
```

### SHOW COUNT(*) WARNINGS

```sql
DROP TABLE IF EXISTS not_here;
SHOW COUNT(*) WARNINGS
```

---

## Ordered Aggregates & Windows

### STRING_AGG with ORDER BY

```sql
SELECT STRING_AGG(name, ',' ORDER BY age DESC) AS names FROM sales
```

### ARRAY_AGG with ORDER BY

```sql
SELECT ARRAY_AGG(name ORDER BY id) AS arr FROM sales
```

### LISTAGG with ORDER BY

```sql
SELECT LISTAGG(name, ' / ' ORDER BY name) AS s FROM sales
```

### Window function in ORDER BY

```sql
SELECT name FROM sales ORDER BY ROW_NUMBER() OVER (ORDER BY age DESC)
```

### Integer division (infix)

```sql
SELECT age DIV 10 AS decade FROM sales
```

---

## Derived Sources & SRFs

### UPDATE ... FROM (VALUES ...)

```sql
UPDATE sales SET age = v.a FROM (VALUES (1, 41), (2, 42)) AS v(i, a) WHERE sales.id = v.i
```

### DELETE ... USING (VALUES ...)

```sql
DELETE FROM sales USING (VALUES (99999)) AS d(i) WHERE sales.id = d.i
```

### UNNEST in the SELECT list

```sql
SELECT UNNEST(ARRAY[1, 2, 3]) AS v
```

### GENERATE_SERIES in the SELECT list

```sql
SELECT GENERATE_SERIES(1, 12) AS month
```

### STRING_SPLIT in the SELECT list

```sql
SELECT STRING_SPLIT('a,b,c', ',') AS part
```

---

## Domains, Types & Roles

### CREATE DOMAIN with a CHECK

```sql
CREATE DOMAIN positive_int AS INTEGER CHECK (VALUE > 0)
```

### CREATE TYPE ... AS ENUM

```sql
CREATE TYPE mood_enum AS ENUM ('sad', 'ok', 'happy')
```

### Use a domain as a column type

```sql
CREATE TABLE survey_tbl (id INTEGER, score positive_int, m mood_enum)
```

### SHOW DOMAINS

```sql
SHOW DOMAINS
```

### CREATE ROLE / USER

```sql
CREATE ROLE reporting_role
```

### SHOW GRANTS

```sql
SHOW GRANTS
```

### TRUNCATE ... CONTINUE IDENTITY

```sql
TRUNCATE TABLE survey_tbl CONTINUE IDENTITY
```

---

## Recursive SEARCH & CYCLE

### SEARCH DEPTH FIRST

```sql
WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE n < 5)
  SEARCH DEPTH FIRST BY n SET ord
SELECT n, ord FROM t ORDER BY ord
```

### SEARCH BREADTH FIRST

```sql
WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE n < 5)
  SEARCH BREADTH FIRST BY n SET ord
SELECT n, ord FROM t ORDER BY ord
```

### CYCLE (stops on a loop)

```sql
-- 循環するグラフでも上限エラーにならず、印を付けて止まる
-- WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT g.b FROM g JOIN t ON g.a = t.n)
--   CYCLE n SET is_cycle USING path
-- SELECT n, is_cycle, path FROM t
```

### Index-backed IN

```sql
EXPLAIN SELECT * FROM sales WHERE id IN (1, 2, 3)
```

---

## Quoted Identifiers & Grouping Sets

### 予約語を列名に使う

```sql
-- バッククォートで囲むと予約語も識別子として使える
-- CREATE TABLE t (`order` INTEGER, `select` TEXT)
```

### バッククォートで参照する

```sql
SELECT `name`, `age` FROM sales LIMIT 3
```

### ダブルクォートは文字列

```sql
-- MySQL 既定と同じ。識別子にはバッククォートを使う
SELECT "plain text" AS s
```

### GROUPING SETS に ROLLUP

```sql
SELECT age, COUNT(*) AS c FROM sales GROUP BY GROUPING SETS (ROLLUP(age))
```

### GROUPING SETS に CUBE

```sql
SELECT age, COUNT(*) AS c FROM sales GROUP BY GROUPING SETS (CUBE(age))
```

### 集合の組み合わせ

```sql
SELECT age, COUNT(*) AS c FROM sales GROUP BY GROUPING SETS ((age), ())
```

### SQL ダンプは全オブジェクトを含む

```sql
-- 表・データ・索引・ビュー・シーケンスに加えて
-- トリガー・関数・プロシージャ・コメントも書き出される（Data → 書き出し）
```

---

## NULL in Arithmetic & Date Types

### 算術も NULL を伝播する

```sql
-- どれか一つでも NULL なら結果は NULL（0 として扱わない）
SELECT NULL + 10, 10 - NULL, NULL * 0
```

### 集計は NULL を数えない

```sql
-- 式が NULL になった行は AVG の分母にも MIN の候補にも入らない
SELECT AVG(price * stock), MIN(price * stock), COUNT(price * stock) FROM sales
```

### 0 除算は NULL

```sql
SELECT 10 / 0, 10 % 0
```

### DATE は日付だけ

```sql
SELECT CAST('2026-01-02 13:45:00' AS DATE)     -- 2026-01-02
```

### DATETIME / TIMESTAMP は時刻も残す

```sql
SELECT CAST('2026-01-02 13:45:00' AS DATETIME) -- 2026-01-02 13:45:00
```

### 日次の集計

```sql
-- 時刻を切り捨てて 1 日にまとめる
-- SELECT CAST(at AS DATE) AS d, COUNT(*) FROM events GROUP BY CAST(at AS DATE)
```

### 日付の比較は時刻で行う

```sql
SELECT DATE '2026-01-02' = TIMESTAMP '2026-01-02 00:00:00'   -- true
```

### ウィンドウの既定フレーム

```sql
-- ORDER BY だけなら RANGE ... CURRENT ROW（同じ並び順の行はまとめて同じ値）
SELECT age, SUM(age) OVER (ORDER BY age) FROM sales
```

### パーティション全体を見る

```sql
SELECT LAST_VALUE(name) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) FROM sales
```

### ON DELETE SET DEFAULT

```sql
-- 親が消えたら子を既定値へ戻す
-- CREATE TABLE c (pid INT DEFAULT 9, FOREIGN KEY (pid) REFERENCES p(id) ON DELETE SET DEFAULT)
```

---

## NULL & Three-Valued Logic

### NULL 比較は UNKNOWN

```sql
-- どちらかが NULL なら結果は真でも偽でもない（WHERE は通さない）
SELECT NULL = NULL, 1 = NULL, 1 <> NULL
```

### 範囲条件は NULL 行を拾わない

```sql
SELECT * FROM sales WHERE age < 100     -- age が NULL の行は含まれない
```

### NULL を調べるのは IS NULL

```sql
SELECT * FROM sales WHERE age IS NULL
```

### IS [NOT] UNKNOWN

```sql
SELECT (1 = 1) IS NOT UNKNOWN, (NULL) IS UNKNOWN
```

### NOT も 3 値論理

```sql
-- NOT UNKNOWN は UNKNOWN。NULL の行は通らない
SELECT * FROM sales WHERE NOT (age = 25)
```

### NULL を含む NOT IN は真にならない

```sql
SELECT * FROM sales WHERE age NOT IN (25, NULL)   -- 常に 0 件
```

### NOT LIKE も NULL を除く

```sql
SELECT * FROM sales WHERE name NOT LIKE 'A%'
```

### CHECK は UNKNOWN を通す

```sql
-- b が NULL の行は CHECK 違反にならない（SQL 標準）
-- CREATE TABLE t (a INT, b INT CHECK (b > 0));  INSERT INTO t (a) VALUES (1)
```

### IS DISTINCT FROM で NULL 込みの比較

```sql
SELECT * FROM sales WHERE age IS DISTINCT FROM 25
```

---

## Aliases, Stars & Set Operations

### Alias without AS

```sql
SELECT id x, COUNT(*) c FROM sales GROUP BY id
```

### Quoted alias

```sql
SELECT id AS "row id", name AS "名前" FROM sales
```

### Qualified star

```sql
SELECT u.* FROM sales u
```

### Duplicate output names

```sql
-- 同名の列は 2 つ目以降に _1, _2 … が付く（消えない）
SELECT id, id, id FROM sales
```

### Parenthesised set operation

```sql
(SELECT id FROM sales WHERE id < 3)
UNION
(SELECT id FROM sales WHERE id > 8)
```

### Parenthesised branches with ORDER BY

```sql
(SELECT id FROM sales WHERE id < 3)
UNION ALL
(SELECT id FROM sales WHERE id = 1)
ORDER BY id DESC
```

---

## SHA-2 & Regexp Options

### SHA-256 / SHA-224

```sql
SELECT SHA256('abc'), SHA224('abc'), SHA2('abc', 256)
```

### HEX is UTF-8

```sql
SELECT HEX('あ'), UNHEX(HEX('あ'))
```

### REGEXP_SUBSTR occurrence

```sql
SELECT REGEXP_SUBSTR('a1b2c3', '[0-9]', 1, 2)
```

### REGEXP_REPLACE nth match

```sql
SELECT REGEXP_REPLACE('aaa', 'a', 'b', 1, 2)
```

### REGEXP_INSTR position

```sql
SELECT REGEXP_INSTR('a1b2', '[0-9]', 1, 2)
```

### Case-insensitive match_type

```sql
SELECT REGEXP_LIKE('ABC', 'abc', 'i')
```

### LTRIM / RTRIM character set

```sql
SELECT LTRIM('xxhixx', 'x'), RTRIM('xxhixx', 'x')
```

### SUBSTRING from the end

```sql
SELECT SUBSTRING('abcdef', -3), SUBSTR('abcdef', -3, 2)
```

### TO_TIMESTAMP (epoch seconds)

```sql
SELECT TO_TIMESTAMP(1700000000)
```

---

## Schema Changes

### Several actions at once

```sql
ALTER TABLE sales ADD COLUMN memo TEXT, ADD COLUMN memo2 TEXT
```

### Composite UNIQUE index

```sql
-- 「組が一意」であって「各列が一意」ではない
CREATE UNIQUE INDEX ux_pair ON sales (id, name)
```

### INSERT OR <action>

```sql
-- REPLACE / IGNORE / ABORT / FAIL / ROLLBACK
INSERT OR REPLACE INTO sales (id, name) VALUES (1, 'X')
```

### Rename keeps constraints

```sql
-- 生成列・CHECK・索引名・列順すべて追随する
CREATE TABLE IF NOT EXISTS ref_ren2 (id INTEGER, name TEXT);
ALTER TABLE ref_ren2 RENAME COLUMN name TO nm
```

---

## External API

### JS API

```sql
// JSコンソールから: LuminaDB.query('SELECT * FROM users WHERE id = ?', [1])
```

### JS API (Named Params)

```sql
// LuminaDB.query('SELECT * FROM users WHERE age > :min AND age < @max', { min: 24, max: 31 })
```

### JS API (Insert Object)

```sql
// LuminaDB.insert('users', { id: 11, name: 'Ken', age: 20 })  // 配列で複数行も可
```

### JS API (Multi Statement)

```sql
// LuminaDB.exec('CREATE TABLE t (id INTEGER); INSERT INTO t (id) VALUES (1);')
```

### JS API (Select Helper)

```sql
// LuminaDB.select('users', { columns: ['id', 'name'], where: { age: 25 }, orderBy: 'id DESC', limit: 5 })
```

### JS API (Update / Remove)

```sql
// LuminaDB.update('users', { age: 26 }, { id: 1 })  /  LuminaDB.remove('users', { id: 1 })
```

### JS API (Count)

```sql
// LuminaDB.count('users', { age: 25 }).count
```

### JS API (Upsert)

```sql
// LuminaDB.upsert('users', { id: 1, name: 'Alice2', age: 26 })
```

### JS API (Transaction)

```sql
// LuminaDB.transaction(api => { api.insert('t', {...}); api.update('t', {...}, {...}); })  // throwでROLLBACK
```

### JS API (Status)

```sql
// LuminaDB.status().status.total_rows
```

### Fetch API (GET)

```sql
// fetch('lumina://query?sql=' + encodeURIComponent('SELECT * FROM users'))
```

### Fetch API (POST)

```sql
// fetch('lumina://query', { method: 'POST', body: JSON.stringify({ sql: 'SELECT * FROM users WHERE id = ?', params: [1] }) })
```

### Table List

```sql
// fetch('lumina://tables').then(r => r.json())
```
