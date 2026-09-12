    // ============================================================================
    // [Query Parameters] - SQL に穴を開けて、値だけ差し替えて回す
    //
    //   JS API は前から `LuminaDB.query(sql, params)` でプレースホルダを受け取れた。
    //   ところが**画面からは値を渡す手段が無く**、`WHERE id = ?` と書くと
    //   `Malformed expression: id = ?` で落ちるだけだった。原因も書いていない。
    //
    //   ここでは SQL に `:name`（または `?`）があるときだけ入力欄の帯を出し、
    //   実行の直前に値を埋める。埋め込みは JS API と同じ bindQueryParams を通すので、
    //   引用符の扱いは 1 か所しかない（画面用に別の組み立てを書かない）。
    //
    //   保存済みクエリと組み合わせると「日付だけ変えて毎回同じ集計」が回せる。
    //   値は名前ごとに localStorage へ残すので、開き直しても前回の値から始められる。
    // ============================================================================
    // 値の置き場は IndexedDB（表と同じ鍵で暗号化）。
    //
    // 以前は localStorage に平文で書いていた。ここに入るのは
    // **クエリに差し込む実データ**（日付・顧客番号・氏名）なので、
    // 表そのものより素通しで残るという逆転が起きていた。
    // 読み込みは非同期になるが、最初の描画に要る値ではないので、
    // 読めた時点で帯を描き直せば足りる
    const PARAM_STORE = 'param_values';
    // 旧版が平文で残していったもの。読み込み時に引き取って消す
    const PARAM_LEGACY_KEY = 'luminadb_param_values';
    // 名前 -> 直近の値。帯を描き直しても入力中の値を失わないための保持でもある
    let paramValues = Object.create(null);
    // 直近に検出した形。{ named: [...], positional: n }
    let paramShape = { named: [], positional: 0 };

    (async function loadParamValues() {
        // 1. 旧版の平文があれば引き取って、その場で消す（移行は 1 回きり）
        let legacy = null;
        try {
            const raw = localStorage.getItem(PARAM_LEGACY_KEY);
            if (raw) { legacy = JSON.parse(raw); localStorage.removeItem(PARAM_LEGACY_KEY); }
        } catch (e) { /* 読めない・使えない環境では移行しない */ }
        if (legacy && typeof legacy === 'object') Object.assign(paramValues, legacy);
        // 2. 暗号化して置いてあるぶん
        try {
            if (typeof luminaLoadSecret === 'function') {
                const saved = await luminaLoadSecret(PARAM_STORE);
                if (saved && typeof saved === 'object') Object.assign(paramValues, saved);
            }
        } catch (e) { /* 読めなければ空から始める */ }
        if (legacy) persistParamValues();
        // 読み終えてから帯を描き直す（読み込み前に出ていた帯は空欄のまま）
        try { renderParamBar(); } catch (e) { /* まだ描ける状態でなければ次回に任せる */ }
    })();

    // 書き込みは束ねる（1 文字打つたびに暗号化しない）
    let paramSaveTimer = null;
    function persistParamValues() {
        clearTimeout(paramSaveTimer);
        paramSaveTimer = setTimeout(() => {
            if (typeof luminaSaveSecret !== 'function') return;
            luminaSaveSecret(PARAM_STORE, Object.assign(Object.create(null), paramValues))
                .catch(() => { /* 保存できなくてもその場では効く */ });
        }, 300);
    }

    // ------------------------------------------------------------------
    // 検出
    //
    // 文字列リテラルとコメントの中は見ない。`::`（キャスト）は
    // プレースホルダではないので飛ばす — ここを見落とすと
    // `age::TEXT` の 2 つ目の ':' が `:TEXT` という名前に見える
    // ------------------------------------------------------------------
    function detectParams(sql) {
        const s = String(sql || '');
        const named = [];
        let positional = 0;
        let i = 0, inStr = null;
        while (i < s.length) {
            const ch = s[i];
            if (inStr) {
                if (ch === '\\') { i += 2; continue; }
                if (ch === inStr) inStr = null;
                i++; continue;
            }
            if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; i++; continue; }
            if (ch === '-' && s[i + 1] === '-') { while (i < s.length && s[i] !== '\n') i++; continue; }
            if (ch === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; continue; }
            if (ch === ':' && s[i + 1] === ':') { i += 2; continue; }
            if (ch === ':' || ch === '@') {
                const m = /^[:@]([a-zA-Z_][a-zA-Z0-9_]*)/.exec(s.slice(i));
                if (m) { if (!named.includes(m[1])) named.push(m[1]); i += m[0].length; continue; }
            }
            if (ch === '?') { positional++; i++; continue; }
            i++;
        }
        return { named, positional };
    }

    function hasParams(shape) {
        return shape.named.length > 0 || shape.positional > 0;
    }

    // ------------------------------------------------------------------
    // 帯の描画
    // ------------------------------------------------------------------
    function paramKeyFor(kind, k) { return kind === 'named' ? k : '?' + k; }

    function renderParamBar() {
        const bar = document.getElementById('paramBar');
        if (!bar) return;
        const shape = detectParams(els.query.value);
        paramShape = shape;
        if (!hasParams(shape)) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }

        bar.innerHTML = '';
        const label = document.createElement('span');
        label.className = 'text-blue-900 font-semibold shrink-0';
        label.textContent = i18nT('パラメータ');
        bar.appendChild(label);

        const addField = (kind, key, shown) => {
            const wrap = document.createElement('label');
            wrap.className = 'flex items-center gap-1.5 text-gray-700';
            const nm = document.createElement('span');
            nm.className = 'font-mono text-blue-800';
            nm.textContent = shown;
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.autocomplete = 'off';
            inp.spellcheck = false;
            inp.dataset.paramKey = paramKeyFor(kind, key);
            inp.value = paramValues[inp.dataset.paramKey] === undefined ? '' : String(paramValues[inp.dataset.paramKey]);
            inp.setAttribute('aria-label', i18nT('パラメータ {0} の値', shown));
            inp.className = 'w-36 bg-white border border-blue-300 text-gray-800 rounded px-2 py-1 outline-none focus:border-blue-500';
            inp.addEventListener('input', () => {
                paramValues[inp.dataset.paramKey] = inp.value;
                persistParamValues();
            });
            // 帯の中で Enter を押したら、そのまま実行したい
            inp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); runQueryFromUi(); }
            });
            wrap.appendChild(nm);
            wrap.appendChild(inp);
            bar.appendChild(wrap);
        };

        shape.named.forEach(n => addField('named', n, ':' + n));
        for (let i = 0; i < shape.positional; i++) addField('pos', String(i), `?${i + 1}`);

        const hint = document.createElement('span');
        hint.className = 'text-blue-900/80 ml-auto shrink-0';
        hint.textContent = i18nT('空欄は NULL。数値・TRUE / FALSE はそのまま、他は文字列として埋めます。');
        bar.appendChild(hint);
        bar.classList.remove('hidden');
    }

    // 入力欄のテキスト -> 埋める値。
    // 見た目どおりに解釈する（'123' は数値、空欄は NULL）。
    // 文字列として渡したい数字は '123' のように引用符で囲む
    function paramLiteralValue(text) {
        const t = String(text === undefined || text === null ? '' : text).trim();
        if (t === '') return null;
        if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
        if (/^true$/i.test(t)) return true;
        if (/^false$/i.test(t)) return false;
        if (/^null$/i.test(t)) return null;
        if (t.length >= 2 && t[0] === "'" && t[t.length - 1] === "'") return t.slice(1, -1).replace(/''/g, "'");
        return String(text);
    }

    // 実行の直前に値を埋める。埋めるものが無ければ元の SQL をそのまま返す。
    // 失敗しても投げない（呼ぶ側が「エラーとして出す」を選べるように値で返す）
    function bindParamsForRun(sql) {
        const shape = detectParams(sql);
        if (!hasParams(shape)) return { sql };
        if (typeof bindQueryParams !== 'function') return { sql };
        try {
            if (shape.named.length > 0 && shape.positional > 0) {
                return { error: i18nT('名前付き（:name）と番号（?）のプレースホルダは混ぜられません。') };
            }
            if (shape.named.length > 0) {
                const obj = Object.create(null);
                shape.named.forEach(n => { obj[n] = paramLiteralValue(paramValues[n]); });
                return { sql: bindQueryParams(sql, obj) };
            }
            const arr = [];
            for (let i = 0; i < shape.positional; i++) arr.push(paramLiteralValue(paramValues['?' + i]));
            return { sql: bindQueryParams(sql, arr) };
        } catch (e) {
            return { error: (e && e.message) || String(e) };
        }
    }

    (function initParams() {
        if (!els.query) return;
        els.query.addEventListener('input', renderParamBar);
        renderParamBar();
    })();

    window.renderParamBar = renderParamBar;
    window.luminaDetectParams = detectParams;
    window.luminaBindParamsForRun = bindParamsForRun;
    window.luminaParamValues = (next) => {
        if (next) { Object.keys(next).forEach(k => { paramValues[k] = next[k]; }); persistParamValues(); renderParamBar(); }
        return Object.assign(Object.create(null), paramValues);
    };
