    // ============================================================================
    // [Console] - 画面左下の実行ログコンソール（表示/非表示を任意にトグル可能）
    //   実行したクエリ・行数・実行時間・エラー・システムイベントを時系列で記録する。
    //   query-runner の runQuery と showToast から logConsole() で書き込まれる。
    // ============================================================================
    (function () {
        const STORE_KEY = 'luminadb_console_visible';
        const MAX_ENTRIES = 300;
        let dropped = 0;          // 上限を超えて捨てた行数（画面に出す）
        let filterType = 'all';   // 画面に出す種別（すべて / エラー / 警告 / クエリ）
        let entries = [];
        let visible = false;

        const $ = (id) => document.getElementById(id);
        const pad2 = (n) => String(n).padStart(2, '0');
        const nowStr = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };

        const typeClass = (type) => ({
            error: 'text-red-400',
            success: 'text-green-400',
            query: 'text-sky-400',
            warn: 'text-amber-400',
            info: 'text-gray-300'
        }[type] || 'text-gray-300');

        const typeLabel = (type) => ({
            error: 'ERR', success: 'OK ', query: 'SQL', warn: 'WRN', info: 'LOG'
        }[type] || 'LOG');

        function render() {
            const body = $('consoleBody');
            if (!body) return;
            if (entries.length === 0) {
                body.innerHTML = `<div class="text-gray-400 italic">${i18nT('ログはまだありません。クエリを実行すると記録されます。')}</div>`;
            } else {
                // 捨てた行があることを先頭に出す（黙って消えると、
                // 「さっき出ていた警告が無い」が不具合に見える）
                const head = dropped > 0
                    ? `<div class="text-gray-500 italic border-b border-gray-700 pb-1 mb-1">`
                      + `${escapeHtml(i18nT('古い {0} 行は上限（{1} 行）を超えたため捨てました。', dropped.toLocaleString(), MAX_ENTRIES.toLocaleString()))}</div>`
                    : '';
                const shown = entries
                    .map((e, i) => ({ e, i }))
                    .filter(({ e }) => filterType === 'all' || e.type === filterType);
                // 絞り込み中は「何件中の何件を見ているか」を見出しへ出す。
                // 印は未読の数を持つので、そちらとは別の数になる
                const cntEl = $('consoleCount');
                if (cntEl) cntEl.textContent = filterType === 'all'
                    ? String(entries.length)
                    : `${shown.length} / ${entries.length}`;
                if (shown.length === 0) {
                    body.innerHTML = head + `<div class="text-gray-400 italic">`
                        + escapeHtml(i18nT('この種別のログはありません。')) + `</div>`;
                    const cnt0 = $('consoleCount');
                    if (cnt0) cnt0.textContent = String(entries.length);
                    return;
                }
                body.innerHTML = head + shown.map(({ e, i }) => {
                    const detail = e.detail ? ` <span class="text-gray-400">— ${escapeHtml(e.detail)}</span>` : '';
                    // SQL を持つ行はクリックでエディタへ再読込できる
                    const attrs = e.sql
                        ? ` data-cidx="${i}" title="${i18nT('クリックでエディタへ読み込み')}" class="leading-relaxed whitespace-pre-wrap break-words cursor-pointer hover:bg-gray-800 rounded px-1 -mx-1"`
                        : ` class="leading-relaxed whitespace-pre-wrap break-words"`;
                    return `<div${attrs}>`
                        + `<span class="text-gray-400">${e.time}</span> `
                        + `<span class="${typeClass(e.type)} font-semibold">[${typeLabel(e.type)}]</span> `
                        + `<span class="${typeClass(e.type)}">${escapeHtml(e.msg)}</span>${detail}</div>`;
                }).join('');
            }
            body.scrollTop = body.scrollHeight;
            const cnt = $('consoleCount');
            if (cnt && filterType === 'all') cnt.textContent = String(entries.length);
        }

        // ランチャーは「何件あるか」ではなく「何が起きたか」を出す。
        //
        // WHERE なしの UPDATE / DELETE は NO_WHERE 警告を出しており、
        // その警告はちゃんとここへ届いていた。ところがパネルは既定で閉じていて、
        // ランチャーは通常ログ 5 件でもエラーでも全行削除でも同じ濃いグレーのまま
        // （変わるのは数字だけ）だったので、**誰も見ていない場所にだけ**出ていた。
        // 未読のエラー・警告があるあいだは色と件数でそれを示す
        let seenCount = 0;
        function unseen() {
            const rest = entries.slice(seenCount);
            return {
                errors: rest.filter(e => e.type === 'error').length,
                warns: rest.filter(e => e.type === 'warn').length
            };
        }
        function updateBadge() {
            const badge = $('consoleBadge');
            const launcher = $('consoleLauncher');
            const { errors, warns } = unseen();
            if (badge) {
                badge.textContent = errors > 0 ? String(errors) : (warns > 0 ? String(warns) : String(entries.length));
                // 数字だけでは「7」が 7 件のエラーなのか 7 行のログなのか判らない。
                // 色は付いていたが、色は意味を運ぶ唯一の手段にはできない
                // （赤緑の見分けが付かない人には同じ丸に見える）。
                // 読み上げにも触れる形で、何の数なのかを必ず添える
                badge.title = errors > 0 ? i18nT('未読のエラー {0} 件', errors)
                    : warns > 0 ? i18nT('未読の警告 {0} 件', warns)
                    : i18nT('ログ {0} 行', entries.length);
                badge.setAttribute('aria-label', badge.title);
                // 赤は bg-red-600。bg-red-500 に白文字だと **3.76:1** で、
                // 10px の文字に必要な 4.5:1（WCAG AA）に届かない。
                // 「エラーがあります」と伝える札がいちばん読みにくい、という形だった
                // （red-600 なら 4.90:1）。v76 の L 節がこれを見張っている
                badge.className = 'text-[10px] px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center '
                    + (errors > 0 ? 'bg-red-600 text-white'
                       : warns > 0 ? 'bg-amber-400 text-amber-900'
                       : 'bg-gray-700 text-gray-200');
            }
            if (launcher) {
                // 入口を出さない設定なら、ログが溜まっても出さない。
                // SQL を書かない人には**何のためのものか判らないまま画面の隅を
                // 占め続ける**ので、選べるようにしてある（設定 → 実行ログ）。
                // 隠していても Ctrl + ` では開ける＝行き止まりにはしない
                const wanted = (typeof luminaConsoleLauncherWanted !== 'function')
                    || luminaConsoleLauncherWanted();
                launcher.className = 'fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 text-xs font-medium pl-3 pr-2.5 py-2 rounded-full shadow-lg border transition-colors '
                    + ((visible || !wanted) ? 'hidden ' : '')
                    + (errors > 0 ? 'bg-red-700 hover:bg-red-600 text-red-50 border-red-500'
                       : warns > 0 ? 'bg-amber-600 hover:bg-amber-500 text-amber-50 border-amber-400'
                       : 'bg-gray-800 hover:bg-gray-700 text-gray-100 border-gray-700');
                launcher.title = errors > 0 ? i18nT('エラー {0} 件（クリックで開く）', errors)
                    : warns > 0 ? i18nT('警告 {0} 件（クリックで開く）', warns)
                    : i18nT('コンソールを開く (Ctrl+`)');
            }
        }

        function setVisible(v) {
            visible = v;
            const panel = $('consolePanel');
            const launcher = $('consoleLauncher');
            if (panel) panel.classList.toggle('hidden', !v);
            const wanted = (typeof luminaConsoleLauncherWanted !== 'function')
                || luminaConsoleLauncherWanted();
            if (launcher) launcher.classList.toggle('hidden', v || !wanted);
            try { localStorage.setItem(STORE_KEY, v ? '1' : '0'); } catch (e) { /* private mode 等は無視 */ }
            // 開いた時点で未読は解消（閉じている間に増えた分だけを色で示す）
            if (v) { seenCount = entries.length; render(); }
            updateBadge();
        }

        // 他モジュールから記録するためのグローバル関数（sql を渡すとクリックで再読込可能に）
        window.logConsole = function (type, msg, detail, sql) {
            entries.push({ time: nowStr(), type: type || 'info', msg: msg == null ? '' : String(msg), detail: detail == null ? '' : String(detail), sql: sql != null ? String(sql) : '' });
            if (entries.length > MAX_ENTRIES) {
                // 黙って捨てない。ここは WHERE 無しの警告など、
                // 他のどこにも残らない記録の置き場でもある
                dropped += entries.length - MAX_ENTRIES;
                entries = entries.slice(-MAX_ENTRIES);
            }
            if (visible) { seenCount = entries.length; render(); }
            updateBadge();
        };
        window.clearConsole = function () { entries = []; seenCount = 0; dropped = 0; render(); updateBadge(); };
        (function bindConsoleFilter() {
            const sel = $('consoleFilter');
            if (!sel) return;
            sel.addEventListener('change', () => { filterType = sel.value; render(); });
        })();
        // コンソールの開閉は Ctrl+` とランチャーのクリックにしか入口が無かった。
        // コマンドパレットからも呼べるように、外へ出しておく
        // 言語を切り替えたときの描き直しの入口。
        // i18n.js の i18nRerender は 'renderConsole' を呼ぶつもりで並べてあったが、
        // その名前のグローバルは存在せず（中身はこの IIFE の render / updateBadge）、
        // `typeof window[fn] === 'function'` のガードに守られて**黙って飛ばされていた**。
        // そのため英語表示でも、ログ行とランチャーのバッジ（title / aria-label）だけが
        // 日本語のまま残っていた
        window.renderConsole = function () { render(); updateBadge(); };
        window.toggleConsole = function (v) { setVisible(v === undefined ? !visible : !!v); return visible; };
        window.isConsoleVisible = function () { return visible; };

        // --- ワイヤリング（DOM は本スクリプトより前に定義済み。他UIモジュールと同じ即時初期化） ---
        const launcher = $('consoleLauncher');
        const closeBtn = $('consoleCloseBtn');
        const clearBtn = $('consoleClearBtn');
        const copyBtn = $('consoleCopyBtn');
        const bodyEl = $('consoleBody');
        if (launcher) launcher.addEventListener('click', () => setVisible(true));
        if (closeBtn) closeBtn.addEventListener('click', () => setVisible(false));
        if (clearBtn) clearBtn.addEventListener('click', () => {
            // 消す前に控える。ここは NO_WHERE の警告など
            // **他のどこにも残っていない記録**の置き場なので、
            // 1 クリックで取り返しがつかなくなるのは重すぎる
            const kept = entries.slice();
            const n = kept.length;
            window.clearConsole();
            if (n > 0 && typeof showToast === 'function') {
                showToast(i18nT('ログ {0} 行を消しました。', n.toLocaleString()), false, {
                    label: i18nT('元に戻す'),
                    fn: () => { entries = kept; seenCount = entries.length; render(); updateBadge(); }
                });
            }
        });

        // ログ全体をクリップボードへコピー
        if (copyBtn) copyBtn.addEventListener('click', () => {
            const text = entries.map(e => `${e.time} [${typeLabel(e.type)}] ${e.msg}${e.detail ? ' — ' + e.detail : ''}`).join('\n');
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(() => showToast(i18nT('ログをコピーしました。'))).catch(() => showToast(i18nT('コピーに失敗しました。'), true));
            } else {
                showToast(i18nT('この環境ではコピーできません。'), true);
            }
        });

        // ログ行のクリックで元クエリをエディタへ読み込む（イベント委譲）
        if (bodyEl) bodyEl.addEventListener('click', (e) => {
            const line = e.target.closest('[data-cidx]');
            if (!line) return;
            const entry = entries[+line.getAttribute('data-cidx')];
            if (entry && entry.sql && typeof els !== 'undefined' && els.query) {
                // setQueryValue はエディタタブへの反映も行う（未定義環境では直接代入に落とす）
                if (typeof setQueryValue === 'function') setQueryValue(entry.sql);
                else els.query.value = entry.sql;
                if (typeof updateHighlight === 'function') updateHighlight();
                els.query.focus();
                showToast(i18nT('コンソールのクエリをエディタに読み込みました。'));
            }
        });

        // Ctrl+` （macOS では Cmd+`）でトグル。
        // ここだけ metaKey を見ていなかったので、macOS では 24 個のうちこの 1 つだけが効かなかった
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === '`' || e.code === 'Backquote')) { e.preventDefault(); setVisible(!visible); }
        });

        // showToast をラップしてシステムメッセージもコンソールへ流す（テスト実行中は抑制）
        if (typeof showToast === 'function') {
            const __origShowToast = showToast;
            // 引数はそのまま素通しすること。action（「元に戻す」ボタン）を
            // 落としてしまうと、押せるはずのトーストがただの文言になる
            showToast = function (msg, isError, action) {
                try { if (typeof isTesting === 'undefined' || !isTesting) window.logConsole(isError ? 'error' : 'info', String(msg)); } catch (e) { /* noop */ }
                return __origShowToast(msg, isError, action);
            };
        }

        // 初期表示状態を復元（既定は非表示 = ランチャーのみ表示）
        let init = false;
        try { init = localStorage.getItem(STORE_KEY) === '1'; } catch (e) { init = false; }
        window.logConsole('info', 'LuminaDB console ready');
        setVisible(init);
        updateBadge();
    })();
