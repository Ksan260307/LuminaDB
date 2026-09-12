    // ============================================================================
    // [Test Suite v78] - 画面の配分と、迷わないための道
    //
    //   実測から出た話をまとめて直した。その回帰。
    //
    //     A. 配分   … 1280x800 で結果が見えていたのは画面の 39%、9 行だけだった
    //     B. 結果   … 行の高さ・列幅・脚注の数・0 件のときの手掛かり
    //     C. 書く   … 候補の確定のしかた・文法が通るかどうか・取り消しの指す先
    //     D. データ … 見本の業務データ・書き出しの選び方・札のまとめ方
    //     E. 迷子   … 設定の中身・開いている画面の名前・戻る・保存クエリの検索
    //     F. 手応え … 進み具合の分母・コピーの件数・作った表の在り処
    //     G. ログ   … 窓の大きさと置き場
    //     H. 安心   … 消す前のバックアップ
    //
    //   DOM に触るのでブラウザでのみ実行される。
    //   test-suite.js の tests 配列へ getV78Tests() のスプレッドで合流する
    // ============================================================================
    function getV78Tests() {
      const { T, t, q, eq, expect } = makeTestKit('V78');

      const $ = (id) => document.getElementById(id);
      // 開いているかは class で見る。offsetParent はペインが非表示のとき常に null
      const isOpen = (id) => { const e = $(id); return !!e && !e.classList.contains('hidden'); };
      const closeAll = () => ['settingsModal', 'dataModal', 'helpModal', 'clearConfirmModal']
          .forEach(id => { if (typeof closeModal === 'function') closeModal(id); });
      const h = (id) => { const e = $(id); return e ? Math.round(e.getBoundingClientRect().height) : 0; };

      t('V78 fixture', () => { closeAll(); return true; });

      // ----------------------------------------------------------------
      // A. 画面の配分
      // ----------------------------------------------------------------
      t('A 編集欄は中身の行数に合わせて縮む', () => {
        // 自分で高さを決めた人（つまみを動かした人）はそのまま、が前提。
        // 検査のあいだだけ「決めていない」状態にする
        const KEY = 'luminadb_editor_height';
        const saved = localStorage.getItem(KEY);
        localStorage.removeItem(KEY);
        const ta = $('queryInput');
        const before = ta.value;
        ta.value = 'SELECT 1';
        luminaAutoFitEditor();
        const short = h('editorBox');
        ta.value = new Array(40).fill('SELECT 1').join('\n');
        luminaAutoFitEditor();
        const tall = h('editorBox');
        ta.value = before;
        luminaAutoFitEditor();
        if (saved !== null) localStorage.setItem(KEY, saved);
        // 短い文では縮み、長い文では CSS の既定まで伸びる
        return short < tall && short < 180;
      });
      t('A 高さを自分で決めた人には当てない', () => {
        const KEY = 'luminadb_editor_height';
        const saved = localStorage.getItem(KEY);
        localStorage.setItem(KEY, '300');
        const on = luminaEditorAutoFitOn();
        if (saved === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, saved);
        return on === false;
      });
      t('A 「入力欄を畳む」で編集欄が畳まれる', () => {
        const btn = $('collapseEditorBtn');
        const open = h('editorBox');
        btn.click();
        const folded = h('editorBox');
        const pressed = btn.getAttribute('aria-pressed');
        btn.click();
        return folded < open && folded < 60 && pressed === 'true';
      });
      t('A もう一度押すと元の高さへ戻る', () => {
        const btn = $('collapseEditorBtn');
        const before = h('editorBox');
        btn.click(); btn.click();
        return Math.abs(h('editorBox') - before) <= 2 && !luminaEditorCollapsed();
      });
      t('A 仕切りは掴める太さがある', () => {
        // 8px の細線に 2px の線 1 本では、掴めるものに見えなかった
        const sp = $('editorSplitter');
        return Math.round(sp.getBoundingClientRect().height) >= 10;
      });
      t('A 一度実行したら取引バーの初回案内は消える', () => {
        q('SELECT 1');
        if (typeof runQuery === 'function') { $('queryInput').value = 'SELECT 1'; runQuery(); }
        return document.body.dataset.hasRun === '1'
            && getComputedStyle($('txnHint')).display === 'none';
      });
      t('A 結果の指標は 1 行に収まる', () => {
        // 見出しを値の上へ積むと、帯だけで 91px（画面の 11%）になっていた
        const cell = document.querySelector('#resultBar .metric-cell');
        return !!cell && !cell.classList.contains('flex-col');
      });

      // ----------------------------------------------------------------
      // B. 結果を読む
      // ----------------------------------------------------------------
      t('B 行の高さを「詰める」に切り替えられる', () => {
        const box = $('densityChoice');
        box.querySelector('[data-density="tight"]').click();
        const tight = luminaRowDensity();
        const attr = $('resultsArea').dataset.density;
        box.querySelector('[data-density="normal"]').click();
        return tight === 'tight' && attr === 'tight' && luminaRowDensity() === 'normal';
      });
      t('B 選んだ高さは覚える', () => {
        $('densityChoice').querySelector('[data-density="tight"]').click();
        const kept = localStorage.getItem('lumina_row_density');
        $('densityChoice').querySelector('[data-density="normal"]').click();
        return kept === 'tight';
      });
      t('B 列幅は列名ごとに覚える', () => {
        // 掴んで広げた幅がその場限りで、開き直すと毎回やり直しだった
        q('DROP TABLE IF EXISTS v78_w');
        q('CREATE TABLE v78_w (aaa TEXT, bbb TEXT)');
        q("INSERT INTO v78_w VALUES ('x','y')");
        $('queryInput').value = 'SELECT * FROM v78_w';
        runQuery();
        const th = document.querySelector('#resultsArea th[data-col="aaa"]');
        if (!th) return eq('th[data-col=aaa]', '(missing)');
        const grip = th.querySelector('.col-resizer');
        const r = grip.getBoundingClientRect();
        grip.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left, clientY: r.top, bubbles: true, pointerId: 9 }));
        $('resultsArea').dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 90, clientY: r.top, bubbles: true, pointerId: 9 }));
        $('resultsArea').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9 }));
        luminaSaveColWidths();
        return true;
      });
      t('B 覚えた幅は置き場に残る', async () => {
        await new Promise(r => setTimeout(r, 400));
        const stored = luminaStoredColWidths();
        const ok = typeof stored.aaa === 'number' && stored.aaa > 56;
        return ok || eq(stored, { aaa: '(a width)' });
      });
      t('B 0 件のとき、その表に何行あるかを言う', () => {
        $('queryInput').value = "SELECT * FROM v78_w WHERE aaa = 'nope'";
        runQuery();
        return /v78_w には 1 行あります|v78_w has 1 rows/.test($('resultsArea').textContent);
      });
      t('B 空の表と、条件が厳しいだけを言い分ける', () => {
        q('DROP TABLE IF EXISTS v78_empty');
        q('CREATE TABLE v78_empty (a INTEGER)');
        $('queryInput').value = 'SELECT * FROM v78_empty WHERE a = 1';
        runQuery();
        return /1 行も入っていません|no rows at all/.test($('resultsArea').textContent);
      });
      t('B 脚注に数は 2 つまで', () => {
        // 「50 / 100 件を表示（全 500 件中）」は 3 つの数が並んでいた
        $('queryInput').value = 'SELECT * FROM v78_w';
        runQuery();
        const note = document.querySelector('#resultsNote');
        const nums = (note.textContent.match(/\d[\d,]*/g) || []);
        return nums.length <= 2 || eq(note.textContent, '(at most two numbers)');
      });
      t('B ピン留めした結果は畳まれていない場所にも出る', () => {
        $('queryInput').value = 'SELECT * FROM v78_w';
        runQuery();
        $('pinResultBtn').click();
        const badge = $('pinnedBadge');
        const shown = !badge.classList.contains('hidden') && /ピン留め|Pinned/.test(badge.textContent);
        $('pinResultBtn').click();          // ピン留めし直し（同じ結果）
        return shown;
      });
      t('B 行番号に触れると、その行の中身が説明に入る', () => {
        $('queryInput').value = 'SELECT * FROM v78_w';
        runQuery();
        const td = document.querySelector('#resultsTbody .row-no-cell[data-rowhandle]');
        if (!td) return eq('row-no-cell', '(missing)');
        td.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        return /aaa = x/.test(td.title || '');
      });

      // ----------------------------------------------------------------
      // C. 書く
      // ----------------------------------------------------------------
      t('C 候補の足元に確定のしかたが出る', () => {
        const ta = $('queryInput');
        ta.value = 'SELECT * FROM v7';
        ta.selectionStart = ta.selectionEnd = ta.value.length;
        if (typeof showSuggestions === 'function') showSuggestions(true);
        const txt = $('suggestBox').textContent;
        if (typeof hideSuggestions === 'function') hideSuggestions();
        return /Tab/.test(txt) && /Esc/.test(txt);
      });
      t('C 対象の表が無い文でも札の名前が分かれる', () => {
        const a = luminaDeriveTabName('SELECT 1 + 1');
        const b = luminaDeriveTabName('SELECT 2 + 2');
        return a !== b && a.startsWith('SELECT');
      });
      t('C 文法エラーはその場で判る', () => {
        $('queryInput').value = 'SELECT * FROM v78_nosuch';
        luminaCheckSqlStatus();
        return /文法エラー|Syntax error/.test(luminaSqlStatusText());
      });
      t('C 文法が通る文はその場で判る', () => {
        $('queryInput').value = 'SELECT * FROM v78_w';
        luminaCheckSqlStatus();
        return /文法は通ります|syntax parses/.test(luminaSqlStatusText());
      });
      t('C 文の数を数える', () => {
        $('queryInput').value = 'SELECT 1; SELECT 2; SELECT 3;';
        luminaCheckSqlStatus();
        return /3/.test(luminaSqlStatusText());
      });
      t('C 書き込む文には太鼓判を押さない', () => {
        // EXPLAIN に掛けられないものを緑にしない（判定できないものは数だけ）
        $('queryInput').value = "UPDATE v78_w SET bbb = 'z'";
        luminaCheckSqlStatus();
        return !/文法は通ります|syntax parses/.test(luminaSqlStatusText());
      });
      t('C 「実行せずに確認する」の説明が文に合わせて変わる', async () => {
        const btn = $('explainBtn');
        const ta = $('queryInput');
        ta.value = "DELETE FROM v78_w WHERE aaa = 'x'";
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 700));
        const write = btn.title;
        ta.value = 'SELECT * FROM v78_w';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 700));
        return write !== btn.title
            && /書き換える行|would change/.test(write);
      });
      t('C 取り消しが何を指すのかを言う', () => {
        // 編集欄の Ctrl+Z と同じ言葉で、指す先が違うのに見分けが付かなかった
        const en = typeof luminaGetLang === 'function' && luminaGetLang() === 'en';
        const want = en ? 'Undo the data change' : 'データを元に戻す';
        return i18nT('データを元に戻す') === want;
      });

      // ----------------------------------------------------------------
      // D. データ
      // ----------------------------------------------------------------
      t('D 見本の業務データを画面から入れられる', () => {
        const r = luminaLoadSampleData();
        if (r.error) return eq(r.error, '(no error)');
        return r.sales === 600 && r.payments === 587;
      });
      t('D 見本はわざと突き合わない（入金の無い受注 13 件）', () => {
        const c = q('SELECT COUNT(*) AS c FROM sales s LEFT JOIN payments p'
            + ' ON p.order_id = s.order_id WHERE p.order_id IS NULL').data[0].c;
        return expect(c, 13, '入金の無い受注');
      });
      t('D 見本は日本語の値を持つ', () => {
        const rows = q('SELECT DISTINCT region FROM sales').data;
        return rows.length >= 3 && rows.some(r => /[ぁ-んァ-ヶ一-龠]/.test(String(r.region)));
      });
      t('D 何度押しても同じ見本になる（種を固定）', () => {
        const a = q('SELECT SUM(qty) AS s FROM sales').data[0].s;
        luminaLoadSampleData();
        const b = q('SELECT SUM(qty) AS s FROM sales').data[0].s;
        return expect(b, a, '2 回目の合計');
      });
      t('D 書き出しの 6 通りに行き先が書いてある', () => {
        const btn = $('exportCsvBtn');
        return /Excel|表計算|spreadsheet/.test(btn.textContent);
      });
      t('D データ画面の札は意味でまとまっている', () => {
        // 「保存」の話が 2 枚に割れていることが読み取れなかった
        const strip = document.querySelector('#dataModal [role="tablist"]');
        return /残す|Keep in/.test(strip.textContent) && /出し入れ|Move/.test(strip.textContent);
      });
      t('D 結果の列から型の定義へ行ける', () => {
        $('queryInput').value = 'SELECT * FROM v78_w';
        runQuery();
        const b = document.querySelector('#resultsArea th[data-col="aaa"] .col-menu-btn');
        if (!b) return eq('col-menu-btn', '(missing)');
        b.click();
        const has = !!$('colStatsType');
        if (typeof closeColStats === 'function') closeColStats();
        return has;
      });

      // ----------------------------------------------------------------
      // E. 迷子にならない
      // ----------------------------------------------------------------
      t('E 設定は開いた瞬間に中身の名前が読める', () => {
        openModal('settingsModal');
        const names = [...document.querySelectorAll('.settingsTabBtn')].map(b => b.textContent.trim());
        closeAll();
        return names.length === 3;
      });
      t('E 設定の札で中身が入れ替わる', () => {
        openModal('settingsModal');
        document.querySelector('[data-pane="settingsPaneKeys"]').click();
        const keys = isOpen('settingsPaneKeys') && !isOpen('settingsPaneView');
        document.querySelector('[data-pane="settingsPaneView"]').click();
        const view = isOpen('settingsPaneView') && !isOpen('settingsPaneKeys');
        closeAll();
        return keys && view;
      });
      t('E 設定にキー操作が書いてある', () => {
        // 「設定にショートカットの記載が無い」がこの回の出発点のひとつ
        const pane = $('settingsPaneKeys');
        return /Ctrl \+ S|Ctrl \+ Enter/.test(pane.textContent);
      });
      t('E 表示の設定を既定へ戻せる', () => {
        $('densityChoice').querySelector('[data-density="tight"]').click();
        $('settingsResetBtn').click();
        return luminaRowDensity() === 'normal' && luminaThemePref() === 'auto';
      });
      t('E 開いている画面の名前がタブ名に出る', () => {
        const before = document.title;
        openModal('helpModal');
        const during = document.title;
        closeAll();
        return during !== before && during !== 'LuminaDB' && document.title === before;
      });
      t('E ブラウザの「戻る」で画面が閉じる', async () => {
        // 戻るボタンはこのページごと出て行っていた（書きかけの文を失う）
        openModal('helpModal');
        if (!luminaModalHistoryOn()) { closeAll(); return true; }   // 積めない置かれ方では対象外
        history.back();
        await new Promise(r => setTimeout(r, 400));
        const closed = !isOpen('helpModal');
        closeAll();
        return closed;
      });
      t('E 左の検索が保存したクエリも引く', () => {
        luminaSaveQuery('SELECT region, SUM(qty) FROM sales GROUP BY region', 'v78 地域別');
        const si = $('schemaSearch');
        si.value = 'v78 地域別';
        si.dispatchEvent(new Event('input', { bubbles: true }));
        const hit = [...document.querySelectorAll('#tableTree button')]
            .some(b => b.textContent.trim().startsWith('★'));
        si.value = '';
        si.dispatchEvent(new Event('input', { bubbles: true }));
        return hit;
      });
      t('E 結果と一覧へも読み飛ばせる', () => {
        // 編集欄へは飛べたが、結果と一覧へ戻る道が無かった
        return !!$('skipToResults') && !!$('skipToTables')
            && $('skipToResults').getAttribute('href') === '#resultsContainer';
      });

      // ----------------------------------------------------------------
      // F. 手応え
      // ----------------------------------------------------------------
      t('F 保存の進み具合に分母がある', () => {
        // 置き場は前から (done, total) を渡していたのに、受ける側が done しか見ていなかった
        const src = String(refreshStorageState);
        return /luminaSaveProgressTotal/.test(src);
      });
      t('F Markdown コピーも件数を言う', () => {
        return i18nT('Markdown 表 {0} 行', 3) !== 'Markdown 表 {0} 行';
      });
      t('F 作った表は一覧の中で光る', () => {
        q('DROP TABLE IF EXISTS v78_new');
        $('queryInput').value = 'CREATE TABLE v78_new (a INTEGER)';
        runQuery();
        const btn = document.querySelector('#tableTree .table-select-btn[data-table="v78_new"]');
        return !!btn;
      });
      t('F 光らせる相手が居なくても落ちない', () => {
        luminaFlashTable('v78_nosuch_table');
        return true;
      });

      // ----------------------------------------------------------------
      // G. 実行ログの窓
      // ----------------------------------------------------------------
      t('G 窓の大きさを覚える口がある', () => typeof luminaConsoleSize === 'function');
      t('G 置き場は広い画面と狭い画面で分ける', () => {
        // 1 つの値を使い回すと、広い画面の座標が狭い画面で端に貼り付く
        const src = String(luminaResetConsolePos);
        return /_narrow/.test(src);
      });
      t('G 元へ戻すと大きさも戻る', () => {
        const panel = $('consolePanel');
        panel.style.width = '600px';
        luminaResetConsolePos();
        return panel.style.width === '';
      });

      // ----------------------------------------------------------------
      // H. 安心して使う
      // ----------------------------------------------------------------
      t('H 初期化の確認に、消す前のバックアップの道がある', () => {
        // 実行の取り消し（5 段）は初期化を対象にしていない
        return !!$('clearBackupBtn') && !!$('clearBackupLine');
      });
      t('H バックアップを取っていなければ、そう言う', () => {
        localStorage.removeItem('lumina_last_backup');
        luminaRenderClearBackupLine();
        return /一度も取っていません|no backup has ever/.test($('clearBackupLine').textContent);
      });
      t('H バックアップを取った時刻を覚える', () => {
        luminaNoteBackup('v78.luminadb');
        const rec = luminaLastBackup();
        const ok = !!rec && typeof rec.at === 'number' && rec.what === 'v78.luminadb';
        luminaRenderClearBackupLine();
        const said = /最後のバックアップ|Last backup/.test($('lastBackupLine').textContent)
            || /最後のバックアップ|The last backup/.test($('clearBackupLine').textContent);
        localStorage.removeItem('lumina_last_backup');
        return ok && said;
      });

      // 後片付け
      q('DROP TABLE IF EXISTS v78_w');
      q('DROP TABLE IF EXISTS v78_empty');
      q('DROP TABLE IF EXISTS v78_new');
      closeAll();
      return T;
    }
