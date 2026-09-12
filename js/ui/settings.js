    // ============================================================================
    // [Settings] - 設定画面のふるまいと、実行ログの置き場
    //
    // 左上（サイドバーの見出し）には JP/EN・配色・Help が並び、そのすぐ下に
    // 大きなデータのボタンがあった。**最初に目へ入る場所がいちばん密**という
    // 並びだったので、毎回は触らないものをここへ畳んだ。
    //
    // 配色は「◐ を押すと次へ回る」1 つのボタンだった。見出しの幅では 3 つ
    // 並べられなかったからで、判断としては正しい。ここは幅があるので
    // **いまどれかが一目で判る形**にする。回すボタン（#themeToggle）も
    // 残してある——コマンドパレットと既存のショートカットがそれを指している。
    // ============================================================================
    (function initSettings() {

        // --- 配色: いま選ばれているものを示す -----------------------------
        const THEME_ON = ['bg-blue-600', 'text-white'];
        function renderThemeChoice() {
            const box = document.getElementById('themeChoice');
            if (!box) return;
            const pref = (typeof luminaThemePref === 'function') ? luminaThemePref() : 'auto';
            box.querySelectorAll('[data-theme-pref]').forEach(b => {
                const on = b.dataset.themePref === pref;
                b.classList.toggle(THEME_ON[0], on);
                b.classList.toggle(THEME_ON[1], on);
                // 「押されている」ことを色だけで示さない
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }
        (function bindThemeChoice() {
            const box = document.getElementById('themeChoice');
            if (!box) return;
            box.addEventListener('click', (e) => {
                const b = e.target.closest('[data-theme-pref]');
                if (!b) return;
                if (typeof luminaSetTheme === 'function') luminaSetTheme(b.dataset.themePref);
                renderThemeChoice();
            });
        })();

        // --- 表示言語: いま選ばれているほうを示す -------------------------
        function renderLangChoice() {
            const box = document.getElementById('langToggle');
            if (!box) return;
            const cur = (typeof luminaGetLang === 'function') ? luminaGetLang() : 'ja';
            box.querySelectorAll('[data-lang]').forEach(b => {
                const on = b.dataset.lang === cur;
                b.classList.toggle('bg-blue-600', on);
                b.classList.toggle('text-white', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }

        // --- 札の切り替え -------------------------------------------------
        //
        // 1 枚に積むと、携帯では「データ」のボタンまで 2 画面ぶんスクロールが要った。
        // 札にすると、**開いた瞬間に中身の名前が 3 つ読める**（何があるか判る）
        (function bindSettingsTabs() {
            const wrap = document.getElementById('settingsTabs');
            if (!wrap) return;
            const ON = ['border-blue-600', 'text-blue-700'];
            const OFF = ['border-transparent', 'text-gray-500', 'hover:text-gray-800'];
            function show(paneId) {
                document.querySelectorAll('#settingsModal .settingsPane').forEach(p => {
                    const on = p.id === paneId;
                    p.classList.toggle('hidden', !on);
                    p.classList.toggle('flex', on);
                });
                wrap.querySelectorAll('.settingsTabBtn').forEach(b => {
                    const on = b.dataset.pane === paneId;
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                    ON.forEach(c => b.classList.toggle(c, on));
                    OFF.forEach(c => b.classList.toggle(c, !on));
                });
            }
            wrap.addEventListener('click', (e) => {
                const b = e.target.closest('.settingsTabBtn');
                if (b) show(b.dataset.pane);
            });
            window.luminaShowSettingsPane = show;
        })();

        // --- キー操作の一覧への入口 ---------------------------------------
        //
        // 一覧は「設定」の「キー操作」の札にある（以前は #shortcutModal という
        // 別のモーダルだったが、設定の中から開くと**設定の裏に出た**ので畳んだ）。
        // ここを通る入口は 3 つ:
        //   ・「その他 ▾」の「キーボードショートカット」（#openShortcutsBtn）
        //   ・`?`（js/ui/modals.js）
        //   ・コマンドパレットの「キーボードショートカット」（js/ui/palette.js）
        // どれも「札を選んでから開く」必要があるので、1 つの関数に寄せる
        function luminaOpenShortcutList() {
            if (typeof luminaShowSettingsPane === 'function') luminaShowSettingsPane('settingsPaneKeys');
            if (typeof refreshSettings === 'function') refreshSettings();
            if (typeof openModal === 'function') openModal('settingsModal');
        }
        window.luminaOpenShortcutList = luminaOpenShortcutList;
        // #openShortcutsBtn は data-opens="settingsModal" も持っているので、
        // ここでは札を選ぶだけでよい（開くほうは modals.js が受ける）
        const shortcutsEntry = document.getElementById('openShortcutsBtn');
        if (shortcutsEntry) shortcutsEntry.addEventListener('click', () => {
            if (typeof luminaShowSettingsPane === 'function') luminaShowSettingsPane('settingsPaneKeys');
        });

        // --- 結果の行の高さ -------------------------------------------------
        //
        // 1 行 29px だと 1280x800 で 13 行しか見えない。上下の余白を削ると 17 行。
        // 既定は変えない（詰めた表は読みにくい）。選んだら覚える
        const DENSITY_KEY = 'lumina_row_density';
        function density() {
            try { return localStorage.getItem(DENSITY_KEY) === 'tight' ? 'tight' : 'normal'; } catch (e) { return 'normal'; }
        }
        function applyDensity() {
            const area = document.getElementById('resultsArea');
            if (area) area.dataset.density = density();
        }
        function renderDensityChoice() {
            const box = document.getElementById('densityChoice');
            if (!box) return;
            const cur = density();
            box.querySelectorAll('[data-density]').forEach(b => {
                const on = b.dataset.density === cur;
                b.classList.toggle('bg-blue-600', on);
                b.classList.toggle('text-white', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }
        (function bindDensity() {
            const box = document.getElementById('densityChoice');
            if (!box) return;
            box.addEventListener('click', (e) => {
                const b = e.target.closest('[data-density]');
                if (!b) return;
                try { localStorage.setItem(DENSITY_KEY, b.dataset.density); } catch (err) { /* 覚えられなくても効く */ }
                applyDensity();
                renderDensityChoice();
            });
        })();
        window.luminaRowDensity = density;
        window.luminaApplyRowDensity = applyDensity;

        // --- 既定へ戻す -----------------------------------------------------
        //
        // 変えられる場所には、戻せる場所も要る。配色を「暗い」にして読みにくく
        // なった人が、どれを触ったのか思い出さずに済むように
        (function bindSettingsReset() {
            const btn = document.getElementById('settingsResetBtn');
            if (!btn) return;
            btn.addEventListener('click', () => {
                try {
                    localStorage.removeItem(DENSITY_KEY);
                    localStorage.removeItem(CONSOLE_PREF_KEY);
                } catch (e) { /* 消せなくても下は効く */ }
                if (typeof luminaSetTheme === 'function') luminaSetTheme('auto');
                if (typeof luminaSetLang === 'function') luminaSetLang('ja');
                applyDensity();
                applyLauncherPref();
                refreshSettings();
                if (typeof showToast === 'function') showToast(i18nT('表示の設定を既定へ戻しました。'));
            });
        })();

        // 設定を開くたびに当て直す。開いていないあいだに
        // ショートカットやコマンドパレットから変えられていることがある
        function refreshSettings() {
            renderThemeChoice();
            renderLangChoice();
            renderConsolePref();
            renderDensityChoice();
            if (typeof luminaRefreshBackupLine === 'function') luminaRefreshBackupLine();
        }
        window.luminaRefreshSettings = refreshSettings;

        const openBtn = document.getElementById('openSettingsBtn');
        if (openBtn) openBtn.addEventListener('click', () => setTimeout(refreshSettings, 0));

        // --- 実行ログの入口を出す / 隠す -----------------------------------
        //
        // 左下の丸いボタンは、SQL を書かない人には**何のためのものか判らないまま
        // 画面の隅を占め続ける**。出すかどうかを選べるようにして、選択は覚える。
        // 隠しても Ctrl + ` と設定からは開けるので、行き止まりにはならない
        const CONSOLE_PREF_KEY = 'lumina_console_launcher';
        function launcherWanted() {
            try { return localStorage.getItem(CONSOLE_PREF_KEY) !== '0'; } catch (e) { return true; }
        }
        function setLauncherWanted(on) {
            try { localStorage.setItem(CONSOLE_PREF_KEY, on ? '1' : '0'); } catch (e) { /* 覚えられなくても効く */ }
            applyLauncherPref();
        }
        function applyLauncherPref() {
            const el = document.getElementById('consoleLauncher');
            if (!el) return;
            el.dataset.suppressed = launcherWanted() ? '' : '1';
            if (!launcherWanted()) {
                el.classList.add('hidden');
                return;
            }
            // **出す側も自分でやる**。最初は「隠す」しか書いていなかったので、
            // もう一度出す設定に戻しても入口が戻らなかった
            // （見た目を決めているのは console.js の updateBadge で、
            //   設定を変えただけでは走らない）。描き直しを頼む
            if (typeof renderConsole === 'function') renderConsole();
            else el.classList.remove('hidden');
        }
        function renderConsolePref() {
            const cb = document.getElementById('consoleVisiblePref');
            if (cb) cb.checked = launcherWanted();
        }
        (function bindConsolePref() {
            const cb = document.getElementById('consoleVisiblePref');
            if (!cb) return;
            cb.addEventListener('change', () => setLauncherWanted(cb.checked));
        })();

        window.luminaConsoleLauncherWanted = launcherWanted;
        window.luminaApplyConsoleLauncherPref = applyLauncherPref;

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => { refreshSettings(); applyLauncherPref(); applyDensity(); });
        } else {
            refreshSettings();
            applyLauncherPref();
            applyDensity();
        }
    })();

    // ============================================================================
    // [Console drag] - 実行ログの窓を動かせるようにする
    //
    // 窓は左下に固定で、**結果の左下隅にちょうど重なる**。そこを読みたいときに
    // 逃がす手段が「閉じる」しかなかった——閉じると今度はログが読めない。
    //
    // 見出しの帯を掴んで動かせるようにする。置いた場所は覚える（次に開いたとき
    // 同じところに出る）。画面の外へは出さない（戻せなくなる）
    // ============================================================================
    (function initConsoleDrag() {
        // 置き場は画面の広さごとに分ける。
        //
        // 1 つの値を使い回していたので、パソコンで右下へ置いた座標を
        // 携帯でも使おうとして、**画面の外へ出かける寸前まで寄る**（押し戻しで
        // 端に貼り付く）。広い画面と狭い画面では、置きたい場所がそもそも違う
        const wide = () => window.innerWidth >= 768;
        const POS_KEY_BASE = 'lumina_console_pos';
        const posKey = () => POS_KEY_BASE + (wide() ? '' : '_narrow');
        // 旧版の値は広い画面ぶんとして引き継ぐ（鍵の名前を変えない）
        const POS_KEY = POS_KEY_BASE;
        const SIZE_KEY = 'lumina_console_size';
        const panel = document.getElementById('consolePanel');
        if (!panel) return;
        const handle = panel.querySelector('.flex.items-center.justify-between');
        if (!handle) return;

        handle.classList.add('cursor-move', 'select-none');
        handle.setAttribute('title', i18nT('掴んで動かせます（ダブルクリックで元の場所へ）'));

        // 画面の中へ押し戻す。窓の幅・高さは実測で取る
        function clampInto(left, top) {
            const r = panel.getBoundingClientRect();
            const maxL = Math.max(0, window.innerWidth - r.width);
            const maxT = Math.max(0, window.innerHeight - r.height);
            return [Math.min(Math.max(0, left), maxL), Math.min(Math.max(0, top), maxT)];
        }
        function place(left, top) {
            const [l, t] = clampInto(left, top);
            // bottom/left 指定のままだと top を足したときに喧嘩するので、
            // 動かす側へ回ったら left/top に統一する
            panel.style.left = l + 'px';
            panel.style.top = t + 'px';
            panel.style.bottom = 'auto';
            panel.style.right = 'auto';
        }
        function savePos(left, top) {
            try { localStorage.setItem(posKey(), JSON.stringify({ left, top })); } catch (e) { /* 覚えられなくても動く */ }
        }
        function restorePos() {
            let p = null;
            try { p = JSON.parse(localStorage.getItem(posKey()) || 'null'); } catch (e) { p = null; }
            if (!p || typeof p.left !== 'number' || typeof p.top !== 'number') return;
            place(p.left, p.top);
        }
        function resetPos() {
            panel.style.left = ''; panel.style.top = '';
            panel.style.bottom = ''; panel.style.right = '';
            panel.style.width = ''; panel.style.height = '';
            try { localStorage.removeItem(POS_KEY); localStorage.removeItem(POS_KEY + '_narrow'); } catch (e) { /* noop */ }
            try { localStorage.removeItem(SIZE_KEY); } catch (e) { /* noop */ }
        }

        // --- 大きさ ---------------------------------------------------
        //
        // 隅を掴んで広げられるようにはなっていた（CSS の resize）が、
        // **次に開くと 420x45vh に戻っていた**。長いログを読むために毎回広げる
        // ことになるので、置いた大きさもそのまま覚える。
        // 広い画面でしか掴めない（狭い画面は下端いっぱいに広げてある）ので、
        // 覚えるのも広い画面のときだけ
        function saveSize() {
            if (!wide()) return;
            const r = panel.getBoundingClientRect();
            try { localStorage.setItem(SIZE_KEY, JSON.stringify({ w: Math.round(r.width), h: Math.round(r.height) })); }
            catch (e) { /* 覚えられなくてもその場では効いている */ }
        }
        function restoreSize() {
            if (!wide()) return;
            let s = null;
            try { s = JSON.parse(localStorage.getItem(SIZE_KEY) || 'null'); } catch (e) { s = null; }
            if (!s || !(s.w > 0) || !(s.h > 0)) return;
            // 画面より大きくは戻さない（掴む隅ごと外へ出る）
            panel.style.width = Math.min(s.w, window.innerWidth - 16) + 'px';
            panel.style.height = Math.min(s.h, window.innerHeight - 16) + 'px';
        }
        if (typeof ResizeObserver === 'function') {
            let sizeTimer = null;
            // 掴んでいる最中は鳴り続けるので、止まってから書く
            new ResizeObserver(() => { clearTimeout(sizeTimer); sizeTimer = setTimeout(saveSize, 300); }).observe(panel);
        }
        window.luminaConsoleSize = () => {
            const r = panel.getBoundingClientRect();
            return { w: Math.round(r.width), h: Math.round(r.height) };
        };

        let dragging = false, dx = 0, dy = 0;
        handle.addEventListener('pointerdown', (e) => {
            // 帯の中のボタン（閉じる・消す・絞り込み）は掴む対象にしない
            if (e.target.closest('button, select, input')) return;
            const r = panel.getBoundingClientRect();
            dragging = true;
            dx = e.clientX - r.left;
            dy = e.clientY - r.top;
            try { handle.setPointerCapture(e.pointerId); } catch (err) { /* 取れなくても動く */ }
            e.preventDefault();
        });
        handle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            place(e.clientX - dx, e.clientY - dy);
        });
        const stop = (e) => {
            if (!dragging) return;
            dragging = false;
            try { handle.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
            const r = panel.getBoundingClientRect();
            savePos(Math.round(r.left), Math.round(r.top));
        };
        handle.addEventListener('pointerup', stop);
        handle.addEventListener('pointercancel', stop);
        // 元の場所へ戻す逃げ道。動かしすぎて判らなくなったとき用
        handle.addEventListener('dblclick', (e) => {
            if (e.target.closest('button, select, input')) return;
            resetPos();
        });

        // 画面の大きさが変わったら、外に出ていないか見る
        window.addEventListener('resize', () => {
            if (!panel.style.left) return;
            place(parseFloat(panel.style.left) || 0, parseFloat(panel.style.top) || 0);
        });

        restoreSize();
        restorePos();
        window.luminaResetConsolePos = resetPos;
        // 鍵の決め方は 1 か所に置く。検査が規則を書き写すと、
        // 画面の広さで分けたことに気づかないまま片方だけ見ることになる
        window.luminaConsolePosKey = posKey;
        window.luminaConsolePos = () => {
            const r = panel.getBoundingClientRect();
            return { left: Math.round(r.left), top: Math.round(r.top) };
        };
    })();
