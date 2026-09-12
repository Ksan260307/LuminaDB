    // ============================================================================
    // [Test Suite v72] - 画面から機能へ辿り着くための 8 つの仕掛け
    //
    //   足したのは配色・コマンドパレット・保存済みクエリ・結果のグラフ・
    //   グリッドの列操作・エラー位置・データ辞書・共有リンク。どれも
    //   「SQL の答えは変わらないが、答えに辿り着く道が変わる」もので、
    //   壊れても結果が間違うわけではない ＝ **黙って使えなくなる**種類の機能。
    //   だから見るのは「入口が生きているか」と「壊れやすい継ぎ目」に絞る。
    //
    //     A. 配色     … 選択の往復と、暗い側の CSS が実際に効いていること
    //     B. パレット … 打った語が種別を跨いで当たること / '>' の絞り込み
    //     C. 保存済み … 追加・重複の扱い・削除・ファイルへの同梱
    //     D. グラフ   … 軸の推測、描けない結果の見分け、SVG が出ること
    //     E. グリッド … 列の要約・列幅・セルからの絞り込み SQL の組み立て
    //     F. エラー   … 位置の当て方（当てられないときに出さないこと）
    //     G. 辞書     … 表 × 列の行と Markdown
    //     H. 共有     … 往復と、**自動実行しないこと**
    //
    //   DOM に触るのでブラウザでのみ実行される（run-suite.mjs の対象外）。
    //   test-suite.js の tests 配列へ getV72Tests() のスプレッドで合流する
    // ============================================================================
    function getV72Tests() {
      const { T, t, q, eq, expect } = makeTestKit('V72');

      const $ = (id) => document.getElementById(id);

      // 検査が利用者の設定を書き換えたままにしないための控え
      let savedTheme = 'auto', savedQueries = null, savedEditor = '';
      t('V72 fixture: 現在の設定を控える', () => {
        savedTheme = luminaThemePref();
        try { savedQueries = JSON.stringify(luminaSecretPeek('saved_queries') || []); } catch (e) { savedQueries = null; }
        savedEditor = els.query.value;
        q('DROP TABLE IF EXISTS v72_t');
        q('CREATE TABLE v72_t (id INT PRIMARY KEY, label TEXT, amount INT)');
        q("INSERT INTO v72_t VALUES (1,'a',10),(2,'b',20),(3,'a',30),(4,NULL,40)");
        return true;
      });

      // ----------------------------------------------------------------
      // A. 表示テーマ
      // ----------------------------------------------------------------
      t('V72Th 3 つの選択を往復できる', () => {
        luminaSetTheme('dark');
        eq([luminaThemePref(), luminaCurrentTheme()], ['dark', 'dark'], '暗い');
        luminaSetTheme('light');
        eq([luminaThemePref(), luminaCurrentTheme()], ['light', 'light'], '明るい');
        luminaSetTheme('auto');
        // auto の結果は OS 次第なので、選択が残っていることだけを見る
        return luminaThemePref() === 'auto';
      });

      t('V72Th 選択は localStorage に残る', () => {
        luminaSetTheme('dark');
        let stored = null;
        try { stored = localStorage.getItem('luminadb_theme'); } catch (e) { return true; }  // 無効環境は対象外
        return stored === 'dark';
      });

      t('V72Th 暗い配色の CSS が実際に効いている', () => {
        // css/dark.css は tools/build-dark.mjs の生成物。読み込み忘れ・作り直し忘れが
        // いちばん起きやすいので、**計算値**で確かめる（規則の有無ではなく効果を見る）
        luminaSetTheme('dark');
        const probe = document.createElement('div');
        probe.className = 'bg-white text-gray-800';
        probe.style.cssText = 'position:absolute;left:-9999px;top:0';
        document.body.appendChild(probe);
        const cs = getComputedStyle(probe);
        const bg = cs.backgroundColor, fg = cs.color;
        probe.remove();
        // 明るい側の値（白地・濃い字）のままなら、暗い層が当たっていない
        if (bg === 'rgb(255, 255, 255)') throw new Error('bg-white が明るいまま: ' + bg);
        if (fg === 'rgb(31, 41, 55)') throw new Error('text-gray-800 が濃いまま: ' + fg);
        // 地は暗く、字は明るい、が入れ替わっていないこと
        const lum = (c) => { const m = /(\d+), (\d+), (\d+)/.exec(c); return m ? (+m[1] + +m[2] + +m[3]) / 3 : null; };
        return lum(bg) < 80 && lum(fg) > 160;
      });

      t('V72Th 明るい配色へ戻すと元の値に戻る', () => {
        luminaSetTheme('light');
        const probe = document.createElement('div');
        probe.className = 'bg-white';
        probe.style.cssText = 'position:absolute;left:-9999px;top:0';
        document.body.appendChild(probe);
        const bg = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return bg === 'rgb(255, 255, 255)';
      });

      // ----------------------------------------------------------------
      // B. コマンドパレット
      // ----------------------------------------------------------------
      t('V72Pal 空のときは既定の候補が出る', () => {
        const items = luminaPaletteSearch('');
        if (items.length === 0) throw new Error('候補が空');
        return items.some(x => x.group === 'command') && items.some(x => x.group === 'table');
      });

      t('V72Pal 表名で当たる', () => {
        const items = luminaPaletteSearch('v72_t');
        return items.some(x => x.group === 'table' && x.label === 'v72_t');
      });

      t('V72Pal 飛び飛びの一致（部分列）も拾う', () => {
        // 'v72t' は 'v72_t' に連続では現れない
        const items = luminaPaletteSearch('v72t');
        return items.some(x => x.label === 'v72_t');
      });

      t('V72Pal 連続一致は部分列より上に来る', () => {
        // 語そのものを含む候補のほうが、飛び飛びで当たっただけの候補より強い
        const a = luminaPaletteScore('列プロファイル', 'プロファイル');
        const b = luminaPaletteScore('プ・ロ・フ・ァ・イ・ル', 'プロファイル');
        return a > b;
      });

      t("V72Pal '>' は操作コマンドだけに絞る", () => {
        const items = luminaPaletteSearch('>');
        if (items.length === 0) throw new Error('候補が空');
        return items.every(x => x.group === 'command');
      });

      t('V72Pal 当たらない語は 0 件（何でも出さない）', () => {
        return luminaPaletteSearch('zzqqxxwwvv').length === 0;
      });

      t('V72Pal 同じ種別はまとめて並ぶ（見出しが行き来しない）', () => {
        // 点の順にそのまま並べると「例文 → 表 → 例文」となり、
        // 同じ見出しが一覧の中に何度も出る
        const items = luminaPaletteSearch('chart');
        const seen = new Set();
        let prev = null;
        for (const it of items) {
          if (it.group === prev) continue;
          if (seen.has(it.group)) throw new Error('種別が飛び飛び: ' + it.group);
          seen.add(it.group);
          prev = it.group;
        }
        return true;
      });

      t('V72Pal 候補はすべて実行できる形をしている', () => {
        // run が無い候補が混ざると、選んだ瞬間に何も起きない（原因が判らない）
        const items = luminaPaletteSearch('');
        return items.every(x => typeof x.run === 'function' && typeof x.label === 'string' && x.label !== '');
      });

      // ----------------------------------------------------------------
      // C. 保存済みクエリ
      // ----------------------------------------------------------------
      t('V72Sv 名前を付けて残せる', () => {
        try { luminaSecretSave('saved_queries', []); } catch (e) { return true; }
        luminaSaveQuery('SELECT * FROM v72_t', 'v72 の全部');
        const list = luminaSavedQueries();
        return list.length === 1 && list[0].name === 'v72 の全部';
      });

      t('V72Sv 同じ SQL は二重に積まない', () => {
        luminaSaveQuery('SELECT * FROM v72_t', '別の名前');
        return luminaSavedQueries().length === 1;
      });

      t('V72Sv 1 件でもあればサイドバーに出る', () => {
        renderSavedList();
        const sec = $('savedSection');
        return sec && !sec.classList.contains('hidden')
            && $('savedList').querySelectorAll('li').length === 1;
      });

      t('V72Sv 0 件なら節ごと隠す', () => {
        try { luminaSecretSave('saved_queries', []); } catch (e) { return true; }
        renderSavedList();
        return $('savedSection').classList.contains('hidden');
      });

      t('V72Sv ファイルへ同梱され、読み戻すと足される', () => {
        try { luminaSecretSave('saved_queries', []); } catch (e) { return true; }
        luminaSaveQuery("SELECT '日本語' AS memo FROM v72_t", '持ち運ぶクエリ');
        const text = LuminaDB.backup();
        if (!text.includes('持ち運ぶクエリ')) throw new Error('バックアップに入っていない');
        // 別端末で開いた体で、手元を空にしてから読み戻す
        try { luminaSecretSave('saved_queries', []); } catch (e) { /* noop */ }
        const res = LuminaDB.restoreBackup(text);
        if (res && res.error) throw new Error(res.error);
        return luminaSavedQueries().some(x => x.name === '持ち運ぶクエリ');
      });

      t('V72Sv 取り込みは手元のものを消さない', () => {
        try { luminaSecretSave('saved_queries', []); } catch (e) { return true; }
        luminaSaveQuery('SELECT 1', '手元だけのもの');
        luminaImportSavedQueries([{ name: '外から来たもの', sql: 'SELECT 2' }]);
        const names = luminaSavedQueries().map(x => x.name).sort();
        return eq(names, ['外から来たもの', '手元だけのもの'], '両方残る');
      });

      // ----------------------------------------------------------------
      // D. 結果のグラフ
      // ----------------------------------------------------------------
      t('V72Ch 数値の列があればグラフにできる', () => {
        return luminaChartable([{ name: 'a', n: 1 }, { name: 'b', n: 2 }]) === true;
      });

      t('V72Ch 数値の列が無ければグラフにしない', () => {
        return luminaChartable([{ a: 'x', b: 'y' }]) === false;
      });

      t('V72Ch DML の状態行はグラフにしない', () => {
        // {Result, Message} は結果セットではない。ここを見落とすと
        // INSERT の後に「グラフ」を押した人に、意味の無い 1 本棒が出る
        return luminaChartable([{ Result: 'Success', Message: '1 row inserted' }]) === false;
      });

      t('V72Ch 表示用の桁区切りは数値と見なさない', () => {
        // '1,234' を数えると、桁区切りのある列がグラフの縦軸に化ける
        return luminaChartable([{ label: 'a', v: '1,234' }]) === false;
      });

      t('V72Ch 軸の推測: 文字の列が横、数値の列が縦', () => {
        setQueryValue('SELECT label, SUM(amount) AS total FROM v72_t GROUP BY label ORDER BY label');
        runQuery();
        setResultView('chart');
        const spec = luminaChartSpec();
        setResultView('table');
        eq(spec.x, 'label', '横軸');
        return eq(spec.ys, ['total'], '縦軸');
      });

      t('V72Ch SVG が実際に描かれる', () => {
        setQueryValue('SELECT label, amount FROM v72_t ORDER BY id');
        runQuery();
        setResultView('chart');
        const svg = $('resultChartSvg');
        const ok = !!svg && svg.querySelectorAll('rect').length > 1;
        setResultView('table');
        return ok;
      });

      t('V72Ch グラフにできない結果には表へ戻る道を出す', () => {
        setQueryValue("SELECT 'x' AS a, 'y' AS b");
        runQuery();
        setResultView('chart');
        const back = !!$('chartBackToTable');
        setResultView('table');
        return back;
      });

      t('V72Ch 表へ戻すとグリッドが描き直される', () => {
        setQueryValue('SELECT label, amount FROM v72_t ORDER BY id');
        runQuery();
        setResultView('chart');
        setResultView('table');
        return $('resultsTbody') !== null && $('resultChartSvg') === null;
      });

      // ----------------------------------------------------------------
      // E. 結果グリッドの列操作
      // ----------------------------------------------------------------
      t('V72Gr 列見出しに要約ボタンと幅つまみが出る', () => {
        setQueryValue('SELECT id, label, amount FROM v72_t ORDER BY id');
        runQuery();
        const ths = els.resArea.querySelectorAll('th[data-col]');
        return ths.length === 3
            && els.resArea.querySelectorAll('.col-menu-btn').length === 3
            && els.resArea.querySelectorAll('.col-resizer').length === 3;
      });

      t('V72Gr 要約ボタンを押しても並べ替わらない', () => {
        // 見出しの中に置いたので、除けないと押すたびに並び順が変わる
        setQueryValue('SELECT id, label, amount FROM v72_t ORDER BY id');
        runQuery();
        const before = currentResultData.map(r => r.id).join(',');
        els.resArea.querySelector('.col-menu-btn').click();
        const after = currentResultData.map(r => r.id).join(',');
        closeColStats();
        return eq(after, before, '並び順は変わらない');
      });

      t('V72Gr 列の要約はいまの結果セットを数える', () => {
        setQueryValue('SELECT id, label, amount FROM v72_t ORDER BY id');
        runQuery();
        const btn = [...els.resArea.querySelectorAll('.col-menu-btn')].find(b => b.dataset.col === 'label');
        btn.click();
        const text = $('colStatsPop').innerText;
        closeColStats();
        // label は 4 行中 NULL が 1 つ、相異なりは 'a' と 'b' の 2 つ
        if (!/25%/.test(text)) throw new Error('NULL 率が出ていない: ' + text);
        return /相異なり|Distinct/.test(text);
      });

      t('V72Gr 列幅の上書きが style として出る', () => {
        setQueryValue('SELECT id, label, amount FROM v72_t ORDER BY id');
        runQuery();
        resultColWidths['label'] = 321;
        applyResultColWidths(['id', 'label', 'amount'], 40);
        const css = $('resultColStyle').textContent;
        // 行番号の列が 1 つ前にあるので、2 列目の規則は nth-child(3) になる
        const ok = css.includes('nth-child(3)') && css.includes('321px');
        resetResultColWidths();
        return ok;
      });

      t('V72Gr 幅を捨てると規則も消える', () => {
        resetResultColWidths();
        return $('resultColStyle').textContent === '';
      });

      t('V72Gr 見出しから鍵盤だけで要約と列幅に届く', () => {
        // つまみを tabindex にすると 1 列あたり 3 つのタブ位置になるので、
        // 見出し自身のキー操作として持たせてある。ここが死ぬと
        // マウスを使えない人には要約も列幅も触れなくなる
        setQueryValue('SELECT id, label, amount FROM v72_t ORDER BY id');
        runQuery();
        const th = [...els.resArea.querySelectorAll('th[data-col]')].find(x => x.dataset.col === 'label');
        const key = (init) => th.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true }, init)));
        // Alt+↓ で要約が開く
        key({ key: 'ArrowDown', altKey: true });
        const opened = !$('colStatsPop').classList.contains('hidden');
        closeColStats();
        if (!opened) throw new Error('Alt+↓ で要約が開かない');
        // Shift+→ で広がり、Shift+Home で捨てられる
        key({ key: 'ArrowRight', shiftKey: true });
        const widened = resultColWidths['label'];
        if (!widened) throw new Error('Shift+→ で幅が付かない');
        key({ key: 'Home', shiftKey: true });
        return resultColWidths['label'] === undefined;
      });

      // ----------------------------------------------------------------
      // E-2. セルの値から絞り込み SQL を組み立てる
      // ----------------------------------------------------------------
      t('V72Gr 元の問い合わせを導出表として包む', () => {
        setQueryValue('SELECT label, SUM(amount) AS total FROM v72_t GROUP BY label');
        runQuery();
        // 'a' は 10+30=40、NULL の組も 40 なので、値が重ならない 'b'（20）で見る
        const sql = luminaWrapWithCondition(lastResultSql, 'total = 20');
        if (!sql) throw new Error('包めなかった');
        // 別名（total）は元の文の WHERE では使えない。包んであれば通る
        const r = q(sql);
        if (r.error) throw new Error(r.error);
        return r.data.length === 1 && r.data[0].label === 'b';
      });

      t('V72Gr SELECT でない結果は包まない', () => {
        return luminaWrapWithCondition('INSERT INTO v72_t VALUES (9, NULL, 1)', 'id = 9') === null;
      });

      t('V72Gr 複数文は包まない', () => {
        return luminaWrapWithCondition('SELECT 1; SELECT 2', 'x = 1') === null;
      });

      t('V72Gr 値のリテラル化（NULL・文字列・数値・引用符）', () => {
        eq(luminaSqlValueLiteral(null), null, 'NULL は IS NULL 側で扱う');
        eq(luminaSqlValueLiteral(12), '12', '数値');
        eq(luminaSqlValueLiteral("O'Brien"), "'O''Brien'", '引用符は重ねる');
        return eq(luminaSqlValueLiteral(true), 'TRUE', '真偽値');
      });

      t('V72Gr 引用符を含む値でも組み立てた SQL が通る', () => {
        q('DROP TABLE IF EXISTS v72_quote');
        q('CREATE TABLE v72_quote (id INT, name TEXT)');
        q("INSERT INTO v72_quote VALUES (1, 'O''Brien'), (2, 'Smith')");
        const sql = luminaWrapWithCondition('SELECT id, name FROM v72_quote',
            'name = ' + luminaSqlValueLiteral("O'Brien"));
        const r = q(sql);
        if (r.error) throw new Error(r.error);
        return r.data.length === 1 && r.data[0].id === 1;
      });

      t('V72Gr 予約語や空白を含む列名は逆引用符で囲む', () => {
        eq(luminaQuoteIdent('amount'), 'amount', '素の名前はそのまま');
        return eq(luminaQuoteIdent('my col'), '`my col`', '空白入りは囲む');
      });

      // ----------------------------------------------------------------
      // F. エラーの位置
      // ----------------------------------------------------------------
      t('V72Er メッセージが引用した名前を本文から見つける', () => {
        const src = 'SELECT id, nmae FROM users';
        const r = luminaLocateSqlError(src, "Column 'nmae' not found. Did you mean 'name'?", src);
        if (!r) throw new Error('当てられなかった');
        return eq(src.slice(r.start, r.end), 'nmae', '指した範囲');
      });

      t('V72Er 複数文では失敗した文の中だけを探す', () => {
        const src = "SELECT 1;\nSELECT * FROM nosuch;\nSELECT 2;";
        const r = luminaLocateSqlError(src, "Table 'nosuch' not found.", 'SELECT * FROM nosuch');
        return eq(src.slice(r.start, r.end), 'nosuch', '2 文目の表名');
      });

      t('V72Er 部分一致では当てない（語の切れ目で見る）', () => {
        // 'id' が 'width' の中に当たると、まったく無関係な場所に赤い線が引かれる
        const src = 'SELECT width FROM v72_t';
        const r = luminaLocateSqlError(src, "Column 'id' not found.", src);
        return r === null;
      });

      t('V72Er 当てられないときは何も出さない', () => {
        const src = 'SELECT * FROM v72_t';
        return luminaLocateSqlError(src, 'something went wrong', src) === null;
      });

      t('V72Er 1 文字の名前には反応しない', () => {
        const src = 'SELECT a FROM v72_t';
        return luminaLocateSqlError(src, "syntax error near 'a'", src) === null;
      });

      t('V72Er 失敗するとエディタに波線が付き、通ると消える', () => {
        setQueryValue('SELECT id, nmae FROM v72_t');
        runQuery();
        const marked = luminaSqlErrorRange();
        if (!marked) throw new Error('波線が付かない');
        if (!$('highlightLayer').innerHTML.includes('hl-error')) throw new Error('色分け層に出ていない');
        setQueryValue('SELECT id FROM v72_t');
        runQuery();
        return luminaSqlErrorRange() === null;
      });

      t('V72Er 打ち始めたら波線は消える', () => {
        setQueryValue('SELECT id, nmae FROM v72_t');
        runQuery();
        if (!luminaSqlErrorRange()) throw new Error('前提: 波線が付いていること');
        els.query.dispatchEvent(new Event('input'));
        return luminaSqlErrorRange() === null;
      });

      // ----------------------------------------------------------------
      // G. データ辞書
      // ----------------------------------------------------------------
      t('V72Dc 表 × 列の行になる', () => {
        const rows = luminaDictionaryRows(false);
        const mine = rows.filter(r => r.table === 'v72_t');
        return eq(mine.map(r => r.column), ['id', 'label', 'amount'], 'v72_t の列');
      });

      t('V72Dc 主キーと型を拾う', () => {
        const row = luminaDictionaryRows(false).find(r => r.table === 'v72_t' && r.column === 'id');
        // 型は CREATE TABLE に書かれたとおり（INT を INTEGER に直したりしない）
        eq(row.type, 'INT', '型');
        return row.flags.includes('PK');
      });

      t('V72Dc 外部キーの参照先を出す', () => {
        q('DROP TABLE IF EXISTS v72_child');
        q('CREATE TABLE v72_child (id INT PRIMARY KEY, pid INT, FOREIGN KEY (pid) REFERENCES v72_t(id))');
        const row = luminaDictionaryRows(false).find(r => r.table === 'v72_child' && r.column === 'pid');
        q('DROP TABLE IF EXISTS v72_child');
        eq(row.ref, 'v72_t.id', '参照先');
        return row.flags.includes('FK');
      });

      t('V72Dc COMMENT ON で書いた説明を読める', () => {
        q("COMMENT ON COLUMN v72_t.amount IS '金額（税込）'");
        const row = luminaDictionaryRows(false).find(r => r.table === 'v72_t' && r.column === 'amount');
        return eq(row.comment, '金額（税込）', '説明');
      });

      t('V72Dc 統計を出すと NULL 率と相異なり数が入る', () => {
        const row = luminaDictionaryRows(true).find(r => r.table === 'v72_t' && r.column === 'label');
        eq(row.nullPct, 25, 'NULL 率');
        return eq(row.distinct, 2, '相異なり');
      });

      t('V72Dc 統計を出さないときは数えない', () => {
        const row = luminaDictionaryRows(false).find(r => r.table === 'v72_t' && r.column === 'label');
        return row.nullPct === null && row.distinct === null;
      });

      t('V72Dc Markdown の表として書き出せる', () => {
        const md = luminaDictionaryMarkdown();
        const lines = md.split('\n');
        if (!/^\|.*\|$/.test(lines[0])) throw new Error('見出し行が表になっていない');
        if (!/^\|( ---)/.test(lines[1].replace(/\|/g, '|'))) throw new Error('区切り行が無い');
        return md.includes('v72_t');
      });

      // ----------------------------------------------------------------
      // H. 共有リンク
      // ----------------------------------------------------------------
      t('V72Sh 日本語を含む SQL でも往復できる', () => {
        const sql = "SELECT '日本語のコメント' AS memo, 1+1 AS n -- ← ここも";
        return eq(luminaShareDecode(luminaShareEncode(sql)), sql, '往復');
      });

      t('V72Sh リンクは断片（#）に載る（サーバへ送らない）', () => {
        const url = luminaShareLinkFor('SELECT 1');
        return url.includes('#sql=') && !url.includes('?sql=');
      });

      t('V72Sh base64url なので +/= を含まない', () => {
        // メーラーやチャットが URL を切る文字を避ける
        const token = luminaShareEncode('SELECT ~~~ ???? >>>> <<<< FROM t');
        return !/[+/=]/.test(token);
      });

      t('V72Sh 開いてもエディタへ入れるだけで実行しない', () => {
        // リンクは他人が作れる。踏んだ瞬間に DROP TABLE が走ってはいけない
        const sql = 'DROP TABLE v72_never_dropped';
        q('DROP TABLE IF EXISTS v72_never_dropped');
        q('CREATE TABLE v72_never_dropped (id INT)');
        location.hash = '#sql=' + luminaShareEncode(sql);
        luminaConsumeShareLink();
        const still = !!db.tables['v72_never_dropped'];
        q('DROP TABLE IF EXISTS v72_never_dropped');
        if (!still) throw new Error('共有リンクが実行されてしまった');
        return els.query.value.includes('v72_never_dropped');
      });

      t('V72Sh 読んだ断片は履歴から落とす', () => {
        location.hash = '#sql=' + luminaShareEncode('SELECT 1');
        luminaConsumeShareLink();
        // replaceState が使えない環境では残るが、その場合も 2 度目は同じ内容になるだけ
        return location.hash === '' || location.hash === '#';
      });

      t('V72Sh 壊れた断片でも落ちない', () => {
        location.hash = '#sql=%%%not-base64%%%';
        luminaConsumeShareLink();
        return true;   // 例外を投げないこと自体が答え
      });

      // ----------------------------------------------------------------
      // 後片付け
      // ----------------------------------------------------------------
      t('V72 cleanup: 設定と表を元へ戻す', () => {
        luminaSetTheme(savedTheme);
        try {
          if (savedQueries === null) luminaSecretSave('saved_queries', []);
          else luminaSecretSave('saved_queries', savedQueries);
        } catch (e) { /* 無効環境では何もしない */ }
        renderSavedList();
        setResultView('table');
        setQueryValue(savedEditor);
        if (typeof clearSqlErrorRange === 'function') clearSqlErrorRange();
        q('DROP TABLE IF EXISTS v72_t');
        q('DROP TABLE IF EXISTS v72_quote');
        q('DROP TABLE IF EXISTS v72_child');
        return true;
      });

      return T;
    }
