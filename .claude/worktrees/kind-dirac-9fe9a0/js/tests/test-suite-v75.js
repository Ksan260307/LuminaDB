    // ============================================================================
    // [Test Suite v75] - 一度も踏まれていなかった経路
    //
    //   `bun tools/coverage.mjs` は「関数を 1 度でも通ったか」を数える粗い計測だが、
    //   **まるごと踏まれていない機能**を見つけるには足りる。数え方を直したあとの
    //   実測で、SQL だけのスイート 39 本が一度も通っていない関数が 31 個あった。
    //   その内訳がはっきりしていて、
    //
    //     ・更新可能ビュー（INSERT / UPDATE / DELETE をビュー越しに流す）— 19 個
    //     ・INSTEAD OF トリガ
    //     ・WITH CHECK OPTION
    //     ・CONNECT BY の AND 条件の切り出し
    //     ・PERCENTILE_CONT / GROUP BY ALL
    //     ・名前付き制約の削除・手続きの CASE 文
    //     ・列の並べ替え（ADD COLUMN ... FIRST / AFTER）と容量の拡張
    //
    //   つまり「ビュー越しの書き込み」という機能ひとつが、53,000 件の検査の
    //   どこからも呼ばれていなかった。ここはその穴を埋めるためのもの。
    //
    //     A. 更新可能ビュー
    //     B. WITH CHECK OPTION
    //     C. INSTEAD OF トリガ
    //     D. 階層問い合わせ（CONNECT BY）
    //     E. 分位数と GROUP BY ALL
    //     F. 名前付き制約 / 手続きの CASE
    //     G. 列の位置と容量の拡張
    //
    //   test-suite.js の tests 配列へ getV75Tests() のスプレッドで合流する
    // ============================================================================
    function getV75Tests() {
      const { T, q, t, eq, expect, oneOf: one, rowsOf: rows, insertRows, drop, cleanup } = makeTestKit('V75');

      const dropViews = (...names) => names.forEach(n => q(`DROP VIEW IF EXISTS ${n}`));

      t('V75 fixture', () => {
        dropViews('v75_v', 'v75_chk', 'v75_it');
        drop('v75_t');
        q('CREATE TABLE v75_t (id INT PRIMARY KEY, g TEXT, v INT)');
        insertRows('v75_t', [[1, 'a', 10], [2, 'a', 20], [3, 'b', 30]]);
        return one('SELECT COUNT(*) FROM v75_t') === 3;
      });

      // ============================================================
      // A. 更新可能ビュー — ビュー越しの INSERT / UPDATE / DELETE
      // ============================================================
      t('A ビューを作る', () => {
        const r = q('CREATE VIEW v75_v AS SELECT id, g, v FROM v75_t WHERE v > 5');
        return !r.error;
      });
      t('A ビュー越しに読める', () =>
        eq(rows('SELECT id FROM v75_v ORDER BY id').map(r => r.id), [1, 2, 3]));
      t('A ビュー越しに INSERT できる', () => {
        const r = q("INSERT INTO v75_v VALUES (4, 'c', 40)");
        return !r.error && one('SELECT v FROM v75_t WHERE id = 4') === 40;
      });
      t('A ビュー越しの INSERT は元の表に入る', () =>
        expect(one('SELECT COUNT(*) FROM v75_t'), 4));
      t('A ビュー越しに UPDATE できる', () => {
        const r = q('UPDATE v75_v SET v = 11 WHERE id = 1');
        return !r.error && one('SELECT v FROM v75_t WHERE id = 1') === 11;
      });
      t('A ビュー越しに DELETE できる', () => {
        const r = q('DELETE FROM v75_v WHERE id = 4');
        return !r.error && one('SELECT COUNT(*) FROM v75_t WHERE id = 4') === 0;
      });
      t('A 列名を付け替えたビューでも書ける', () => {
        q('DROP VIEW IF EXISTS v75_alias');
        q('CREATE VIEW v75_alias AS SELECT id AS key_id, v AS amount FROM v75_t');
        const r = q('UPDATE v75_alias SET amount = 12 WHERE key_id = 1');
        const got = one('SELECT v FROM v75_t WHERE id = 1');
        q('DROP VIEW v75_alias');
        return !r.error && got === 12;
      });
      t('A 集約を含むビューは書けないと言う', () => {
        q('DROP VIEW IF EXISTS v75_agg');
        q('CREATE VIEW v75_agg AS SELECT g, SUM(v) AS s FROM v75_t GROUP BY g');
        const r = q("INSERT INTO v75_agg VALUES ('z', 1)");
        q('DROP VIEW v75_agg');
        return !!r.error;
      });
      t('A 結合を含むビューは書けないと言う', () => {
        drop('v75_o');
        q('CREATE TABLE v75_o (id INT, t_id INT)');
        q('DROP VIEW IF EXISTS v75_join');
        q('CREATE VIEW v75_join AS SELECT a.id, a.v FROM v75_t a JOIN v75_o b ON a.id = b.t_id');
        const r = q('UPDATE v75_join SET v = 1 WHERE id = 1');
        q('DROP VIEW v75_join');
        drop('v75_o');
        return !!r.error;
      });

      // ============================================================
      // B. WITH CHECK OPTION — 書いた行がビューの外へ出るのを止める
      // ============================================================
      t('B CHECK OPTION 付きのビューを作る', () => {
        const r = q('CREATE VIEW v75_chk AS SELECT id, g, v FROM v75_t WHERE v > 100 WITH CHECK OPTION');
        return !r.error;
      });
      t('B 条件を外れる INSERT は断る', () => {
        const r = q("INSERT INTO v75_chk VALUES (9, 'z', 1)");
        return !!r.error && r.error.indexOf('CHECK OPTION') !== -1;
      });
      t('B 条件に合う INSERT は通る', () => {
        const r = q("INSERT INTO v75_chk VALUES (9, 'z', 200)");
        const ok = !r.error && one('SELECT v FROM v75_t WHERE id = 9') === 200;
        q('DELETE FROM v75_t WHERE id = 9');
        return ok;
      });
      t('B 条件を外れる UPDATE も断る', () => {
        q("INSERT INTO v75_t VALUES (10, 'z', 300)");
        const r = q('UPDATE v75_chk SET v = 1 WHERE id = 10');
        const still = one('SELECT v FROM v75_t WHERE id = 10');
        q('DELETE FROM v75_t WHERE id = 10');
        return !!r.error && still === 300;
      });

      // ============================================================
      // C. INSTEAD OF トリガ — ビューへの書き込みを別の動作へ差し替える
      // ============================================================
      t('C INSTEAD OF INSERT を作る', () => {
        const r = q('CREATE TRIGGER v75_trg INSTEAD OF INSERT ON v75_v FOR EACH ROW '
                  + 'BEGIN INSERT INTO v75_t VALUES (99, NEW.g, NEW.v); END');
        return !r.error;
      });
      t('C ビューへの INSERT がトリガへ差し替わる', () => {
        const r = q("INSERT INTO v75_v VALUES (5, 'q', 50)");
        // 書いた 5 ではなくトリガの 99 が入る
        return !r.error && one('SELECT COUNT(*) FROM v75_t WHERE id = 99') === 1
                        && one('SELECT COUNT(*) FROM v75_t WHERE id = 5') === 0;
      });
      t('C NEW の値がトリガへ渡っている', () =>
        expect(one('SELECT v FROM v75_t WHERE id = 99'), 50));
      t('C トリガを落とすと元へ戻る', () => {
        q('DROP TRIGGER v75_trg');
        q('DELETE FROM v75_t WHERE id = 99');
        const r = q("INSERT INTO v75_v VALUES (5, 'q', 50)");
        const ok = !r.error && one('SELECT COUNT(*) FROM v75_t WHERE id = 5') === 1;
        q('DELETE FROM v75_t WHERE id = 5');
        return ok;
      });

      // ============================================================
      // D. 階層問い合わせ（CONNECT BY）
      // ============================================================
      t('D 上司をたどる', () => {
        drop('v75_emp');
        q('CREATE TABLE v75_emp (id INT, name TEXT, mgr INT)');
        insertRows('v75_emp', [[1, 'a', null], [2, 'b', 1], [3, 'c', 2], [4, 'd', 1]]);
        const got = rows('SELECT id FROM v75_emp START WITH mgr IS NULL CONNECT BY PRIOR id = mgr').map(r => r.id);
        return eq(got.slice().sort((x, y) => x - y), [1, 2, 3, 4]);
      });
      t('D CONNECT BY に AND を足せる', () => {
        const got = rows('SELECT id FROM v75_emp START WITH mgr IS NULL '
                       + 'CONNECT BY PRIOR id = mgr AND id < 3').map(r => r.id);
        return eq(got.slice().sort((x, y) => x - y), [1, 2]);
      });
      t('D LEVEL が段数を返す', () => {
        const got = rows('SELECT id, LEVEL AS lv FROM v75_emp START WITH mgr IS NULL '
                       + 'CONNECT BY PRIOR id = mgr ORDER BY id');
        return eq(got.map(r => r.lv), [1, 2, 3, 2]);
      });

      // ============================================================
      // E. 分位数と GROUP BY ALL
      // ============================================================
      t('E PERCENTILE_CONT は線形補間', () => {
        drop('v75_p');
        q('CREATE TABLE v75_p (v INT)');
        insertRows('v75_p', [[1], [2], [3], [4]]);
        return expect(one('SELECT PERCENTILE_CONT(v, 0.5) AS r FROM v75_p'), 2.5);
      });
      t('E PERCENTILE_DISC は実在の値', () =>
        expect(one('SELECT PERCENTILE_DISC(v, 0.5) AS r FROM v75_p'), 2));
      t('E 0 パーセンタイルは最小', () =>
        expect(one('SELECT PERCENTILE_CONT(v, 0) AS r FROM v75_p'), 1));
      t('E 1 パーセンタイルは最大', () =>
        expect(one('SELECT PERCENTILE_CONT(v, 1) AS r FROM v75_p'), 4));
      t('E 0 行なら NULL', () =>
        expect(one('SELECT PERCENTILE_CONT(v, 0.5) AS r FROM v75_p WHERE v > 99'), null));
      t('E GROUP BY ALL は集約でない列をまとめる', () => {
        const got = rows('SELECT g, COUNT(*) AS c FROM v75_t GROUP BY ALL ORDER BY g');
        return eq(got, [{ g: 'a', c: 2 }, { g: 'b', c: 1 }]);
      });

      // ============================================================
      // F. 名前付き制約 / 手続きの CASE
      // ============================================================
      t('F 名前を付けて UNIQUE を足して落とせる', () => {
        drop('v75_c');
        q('CREATE TABLE v75_c (id INT, a INT)');
        const add = q('ALTER TABLE v75_c ADD CONSTRAINT v75_uq UNIQUE (a)');
        const dropIt = q('ALTER TABLE v75_c DROP CONSTRAINT v75_uq');
        // 落としたあとは重複を入れられる
        q('INSERT INTO v75_c VALUES (1, 1)');
        const dup = q('INSERT INTO v75_c VALUES (2, 1)');
        drop('v75_c');
        return !add.error && !dropIt.error && !dup.error;
      });
      t('F 無い制約名は名指しで断る', () => {
        drop('v75_c2');
        q('CREATE TABLE v75_c2 (id INT)');
        const r = q('ALTER TABLE v75_c2 DROP CONSTRAINT nope');
        drop('v75_c2');
        return !!r.error && r.error.indexOf('nope') !== -1;
      });
      t('F 手続きの CASE 文が分岐する', () => {
        q('DROP PROCEDURE IF EXISTS v75_pc');
        q('CREATE PROCEDURE v75_pc(IN n INT) BEGIN '
          + 'CASE n WHEN 1 THEN SELECT 1 AS r; WHEN 2 THEN SELECT 20 AS r; ELSE SELECT 99 AS r; END CASE; END');
        const a = one('CALL v75_pc(1)');
        const b = one('CALL v75_pc(2)');
        const c = one('CALL v75_pc(7)');
        q('DROP PROCEDURE v75_pc');
        return expect(a, 1) && expect(b, 20) && expect(c, 99);
      });

      // ============================================================
      // G. 列の位置と容量の拡張
      // ============================================================
      t('G ADD COLUMN ... FIRST は先頭へ入る', () => {
        drop('v75_pos');
        q('CREATE TABLE v75_pos (id INT, a INT)');
        q('ALTER TABLE v75_pos ADD COLUMN z INT FIRST');
        return eq(rows('DESCRIBE v75_pos').map(r => r.Column), ['z', 'id', 'a']);
      });
      t('G ADD COLUMN ... AFTER は指定の後ろへ入る', () => {
        q('ALTER TABLE v75_pos ADD COLUMN w INT AFTER id');
        return eq(rows('DESCRIBE v75_pos').map(r => r.Column), ['z', 'id', 'w', 'a']);
      });
      t('G 並べ替えても値は列に付いてくる', () => {
        q('INSERT INTO v75_pos (id, a) VALUES (1, 7)');
        q('ALTER TABLE v75_pos ADD COLUMN tail INT');
        const r = rows('SELECT * FROM v75_pos')[0];
        drop('v75_pos');
        return expect(r.id, 1) && expect(r.a, 7) && expect(r.z, null);
      });
      t('G 初期容量（1 万行）を超えても入る', () => {
        drop('v75_big');
        q('CREATE TABLE v75_big (id INT)');
        const vals = [];
        for (let i = 0; i < 10500; i++) vals.push('(' + i + ')');
        const r = q('INSERT INTO v75_big VALUES ' + vals.join(','));
        const n = one('SELECT COUNT(*) FROM v75_big');
        const last = one('SELECT MAX(id) FROM v75_big');
        drop('v75_big');
        return !r.error && expect(n, 10500) && expect(last, 10499);
      });

      // ============================================================
      // H. 転んだときの経路（例外の包み方・途中まで書いた行の巻き戻し）
      // ============================================================
      t('H 親を消せないときは子の表と列を名指しする', () => {
        drop('v75_c1'); drop('v75_p1');
        q('CREATE TABLE v75_p1 (id INT PRIMARY KEY)');
        q('CREATE TABLE v75_c1 (id INT, pid INT, FOREIGN KEY (pid) REFERENCES v75_p1(id))');
        q('INSERT INTO v75_p1 VALUES (1)');
        q('INSERT INTO v75_c1 VALUES (1, 1)');
        const r = q('DELETE FROM v75_p1 WHERE id = 1');
        drop('v75_c1'); drop('v75_p1');
        return !!r.error && r.error.indexOf('v75_c1(pid)') !== -1;
      });
      t('H トリガの中の誤りはトリガ名付きで返る', () => {
        drop('v75_tg');
        q('CREATE TABLE v75_tg (id INT, v INT)');
        q('CREATE TRIGGER v75_tg1 BEFORE INSERT ON v75_tg FOR EACH ROW '
          + 'BEGIN -- コメントも本文に混じる\nINSERT INTO v75_nosuch VALUES (1); END');
        const r = q('INSERT INTO v75_tg VALUES (1, 1)');
        q('DROP TRIGGER v75_tg1');
        drop('v75_tg');
        return !!r.error && r.error.indexOf("Trigger 'v75_tg1'") !== -1;
      });
      t('H 手続きの DECLARE HANDLER が誤りを受け止める', () => {
        q('DROP PROCEDURE IF EXISTS v75_ph');
        q('CREATE PROCEDURE v75_ph() BEGIN '
          + 'DECLARE CONTINUE HANDLER FOR SQLEXCEPTION SELECT 42 AS r; '
          + 'SELECT * FROM v75_nosuch; END');
        const got = one('CALL v75_ph()');
        q('DROP PROCEDURE v75_ph');
        return expect(got, 42);
      });
      t('H 複数行 INSERT の途中で転んだら 1 行も残らない', () => {
        drop('v75_u');
        q('CREATE TABLE v75_u (id INT PRIMARY KEY, v INT)');
        q('INSERT INTO v75_u VALUES (1, 1)');
        const r = q('INSERT INTO v75_u VALUES (2, 2), (1, 3), (4, 4)');
        const ids = rows('SELECT id FROM v75_u ORDER BY id').map(x => x.id);
        drop('v75_u');
        // 2 番目で主キーが重なる。1 件目（id=2）も 3 件目（id=4）も残らない
        return !!r.error && eq(ids, [1]);
      });
      t('H COLLATE 付きの列は索引経由でも同じに当たる', () => {
        drop('v75_cc');
        q('CREATE TABLE v75_cc (s TEXT COLLATE NOCASE)');
        q("INSERT INTO v75_cc VALUES ('Ab'), ('aB'), ('zz')");
        q('CREATE INDEX v75_ix ON v75_cc (s)');
        const got = one("SELECT COUNT(*) FROM v75_cc WHERE s = 'ab'");
        drop('v75_cc');
        return expect(got, 2);
      });
      t('H PERCENTILE_CONT はウィンドウとしても使える', () => {
        drop('v75_w');
        q('CREATE TABLE v75_w (g TEXT, v INT)');
        insertRows('v75_w', [['a', 1], ['a', 2], ['a', 3], ['b', 9]]);
        const got = rows('SELECT g, PERCENTILE_CONT(v, 0.5) OVER (PARTITION BY g) AS r FROM v75_w ORDER BY g, v');
        drop('v75_w');
        return eq(got.map(x => x.r), [2, 2, 2, 9]);
      });
      t('H INSTEAD OF UPDATE の SET 式は現在値を見て評価される', () => {
        drop('v75_iu');
        q('DROP VIEW IF EXISTS v75_iuv');
        drop('v75_log');
        q('CREATE TABLE v75_iu (id INT, qty INT)');
        q('CREATE TABLE v75_log (id INT, qty INT)');
        q('INSERT INTO v75_iu VALUES (1, 5)');
        q('CREATE VIEW v75_iuv AS SELECT id, qty FROM v75_iu');
        q('CREATE TRIGGER v75_iut INSTEAD OF UPDATE ON v75_iuv FOR EACH ROW '
          + 'BEGIN INSERT INTO v75_log VALUES (NEW.id, NEW.qty); END');
        // `qty = qty + 1` は「今の 5」を見て 6 になる
        const r = q('UPDATE v75_iuv SET qty = qty + 1 WHERE id = 1');
        const logged = one('SELECT qty FROM v75_log WHERE id = 1');
        q('DROP TRIGGER v75_iut');
        q('DROP VIEW v75_iuv');
        drop('v75_iu'); drop('v75_log');
        return !r.error && expect(logged, 6);
      });
      t('H AFTER INSERT トリガが転んだら、その文の書き込みは全部消える', () => {
        drop('v75_at'); drop('v75_side');
        q('CREATE TABLE v75_at (id INT)');
        q('CREATE TABLE v75_side (id INT)');
        q('CREATE TRIGGER v75_att AFTER INSERT ON v75_at FOR EACH ROW BEGIN '
          + 'INSERT INTO v75_side VALUES (NEW.id); '
          + 'INSERT INTO v75_nosuch VALUES (1); END');
        const r = q('INSERT INTO v75_at VALUES (1), (2)');
        const main = one('SELECT COUNT(*) FROM v75_at');
        const side = one('SELECT COUNT(*) FROM v75_side');
        q('DROP TRIGGER v75_att');
        drop('v75_at'); drop('v75_side');
        // 自表の 2 行も、トリガが別表へ書いた行も残らない
        return !!r.error && expect(main, 0) && expect(side, 0);
      });
      t('H 回数ではなく時間でも打ち切る（statement_timeout なしでも）', () => {
        q('DROP PROCEDURE IF EXISTS v75_loop2');
        q('CREATE PROCEDURE v75_loop2() BEGIN DECLARE i INT DEFAULT 0; LOOP SET i = i + 1; END LOOP; END');
        q('SET statement_timeout = 0');
        const saved = db._PROC_LOOP_MAX_MS;
        db._PROC_LOOP_MAX_MS = 200;      // 検査を待たせないため、番人の上限だけ下げる
        const t0 = Date.now();
        const r = q('CALL v75_loop2()');
        const ms = Date.now() - t0;
        db._PROC_LOOP_MAX_MS = saved;
        q('DROP PROCEDURE v75_loop2');
        // 100 万回の上限だけだと 4 分かかる。時間で止まっていることを見る
        return !!r.error && r.error.indexOf('without finishing') !== -1 && ms < 3000;
      });
      t('H 終わらないループは時間で止まる', () => {
        q('DROP PROCEDURE IF EXISTS v75_loop');
        q('CREATE PROCEDURE v75_loop() BEGIN DECLARE i INT DEFAULT 0; LOOP SET i = i + 1; END LOOP; END');
        q('SET statement_timeout = 300');
        const t0 = Date.now();
        const r = q('CALL v75_loop()');
        const ms = Date.now() - t0;
        q('SET statement_timeout = 0');
        q('DROP PROCEDURE v75_loop');
        // 100 万回の上限だけだと 2 分以上かかる。時間で止まることを見る
        return !!r.error && ms < 5000;
      });

      // ============================================================
      // I. 失敗の返し方（生の例外を漏らさない・種類の印が付く）
      // ============================================================
      // エンジンの中は throw と `{error}` を返す形が混ざっている。
      // 呼ぶ側にとって大事なのは **executeQuery が投げないこと**だけなので、
      // そこを固定する（内側の書き方は自由でよい）
      t('I 壊れた文でも例外は漏れない', () => {
        const broken = [
          'SELECT', 'SELECT FROM', 'SELECT * FROM', 'INSERT', 'UPDATE', 'DELETE',
          'CREATE', 'ALTER', 'DROP', 'SELECT * FROM v75_t WHERE', 'SELECT * FROM v75_t ORDER BY',
          'SELECT * FROM v75_t GROUP BY', 'SELECT ((((', 'SELECT )', 'SELECT 1 +',
          'SELECT * FROM v75_t LIMIT', 'SELECT * FROM v75_t LIMIT x', 'CREATE TABLE',
          'CREATE TABLE z', 'CREATE TABLE z (', 'CREATE TABLE z ()', 'ALTER TABLE', 'DROP TABLE',
          'CREATE VIEW', 'CREATE INDEX', 'CREATE TRIGGER', 'CREATE PROCEDURE', 'CALL',
          'CALL nosuch()', 'BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'RELEASE', 'SET', 'SET x',
          'RESET', 'EXPLAIN', 'DESCRIBE', 'SHOW', 'WITH', 'WITH x AS', 'MERGE', 'PIVOT', 'UNPIVOT',
          'VALUES', 'TABLE', 'USE', 'GRANT', 'TRUNCATE', 'SELECT * FROM v75_t PIVOT (',
          'SELECT CAST(1 AS', 'SELECT EXTRACT(', 'SELECT a[', 'SELECT {}',
          'SELECT * FROM (SELECT', 'SELECT * FROM v75_t u JOIN', 'SELECT * FROM v75_t FOR',
          'SELECT COUNT(', 'SELECT SUM(x', 'SELECT * FROM v75_t WHERE id IN (', 'SELECT NULL::',
          'SELECT 1 AS', 'SELECT * FROM v75_t AS', 'SELECT * FROM v75_t WHERE x LIKE',
          'SELECT x OVER (',
        ];
        let threw = 0;
        for (const s of broken) {
          try { db.executeQuery(s); } catch (e) { threw++; }
        }
        return eq(threw, 0, `${broken.length} 通りの壊れた文`);
      });
      t('I 失敗には種類の印が付く', () => {
        const cases = [
          ['SELECT * FROM v75_nosuch', 'TABLE_NOT_FOUND'],
          ['SELECT nosuchcol FROM v75_t', 'COLUMN_NOT_FOUND'],
          ['SELECT FROM', 'SYNTAX'],
          ['CREATE TABLE v75_t (a INT)', 'TABLE_EXISTS'],
          ['COMMIT', 'TRANSACTION'],
          ['', 'EMPTY'],
          ['SELECT 1 ORDER BY 1 COLLATE nosuch', 'COLLATION'],
        ];
        for (const [sql, want] of cases) {
          const r = db.executeQuery(sql);
          if (!r.error) return eq(sql, '(should have failed)', '失敗するはず');
          if (r.errorCode !== want) return eq(`${sql} -> ${r.errorCode}`, `${sql} -> ${want}`, '印');
        }
        return true;
      });
      t('I 主キー違反の印', () => {
        drop('v75_pk');
        q('CREATE TABLE v75_pk (id INT PRIMARY KEY)');
        q('INSERT INTO v75_pk VALUES (1)');
        const r = q('INSERT INTO v75_pk VALUES (1)');
        drop('v75_pk');
        return eq(r.errorCode, 'CONSTRAINT_PRIMARY_KEY');
      });
      t('I 読み取り専用の印', () => {
        q('SET read_only = ON');
        const r = q('INSERT INTO v75_t VALUES (77, \'z\', 1)');
        q('SET read_only = OFF');
        return eq(r.errorCode, 'READ_ONLY');
      });
      t('I 成功した結果に印は付かない', () => {
        const r = q('SELECT 1 AS x');
        return !r.error && r.errorCode === undefined;
      });

      // ============================================================
      // J. 一時表の後片付け（転んだ経路でも残らない）
      // ============================================================
      // PIVOT / 派生表 / CTE / APPLY / VALUES / information_schema は、
      // どれも `__tmp_` の一時表へ実体化してから読む。転んだときに残ると、
      // **次の文が前の文の残骸を拾う**（名前が決め打ちなので当たってしまう）。
      // 成功も失敗も、文が終わった時点で 0 個であること
      t('J 転んでも一時表は残らない', () => {
        const tmp = () => Object.keys(db.tables).filter(x => x.startsWith('__tmp_'));
        const cases = [
          ["SELECT * FROM v75_t PIVOT (COUNT(id) FOR g IN ('a','b')) p", 'ok'],
          ["SELECT * FROM v75_t PIVOT (COUNT(nosuch) FOR g IN ('a','b')) p", 'err'],
          ['SELECT * FROM (SELECT nosuch FROM v75_t) x', 'err'],
          ['WITH c AS (SELECT nosuch FROM v75_t) SELECT * FROM c', 'err'],
          ['SELECT nosuch FROM information_schema.tables', 'err'],
          ['SELECT * FROM v75_t CROSS APPLY (SELECT nosuch) y', 'err'],
          ['SELECT * FROM (VALUES (1),(2)) v(a) WHERE nosuch = 1', 'err'],
          ['SELECT * FROM v75_t UNPIVOT (val FOR c IN (nosuch)) u', 'err'],
          ['SELECT COUNT(*) FROM sqlite_master', 'ok'],
        ];
        for (const [sql, want] of cases) {
          const r = q(sql);
          const failed = !!r.error;
          if ((want === 'err') !== failed) return eq(sql, `(should ${want})`, '結果の向き');
          const left = tmp();
          if (left.length > 0) return eq(left, [], `${sql} のあとに残った一時表`);
        }
        return true;
      });

      dropViews('v75_v', 'v75_chk');
      cleanup('v75_t', 'v75_emp', 'v75_p');
      return T;
    }
