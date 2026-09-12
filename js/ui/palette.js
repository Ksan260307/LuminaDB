    // ============================================================================
    // [Command Palette] - 打った言葉から、機能とデータへまとめて辿り着く（Ctrl+K）
    //
    //   機能が増えるにつれ、入口がサイドバー・上部ツールバー・結果バー・
    //   7 枚のモーダル・コンソール・ツリーの右クリックへ散っていった。
    //   ショートカット一覧が 18 行あるのはその症状で、**知っている人しか使えない**。
    //
    //   ここは 1 つの検索欄から
    //     ・表        … 中身を見る / 件数 / DDL / 列プロファイル / スキーマ編集
    //     ・操作      … 実行・整形・保存・書き出し・ER 図・辞書・テーマ…
    //     ・保存済み  … 名前を付けて残したクエリ
    //     ・履歴      … 直近に実行したもの
    //     ・例文      … ヘルプに載っている動く例
    //   を横断して出す。**候補の中身は既存の機能をそのまま呼ぶだけ**で、
    //   ここが独自にやることは「探して並べる」ことだけに留めてある。
    // ============================================================================

    // 種別ごとの並び順（小さいほど上）。同点のときの見え方をここで決める
    const PAL_GROUP_ORDER = { command: 0, table: 1, saved: 2, history: 3, help: 4 };
    const PAL_MAX = 60;             // 出す件数の上限（これ以上は読み切れない）
    const PAL_HISTORY = 30;         // 履歴から拾う件数
    const PAL_HELP_LIMIT = 25;      // 例文から拾う件数（全部で 600 近くある）

    let palItems = [];              // いま出ている候補
    let palIndex = 0;               // 選択中の位置

    // ------------------------------------------------------------------
    // 当たり判定
    //
    // 部分一致だけだと「sel u」で 'SELECT ... users' に当たらない。
    // 飛び飛びの一致（部分列）まで見て、連続しているほど・前の方で当たるほど
    // 高い点にする。点が付かなければ候補から落とす
    // ------------------------------------------------------------------
    function palScore(text, query) {
        if (!query) return 1;
        const hay = text.toLowerCase();
        const q = query.toLowerCase();
        const at = hay.indexOf(q);
        // 連続した一致は文句なしに強い。先頭からなら更に上へ
        if (at !== -1) return 1000 - at * 2 + (at === 0 ? 200 : 0);
        let i = 0, score = 0, streak = 0;
        for (let h = 0; h < hay.length && i < q.length; h++) {
            if (hay[h] === q[i]) {
                streak++;
                score += 6 + streak * 2 - Math.min(h, 40) * 0.1;
                i++;
            } else {
                streak = 0;
            }
        }
        return i === q.length ? score : 0;
    }

    function palAddScore(item, query) {
        // 見出しで当たるのがいちばん強い。補助の語（表名・SQL 本文）は割り引く
        const a = palScore(item.label, query);
        const b = item.keywords ? palScore(item.keywords, query) * 0.4 : 0;
        return Math.max(a, b);
    }

    // ------------------------------------------------------------------
    // 候補の材料
    // ------------------------------------------------------------------
    // 操作コマンド。**すべて既存の関数を呼ぶだけ**にしてある
    // （ここに固有の処理を書き始めると、パレット経由と画面経由で挙動がずれる）
    function palCommands() {
        const has = (fn) => typeof window[fn] === 'function';
        const list = [
            { label: i18nT('実行'), hint: 'Ctrl+Enter', run: () => runQueryFromUi(undefined, true) },
            { label: i18nT('エディタ全体を実行'), hint: 'Ctrl+Shift+Enter', run: () => runQueryFromUi() },
            { label: i18nT('バックグラウンドで実行する（画面が固まらない）'), keywords: 'worker ワーカー background 別スレッド 裏', hint: 'Ctrl+Alt+Enter', run: () => runQueryInWorker() },
            { label: i18nT('実行せずに確認する（実行計画・書き換わる行）'), keywords: 'explain 実行計画 plan dry run 試し読み', hint: 'Ctrl+Shift+E', run: () => explainCurrent() },
            { label: i18nT('SQL を整形'), hint: 'Ctrl+Shift+F', run: () => applyFormat() },
            { label: i18nT('クエリに名前を付けて残す'), hint: 'Ctrl+Shift+K', run: () => saveCurrentQuery() },
            { label: i18nT('共有リンクをコピー'), keywords: 'share url link', run: () => copyShareLink() },
            { label: i18nT('列一覧を開く'), keywords: 'dictionary schema column comment データ辞書 辞書', run: () => openDictionary() },
            { label: i18nT('集計を開く'), keywords: 'pivot crosstab group by クロス集計 ピボット 集計', run: () => openPivot() },
            { label: i18nT('新しい表を作る'), keywords: 'create table new', run: () => openNewTableEditor('new_table') },
            { label: i18nT('CSV を取り込む'), keywords: 'csv import 取り込み', run: () => openDataModal('dataPaneImport') },
            { label: i18nT('実行時間を見る（遅いクエリ）'), keywords: 'profile slow performance', run: () => openPerf() },
            // 読み取り専用は「うっかり書き換えない」ための錠。
            // 印（#readOnlyBadge）は出るのに、掛ける手立ては SQL か JS API だけだった
            { label: db.readOnly ? i18nT('読み取り専用を解除する') : i18nT('読み取り専用にする（書き込みを断る）'),
              keywords: 'readonly read only lock 読み取り 専用 錠',
              run: () => {
                  const next = !db.readOnly;
                  const r = db.executeQuery(`SET read_only = ${next ? 'ON' : 'OFF'}`);
                  if (r.error) { showToast(i18nT('切り替えられませんでした: {0}', r.error), true); return; }
                  if (typeof refreshReadOnlyBadge === 'function') refreshReadOnlyBadge();
                  if (typeof luminaSyncEditableWithLock === 'function') luminaSyncEditableWithLock();
                  showToast(next ? i18nT('読み取り専用にしました。書き込む文は断ります。')
                                 : i18nT('読み取り専用を解除しました。'));
              } },
            { label: i18nT('エディタ内を検索'), hint: 'Ctrl+F', run: () => luminaOpenFind(false) },
            { label: i18nT('エディタ内を置換'), hint: 'Ctrl+H', run: () => luminaOpenFind(true) },
            { label: i18nT('いまの結果をピン留めする'), keywords: 'pin diff compare 留める', run: () => luminaPinResult() },
            { label: i18nT('ピン留めした結果と比べる'), keywords: 'diff compare 留めた', run: () => luminaRunDiff() },
            { label: i18nT('レポート (HTML) を書き出す'), keywords: 'report html export', run: () => luminaDownloadReport() },
            { label: i18nT('ER 図を開く'), keywords: 'er diagram foreign key 関係 つながり スキーマ図', run: () => { if (has('openEr')) openEr(); } },
            { label: i18nT('ヘルプを開く'), keywords: 'help reference command function 例文 コマンド 関数 リファレンス', run: () => openModal('helpModal') },
            { label: i18nT('クエリ履歴を開く'), run: () => { document.getElementById('openHistoryBtn').click(); } },
            { label: i18nT('データ画面（保存 / 読み込み / 入出力）'), hint: 'Ctrl+Shift+D', run: () => openDataModal('dataPaneBrowser') },
            { label: i18nT('このブラウザへ保存'), hint: 'Ctrl+S', run: () => flushAutoSave() },
            { label: i18nT('ファイルへ保存'), hint: 'Ctrl+Shift+S', run: () => saveDbToFile(true) },
            { label: i18nT('ファイルを開く'), keywords: 'open file luminadb', run: () => openDbFromFile() },
            { label: i18nT('結果を表で見る'), keywords: 'table grid', run: () => setResultView('table') },
            { label: i18nT('結果をグラフで見る'), keywords: 'chart graph bar line pie', run: () => setResultView('chart') },
            { label: i18nT('結果を CSV で書き出す'), run: () => { document.getElementById('exportCsvBtn').click(); } },
            { label: i18nT('結果を Markdown でコピー'), run: () => { document.getElementById('copyMdBtn').click(); } },
            { label: i18nT('実行ログの開閉'), keywords: 'console コンソール ログ', hint: 'Ctrl+`', run: () => { if (has('toggleConsole')) toggleConsole(); } },
            { label: i18nT('新しいエディタタブ'), hint: 'Ctrl+Alt+T', run: () => addTab('') },
            { label: i18nT('表示テーマを切り替える'), keywords: 'theme dark light 暗い 明るい', run: () => cycleTheme() },
            { label: i18nT('表示テーマ: 自動（OS の設定に従う）'), keywords: 'theme auto', run: () => luminaSetTheme('auto') },
            { label: i18nT('表示テーマ: 明るい配色'), keywords: 'theme light', run: () => luminaSetTheme('light') },
            { label: i18nT('表示テーマ: 暗い配色'), keywords: 'theme dark', run: () => luminaSetTheme('dark') },
            { label: i18nT('表示言語: 日本語'), keywords: 'language japanese ja', run: () => setLang('ja') },
            { label: i18nT('表示言語: English'), keywords: 'language english en', run: () => setLang('en') },
            { label: i18nT('キーボードショートカット'), hint: '?', keywords: 'shortcut keys キー操作 一覧', run: () => { if (has('luminaOpenShortcutList')) luminaOpenShortcutList(); else openModal('settingsModal'); } },
            // 取り消しはトーストのボタンにしか無く、閉じたあとは
            // **積んであるのに呼ぶ手段が無い**状態だった
            { label: i18nT('直前の書き換えを取り消す（表の中身）'), keywords: 'undo restore rollback 取り消し 戻す',
              run: () => { if (has('luminaRestoreUndo')) luminaRestoreUndo(); } },
            // 値だけ差し替えて同じ集計を回す書き方。使い始めるまで
            // 帯が出ないので、**あることを知る機会が無かった**
            { label: i18nT('値を差し替えて実行する書き方を見る（パラメータ）'), keywords: 'parameter placeholder : ? 差し替え',
              run: () => {
                  const sql = [
                      i18nT('-- :name と書くと、実行のたびに値を差し替えられます'),
                      i18nT('-- 下の帯に入力欄が出るので、そこへ入れてから実行してください'),
                      'SELECT * FROM users WHERE id = :id;'
                  ].join('\n');
                  if (has('loadIntoEditor')) loadIntoEditor(sql);
              } },
            { label: i18nT('設定を開く'), keywords: 'settings preferences 設定 言語 配色',
              run: () => openModal('settingsModal') },
        ];
        return list.map(c => Object.assign({ group: 'command' }, c));
    }

    function palTables() {
        const out = [];
        Object.keys(db.tables).forEach(tbl => {
            const t = db.tables[tbl];
            if (t.isTemp) return;
            const rows = (t.rowCount || 0).toLocaleString();
            const cols = Object.keys(t.cols).join(' ');
            out.push({
                group: 'table', label: tbl,
                hint: i18nT('{0} 行 — 先頭 100 行を見る', rows),
                keywords: cols,
                run: () => { loadIntoEditor(`SELECT * FROM ${tbl} LIMIT 100`); runQuery(); }
            });
            out.push({
                group: 'table', label: i18nT('{0} の列プロファイル', tbl), keywords: cols,
                run: () => { if (typeof openProfile === 'function') openProfile(tbl); }
            });
            out.push({
                group: 'table', label: i18nT('{0} のスキーマを編集', tbl), keywords: cols,
                run: () => openSchemaEditor(tbl)
            });
            out.push({
                group: 'table', label: i18nT('{0} の DDL', tbl), keywords: 'create table ddl ' + cols,
                run: () => { loadIntoEditor(`SHOW CREATE TABLE ${tbl}`); runQuery(); }
            });
        });
        Object.keys(db.views || {}).forEach(v => {
            out.push({
                group: 'table', label: v, hint: i18nT('ビュー'),
                run: () => { loadIntoEditor(`SELECT * FROM ${v} LIMIT 100`); runQuery(); }
            });
        });
        return out;
    }

    function palSaved() {
        return (typeof luminaSavedQueries === 'function' ? luminaSavedQueries() : []).map(rec => ({
            group: 'saved', label: rec.name, keywords: rec.sql,
            hint: rec.sql.replace(/\s+/g, ' ').slice(0, 60),
            run: () => { loadIntoEditor(rec.sql); els.query.focus(); }
        }));
    }

    function palHistory() {
        const h = (typeof loadQueryHistory === 'function' ? loadQueryHistory() : []).slice().reverse();
        return h.slice(0, PAL_HISTORY).map(sql => ({
            group: 'history', label: sql.replace(/\s+/g, ' ').slice(0, 90), keywords: sql,
            run: () => { setQueryValue(sql); els.query.focus(); }
        }));
    }

    // 例文は数が多い（600 近い）ので、何か打たれているときだけ混ぜる。
    // 空の状態で出すと、他の種別が全部押し流される
    function palHelp(query) {
        if (!query || typeof helpData === 'undefined') return [];
        const tbl = (document.getElementById('helpTableSelect') || {}).value || 'users';
        const out = [];
        for (const group of helpData) {
            for (const cmd of group.cmds) {
                const sql = i18nT(cmd.sql).replace(/\{table\}/g, tbl);
                out.push({
                    group: 'help', label: i18nT(cmd.name),
                    hint: sql.replace(/\s+/g, ' ').slice(0, 70),
                    keywords: sql + ' ' + (typeof helpCatLabel === 'function' ? helpCatLabel(group.cat) : group.cat),
                    run: () => { loadIntoEditor(sql); els.query.focus(); }
                });
            }
        }
        return out;
    }

    const PAL_GROUP_LABEL = () => ({
        command: i18nT('操作'),
        table: i18nT('表'),
        saved: i18nT('保存済み'),
        history: i18nT('履歴'),
        help: i18nT('例文')
    });

    // ------------------------------------------------------------------
    // 検索と描画
    // ------------------------------------------------------------------
    function palSearch(rawQuery) {
        // 先頭の '>' は「操作コマンドだけ」の合図（他の道具と同じ約束にしてある）
        const onlyCommands = rawQuery.trim().startsWith('>');
        const query = (onlyCommands ? rawQuery.trim().slice(1) : rawQuery).trim();
        const pool = onlyCommands
            ? palCommands()
            : palCommands().concat(palTables(), palSaved(), palHistory(), palHelp(query).slice(0, 400));
        if (!query) {
            // 何も打たれていないときの既定。よく使うものを少しずつ出す。
            // ただし '>' で操作コマンドだけに絞ったときは全部出す
            // （37 個のうち 10 個しか出さないまま、残りがあることも言っていなかった）
            const take = (g, n) => pool.filter(x => x.group === g).slice(0, n);
            if (onlyCommands) return pool.slice(0, PAL_MAX);
            return take('command', 10).concat(take('saved', 5), take('table', 6), take('history', 6));
        }
        const scored = [];
        for (const item of pool) {
            const s = palAddScore(item, query);
            if (s > 0) scored.push({ item, score: s });
        }
        scored.sort((a, b) => (b.score - a.score)
            || (PAL_GROUP_ORDER[a.item.group] - PAL_GROUP_ORDER[b.item.group])
            || a.item.label.localeCompare(b.item.label));
        // 例文だけで埋め尽くさないよう、種別ごとに上限を置く
        const cap = { command: 12, table: 12, saved: 8, history: 8, help: PAL_HELP_LIMIT };
        const used = { command: 0, table: 0, saved: 0, history: 0, help: 0 };
        const buckets = new Map();   // 種別 -> { best, items }
        let total = 0;
        for (const { item, score } of scored) {
            if (used[item.group] >= cap[item.group]) continue;
            used[item.group]++;
            let b = buckets.get(item.group);
            if (!b) { b = { best: score, items: [] }; buckets.set(item.group, b); }
            b.items.push(item);
            if (++total >= PAL_MAX) break;
        }
        // **種別ごとにまとめて出す**。点の順にそのまま並べると
        // 「例文 → 表 → 例文」と見出しが行き来して、同じ見出しが何度も出る。
        // 種別の並びは、その種別でいちばん強く当たったものの点で決める
        return [...buckets.entries()]
            .sort((a, b) => (b[1].best - a[1].best)
                || (PAL_GROUP_ORDER[a[0]] - PAL_GROUP_ORDER[b[0]]))
            .flatMap(([, b]) => b.items);
    }

    function palRender() {
        const list = document.getElementById('paletteList');
        if (!list) return;
        list.innerHTML = '';
        if (palItems.length === 0) {
            list.innerHTML = `<div class="px-4 py-8 text-center text-sm text-gray-500">${escapeHtml(i18nT('一致するものがありません。'))}</div>`;
            return;
        }
        const labels = PAL_GROUP_LABEL();
        let lastGroup = null;
        palItems.forEach((item, i) => {
            if (item.group !== lastGroup) {
                lastGroup = item.group;
                const h = document.createElement('div');
                h.className = 'px-4 pt-2 pb-1 text-[10px] font-semibold text-gray-500 uppercase tracking-wide';
                h.textContent = labels[item.group] || item.group;
                list.appendChild(h);
            }
            const b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'option');
            b.id = 'palOpt' + i;
            b.dataset.idx = String(i);
            b.className = 'w-full text-left px-4 py-1.5 flex items-center gap-3 transition-colors '
                + (i === palIndex ? 'bg-blue-50 text-blue-900' : 'hover:bg-gray-100 text-gray-700');
            b.setAttribute('aria-selected', i === palIndex ? 'true' : 'false');
            const main = document.createElement('span');
            main.className = 'flex-1 truncate text-sm' + (item.group === 'history' ? ' font-mono text-xs' : '');
            main.textContent = item.label;      // textContent なのでエスケープ不要
            b.appendChild(main);
            if (item.hint) {
                const hint = document.createElement('span');
                hint.className = 'shrink-0 text-[11px] text-gray-500 font-mono max-w-[46%] truncate';
                hint.textContent = item.hint;
                b.appendChild(hint);
            }
            b.addEventListener('click', () => palRun(i));
            // ホバーで選択位置も動かす（マウスとキーボードで選択が二重にならないように）
            b.addEventListener('mousemove', () => { if (palIndex !== i) { palIndex = i; palPaint(); } });
            list.appendChild(b);
        });
        palScrollIntoView();
    }

    // 選択位置だけ塗り直す（打つたびに DOM を作り直すと、長い一覧でちらつく）
    function palPaint() {
        const list = document.getElementById('paletteList');
        if (!list) return;
        list.querySelectorAll('button[data-idx]').forEach(b => {
            const on = Number(b.dataset.idx) === palIndex;
            b.classList.toggle('bg-blue-50', on);
            b.classList.toggle('text-blue-900', on);
            b.classList.toggle('hover:bg-gray-100', !on);
            b.classList.toggle('text-gray-700', !on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        palScrollIntoView();
    }

    function palScrollIntoView() {
        const list = document.getElementById('paletteList');
        const el = list && list.querySelector(`button[data-idx="${palIndex}"]`);
        if (!el) return;
        const top = el.offsetTop, bottom = top + el.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top - 24;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
        const input = document.getElementById('paletteInput');
        if (input) input.setAttribute('aria-activedescendant', el.id);
    }

    function palRefresh() {
        const input = document.getElementById('paletteInput');
        palItems = palSearch(input ? input.value : '');
        palIndex = 0;
        palRender();
    }

    function palRun(i) {
        const item = palItems[i];
        if (!item) return;
        closeModal('paletteModal');
        // 閉じてから実行する。実行の中で別のモーダルを開くものがあり、
        // 先に走らせるとパレットがその上に残ったままになる
        setTimeout(() => {
            try { item.run(); }
            catch (e) { showToast(i18nT('実行できませんでした: {0}', (e && e.message) || e), true); }
        }, 0);
    }

    function openPalette(prefill) {
        const input = document.getElementById('paletteInput');
        if (input) input.value = prefill || '';
        palRefresh();
        openModal('paletteModal');
    }

    (function initPalette() {
        const input = document.getElementById('paletteInput');
        if (!input) return;
        input.addEventListener('input', palRefresh);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); palIndex = Math.min(palItems.length - 1, palIndex + 1); palPaint(); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); palIndex = Math.max(0, palIndex - 1); palPaint(); return; }
            if (e.key === 'Home') { e.preventDefault(); palIndex = 0; palPaint(); return; }
            if (e.key === 'End') { e.preventDefault(); palIndex = Math.max(0, palItems.length - 1); palPaint(); return; }
            if (e.key === 'Enter') { e.preventDefault(); palRun(palIndex); }
        });
        // Ctrl+K / ⌘K。どこにフォーカスがあっても開く（入力欄の中からでも）。
        // ブラウザ側の既定（アドレスバーへ飛ぶ）を止めるので preventDefault は必須
        document.addEventListener('keydown', (e) => {
            // Shift も除ける。Ctrl+Shift+K は「クエリを保存」に割り当ててあり、
            // ここで拾うとパレットが開いたうえで保存の入力も出る
            if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
            if (e.key.toLowerCase() !== 'k') return;
            e.preventDefault();
            const el = document.getElementById('paletteModal');
            if (el && !el.classList.contains('hidden')) { closeModal('paletteModal'); return; }
            openPalette('');
        });
        // 押して開ける入口。Ctrl+K を知らない人には、パレットも、
        // パレットからしか行けない画面（実行時間の記録）も存在しないのと同じだった
        const btn = document.getElementById('openPaletteBtn');
        if (btn) btn.addEventListener('click', () => openPalette(''));
    })();

    window.openPalette = openPalette;
    window.luminaPaletteSearch = palSearch;
    window.luminaPaletteScore = palScore;
