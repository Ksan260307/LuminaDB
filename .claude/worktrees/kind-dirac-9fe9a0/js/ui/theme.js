    // ============================================================================
    // [Theme] - 明るい配色 / 暗い配色 / OS に従う
    //
    //   配色そのものは CSS が持つ。ここがやるのは 3 つだけ:
    //     1. 選択（auto / light / dark）を localStorage に覚える
    //     2. 解決した結果を <html data-theme="light|dark"> として立てる
    //     3. auto のときだけ OS の設定変更に追随する
    //
    //   **初回の適用はここではない**。LuminaDB.html の <head> に同じ数行が
    //   置いてあり、最初の描画より前に属性を立てている。ここで初めて当てると、
    //   暗い配色を選んでいる人に真っ白な画面が 1 フレーム見えてしまう。
    //   このファイルは「切り替えの操作」と「OS 追随」を足す側。
    //
    //   暗い配色の CSS（css/dark.css）は tailwind.css から機械的に写したもので、
    //   マークアップ側に dark: を書く必要はない。詳しくは tools/build-dark.mjs。
    // ============================================================================
    const THEME_KEY = 'luminadb_theme';
    const THEME_PREFS = ['auto', 'light', 'dark'];

    // 記号は 1 文字で状態を表す。回る順（auto → light → dark）もここに書いてある
    const THEME_ICON = { auto: '◐', light: '☀', dark: '☾' };

    function themePref() {
        try {
            const s = localStorage.getItem(THEME_KEY);
            if (THEME_PREFS.includes(s)) return s;
        } catch (e) { /* プライベートモード等では既定のまま */ }
        return 'auto';
    }

    function prefersDark() {
        return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }

    // 選択から実際の配色を決める
    function resolveTheme(pref) {
        return pref === 'dark' || (pref === 'auto' && prefersDark()) ? 'dark' : 'light';
    }

    function currentTheme() {
        return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    }

    function applyTheme(pref) {
        const root = document.documentElement;
        root.setAttribute('data-theme', resolveTheme(pref));
        root.setAttribute('data-theme-pref', pref);
        renderThemeToggle();
        // 結果のグラフは色を SVG の属性として焼き込んでいるので、
        // クラスの差し替えでは追随しない。描き直しを頼む
        try { if (typeof redrawResultChart === 'function') redrawResultChart(); } catch (e) { /* 未描画なら何もしない */ }
    }

    function setThemePref(pref) {
        if (!THEME_PREFS.includes(pref)) return themePref();
        try { localStorage.setItem(THEME_KEY, pref); } catch (e) { /* 保存できなくても切り替えは効く */ }
        applyTheme(pref);
        return pref;
    }

    function cycleTheme() {
        const cur = themePref();
        return setThemePref(THEME_PREFS[(THEME_PREFS.indexOf(cur) + 1) % THEME_PREFS.length]);
    }

    // ボタンの見た目。次に何が起きるかまで title に書く
    // （1 つのボタンで 3 状態を回すので、押した先が読めないと不安になる）
    function renderThemeToggle() {
        const btn = document.getElementById('themeToggle');
        if (!btn) return;
        const pref = themePref();
        const next = THEME_PREFS[(THEME_PREFS.indexOf(pref) + 1) % THEME_PREFS.length];
        const name = {
            auto: i18nT('自動（OS の設定に従う）'),
            light: i18nT('明るい配色'),
            dark: i18nT('暗い配色')
        };
        btn.textContent = THEME_ICON[pref];
        btn.title = i18nT('表示テーマ: {0} — 押すと{1}へ', name[pref], name[next]);
        btn.setAttribute('aria-label', btn.title);
    }

    (function initTheme() {
        const btn = document.getElementById('themeToggle');
        if (btn) btn.addEventListener('click', () => cycleTheme());
        // auto のときだけ OS の切り替えに追随する。
        // 明示的に選んでいる人の画面が、日が暮れたら勝手に変わる、ということが無いように
        if (window.matchMedia) {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            const onChange = () => { if (themePref() === 'auto') applyTheme('auto'); };
            if (mq.addEventListener) mq.addEventListener('change', onChange);
            else if (mq.addListener) mq.addListener(onChange);
        }
        renderThemeToggle();
    })();

    window.luminaThemePref = themePref;
    window.luminaSetTheme = setThemePref;
    window.luminaCurrentTheme = currentTheme;
    window.luminaCycleTheme = cycleTheme;
    window.renderThemeToggle = renderThemeToggle;
