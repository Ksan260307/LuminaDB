    // ============================================================================
    // [Test Suite v73] - 実データで詰まる 10 箇所
    //
    //   前の回（v72）が「機能へ辿り着けるか」なら、こちらは
    //   「辿り着いた先で本当に仕事ができるか」。中心は **日本語のデータで
    //   CSV 取り込みが通らなかった** 不具合で、残りはそこから先の道具立て。
    //
    //     A. CSV     … 文字コードの判定・日本語の見出し・列名と型の割り当て
    //     B. 表の作成 … GUI から CREATE TABLE
    //     C. 下見     … UPDATE / DELETE を実行せずに対象行を見る
    //     D. パラメータ … :name / ? と、`::` キャストを取り違えないこと
    //     E. エディタ  … 検索置換・括弧の対応・行番号
    //     F. 比較     … 追加 / 削除 / 変更の突き合わせ
    //     G. グリッド  … 行番号・範囲選択・集計・NULL と空文字
    //     H. 集計画面  … 組み立てた SQL が実際に通ること
    //     I. レポート  … 自己完結した HTML
    //     J. 実行時間  … 記録の画面
    //
    //   DOM に触るのでブラウザでのみ実行される（run-suite.mjs の対象外）。
    //   test-suite.js の tests 配列へ getV73Tests() のスプレッドで合流する
    // ============================================================================
    function getV73Tests() {
      const { T, t, q, eq } = makeTestKit('V73');

      const $ = (id) => document.getElementById(id);
      // 取り込み画面の小道具（プレビューを開いてから呼ぶ）
      const csvDest = (name) => {
        const sel = $('csvDestSelect');
        sel.value = name === null ? '__new__' : name;
        sel.dispatchEvent(new Event('change'));
      };
      const csvNewName = (n) => { $('csvDestName').value = n; };

      let savedEditor = '';
      t('V73 fixture', () => {
        savedEditor = els.query.value;
        q('DROP TABLE IF EXISTS v73_t');
        q('CREATE TABLE v73_t (id INT PRIMARY KEY, grp TEXT, kind TEXT, amount INT)');
        q("INSERT INTO v73_t VALUES (1,'a','x',10),(2,'a','y',20),(3,'b','x',30),(4,'b','y',40),(5,'b','x',5)");
        return true;
      });

      // ----------------------------------------------------------------
      // A. CSV — 日本語のデータで詰まっていた 2 箇所
      // ----------------------------------------------------------------
      // Excel（日本語 Windows）が書く CP932 の「商品名,数量\n鉛筆,3」
      const SJIS = new Uint8Array([
        0x8f,0xa4,0x95,0x69,0x96,0xbc,0x2c,0x90,0x94,0x97,0xca,0x0a,
        0x89,0x93,0x95,0x4d,0x2c,0x33
      ]);

      t('V73Csv Shift_JIS を Shift_JIS と判定する', () => {
        // ここを外すと、不正なバイト列が例外にならず U+FFFD へ置き換わり、
        // **成功したように見える文字化けした表**ができる
        return luminaCsvDetectEncoding(SJIS) === 'shift_jis';
      });

      t('V73Csv UTF-8 は UTF-8 と判定する', () => {
        return luminaCsvDetectEncoding(new TextEncoder().encode('商品名,数量\n鉛筆,3')) === 'utf-8';
      });

      t('V73Csv Shift_JIS の中身が文字化けせずに読める', () => {
        luminaCsvLoad(SJIS, 'sjis.csv');
        const st = luminaCsvState();
        closeModal('csvModal');
        eq(st.enc, 'shift_jis', '判定');
        return eq(st.headers, ['商品名', '数量'], '見出し');
      });

      t('V73Csv 区切り文字を数えて当てる', () => {
        eq(luminaCsvDetectDelimiter('a\tb\tc\n1\t2\t3'), '\t', 'タブ');
        eq(luminaCsvDetectDelimiter('a;b;c'), ';', 'セミコロン');
        return eq(luminaCsvDetectDelimiter('a,b,c'), ',', 'カンマ');
      });

      t('V73Csv 日本語の見出しには使える列名を当てる', () => {
        // 以前はここで Duplicate column names として弾かれ、
        // **日本語のヘッダーの CSV は 1 件も取り込めなかった**
        const info = LuminaDB.inspectCSVHeader('商品名,数量,単価\n鉛筆,3,120');
        eq(info.names, ['col1', 'col2', 'col3'], '割り当て');
        return eq(info.usable, [false, false, false], '使えない見出し');
      });

      // v2.0 から大小文字は落とさない（照合は小文字だが、書かれた綴りを覚えて
      // SELECT * や書き出しで返す。CSV を取り込んで書き出したときに見出しが変わらない）
      t('V73Csv 英字の見出しはそのまま使う', () => {
        const info = LuminaDB.inspectCSVHeader('code,Qty\nA,1');
        return eq(info.names, ['code', 'Qty'], '綴りはそのまま');
      });

      t('V73Csv 重なる見出しは連番で解く', () => {
        const info = LuminaDB.inspectCSVHeader('name,NAME\na,b');
        // 重複の判定は大小文字を無視する（'name' と 'NAME' は同じ列になるため）
        return eq(info.names, ['name', 'NAME_2'], '重複');
      });

      t('V73Csv 取り込んで書き出すと見出しが変わらない', () => {
        q('DROP TABLE IF EXISTS v73_case');
        const r = LuminaDB.importCSV('OrderID,CustName\n1,alice\n2,bob', 'v73_case', { create: true });
        if (r.error) return eq(r.error, '(no error)', '取り込み');
        const back = LuminaDB.csv('SELECT * FROM v73_case');
        q('DROP TABLE v73_case');
        return eq(back.split('\n')[0], 'OrderID,CustName', '見出しが往復する');
      });

      t('V73Csv 日本語の見出しの CSV が取り込める', () => {
        q('DROP TABLE IF EXISTS v73_jp');
        luminaCsvLoad('商品名,数量,単価\n鉛筆,3,120\n消しゴム,5,80', 'shohin.csv');
        csvDest(null); csvNewName('v73_jp');
        const r = luminaCsvRunImport();
        if (!r || r.error) throw new Error('取り込めなかった: ' + (r && r.error));
        const rows = q('SELECT col1, col2 FROM v73_jp ORDER BY col2').data;
        eq(rows.length, 2, '行数');
        return eq(rows[0].col1, '鉛筆', '値が壊れていない');
      });

      t('V73Csv 元の日本語の見出しは列の説明として残る', () => {
        // col1 / col2 だけの表になると、元が何だったのか判らなくなる
        const rows = luminaDictionaryRows(false).filter(r => r.table === 'v73_jp');
        return eq(rows.map(r => r.comment), ['商品名', '数量', '単価'], 'COMMENT ON');
      });

      t('V73Csv 列名と型は画面で差し替えられる', () => {
        q('DROP TABLE IF EXISTS v73_typed');
        luminaCsvLoad('a,b\n1,2\n3,4', 'x.csv');
        const st = luminaCsvState();
        st.names[0] = 'left'; st.names[1] = 'right';
        st.types[0] = 'TEXT';           // 数字に見えるが文字として入れたい
        csvDest(null); csvNewName('v73_typed');
        const r = luminaCsvRunImport();
        if (!r || r.error) throw new Error(r && r.error);
        const t2 = db.tables['v73_typed'];
        eq(Object.keys(t2.cols), ['left', 'right'], '列名');
        eq(t2.colTypes.left, 'TEXT', '指定した型');
        return eq(q('SELECT left FROM v73_typed ORDER BY right').data[0].left, '1', '文字として入っている');
      });

      t('V73Csv 使えない列名のまま押すと止まる', () => {
        luminaCsvLoad('a,b\n1,2', 'x.csv');
        luminaCsvState().names[0] = '1bad';
        csvDest(null); csvNewName('v73_never');
        const r = luminaCsvRunImport();
        closeModal('csvModal');
        return r === undefined && !db.tables['v73_never']
            && !$('csvWarn').classList.contains('hidden');
      });

      t('V73Csv importCSV は使えない見出しを名指しで断る', () => {
        // 'Duplicate column names' としか出ないと、
        // 「日本語のヘッダーはそもそも識別子にならない」に辿り着けない
        const r = LuminaDB.importCSV('商品名,数量\n鉛筆,3', 'v73_none', { create: true });
        if (!r.error) throw new Error('通ってしまった');
        return /Cannot use the CSV header/.test(r.error) && /columns:/.test(r.error);
      });

      // ----------------------------------------------------------------
      // B. 表の作成（GUI）
      // ----------------------------------------------------------------
      t('V73New 画面から表を作れる', () => {
        q('DROP TABLE IF EXISTS v73_new');
        openNewTableEditor('v73_new');
        const r = luminaCreateTableFromEditor();
        if (!r || r.error) throw new Error('作れなかった');
        const t2 = db.tables['v73_new'];
        eq(Object.keys(t2.cols), ['id', 'name'], '既定の列');
        return t2.primaryKey === 'id' && t2.autoIncrementCol === 'id';
      });

      t('V73New 生成される DDL がプレビューと一致する', () => {
        openNewTableEditor('v73_preview');
        const shown = $('schemaPreviewText').textContent.replace(/\s+/g, ' ').trim();
        closeModal('schemaModal');
        return shown.startsWith('CREATE TABLE v73_preview (');
      });

      t('V73New すでにある名前は断る', () => {
        openNewTableEditor('v73_new');
        const r = luminaCreateTableFromEditor();
        const shown = !$('schemaErrorMsg').classList.contains('hidden');
        closeModal('schemaModal');
        return r === null && shown;
      });

      t('V73New 使えない表名は断る', () => {
        openNewTableEditor('1 bad');
        const r = luminaCreateTableFromEditor();
        closeModal('schemaModal');
        return r === null;
      });

      // ----------------------------------------------------------------
      // C. 下見（実行せずに確かめる）
      // ----------------------------------------------------------------
      t('V73Dry UPDATE の対象行を、実行せずに出す', () => {
        const before = q('SELECT SUM(amount) s FROM v73_t').data[0].s;
        setQueryValue('UPDATE v73_t SET amount = 0 WHERE grp = \'b\'');
        explainCurrent();
        const shown = currentResultData.length;
        const after = q('SELECT SUM(amount) s FROM v73_t').data[0].s;
        eq(shown, 3, '対象行');
        return eq(after, before, 'データは変わっていない');
      });

      t('V73Dry DELETE も同じ道を通る', () => {
        setQueryValue("DELETE FROM v73_t WHERE amount > 25");
        explainCurrent();
        eq(currentResultData.length, 2, '対象行');
        return eq(db.tables.v73_t.rowCount, 5, '消えていない');
      });

      t('V73Dry WHERE の無い文は全行が対象だと判る', () => {
        setQueryValue('DELETE FROM v73_t');
        explainCurrent();
        return eq(currentResultData.length, 5, '全行');
      });

      t('V73Dry 「まだ実行していない」と画面に出る', () => {
        setQueryValue("UPDATE v73_t SET amount = 1 WHERE id = 1");
        explainCurrent();
        return /下見|Preview/.test(els.resArea.textContent);
      });

      t('V73Dry 複数表にまたがる文は断る', () => {
        setQueryValue("UPDATE v73_t SET amount = 1 FROM users WHERE users.id = v73_t.id");
        const rowsBefore = currentResultData ? currentResultData.length : -1;
        explainCurrent();
        // 断ったときは結果を差し替えない
        return currentResultData.length === rowsBefore;
      });

      t('V73Dry SELECT は今までどおり実行計画', () => {
        setQueryValue('SELECT * FROM v73_t');
        explainCurrent();
        const keys = Object.keys(currentResultData[0] || {});
        return keys.length > 0 && !/下見/.test(els.resArea.textContent);
      });

      // ----------------------------------------------------------------
      // D. パラメータ
      // ----------------------------------------------------------------
      t('V73Par :name を拾う', () => {
        const d = luminaDetectParams('SELECT * FROM t WHERE a = :from AND b = :to AND c = :from');
        eq(d.named, ['from', 'to'], '重複はまとめる');
        return eq(d.positional, 0, '番号は無い');
      });

      t('V73Par ? を数える', () => {
        const d = luminaDetectParams('SELECT * FROM t WHERE a = ? AND b = ?');
        return eq(d.positional, 2, '2 つ');
      });

      t('V73Par :: キャストはプレースホルダではない', () => {
        // ここを取り違えると `age::TEXT` が「TEXT という名前の値が無い」で落ちる
        const d = luminaDetectParams("SELECT age::TEXT FROM t");
        return eq(d.named, [], '名前は無い');
      });

      t('V73Par 文字列の中の :name は数えない', () => {
        const d = luminaDetectParams("SELECT ':notaparam' FROM t WHERE x = :real");
        return eq(d.named, ['real'], '本物だけ');
      });

      t('V73Par 値を埋めて実行できる', () => {
        luminaParamValues({ lo: '20' });
        setQueryValue('SELECT id FROM v73_t WHERE amount >= :lo ORDER BY id');
        runQuery();
        return eq(currentResultData.map(r => r.id), [2, 3, 4], '埋まった値で絞られる');
      });

      t('V73Par 文字列の値は引用符ごと埋まる', () => {
        luminaParamValues({ g: 'a' });
        setQueryValue("SELECT COUNT(*) AS c FROM v73_t WHERE grp = :g");
        runQuery();
        return eq(currentResultData[0].c, 2, '文字列として比較される');
      });

      t('V73Par 空欄は NULL になる', () => {
        luminaParamValues({ g: '' });
        const r = luminaBindParamsForRun('SELECT * FROM v73_t WHERE grp = :g');
        return /NULL/.test(r.sql);
      });

      t('V73Par 名前と番号は混ぜられない', () => {
        const r = luminaBindParamsForRun('SELECT * FROM t WHERE a = :x AND b = ?');
        return !!r.error;
      });

      t('V73Par パラメータの無い SQL には帯を出さない', () => {
        setQueryValue('SELECT 1');
        renderParamBar();
        return $('paramBar').classList.contains('hidden');
      });

      // ----------------------------------------------------------------
      // E. エディタ（検索置換 / 括弧 / 行番号）
      // ----------------------------------------------------------------
      t('V73Ed 検索が一致件数を数える', () => {
        setQueryValue('SELECT name, name FROM users WHERE NAME IS NOT NULL');
        luminaOpenFind(false);
        const inp = $('findInput');
        inp.value = 'name'; inp.dispatchEvent(new Event('input'));
        const st = luminaFindState();
        luminaCloseFind();
        return eq(st.hits, 3, '大文字小文字を区別しない');
      });

      t('V73Ed 大文字小文字の区別を切り替えられる', () => {
        setQueryValue('SELECT name, NAME FROM t');
        luminaOpenFind(false);
        const inp = $('findInput');
        inp.value = 'NAME'; inp.dispatchEvent(new Event('input'));
        const insensitive = luminaFindState().hits;
        $('findCaseBtn').click();
        const sensitive = luminaFindState().hits;
        $('findCaseBtn').click();
        luminaCloseFind();
        return eq([insensitive, sensitive], [2, 1], '区別すると 1 件');
      });

      t('V73Ed すべて置換が効く', () => {
        setQueryValue('SELECT a, a, a FROM t');
        luminaOpenFind(true);
        const inp = $('findInput');
        inp.value = 'a'; inp.dispatchEvent(new Event('input'));
        $('replaceInput').value = 'b';
        luminaReplaceAll();
        const out = els.query.value;
        luminaCloseFind();
        return eq(out, 'SELECT b, b, b FROM t', '置換後');
      });

      t('V73Ed 括弧の相方を見つける', () => {
        const m = luminaMatchBracketAt('SELECT (a + (b)) FROM t', 7);
        return m && m.matched && m.a === 7 && m.b === 15;
      });

      t('V73Ed 閉じ忘れた括弧を示す', () => {
        const m = luminaMatchBracketAt('SELECT (a + b FROM t', 7);
        return m && m.matched === false;
      });

      t('V73Ed 文字列の中の括弧は数えない', () => {
        return luminaMatchBracketAt("SELECT '(' FROM t", 8) === null;
      });

      t('V73Ed 行番号が行数だけ出る', () => {
        setQueryValue('a\nb\nc');
        renderLineNumbers();
        const g = $('editorGutter');
        return eq(g.textContent.trim().split('\n').map(s => s.trim()), ['1', '2', '3'], '溝');
      });

      t('V73Ed 補完に種別が付く', () => {
        const d1 = luminaDescribeSuggestion('COALESCE', { tables: new Set(), columns: new Set() });
        const d2 = luminaDescribeSuggestion('v73_t', { tables: new Set(['v73_t']), columns: new Set() });
        eq(d1.kind, i18nT('関数'), '関数');
        if (!/COALESCE\(/.test(d1.hint)) throw new Error('引数が出ていない: ' + d1.hint);
        return eq(d2.kind, i18nT('表'), '表');
      });

      // ----------------------------------------------------------------
      // F. 結果の比較
      // ----------------------------------------------------------------
      t('V73Dif 追加・削除・変更を見分ける', () => {
        const before = [{ id: 1, v: 10 }, { id: 2, v: 20 }, { id: 3, v: 30 }];
        const after = [{ id: 1, v: 10 }, { id: 2, v: 99 }, { id: 4, v: 40 }];
        const d = luminaDiffResults(before, after);
        eq(d.key, 'id', '鍵');
        eq(d.same, 1, '一致');
        const kinds = d.rows.map(r => r.差分).sort();
        return eq(kinds, ['削除', '変更', '追加'].sort(), '3 種類');
      });

      t('V73Dif 変更は「今 ← 前」の形で 1 行に畳む', () => {
        const d = luminaDiffResults([{ id: 1, v: 10 }], [{ id: 1, v: 20 }]);
        const row = d.rows.find(r => r.差分 === '変更');
        eq(row.v, '20 ← 10', '値');
        return eq(row.変更列, 'v', '変わった列');
      });

      t('V73Dif 鍵が無ければ行まるごとで見る', () => {
        const before = [{ a: 1 }, { a: 1 }];
        const after = [{ a: 1 }];
        const d = luminaDiffResults(before, after);
        eq(d.key, null, '鍵なし');
        return eq(d.rows.length, 1, '1 行が消えた');
      });

      t('V73Dif 列の並びが違えば比べない', () => {
        const d = luminaDiffResults([{ a: 1, b: 2 }], [{ b: 2, a: 1 }]);
        return !!d.error;
      });

      t('V73Dif 留めて比べる往復', () => {
        q('DROP TABLE IF EXISTS v73_d');
        q('CREATE TABLE v73_d (id INT PRIMARY KEY, v INT)');
        q('INSERT INTO v73_d VALUES (1,10),(2,20)');
        setQueryValue('SELECT * FROM v73_d ORDER BY id'); runQuery();
        luminaPinResult();
        q('UPDATE v73_d SET v = 99 WHERE id = 1');
        setQueryValue('SELECT * FROM v73_d ORDER BY id'); runQuery();
        const d = luminaRunDiff();
        luminaClearPin();
        q('DROP TABLE v73_d');
        return d && d.rows.length === 1 && d.rows[0].差分 === '変更';
      });

      // ----------------------------------------------------------------
      // G. 結果グリッド（行番号 / 範囲選択 / NULL と空文字）
      // ----------------------------------------------------------------
      t('V73Gr 行番号の列が出る', () => {
        setQueryValue('SELECT id, amount FROM v73_t ORDER BY id'); runQuery();
        const nos = [...els.resArea.querySelectorAll('#resultsTbody .row-no-cell')].map(e => e.textContent);
        return eq(nos.slice(0, 3), ['1', '2', '3'], '上から順');
      });

      t('V73Gr 行番号を足しても列の座標はずれない', () => {
        // data-c は「データ列の中での位置」。行番号を数えてしまうと
        // セルの詳細も編集も 1 つ隣の列を指す
        const td = els.resArea.querySelector('#resultsTbody td[data-r="0"][data-c="0"]');
        return td && td.textContent.trim() === '1';
      });

      t('V73Gr 範囲を選ぶと集計が出る', () => {
        setQueryValue('SELECT id, amount FROM v73_t ORDER BY id'); runQuery();
        luminaSetCellSelection({ r1: 0, c1: 1, r2: 2, c2: 1 });
        const vals = luminaSelValues().flat();
        eq(vals, [10, 20, 30], '選んだ値');
        const text = $('selectionStat').textContent;
        if (!/60/.test(text)) throw new Error('合計が出ていない: ' + text);
        return !$('selectionStat').classList.contains('hidden');
      });

      t('V73Gr 選んだセルに印が付く', () => {
        return els.resArea.querySelectorAll('td.cell-selected').length === 3;
      });

      t('V73Gr 並べ替えると選択を捨てる', () => {
        // 選択は「絞り込み後の添字」なので、順序が変わると別の行を指す
        sortByColumn('amount');
        return luminaCellSelection() === null;
      });

      t('V73Gr 空文字と NULL を打ち分けられる', () => {
        q('DROP TABLE IF EXISTS v73_e');
        q('CREATE TABLE v73_e (id INT PRIMARY KEY, s TEXT)');
        q("INSERT INTO v73_e VALUES (1, 'x')");
        setQueryValue('SELECT id, s FROM v73_e'); runQuery();
        const td = els.resArea.querySelector('#resultsTbody td[data-r="0"][data-c="1"]');
        beginCellEdit(td);
        const inp = td.querySelector('input');
        inp.value = "''";
        commitCellEdit(inp.value);
        const empty = q('SELECT s FROM v73_e').data[0].s;
        setQueryValue('SELECT id, s FROM v73_e'); runQuery();
        const td2 = els.resArea.querySelector('#resultsTbody td[data-r="0"][data-c="1"]');
        beginCellEdit(td2);
        const inp2 = td2.querySelector('input');
        // 空文字のセルを開くと '' が入っている（そのまま往復できる）
        const prefilled = inp2.value;
        commitCellEdit('');
        const nulled = q('SELECT s FROM v73_e').data[0].s;
        q('DROP TABLE v73_e');
        eq(empty, '', "'' は空文字");
        eq(prefilled, "''", '空文字を開くと ローマ字の引用符 2 つ');
        return nulled === null;
      });

      // ----------------------------------------------------------------
      // H. クロス集計
      // ----------------------------------------------------------------
      t('V73Piv 列なしなら素の GROUP BY', () => {
        luminaPivotState({ table: 'v73_t', rows: ['grp'], col: '', valueCol: 'amount', agg: 'SUM', where: '' });
        const b = luminaBuildPivotSql(luminaPivotState());
        if (b.error) throw new Error(b.error);
        const r = q(b.sql);
        if (r.error) throw new Error(r.error);
        return eq(r.data.map(x => Object.values(x)), [['a', 30], ['b', 75]], '合計');
      });

      t('V73Piv 列を条件付き集計へ展開する', () => {
        luminaPivotState({ table: 'v73_t', rows: ['grp'], col: 'kind', valueCol: 'amount', agg: 'SUM' });
        const b = luminaBuildPivotSql(luminaPivotState());
        if (b.error) throw new Error(b.error);
        if (!/CASE WHEN kind = 'x' THEN amount END/.test(b.sql)) throw new Error('展開されていない: ' + b.sql);
        const r = q(b.sql);
        if (r.error) throw new Error(r.error);
        eq(Object.keys(r.data[0]), ['grp', 'x', 'y', 'total'], '横に広がった列');
        return eq(r.data.map(x => [x.grp, x.x, x.y, x.total]), [['a', 10, 20, 30], ['b', 35, 40, 75]], '値');
      });

      t('V73Piv 件数は値の列が要らない', () => {
        luminaPivotState({ table: 'v73_t', rows: ['grp'], col: '', valueCol: '', agg: 'COUNT' });
        const b = luminaBuildPivotSql(luminaPivotState());
        if (b.error) throw new Error(b.error);
        const r = q(b.sql);
        return eq(r.data.map(x => Object.values(x)), [['a', 2], ['b', 3]], '件数');
      });

      t('V73Piv 絞り込みが効く', () => {
        luminaPivotState({ table: 'v73_t', rows: ['grp'], col: '', valueCol: 'amount', agg: 'SUM', where: 'amount >= 20' });
        const b = luminaBuildPivotSql(luminaPivotState());
        const r = q(b.sql);
        return eq(r.data.map(x => Object.values(x)), [['a', 20], ['b', 70]], 'WHERE 後の合計');
      });

      t('V73Piv 行を選んでいなければ断る', () => {
        luminaPivotState({ table: 'v73_t', rows: [], col: '', valueCol: 'amount', agg: 'SUM', where: '' });
        return !!luminaBuildPivotSql(luminaPivotState()).error;
      });

      t('V73Piv 値の種類が多すぎる列は断る', () => {
        q('DROP TABLE IF EXISTS v73_wide');
        q('CREATE TABLE v73_wide (g TEXT, k INT, v INT)');
        for (let i = 0; i < 40; i++) q(`INSERT INTO v73_wide VALUES ('g', ${i}, 1)`);
        luminaPivotState({ table: 'v73_wide', rows: ['g'], col: 'k', valueCol: 'v', agg: 'SUM', where: '' });
        const b = luminaBuildPivotSql(luminaPivotState());
        q('DROP TABLE v73_wide');
        return !!b.error && /40/.test(b.error);
      });

      // ----------------------------------------------------------------
      // I. レポート
      // ----------------------------------------------------------------
      t('V73Rep 自己完結した HTML を組み立てる', () => {
        setQueryValue('SELECT grp, amount FROM v73_t ORDER BY id'); runQuery();
        const r = luminaBuildReportHtml();
        if (r.error) throw new Error(r.error);
        // 外部への参照が 1 つでもあると、閉じた網や添付では崩れる
        if (/<link |src="http|@import/.test(r.html)) throw new Error('外部参照が入っている');
        if (!/<!DOCTYPE html>/.test(r.html)) throw new Error('文書として閉じていない');
        return /SELECT grp, amount/.test(r.html) && /<table/.test(r.html);
      });

      t('V73Rep 値のエスケープが効いている', () => {
        q('DROP TABLE IF EXISTS v73_x');
        q('CREATE TABLE v73_x (s TEXT)');
        q("INSERT INTO v73_x VALUES ('<script>alert(1)</" + "script>')");
        setQueryValue('SELECT s FROM v73_x'); runQuery();
        const r = luminaBuildReportHtml();
        q('DROP TABLE v73_x');
        return !/<script>alert/.test(r.html) && /&lt;script&gt;/.test(r.html);
      });

      t('V73Rep 結果が無ければ断る', () => {
        const saved = currentResultData;
        currentResultData = [];
        const r = luminaBuildReportHtml();
        currentResultData = saved;
        return !!r.error;
      });

      // ----------------------------------------------------------------
      // J. 実行時間の記録
      // ----------------------------------------------------------------
      t('V73Perf 画面が組み上がる', () => {
        q('SELECT 1');
        openPerf();
        const text = $('perfBody').textContent;
        closeModal('perfModal');
        return /SQL/.test(text) && text.length > 20;
      });

      t('V73Perf 閾値を変えるとエンジン側に伝わる', () => {
        const before = db.slowLogThresholdMs;
        openPerf();
        const th = $('perfThreshold');
        th.value = '5';
        th.dispatchEvent(new Event('change'));
        const after = db.slowLogThresholdMs;
        db.executeQuery(`SET slow_query_threshold = ${before}`);
        closeModal('perfModal');
        return eq(after, 5, '閾値');
      });

      t('V73Perf 画面はエンジンの現在値を出す', () => {
        db.executeQuery('SET slow_query_threshold = 123');
        openPerf();
        const shown = $('perfThreshold').value;
        db.executeQuery('SET slow_query_threshold = 50');
        closeModal('perfModal');
        return eq(shown, '123', '表示');
      });

      // ----------------------------------------------------------------
      // CSP と、その下で走るはずのインラインスクリプト
      //
      // v1.49 で 'unsafe-inline' を外し、3 本のインラインスクリプトを
      // ハッシュで許可した。ところが HTML の構文解析は字句に分ける前に
      // CRLF を LF へ畳むので、生のバイトから取ったハッシュは
      // **CRLF を含む 2 本だけ**永久に一致しない状態になっていた。
      // 読み込みのたびに配色の先行適用が弾かれ、OS の暗い設定が
      // 一度も効いていなかった。ハッシュを数え直す検査では同じ間違いを
      // 2 回書くだけなので、**走った跡**が残っているかで見る。
      // ----------------------------------------------------------------
      t('V73Csp meta が生きている', () => {
        const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
        if (!m) return false;
        const scriptSrc = /script-src([^;]*)/.exec(m.content);
        // style-src には 'unsafe-inline' が正当に入っている（インラインの style 属性）。
        // 見るのは script-src の中だけ
        return !!scriptSrc && !/unsafe-inline/.test(scriptSrc[1]) && /sha256-/.test(scriptSrc[1]);
      });
      t('V73Csp 配色の先行適用が走っている', () => {
        // <head> のインラインスクリプトだけが立てる属性。
        // CSP に弾かれると null のままになる（js/ui/theme.js は立てない）
        const root = document.documentElement;
        return ['light', 'dark'].includes(root.getAttribute('data-theme'))
            && ['auto', 'light', 'dark'].includes(root.getAttribute('data-theme-pref'));
      });
      t('V73Csp 配色は OS の設定を見ている', () => {
        // auto のとき、解決した配色が matchMedia と一致すること
        const pref = luminaThemePref();
        if (pref !== 'auto') return true;          // 明示的に選んでいる人は対象外
        const wantsDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        return luminaCurrentTheme() === (wantsDark ? 'dark' : 'light');
      });
      t('V73Csp スタイルの判定スクリプトが走っている', () => {
        // 当たっていれば data-nocss は付かず、警告帯も隠れたまま。
        // 弾かれていると「判定そのものが行われない」ので、
        // 帯が出ないことだけでは区別が付かない。規則が効いていることを直接見る
        const probe = document.createElement('div');
        probe.className = 'hidden';
        document.body.appendChild(probe);
        const hiddenWorks = getComputedStyle(probe).display === 'none';
        probe.remove();
        return hiddenWorks && document.documentElement.getAttribute('data-nocss') !== '1';
      });

      // ----------------------------------------------------------------
      // 後片付け
      // ----------------------------------------------------------------
      t('V73 cleanup', () => {
        ['v73_t', 'v73_jp', 'v73_typed', 'v73_new', 'v73_preview', 'v73_never', 'v73_none', 'v73_d', 'v73_e', 'v73_x', 'v73_wide']
            .forEach(n => q(`DROP TABLE IF EXISTS ${n}`));
        luminaParamValues({});
        setQueryValue(savedEditor);
        renderTree();
        return true;
      });

      return T;
    }
