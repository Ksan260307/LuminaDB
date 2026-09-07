    // ============================================================================
    // [Test Suite v74] - 集約の NULL・0 除算・精度の警告（v2.0 で動かした意味論）
    //
    //   v1.53 まで、空集合と全 NULL の SUM / AVG は 0 を返していた。PIVOT の空セルを
    //   0 で埋めるためだったが、代償として `SUM(x) + 1` が「該当なし」なのに 1 という
    //   数字になり、帳票に出ていた。集約は標準どおり NULL へ戻し、0 が要る PIVOT だけ
    //   COALESCE で埋める形にした。
    //
    //   同じ版で、
    //     ・統計関数（STDDEV / VARIANCE / CORR / REGR_*）の小数 4 桁への丸めをやめた
    //     ・0 除算のふるまいを SET division_by_zero = null|error で選べるようにした
    //     ・倍精度で表せない整数リテラルを警告するようにした
    //
    //   ここは「戻したことが戻り続けている」ための固定。0 に戻ると帳票が黙って狂う。
    //
    //     A. 空集合・全 NULL の集約
    //     B. 集約が式の途中にいる場合
    //     C. PIVOT の空セルだけは 0
    //     D. 統計関数は丸めない
    //     E. SET division_by_zero
    //     F. 倍精度で表せない整数リテラルの警告
    //
    //   test-suite.js の tests 配列へ getV74Tests() のスプレッドで合流する
    // ============================================================================
    function getV74Tests() {
      const { T, q, t, eq, expect, oneOf: one, rowsOf: rows, insertRows, drop, cleanup } = makeTestKit('V74');

      t('V74 fixture', () => {
        drop('v74_t', 'v74_e', 'v74_p');
        q('CREATE TABLE v74_t (id INT, g TEXT, v INT)');
        insertRows('v74_t', [[1, 'a', 10], [2, 'a', 20], [3, 'b', null], [4, 'b', null]]);
        q('CREATE TABLE v74_e (id INT, v INT)');
        q("CREATE TABLE v74_p (cat TEXT, q TEXT, amt INT)");
        insertRows('v74_p', [['a', 'Q1', 10], ['a', 'Q2', 20], ['b', 'Q1', 5]]);
        return q('SELECT COUNT(*) AS c FROM v74_t').data[0].c === 4;
      });

      // ============================================================
      // A. 空集合・全 NULL の集約は NULL（COUNT だけ 0）
      // ============================================================
      t('A 0 行の SUM は NULL', () => expect(one('SELECT SUM(v) FROM v74_e'), null));
      t('A 0 行の AVG は NULL', () => expect(one('SELECT AVG(v) FROM v74_e'), null));
      t('A 0 行の COUNT は 0', () => expect(one('SELECT COUNT(*) FROM v74_e'), 0));
      t('A 0 行の COUNT(列) は 0', () => expect(one('SELECT COUNT(v) FROM v74_e'), 0));
      t('A 0 行の MIN / MAX は NULL', () =>
        expect(one('SELECT MIN(v) FROM v74_e'), null) && expect(one('SELECT MAX(v) FROM v74_e'), null));
      t('A WHERE で 0 行に絞った SUM は NULL', () =>
        expect(one('SELECT SUM(v) FROM v74_t WHERE 1 = 0'), null));
      t('A 全 NULL の群の SUM は NULL', () =>
        eq(rows("SELECT g, SUM(v) AS s FROM v74_t GROUP BY g ORDER BY g"),
           [{ g: 'a', s: 30 }, { g: 'b', s: null }]));
      t('A 全 NULL の群の AVG は NULL', () =>
        eq(rows("SELECT g, AVG(v) AS a FROM v74_t GROUP BY g ORDER BY g"),
           [{ g: 'a', a: 15 }, { g: 'b', a: null }]));
      t('A 全 NULL の群の COUNT(列) は 0', () =>
        eq(rows("SELECT g, COUNT(v) AS c FROM v74_t GROUP BY g ORDER BY g"),
           [{ g: 'a', c: 2 }, { g: 'b', c: 0 }]));
      t('A SUM(DISTINCT) も空なら NULL', () =>
        expect(one("SELECT SUM(DISTINCT v) FROM v74_t WHERE g = 'b'"), null));
      t('A FILTER が 1 行も通さなければ NULL', () =>
        expect(one("SELECT SUM(v) FILTER (WHERE g = 'zz') FROM v74_t"), null));

      // ============================================================
      // B. 集約が式の途中にいる場合。ここが 0 だと「該当なし」が数字になる
      // ============================================================
      t('B SUM(x) + 1 は NULL のまま伝播する', () =>
        expect(one('SELECT SUM(v) + 1 FROM v74_e'), null));
      t('B AVG(x) * 100 は NULL のまま伝播する', () =>
        expect(one('SELECT AVG(v) * 100 FROM v74_e'), null));
      t('B COALESCE で 0 を明示すれば 0 になる', () =>
        expect(one('SELECT COALESCE(SUM(v), 0) + 1 FROM v74_e'), 1));
      t('B ROUND(AVG(x), 2) も NULL', () =>
        expect(one('SELECT ROUND(AVG(v), 2) FROM v74_e'), null));
      t('B 相関スカラーが NULL なら比較は不明（行は落ちる）', () =>
        expect(one('SELECT COUNT(*) FROM v74_t o WHERE o.v > (SELECT AVG(v) FROM v74_e)'), 0));

      // ============================================================
      // C. PIVOT の空セルだけは 0 で埋める（集計表として読めるように）
      // ============================================================
      t('C PIVOT(SUM) の空セルは 0', () =>
        eq(rows("SELECT * FROM v74_p PIVOT (SUM(amt) FOR q IN ('Q1', 'Q2')) p ORDER BY cat"),
           [{ cat: 'a', q1: 10, q2: 20 }, { cat: 'b', q1: 5, q2: 0 }]));
      t('C PIVOT(COUNT) の空セルは 0', () =>
        eq(rows("SELECT * FROM v74_p PIVOT (COUNT(amt) FOR q IN ('Q1', 'Q2')) p ORDER BY cat"),
           [{ cat: 'a', q1: 1, q2: 1 }, { cat: 'b', q1: 1, q2: 0 }]));
      // 平均や最小を 0 と書くと「平均 0 円」という別の意味になるので、埋めない
      t('C PIVOT(AVG) の空セルは NULL', () =>
        eq(rows("SELECT * FROM v74_p PIVOT (AVG(amt) FOR q IN ('Q1', 'Q2')) p ORDER BY cat"),
           [{ cat: 'a', q1: 10, q2: 20 }, { cat: 'b', q1: 5, q2: null }]));
      t('C PIVOT(MAX) の空セルは NULL', () =>
        eq(rows("SELECT * FROM v74_p PIVOT (MAX(amt) FOR q IN ('Q1', 'Q2')) p ORDER BY cat"),
           [{ cat: 'a', q1: 10, q2: 20 }, { cat: 'b', q1: 5, q2: null }]));

      // ============================================================
      // D. 統計関数は丸めない（4 桁で切ると小さい散らばりが 0 になる）
      // ============================================================
      t('D STDDEV は 4 桁より下も残す', () => {
        drop('v74_s');
        q('CREATE TABLE v74_s (x DECIMAL(12,8))');
        q('INSERT INTO v74_s VALUES (0.00001), (0.00002), (0.00003)');
        const got = one('SELECT STDDEV_POP(x) AS r FROM v74_s');
        q('DROP TABLE v74_s');
        return got !== 0 && got !== null && Math.abs(got - 8.16496580927726e-6) < 1e-14;
      });
      t('D ROUND を書けば従来どおり 4 桁', () => {
        drop('v74_s2');
        q('CREATE TABLE v74_s2 (x INT)');
        insertRows('v74_s2', [[2], [4], [4], [4], [5], [5], [7], [9]]);
        const raw = one('SELECT VAR_POP(x) AS r FROM v74_s2');
        const rounded = one('SELECT ROUND(VAR_POP(x), 4) AS r FROM v74_s2');
        q('DROP TABLE v74_s2');
        return raw === 4 && rounded === 4;
      });
      t('D CORR も丸めない', () => {
        drop('v74_c');
        q('CREATE TABLE v74_c (x INT, y INT)');
        insertRows('v74_c', [[1, 2], [2, 5], [3, 7], [4, 11], [5, 13]]);
        const got = one('SELECT CORR(x, y) AS r FROM v74_c');
        q('DROP TABLE v74_c');
        // 4 桁へ丸めていたら小数第 5 位以下が消える
        return got !== null && String(got).length > 6 && Math.abs(got - 0.996) < 0.01;
      });

      // ============================================================
      // E. SET division_by_zero
      // ============================================================
      t('E 既定は NULL', () => expect(one('SELECT 1 / 0 AS r'), null));
      t('E error にすると割り算が落ちる', () => {
        q('SET division_by_zero = error');
        const r = q('SELECT 1 / 0 AS r');
        q('SET division_by_zero = null');
        return !!r.error && r.error.indexOf('Division by zero') !== -1;
      });
      t('E error は剰余と DIV にも効く', () => {
        q('SET division_by_zero = error');
        const a = q('SELECT 1 % 0 AS r');
        const b = q('SELECT 1 DIV 0 AS r');
        q('SET division_by_zero = null');
        return !!a.error && !!b.error;
      });
      t('E error でも SAFE_DIVIDE は NULL のまま', () => {
        q('SET division_by_zero = error');
        const r = q('SELECT SAFE_DIVIDE(1, 0) AS r');
        q('SET division_by_zero = null');
        return !r.error && r.data[0].r === null;
      });
      t('E 0 で割らなければ error でも通る', () => {
        q('SET division_by_zero = error');
        const r = q('SELECT 6 / 3 AS r');
        q('SET division_by_zero = null');
        return !r.error && r.data[0].r === 2;
      });
      t('E 綴りが違えば断る', () => {
        const r = q('SET division_by_zero = maybe');
        return !!r.error && r.error.indexOf('NULL or ERROR') !== -1;
      });
      t('E RESET で既定へ戻る', () => {
        q('SET division_by_zero = error');
        q('RESET division_by_zero');
        return q('SELECT 1 / 0 AS r').data[0].r === null;
      });
      t('E 設定を戻したら元どおり', () => expect(one('SELECT 1 / 0 AS r'), null));

      // ============================================================
      // F. 倍精度で表せない整数リテラル
      // ============================================================
      const warns = () => q('SHOW WARNINGS').data.map(w => w.Code);
      t('F 2^53 を超える整数リテラルは警告する', () => {
        q('SELECT 9007199254740993 AS n');
        return warns().indexOf('NUMERIC_PRECISION_LOSS') !== -1;
      });
      t('F 収まる整数は警告しない', () => {
        q('SELECT 123456789012345 AS n');
        return warns().indexOf('NUMERIC_PRECISION_LOSS') === -1;
      });
      t('F 文字列の中の数字は警告しない', () => {
        q("SELECT '9007199254740993' AS n");
        return warns().indexOf('NUMERIC_PRECISION_LOSS') === -1;
      });
      t('F 警告が出ても結果は返る', () => {
        const r = q('SELECT 9007199254740993 AS n');
        return !r.error && r.data[0].n === 9007199254740992;
      });

      // ============================================================
      // G. 書かれた綴りを覚えている（照合は小文字のまま）
      // ============================================================
      t('G SELECT * の見出しは書かれた綴り', () => {
        drop('V74Case');
        q('CREATE TABLE V74Case (OrderID INT, CustName TEXT)');
        q("INSERT INTO V74Case VALUES (1, 'a')");
        const keys = Object.keys(rows('SELECT * FROM v74case')[0]);
        return eq(keys, ['OrderID', 'CustName']);
      });
      t('G 小文字でも大文字でも同じ表を指す', () =>
        expect(one('SELECT COUNT(*) FROM V74CASE'), 1) && expect(one('SELECT COUNT(*) FROM v74case'), 1));
      t('G 小文字で書いた条件も当たる', () =>
        expect(one('SELECT orderid FROM v74case WHERE orderid = 1'), 1));
      t('G DESCRIBE も綴りで返す', () =>
        eq(rows('DESCRIBE v74case').map(r => r.Column), ['OrderID', 'CustName']));
      t('G SHOW CREATE TABLE が読み込み直せる形で返る', () => {
        const ddl = rows('SHOW CREATE TABLE v74case')[0].CreateTable;
        return ddl.indexOf('V74Case') !== -1 && ddl.indexOf('OrderID') !== -1;
      });
      t('G information_schema.columns も綴りで返す', () =>
        eq(rows("SELECT column_name AS c FROM information_schema.columns WHERE table_name = 'v74case'").map(r => r.c),
           ['OrderID', 'CustName']));
      t('G ADD COLUMN の綴りも残る', () => {
        q('ALTER TABLE v74case ADD COLUMN ShipDate DATE');
        return eq(rows('DESCRIBE v74case').map(r => r.Column), ['OrderID', 'CustName', 'ShipDate']);
      });
      t('G RENAME COLUMN の綴りも残る', () => {
        q('ALTER TABLE v74case RENAME COLUMN ShipDate TO DeliveredOn');
        return eq(rows('DESCRIBE v74case').map(r => r.Column), ['OrderID', 'CustName', 'DeliveredOn']);
      });
      t('G DROP COLUMN のあとも残りの綴りは無事', () => {
        q('ALTER TABLE v74case DROP COLUMN DeliveredOn');
        return eq(rows('DESCRIBE v74case').map(r => r.Column), ['OrderID', 'CustName']);
      });
      t('G すべて小文字の表は今までどおり', () => {
        drop('v74_plain');
        q('CREATE TABLE v74_plain (id INT, name TEXT)');
        q("INSERT INTO v74_plain VALUES (1, 'a')");
        return eq(Object.keys(rows('SELECT * FROM v74_plain')[0]), ['id', 'name']);
      });
      t('G 別名を書けば別名が勝つ', () =>
        eq(Object.keys(rows('SELECT OrderID AS oid FROM v74case')[0]), ['oid']));

      // ============================================================
      // H. 同じ形の式でも、リテラルが違えば別の答え
      // ============================================================
      // 式は「文字列リテラルを __STR_0__ へ退避した形」でコンパイルされ、
      // 生成コードにはリテラルが埋め込まれる。ここが壊れると、
      // **2 回目に同じ形の式を書いた人が 1 回目の答えを受け取る**。
      // v2.0 の作業中に実際に作り込み（式ライブラリの返す物へ 1 つ足したのが原因）、
      // 乱択の種を回して初めて見つかった。形だけ同じで中身が違う式を並べて固定する
      t('H 同じ形の日付関数を続けて呼んでも混ざらない', () => {
        const a = one("SELECT YEAR('1972-06-20') AS r");
        const b = one("SELECT YEAR('1988-11-16') AS r");
        const c = one("SELECT YEAR('1999-01-02') AS r");
        return eq([a, b, c], [1972, 1988, 1999]);
      });
      t('H 1 つの文の中に並べても混ざらない', () =>
        eq(rows("SELECT YEAR('1972-06-20') AS a, YEAR('1988-11-16') AS b, YEAR('1999-01-02') AS c"),
           [{ a: 1972, b: 1988, c: 1999 }]));
      t('H 文字列関数でも同じ', () => {
        const a = one("SELECT UPPER('alpha') AS r");
        const b = one("SELECT UPPER('bravo') AS r");
        return eq([a, b], ['ALPHA', 'BRAVO']);
      });
      t('H 数値でも同じ', () => {
        const a = one('SELECT ABS(-11) AS r');
        const b = one('SELECT ABS(-22) AS r');
        return eq([a, b], [11, 22]);
      });
      t('H 表の列を混ぜても同じ', () => {
        const a = one("SELECT COUNT(*) AS r FROM v74_t WHERE g = 'a'");
        const b = one("SELECT COUNT(*) AS r FROM v74_t WHERE g = 'b'");
        return eq([a, b], [2, 2]);
      });
      t('H 3 回目以降も混ざらない', () => {
        const got = [];
        for (const y of ['2001', '2002', '2003', '2004', '2005']) {
          got.push(one(`SELECT YEAR('${y}-05-05') AS r`));
        }
        return eq(got, [2001, 2002, 2003, 2004, 2005]);
      });

      cleanup('v74_t', 'v74_e', 'v74_p', 'v74case', 'v74_plain');
      return T;
    }
