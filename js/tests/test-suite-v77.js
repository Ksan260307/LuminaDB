    // ============================================================================
    // [Test Suite v77] - 一般の利用者が最初に触るところ
    //
    //   SQL を書ける人には十分でも、**データを持っているだけの人**には
    //   入口が無い、という箇所をまとめて直した。その回帰。
    //
    //     A. 落とす   … 落とせる場所がデータ画面の奥だけだった。画面のどこへでも
    //     B. 貼る     … 表計算からコピーしたタブ区切りの受け口が無かった
    //     C. 振り分け … .xlsx を落としても黙って何も起きなかった
    //     D. 文言     … 「ファイルを選ぶ」が 2 つ並んでいて区別が付かない
    //
    //   DOM に触るのでブラウザでのみ実行される。
    //   test-suite.js の tests 配列へ getV77Tests() のスプレッドで合流する
    // ============================================================================
    function getV77Tests() {
      const { T, t, q, eq, expect } = makeTestKit('V77');

      // モーダルの開閉は class で見る。offsetParent は**ペインが非表示のとき
      // 常に null** になるので、見えているかの判定には使えない
      const isOpen = (id) => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); };
      const closeAll = () => ['csvModal', 'dataModal'].forEach(id => {
          if (typeof closeModal === 'function') closeModal(id);
      });
      const fileOf = (text, name, type) => new File([text], name, { type: type || 'text/csv' });
      const dtWith = (file) => { const d = new DataTransfer(); d.items.add(file); return d; };

      t('V77 fixture', () => { closeAll(); return !isOpen('csvModal'); });

      // ----------------------------------------------------------------
      // A. 画面のどこへでも落とせる
      // ----------------------------------------------------------------
      t('A 覆いは最初は出ていない', () =>
        document.getElementById('dropOverlay').classList.contains('hidden'));
      t('A ファイルを持ってきたら覆いが出る', () => {
        window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dtWith(fileOf('id\n1\n', 'a.csv')), bubbles: true, cancelable: true }));
        const shown = !document.getElementById('dropOverlay').classList.contains('hidden');
        // 空の drop で数え直しを終える（中身が無くても、落とせばドラッグは終わり）
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true }));
        return shown && document.getElementById('dropOverlay').classList.contains('hidden');
      });
      t('A 離れたら覆いは消える', () => {
        const dt = dtWith(fileOf('id\n1\n', 'a.csv'));
        window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
        window.dispatchEvent(new DragEvent('dragleave', { dataTransfer: dt, bubbles: true, cancelable: true }));
        return document.getElementById('dropOverlay').classList.contains('hidden');
      });
      t('A ファイル以外のドラッグでは出ない', () => {
        const d = new DataTransfer();
        d.setData('text/plain', 'ただの文字');
        window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: d, bubbles: true, cancelable: true }));
        return document.getElementById('dropOverlay').classList.contains('hidden');
      });
      // 取り込み画面はファイルを FileReader で読んでから開くので、**同期では見えない**
      const settle = (ms) => new Promise(r => setTimeout(r, ms || 400));
      t('A CSV を落とすと取り込み画面が開く', async () => {
        closeAll();
        luminaRouteDroppedFile(fileOf('id,name\n1,a\n2,b\n', 'v77.csv'));
        await settle();
        const opened = isOpen('csvModal');
        closeAll();
        return opened;
      });
      t('A 落としたあと覆いは残らない', () => {
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: dtWith(fileOf('id\n1\n', 'a.csv')), bubbles: true, cancelable: true }));
        const hidden = document.getElementById('dropOverlay').classList.contains('hidden');
        closeAll();
        return hidden;
      });

      // ----------------------------------------------------------------
      // B. 貼り付け — 受けてよい形だけを受ける
      // ----------------------------------------------------------------
      t('B 表計算のタブ区切りは表と見なす', () =>
        luminaLooksLikeTable('id\tname\n1\ta\n2\tb\n') === true);
      t('B カンマ区切りも表と見なす', () =>
        luminaLooksLikeTable('id,name\n1,a\n2,b\n') === true);
      t('B ただの文章は受けない', () =>
        luminaLooksLikeTable('これはただの文章です。表ではありません。') === false);
      t('B 1 行だけなら受けない', () =>
        luminaLooksLikeTable('id,name') === false);
      t('B 1 列だけなら受けない', () =>
        luminaLooksLikeTable('a\nb\nc\n') === false);
      t('B SQL を貼っても受けない', () =>
        luminaLooksLikeTable('SELECT * FROM users WHERE id = 1') === false);
      t('B 列数が揃わない貼り付けは受けない', () =>
        luminaLooksLikeTable('a,b,c\n1\n2\n3\n') === false);
      t('B 貼ると取り込み画面が開く', async () => {
        closeAll();
        document.body.focus();
        const cd = new DataTransfer();
        cd.setData('text/plain', '商品\t個数\nりんご\t3\nみかん\t5\n');
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cd, bubbles: true, cancelable: true }));
        await settle();
        const opened = isOpen('csvModal');
        closeAll();
        return opened;
      });
      t('B エディタの中で貼っても邪魔しない', async () => {
        closeAll();
        const ta = document.getElementById('queryInput');
        ta.focus();
        const cd = new DataTransfer();
        cd.setData('text/plain', 'a\tb\n1\t2\n3\t4\n');
        ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cd, bubbles: true, cancelable: true }));
        await settle();
        return !isOpen('csvModal');
      });

      // ----------------------------------------------------------------
      // C. 読めないものは、黙らずに理由を言う
      // ----------------------------------------------------------------
      const toastText = () => {
        const el = document.getElementById('toastMsg');
        return el && !el.classList.contains('hidden') ? el.textContent : '';
      };
      t('C .xlsx は CSV で保存し直すよう言う', () => {
        luminaRouteDroppedFile(fileOf('x', '売上.xlsx', ''));
        return /CSV（コンマ区切り）|CSV \(comma delimited\)/.test(toastText());
      });
      t('C 知らない拡張子も理由を言う', () => {
        luminaRouteDroppedFile(fileOf('x', 'photo.png', 'image/png'));
        return /photo\.png/.test(toastText());
      });
      t('C 読めないものでは取り込み画面を開かない', () => !isOpen('csvModal'));

      // ----------------------------------------------------------------
      // D. 文言 — 同じ名前のボタンが 2 つ並ばない
      // ----------------------------------------------------------------
      t('D SQL と CSV のボタン名が違う', () => {
        const a = document.getElementById('importSqlBtn');
        const b = document.getElementById('csvChooseBtn');
        return a && b && a.textContent.trim() !== b.textContent.trim();
      });
      t('D 表名の規則が入力の前に書いてある', () => {
        const h = document.getElementById('csvDestNameHint');
        return !!h && /英数字|Letters/.test(h.textContent);
      });
      t('D 名前の欄がその説明と結ばれている', () => {
        const i = document.getElementById('csvDestName');
        return i && i.getAttribute('aria-describedby') === 'csvDestNameHint';
      });

      // ----------------------------------------------------------------
      // E. 取り込んだら、そのまま見せる
      // ----------------------------------------------------------------
      t('E 取り込み後にその表が開く', () => {
        q('DROP TABLE IF EXISTS v77_imp');
        const r = LuminaDB.importCSV('pid,label\n1,alpha\n2,beta\n', 'v77_imp', { create: true });
        if (r.error) return eq(r.error, '(no error)');
        return q('SELECT COUNT(*) AS c FROM v77_imp').data[0].c === 2;
      });


      // ----------------------------------------------------------------
      // F. 初めて開いた人へ出す帯
      // ----------------------------------------------------------------
      t('F 帯がある', () => !!document.getElementById('firstRunStrip'));
      t('F 3 つの入口がそろっている', () => {
        const ids = ['firstRunImport', 'firstRunSample', 'firstRunHelp'];
        return ids.every(id => !!document.getElementById(id));
      });
      t('F 閉じる印がある', () => !!document.getElementById('firstRunClose'));
      t('F 出し直せる（検査用の口）', () => typeof window.luminaResetFirstRun === 'function');
      t('F 閉じたら覚える', () => {
        luminaResetFirstRun();
        const strip = document.getElementById('firstRunStrip');
        const shownBefore = !strip.classList.contains('hidden');
        document.getElementById('firstRunClose').click();
        const hiddenAfter = strip.classList.contains('hidden');
        return shownBefore && hiddenAfter && luminaFirstRunSeen() === true;
      });
      t('F どこへも送らないことを最初に言う', () => {
        const s = document.getElementById('firstRunStrip');
        return /ブラウザの中だけ|inside your browser/.test(s.textContent);
      });

      // ----------------------------------------------------------------
      // G. 名前で何が起きるかが読めること
      //
      // v1.52 まではここで逆を求めていた（「実行計画」「ワーカー」「ER図」を
      // ボタンの名前に出さず、title へ逃がす）。そのぶん名前のほうが
      // 「試し読み」「裏で実行」「つながり図」という独自語になり、
      // **何ができるのか一目で判らない**という状態になっていた。
      // いまは逆で、名前のほうに通る言葉を置き、説明を 1 行添える
      // ----------------------------------------------------------------
      const nameOf = (id) => { const e = document.getElementById(id); return e ? e.textContent.trim() : ''; };
      t('G 実行せずに確認する側は、実行計画のことだと言う', () => {
        const b = document.getElementById('explainBtn');
        return /実行せずに確認|Check without running/.test(nameOf('explainBtn'))
            && /実行計画|query plan/i.test(nameOf('explainBtn'))
            && /実行計画|execution plan|query plan/i.test(b.title);
      });
      t('G 裏で走ることは「バックグラウンド」と言う（ワーカーは title へ）', () => {
        const b = document.getElementById('bgRunBtn');
        return /バックグラウンド|background/i.test(nameOf('bgRunBtn'))
            && !/ワーカー|Worker/.test(nameOf('bgRunBtn'))
            && /ワーカー|Worker/.test(b.title);
      });
      t('G つながり図・スキーマ図ではなく ER 図と呼ぶ', () => {
        const b = document.getElementById('openErBtn');
        const head = document.getElementById('erModalTitle');
        return /^ER/.test(nameOf('openErBtn')) && /ER/.test(b.title)
            && /ER/.test(head.textContent)
            && !/つながり図|スキーマ図/.test(nameOf('openErBtn') + head.textContent);
      });
      t('G 実行のしかたの残り 2 つは「実行」の隣のメニューの中', () => {
        const menu = document.getElementById('runMenu');
        return !!menu && menu.classList.contains('hidden')
            && ['explainBtn', 'bgRunBtn'].every(id => {
                const e = document.getElementById(id);
                return !!e && e.closest('#runMenu') === menu;
            });
      });
      t('G トランザクションは畳んである', () => {
        const d = document.getElementById('txnDetails');
        return !!d && d.tagName === 'DETAILS' && !d.open
            && /トランザクション|Transaction/.test(d.querySelector('summary').textContent);
      });
      t('G 畳んでも中の 3 つは在る', () =>
        ['txnBeginBtn', 'txnCommitBtn', 'txnRollbackBtn'].every(id => !!document.getElementById(id)));

      // ----------------------------------------------------------------
      // H. 初回のエディタは 1 文だけ
      // ----------------------------------------------------------------
      t('H 初回の文に JOIN を入れない', () => {
        const sql = typeof firstRunSql === 'function' ? firstRunSql() : '';
        return sql.indexOf('JOIN') === -1 && /SELECT \* FROM/.test(sql);
      });
      t('H 何をすれば結果が出るかを書いてある', () => {
        const sql = typeof firstRunSql === 'function' ? firstRunSql() : '';
        return /Ctrl \+ Enter/.test(sql);
      });

      // ----------------------------------------------------------------
      // I. 危ない実行のあと、何が起きたかが画面に残る
      //
      //   警告はトーストと（既定で閉じている）コンソールにしか出ていなかった。
      //   トーストを閉じたら、**何が起きたかの記録が画面から消える**
      // ----------------------------------------------------------------
      const warnBox = () => document.getElementById('resultWarnings');
      const warnShown = () => { const e = warnBox(); return !!e && !e.classList.contains('hidden'); };
      const runUi = (sql) => {
        const ta = document.getElementById('queryInput');
        ta.value = sql;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof runQuery === 'function') runQuery();
      };

      t('I 注意の置き場がある', () => !!warnBox());
      t('I WHERE なしの UPDATE で注意が出る', () => {
        q('DROP TABLE IF EXISTS v77_w');
        q('CREATE TABLE v77_w (a INT)');
        q('INSERT INTO v77_w VALUES (1),(2),(3)');
        runUi('UPDATE v77_w SET a = 0');
        return warnShown() && /NO_WHERE/.test(warnBox().textContent);
      });
      t('I 何行が対象になったかを書いてある', () =>
        /3/.test(warnBox().textContent));
      t('I 注意の出ない実行では消える', () => {
        runUi('SELECT * FROM v77_w');
        return !warnShown();
      });
      t('I WHERE ありなら出ない', () => {
        q('INSERT INTO v77_w VALUES (7)');
        runUi('UPDATE v77_w SET a = 1 WHERE a = 7');
        return !warnShown();
      });

      // ----------------------------------------------------------------
      // J. 表ごと消したときも戻せる
      //
      //   外部キーで参照されている表は engine が断るが、**参照されていない表は
      //   確認なしに消える**。1 秒後には自動保存が確定させる
      // ----------------------------------------------------------------
      t('J DROP TABLE は退避の対象', () => {
        const f = typeof luminaIsUnguardedDml === 'function' ? luminaIsUnguardedDml : null;
        // 内部関数なので、ふるまいで確かめる（消して、戻して、行が戻ること）
        q('DROP TABLE IF EXISTS v77_d');
        q('CREATE TABLE v77_d (a INT)');
        q('INSERT INTO v77_d VALUES (1),(2),(3)');
        runUi('DROP TABLE v77_d');
        const gone = !!q('SELECT COUNT(*) AS c FROM v77_d').error;
        const undo = [...document.querySelectorAll('#toastMsg button')]
            .find(b => /元に戻す|Undo/.test(b.textContent || ''));
        if (undo) undo.click();
        const back = q('SELECT COUNT(*) AS c FROM v77_d');
        const restored = !back.error && back.data[0].c === 3;
        q('DROP TABLE IF EXISTS v77_d');
        return gone && restored;
      });

      // ----------------------------------------------------------------
      // K. いまどの表を見ているか
      // ----------------------------------------------------------------
      t('K 印を付ける口がある', () => typeof window.luminaMarkActiveTable === 'function');
      t('K 押した表に aria-current が付く', () => {
        const btns = [...document.querySelectorAll('#tableTree .table-select-btn')];
        if (btns.length < 2) return true;      // 表が 1 つしかなければ意味が無い
        luminaMarkActiveTable(btns[1].dataset.table);
        const marked = btns.filter(b => b.getAttribute('aria-current') === 'true');
        return marked.length === 1 && marked[0] === btns[1];
      });
      t('K 描き直しても印が残る', () => {
        const btns = [...document.querySelectorAll('#tableTree .table-select-btn')];
        if (btns.length < 2) return true;
        const want = btns[1].dataset.table;
        luminaMarkActiveTable(want);
        renderTree();
        const now = [...document.querySelectorAll('#tableTree .table-select-btn')]
            .find(b => b.getAttribute('aria-current') === 'true');
        return !!now && now.dataset.table === want;
      });

      // ----------------------------------------------------------------
      // L. エラーは日本語で意味を先に言う
      // ----------------------------------------------------------------
      t('L 説明が英語の本文より先に出る', () => {
        runUi('SELECT * FROM v77_nosuch');
        const area = document.getElementById('resultsArea');
        const txt = area.textContent;
        const jp = txt.indexOf('表の名前が違うか');
        const en = txt.indexOf("Table 'v77_nosuch' not found");
        return jp !== -1 && en !== -1 && jp < en;
      });


      // ----------------------------------------------------------------
      // M. 取り消しは 1 段ではなく積む
      //
      //   危ない文を 2 つ続けて流すと、1 段だけでは 1 つ目の退避が
      //   2 つ目に上書きされ、**最初の DELETE にはもう戻れない**。
      //   慌てているときほど続けて流すので、そこが効かないのは痛い
      // ----------------------------------------------------------------
      t('M 積まれた数が判る', () => typeof window.luminaUndoDepth === 'function');
      t('M 2 つ続けて流しても、両方戻せる', () => {
        q('DROP TABLE IF EXISTS v77_ua'); q('DROP TABLE IF EXISTS v77_ub');
        q('CREATE TABLE v77_ua (x INT)'); q('CREATE TABLE v77_ub (y INT)');
        q('INSERT INTO v77_ua VALUES (1),(2)');
        q('INSERT INTO v77_ub VALUES (7),(8),(9)');
        runUi('DELETE FROM v77_ua');
        runUi('DELETE FROM v77_ub');
        const depth = luminaUndoDepth();
        const cnt = (nm) => { const r = q('SELECT COUNT(*) AS c FROM ' + nm); return r.error ? -1 : r.data[0].c; };
        const emptied = cnt('v77_ua') === 0 && cnt('v77_ub') === 0;
        // トーストのボタンではなく、その裏の口を直に呼ぶ。
        // トーストは待ち行列と時間で出入りするので、検査の中では当てにできない
        const clickUndo = () => luminaRestoreUndo();
        clickUndo();
        const step1 = cnt('v77_ub') === 3 && cnt('v77_ua') === 0;
        clickUndo();
        const step2 = cnt('v77_ua') === 2;
        q('DROP TABLE IF EXISTS v77_ua'); q('DROP TABLE IF EXISTS v77_ub');
        return depth >= 2 && emptied && step1 && step2;
      });
      t('M 戻し切れる（空でもう一度呼んでも落ちない）', () => {
        // ここまでの節でも危ない文を流しているので、残りをぜんぶ戻す。
        // 上限は 20 回（無限に回らないように）
        for (let i = 0; i < 20 && luminaUndoDepth() > 0; i++) luminaRestoreUndo();
        const empty = luminaUndoDepth() === 0;
        luminaRestoreUndo();          // 空でもう一度。落ちないこと
        return empty && luminaUndoDepth() === 0;
      });

      // ----------------------------------------------------------------
      // N. 結果バーは、よく使うもの以外を畳む
      // ----------------------------------------------------------------
      // v1.53: <details> をやめて、行の上に浮くメニューへ変えた。
      // <details> は開くとその場で横に伸びるので、幅が足りない行では
      // summary と中身が別の段に分かれ、隣の項目まで押し出していた
      t('N その他が畳んである', () => {
        const menu = document.getElementById('resultMoreMenu');
        const btn = document.getElementById('resultMoreBtn');
        return !!menu && !!btn && menu.classList.contains('hidden')
            && btn.getAttribute('aria-expanded') === 'false';
      });
      t('N その他を開いても行の高さが変わらない', () => {
        const bar = document.getElementById('resultActions');
        const menu = document.getElementById('resultMoreMenu');
        const btn = document.getElementById('resultMoreBtn');
        const before = bar.getBoundingClientRect().height;
        btn.click();
        const opened = !menu.classList.contains('hidden');
        const after = bar.getBoundingClientRect().height;
        btn.click();
        return opened && Math.abs(after - before) <= 1;
      });
      t('N 畳んでも中の 5 つは在る', () =>
        ['pinResultBtn', 'diffResultBtn', 'openHistoryBtn', 'openPaletteBtn', 'openShortcutsBtn']
          .every(id => !!document.getElementById(id)));
      t('N よく使うものは畳まれていない', () =>
        ['resultFilter', 'exportMenuBtn', 'addRowBtn', 'delRowBtn']
          .every(id => { const e = document.getElementById(id); return !!e && !e.closest('#resultMoreMenu'); }));

      // ----------------------------------------------------------------
      // O. パレットの語が、ボタンの名前と揃っている
      // ----------------------------------------------------------------
      t('O 改名した語がパレットにも入っている', () => {
        const src = typeof palCommands === 'function' ? String(palCommands) : '';
        return /バックグラウンドで実行/.test(src) && /実行せずに確認/.test(src) && /ER 図/.test(src);
      });
      t('O 前からの語でも探せる（keywords に残す）', () => {
        const src = typeof palCommands === 'function' ? String(palCommands) : '';
        // 「試し読み」「裏」「つながり」は v1.53 で名前から外した語。
        // 覚えている人がパレットで引けなくなると、移した意味が無い
        return /ワーカー/.test(src) && /実行計画/.test(src) && /データ辞書/.test(src)
            && /試し読み/.test(src) && /裏/.test(src) && /つながり/.test(src);
      });


      // ----------------------------------------------------------------
      // P. 左上を片付ける — 毎回は触らないものは「設定」へ
      // ----------------------------------------------------------------
      t('P 見出しの右は 2 つだけ', () => {
        const head = document.querySelector('aside header');
        const names = [...head.querySelectorAll('button')].map(b => b.textContent.trim());
        return names.length === 2;
      });
      t('P 設定の入口がある', () => !!document.getElementById('openSettingsBtn'));
      t('P 言語・配色・データは設定の中へ移った', () =>
        ['langToggle', 'themeChoice', 'openDataBtn']
          .every(id => { const e = document.getElementById(id); return !!e && !!e.closest('#settingsModal'); }));
      t('P データへの道は塞がっていない（保存状態の行）', () => {
        const line = document.getElementById('storageStateLine');
        return !!line && line.tagName === 'BUTTON' && !line.closest('#settingsModal');
      });
      t('P 配色は「いまどれか」が判る', () => {
        if (typeof luminaRefreshSettings === 'function') luminaRefreshSettings();
        const on = [...document.querySelectorAll('#themeChoice [data-theme-pref]')]
            .filter(b => b.getAttribute('aria-pressed') === 'true');
        return on.length === 1 && on[0].dataset.themePref === luminaThemePref();
      });
      t('P 配色を選ぶと変わる', () => {
        const before = luminaThemePref();
        document.querySelector('#themeChoice [data-theme-pref="dark"]').click();
        const now = luminaThemePref();
        luminaSetTheme(before);
        if (typeof luminaRefreshSettings === 'function') luminaRefreshSettings();
        return now === 'dark';
      });
      t('P 表示言語も「いまどちらか」が判る', () => {
        if (typeof luminaRefreshSettings === 'function') luminaRefreshSettings();
        const on = [...document.querySelectorAll('#langToggle [data-lang]')]
            .filter(b => b.getAttribute('aria-pressed') === 'true');
        return on.length === 1 && on[0].dataset.lang === luminaGetLang();
      });
      t('P 回すほうのボタンは残してある（パレットが指している）', () => {
        const b = document.getElementById('themeToggle');
        return !!b && b.getAttribute('aria-hidden') === 'true';
      });

      // ----------------------------------------------------------------
      // P2. キー操作の一覧は「設定」の中にあり、別モーダルではない
      //
      // v1.53 まで、一覧は #shortcutModal という別のモーダルだった。
      // 設定の中の「全部の一覧を開く」から開くと、**設定の裏に出た**
      // ——どのモーダルも z-50 で、設定は HTML の末尾にあるため
      // ----------------------------------------------------------------
      t('P2 別モーダルは残っていない', () => !document.getElementById('shortcutModal'));
      t('P2 一覧はキー操作の札の中に全部ある', () => {
        const pane = document.getElementById('settingsPaneKeys');
        if (!pane) return false;
        const txt = pane.textContent;
        // 以前 #shortcutModal にしか無かったもの
        return ['Ctrl + Shift + Enter', 'Ctrl + Alt + W', 'PageUp / PageDown', 'Ctrl + Shift + E']
            .every(k => txt.includes(k))
            && !pane.querySelector('[data-opens]');   // 「開く」ボタンはもう要らない
      });
      t('P2 ? でキー操作の札が開く', () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
        const ok = !document.getElementById('settingsModal').classList.contains('hidden')
            && !document.getElementById('settingsPaneKeys').classList.contains('hidden');
        closeModal('settingsModal');
        return ok;
      });

      // ----------------------------------------------------------------
      // P3. モーダルの前後関係は「開いた順」で決まる
      //
      // 位置が同じで z-index も同じなら、**後に書いてあるほうが手前**になる。
      // 設定（HTML の末尾）から データ画面 を開くと、開いたばかりのほうが
      // 設定の裏に回り、押した本人には何も起きていないように見えていた
      // ----------------------------------------------------------------
      t('P3 あとから開いたモーダルが手前に来る', () => {
        openModal('settingsModal');
        openModal('dataModal');
        const s = Number(document.getElementById('settingsModal').style.zIndex || 0);
        const d = Number(document.getElementById('dataModal').style.zIndex || 0);
        closeModal('dataModal');
        closeModal('settingsModal');
        return d > s && s >= 50;
      });
      t('P3 閉じたら z-index の指定は外れる', () => {
        openModal('settingsModal');
        closeModal('settingsModal');
        return document.getElementById('settingsModal').style.zIndex === '';
      });

      // ----------------------------------------------------------------
      // Q. 実行ログの窓 — 動かせる / 出さないでおける
      // ----------------------------------------------------------------
      t('Q つまみで動かせる', () => {
        const panel = document.getElementById('consolePanel');
        const handle = panel.querySelector('.cursor-move');
        return !!handle;
      });
      t('Q 置いた場所を覚え、元へも戻せる', () => {
        toggleConsole(true);
        const start = luminaConsolePos();
        const panel = document.getElementById('consolePanel');
        const handle = panel.querySelector('.cursor-move');
        const r0 = panel.getBoundingClientRect();
        const ev = (type, x, y) => handle.dispatchEvent(
            new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, pointerId: 9 }));
        ev('pointerdown', r0.left + 30, r0.top + 8);
        ev('pointermove', r0.left + 120, r0.top + 40);
        ev('pointerup', r0.left + 120, r0.top + 40);
        // 置き場は画面の広さで分かれている（広い画面と狭い画面では置きたい場所が違う）。
        // 検査用の窓は 758px 幅で開くので、決め打ちで読むと**必ず空**になる
        const saved = (() => { try { return localStorage.getItem(luminaConsolePosKey()); } catch (e) { return null; } })();
        luminaResetConsolePos();
        const back = luminaConsolePos();
        toggleConsole(false);
        return !!saved && back.left === start.left && back.top === start.top;
      });
      t('Q 画面の外へは出さない', () => {
        toggleConsole(true);
        const panel = document.getElementById('consolePanel');
        const handle = panel.querySelector('.cursor-move');
        const r0 = panel.getBoundingClientRect();
        const ev = (type, x, y) => handle.dispatchEvent(
            new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, pointerId: 8 }));
        ev('pointerdown', r0.left + 30, r0.top + 8);
        ev('pointermove', -5000, -5000);
        ev('pointerup', -5000, -5000);
        const p = luminaConsolePos();
        luminaResetConsolePos();
        toggleConsole(false);
        return p.left >= 0 && p.top >= 0;
      });
      t('Q 入口を出さない設定にできる', () => {
        const cb = document.getElementById('consoleVisiblePref');
        const el = document.getElementById('consoleLauncher');
        logConsole('info', 'v77 probe');
        cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
        const hidden = el.classList.contains('hidden');
        cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
        const backAgain = !el.classList.contains('hidden');
        return hidden && backAgain;
      });
      t('Q 隠していても開ける（行き止まりにしない）', () => {
        const cb = document.getElementById('consoleVisiblePref');
        cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
        toggleConsole(true);
        const open = !document.getElementById('consolePanel').classList.contains('hidden');
        toggleConsole(false);
        cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
        return open;
      });

      q('DROP TABLE IF EXISTS v77_w');
      closeAll();
      q('DROP TABLE IF EXISTS v77_imp');
      return T;
    }
