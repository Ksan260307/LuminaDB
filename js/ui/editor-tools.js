    // ============================================================================
    // [Editor Tools] - 20 行を超える SQL のための 4 つ
    //
    //   エディタは「1 画面に収まる SQL」向けのままだった。長いスクリプトを
    //   書き始めると、次の 4 つが無いことが効いてくる。
    //
    //   1. **検索と置換**。中身は `<textarea>` なので、**ブラウザの Ctrl+F は
    //      当たらない**（見えている DOM のテキストしか探さない）。100 行の中で
    //      列名を一括で直す手段が 1 つも無かった。
    //   2. **行番号**。エラーの位置は v1.43 で指すようになったが、
    //      「何行目」と口に出して会話できない。
    //   3. **括弧の対応**。深いサブクエリで閉じ忘れると、返ってくるのは
    //      `Malformed expression` だけ。どこで開いたままなのかは自分で数えるしかない。
    //   4. **補完の中身**。候補は素の文字列が並ぶだけで、表なのか列なのか
    //      関数なのかが判らず、320 以上ある関数の引数も判らない。
    // ============================================================================

    // ------------------------------------------------------------------
    // 1. 行番号
    // ------------------------------------------------------------------
    // 桁数で溝の幅を決める。3 桁までは同じ幅にして、行を足すたびに
    // 本文が左右に揺れないようにする
    function gutterWidth(lines) {
        return Math.max(3, String(Math.max(1, lines)).length) * 8 + 16;
    }

    function renderLineNumbers() {
        const g = document.getElementById('editorGutter');
        if (!g || !els.query) return;
        const lines = els.query.value.split('\n').length;
        const w = gutterWidth(lines);
        if (g.dataset.lines !== String(lines)) {
            g.dataset.lines = String(lines);
            const nums = [];
            for (let i = 1; i <= lines; i++) nums.push(i);
            // 末尾に改行を付けない。付けると溝だけが 1 行ぶん高くなり、
            // 縦スクロールを同期させたときに本文と 1 行ずれる
            g.textContent = nums.join('\n');
        }
        if (g.style.width !== w + 'px') {
            g.style.width = w + 'px';
            // 本文（textarea と色分け層）を溝のぶん右へ寄せる。
            // padding を動かすので、両者で必ず同じ値にすること
            // （ずれると打っている文字と色が 1 文字ぶん食い違って見える）
            const pad = (w + 8) + 'px';
            els.query.style.paddingLeft = pad;
            els.hl.style.paddingLeft = pad;
        }
        g.scrollTop = els.query.scrollTop;
    }

    // ------------------------------------------------------------------
    // 2. 括弧の対応
    // ------------------------------------------------------------------
    // カーソルの左右にある括弧の相方を探す。文字列とコメントの中は数えない
    function matchBracketAt(text, caret) {
        const OPEN = '([', CLOSE = ')]';
        const pick = (i) => (i >= 0 && i < text.length) ? text[i] : '';
        let pos = -1, ch = '';
        if (OPEN.includes(pick(caret)) || CLOSE.includes(pick(caret))) { pos = caret; ch = pick(caret); }
        else if (OPEN.includes(pick(caret - 1)) || CLOSE.includes(pick(caret - 1))) { pos = caret - 1; ch = pick(caret - 1); }
        if (pos === -1) return null;
        // 文字列・コメントの中に居るかどうかを先頭から数える
        const skip = new Array(text.length).fill(false);
        let inStr = null;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (inStr) { skip[i] = true; if (c === '\\') { if (i + 1 < text.length) skip[i + 1] = true; i++; } else if (c === inStr) inStr = null; continue; }
            if (c === "'" || c === '"' || c === '`') { inStr = c; skip[i] = true; continue; }
            if (c === '-' && text[i + 1] === '-') { while (i < text.length && text[i] !== '\n') { skip[i] = true; i++; } i--; continue; }
            if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); const end = e === -1 ? text.length : e + 2; for (let k = i; k < end; k++) skip[k] = true; i = end - 1; continue; }
        }
        if (skip[pos]) return null;
        const opening = OPEN.includes(ch);
        const want = opening ? CLOSE[OPEN.indexOf(ch)] : OPEN[CLOSE.indexOf(ch)];
        const step = opening ? 1 : -1;
        let depth = 0;
        for (let i = pos; i >= 0 && i < text.length; i += step) {
            if (skip[i]) continue;
            const c = text[i];
            if (c === ch) depth++;
            else if (c === want) {
                depth--;
                if (depth === 0) return { a: Math.min(pos, i), b: Math.max(pos, i), matched: true };
            }
        }
        // 相方が無い＝閉じ忘れ。その 1 文字を目立たせる（探す手間を消す）
        return { a: pos, b: pos, matched: false };
    }

    let bracketMarks = [];
    function refreshBracketMarks() {
        const el = els.query;
        if (!el) return;
        // 範囲を選んでいるときは出さない（選択の色と重なって読めない）
        if (el.selectionStart !== el.selectionEnd) {
            if (bracketMarks.length) { bracketMarks = []; updateHighlight(); }
            return;
        }
        const m = matchBracketAt(el.value, el.selectionStart);
        const next = !m ? []
            : m.matched
                ? [{ start: m.a, end: m.a + 1, cls: 'hl-bracket' }, { start: m.b, end: m.b + 1, cls: 'hl-bracket' }]
                : [{ start: m.a, end: m.a + 1, cls: 'hl-bracket-bad' }];
        const same = next.length === bracketMarks.length
            && next.every((x, i) => x.start === bracketMarks[i].start && x.cls === bracketMarks[i].cls);
        if (same) return;
        bracketMarks = next;
        updateHighlight();
    }

    // ------------------------------------------------------------------
    // 3. 検索と置換
    // ------------------------------------------------------------------
    let findState = { open: false, term: '', replace: '', caseSensitive: false, hits: [], index: 0 };

    function findHits(text, term, caseSensitive) {
        if (!term) return [];
        const hay = caseSensitive ? text : text.toLowerCase();
        const needle = caseSensitive ? term : term.toLowerCase();
        const out = [];
        let i = hay.indexOf(needle);
        while (i !== -1) {
            out.push({ start: i, end: i + needle.length });
            i = hay.indexOf(needle, i + Math.max(1, needle.length));
        }
        return out;
    }

    function refreshFind(keepIndex) {
        const el = document.getElementById('findInput');
        findState.term = el ? el.value : '';
        findState.hits = findHits(els.query.value, findState.term, findState.caseSensitive);
        if (!keepIndex || findState.index >= findState.hits.length) findState.index = 0;
        const count = document.getElementById('findCount');
        if (count) {
            count.textContent = findState.term === ''
                ? ''
                : (findState.hits.length === 0
                    ? i18nT('見つかりません')
                    : i18nT('{0} / {1}', findState.index + 1, findState.hits.length));
        }
        updateHighlight();
    }

    function gotoHit(step) {
        if (findState.hits.length === 0) return;
        findState.index = (findState.index + step + findState.hits.length) % findState.hits.length;
        const h = findState.hits[findState.index];
        els.query.focus();
        try { els.query.setSelectionRange(h.start, h.end); } catch (e) { /* 範囲外なら選ばないだけ */ }
        // 折り返しの下にある一致は画面外に居る。行の高さから見当を付けて送る
        const before = els.query.value.slice(0, h.start).split('\n').length - 1;
        els.query.scrollTop = Math.max(0, before * 21 - els.query.clientHeight / 2);
        refreshFind(true);
    }

    function replaceOne() {
        if (findState.hits.length === 0) return;
        const h = findState.hits[findState.index];
        const rep = (document.getElementById('replaceInput') || {}).value || '';
        saveQueryState();
        const v = els.query.value;
        setQueryValue(v.slice(0, h.start) + rep + v.slice(h.end));
        try { els.query.setSelectionRange(h.start + rep.length, h.start + rep.length); } catch (e) { /* noop */ }
        refreshFind(true);
    }

    function replaceAll() {
        const rep = (document.getElementById('replaceInput') || {}).value || '';
        const hits = findState.hits;
        if (hits.length === 0) return;
        saveQueryState();
        const v = els.query.value;
        let out = '', at = 0;
        for (const h of hits) { out += v.slice(at, h.start) + rep; at = h.end; }
        out += v.slice(at);
        setQueryValue(out);
        showToast(i18nT('{0} 件を置き換えました。', hits.length.toLocaleString()));
        refreshFind(false);
    }

    function openFind(withReplace) {
        const bar = document.getElementById('findBar');
        if (!bar) return;
        findState.open = true;
        bar.classList.remove('hidden');
        const rep = document.getElementById('replaceRow');
        if (rep) rep.classList.toggle('hidden', !withReplace);
        const input = document.getElementById('findInput');
        // 選んでいる語があれば、それを探す語として持ち込む（打ち直させない）
        const sel = els.query.value.slice(els.query.selectionStart, els.query.selectionEnd);
        if (input) {
            if (sel && !sel.includes('\n')) input.value = sel;
            input.focus();
            input.select();
        }
        refreshFind(false);
    }

    function closeFind() {
        const bar = document.getElementById('findBar');
        if (!bar) return;
        findState.open = false;
        findState.hits = [];
        bar.classList.add('hidden');
        updateHighlight();
        els.query.focus();
    }

    // 検索の一致を色分け層に重ねる。いま見ている 1 件だけ濃くする
    registerHighlightMarks(() => {
        if (!findState.open || findState.hits.length === 0) return [];
        return findState.hits.map((h, i) => ({
            start: h.start, end: h.end,
            cls: i === findState.index ? 'hl-find-cur' : 'hl-find'
        }));
    });
    registerHighlightMarks(() => bracketMarks);

    // ------------------------------------------------------------------
    // 4. 補完の中身（種別と引数）
    // ------------------------------------------------------------------
    // 関数名 -> 引数の並び。全部は書けないので、よく使うものを載せる。
    // 載っていない関数は分類（文字列 / 日付 …）だけを出す
    const FN_SIGNATURES = {
        COALESCE: 'COALESCE(v1, v2, …)', IFNULL: 'IFNULL(v, alt)', NULLIF: 'NULLIF(a, b)',
        NVL: 'NVL(v, alt)', NVL2: 'NVL2(v, ifNotNull, ifNull)', IIF: 'IIF(cond, a, b)',
        CAST: 'CAST(v AS type)', TRY_CAST: 'TRY_CAST(v AS type)', CONVERT: 'CONVERT(v, type)',
        SUBSTRING: 'SUBSTRING(s, start [, len])', SUBSTR: 'SUBSTR(s, start [, len])',
        CONCAT: 'CONCAT(a, b, …)', CONCAT_WS: 'CONCAT_WS(sep, a, b, …)',
        REPLACE: 'REPLACE(s, from, to)', TRIM: 'TRIM([LEADING|TRAILING|BOTH] [c FROM] s)',
        LPAD: 'LPAD(s, len, pad)', RPAD: 'RPAD(s, len, pad)', LEFT: 'LEFT(s, n)', RIGHT: 'RIGHT(s, n)',
        INSTR: 'INSTR(s, sub)', STRPOS: 'STRPOS(s, sub)', LOCATE: 'LOCATE(sub, s [, from])',
        SPLIT_PART: 'SPLIT_PART(s, sep, n)', REPEAT: 'REPEAT(s, n)', REVERSE: 'REVERSE(s)',
        UPPER: 'UPPER(s)', LOWER: 'LOWER(s)', LENGTH: 'LENGTH(s)', FORMAT: 'FORMAT(n, decimals)',
        REGEXP_REPLACE: 'REGEXP_REPLACE(s, pattern, replacement)',
        REGEXP_SUBSTR: 'REGEXP_SUBSTR(s, pattern)', REGEXP_LIKE: 'REGEXP_LIKE(s, pattern)',
        ROUND: 'ROUND(n [, digits])', TRUNCATE: 'TRUNCATE(n, digits)', MOD: 'MOD(a, b)',
        POWER: 'POWER(base, exp)', GREATEST: 'GREATEST(a, b, …)', LEAST: 'LEAST(a, b, …)',
        ABS: 'ABS(n)', CEIL: 'CEIL(n)', FLOOR: 'FLOOR(n)', SQRT: 'SQRT(n)', SIGN: 'SIGN(n)',
        WIDTH_BUCKET: 'WIDTH_BUCKET(v, lo, hi, buckets)',
        DATE_ADD: 'DATE_ADD(d, INTERVAL n unit)', DATE_SUB: 'DATE_SUB(d, INTERVAL n unit)',
        DATEDIFF: 'DATEDIFF(a, b)', DATE_TRUNC: 'DATE_TRUNC(unit, ts)', DATE_PART: 'DATE_PART(unit, ts)',
        DATE_FORMAT: 'DATE_FORMAT(d, format)', STR_TO_DATE: 'STR_TO_DATE(s, format)',
        EXTRACT: 'EXTRACT(unit FROM d)', TIMESTAMPDIFF: 'TIMESTAMPDIFF(unit, a, b)',
        ADD_MONTHS: 'ADD_MONTHS(d, n)', MONTHS_BETWEEN: 'MONTHS_BETWEEN(a, b)', LAST_DAY: 'LAST_DAY(d)',
        NOW: 'NOW()', CURRENT_DATE: 'CURRENT_DATE', UNIX_TIMESTAMP: 'UNIX_TIMESTAMP([d])',
        JSON_EXTRACT: 'JSON_EXTRACT(json, path)', JSON_VALUE: 'JSON_VALUE(json, path)',
        JSON_SET: 'JSON_SET(json, path, value)', JSON_KEYS: 'JSON_KEYS(json [, path])',
        JSON_LENGTH: 'JSON_LENGTH(json [, path])', JSON_CONTAINS: 'JSON_CONTAINS(json, candidate)',
        COUNT: 'COUNT(* | expr) [FILTER (WHERE …)]', SUM: 'SUM(expr)', AVG: 'AVG(expr)',
        MIN: 'MIN(expr)', MAX: 'MAX(expr)',
        GROUP_CONCAT: 'GROUP_CONCAT(expr [ORDER BY …] [SEPARATOR s])',
        STRING_AGG: 'STRING_AGG(expr, sep)', PERCENTILE_CONT: 'PERCENTILE_CONT(p) WITHIN GROUP (ORDER BY expr)',
        ROW_NUMBER: 'ROW_NUMBER() OVER (PARTITION BY … ORDER BY …)',
        RANK: 'RANK() OVER (ORDER BY …)', DENSE_RANK: 'DENSE_RANK() OVER (ORDER BY …)',
        LAG: 'LAG(expr [, offset [, default]]) OVER (…)', LEAD: 'LEAD(expr [, offset [, default]]) OVER (…)',
        NTILE: 'NTILE(n) OVER (ORDER BY …)', FIRST_VALUE: 'FIRST_VALUE(expr) OVER (…)',
        ARRAY_LENGTH: 'ARRAY_LENGTH(arr)', ARRAY_TO_STRING: 'ARRAY_TO_STRING(arr, sep)',
        STRING_TO_ARRAY: 'STRING_TO_ARRAY(s, sep)', ARRAY_CONTAINS: 'ARRAY_CONTAINS(arr, v)',
        MD5: 'MD5(s)', SHA256: 'SHA256(s)', UUID: 'UUID()', TYPEOF: 'TYPEOF(v)',
        DECODE: 'DECODE(expr, search1, result1, …, default)',
        GENERATE_SERIES: 'GENERATE_SERIES(from, to [, step])',
        STRING_SPLIT: 'STRING_SPLIT(s, sep)'
    };

    // 関数名 -> 分類。エンジンの登録表をそのまま読む（画面側で二重に持たない）
    const FN_CATEGORY = (function buildFnCategory() {
        const map = Object.create(null);
        try {
            Object.keys(LUMINA_FN_REGISTRY).forEach(cat => {
                LUMINA_FN_REGISTRY[cat].split(' ').forEach(n => { if (n) map[n.toUpperCase()] = cat; });
            });
        } catch (e) { /* エンジンが未読込なら分類なしで動く */ }
        return map;
    })();

    const FN_CATEGORY_JA = {
        'String': '文字列', 'Regexp': '正規表現', 'Numeric': '数値', 'Date & Time': '日付時刻',
        'JSON': 'JSON', 'Array': '配列', 'Null & Flow': 'NULL・分岐', 'Conversion': '型変換',
        'Encoding & Hash': '符号化・ハッシュ', 'Aggregate': '集計', 'Window': 'ウィンドウ',
        'Sequence': 'シーケンス', 'Meta': 'メタ情報'
    };

    // 候補 1 件の種別と説明。showSuggestions が並べた素の文字列を、ここで意味付けする
    function describeSuggestion(word, ctx) {
        const up = String(word).toUpperCase();
        if (ctx && ctx.tables && ctx.tables.has(word)) {
            const t = db.tables[word];
            return { kind: i18nT('表'), hint: t ? i18nT('{0} 行', (t.rowCount || 0).toLocaleString()) : '' };
        }
        if (ctx && ctx.columns && ctx.columns.has(word)) {
            return { kind: i18nT('列'), hint: (ctx.columnType && ctx.columnType[word]) || '' };
        }
        if (FN_CATEGORY[up]) {
            const cat = FN_CATEGORY[up];
            return {
                kind: i18nT('関数'),
                hint: FN_SIGNATURES[up] || ((getLang && getLang() === 'en') ? cat : (FN_CATEGORY_JA[cat] || cat))
            };
        }
        return { kind: i18nT('語'), hint: '' };
    }

    // ------------------------------------------------------------------
    // ワイヤリング
    // ------------------------------------------------------------------
    (function initEditorTools() {
        if (!els.query) return;

        // 行番号は縦スクロールに追随させる
        els.query.addEventListener('scroll', () => {
            const g = document.getElementById('editorGutter');
            if (g) g.scrollTop = els.query.scrollTop;
        });
        // 括弧の対応はカーソルが動くたびに見直す
        ['keyup', 'click', 'input'].forEach(ev => els.query.addEventListener(ev, refreshBracketMarks));
        els.query.addEventListener('blur', () => { if (bracketMarks.length) { bracketMarks = []; updateHighlight(); } });

        const bind = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
        bind('findInput', 'input', () => refreshFind(false));
        bind('findInput', 'keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); gotoHit(e.shiftKey ? -1 : 1); }
            else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
        });
        bind('replaceInput', 'keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); replaceOne(); }
            else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
        });
        bind('findPrevBtn', 'click', () => gotoHit(-1));
        bind('findNextBtn', 'click', () => gotoHit(1));
        bind('findCaseBtn', 'click', (e) => {
            findState.caseSensitive = !findState.caseSensitive;
            e.currentTarget.setAttribute('aria-pressed', findState.caseSensitive ? 'true' : 'false');
            e.currentTarget.classList.toggle('bg-blue-600', findState.caseSensitive);
            e.currentTarget.classList.toggle('text-white', findState.caseSensitive);
            refreshFind(false);
        });
        bind('findCloseBtn', 'click', closeFind);
        bind('replaceOneBtn', 'click', replaceOne);
        bind('replaceAllBtn', 'click', replaceAll);
        bind('findToggleReplaceBtn', 'click', () => {
            const rep = document.getElementById('replaceRow');
            if (rep) rep.classList.toggle('hidden');
        });

        // Ctrl+F / Ctrl+H。textarea の中にフォーカスがあってもここで拾う
        // （ブラウザ既定の検索は textarea の中身に当たらないので、必ず止める）
        document.addEventListener('keydown', (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
            const k = e.key.toLowerCase();
            if (k !== 'f' && k !== 'h') return;
            // 整形（Ctrl+Shift+F）とぶつからないように
            if (k === 'f' && e.shiftKey) return;
            const inEditor = document.activeElement === els.query
                || (document.getElementById('findBar') && document.getElementById('findBar').contains(document.activeElement));
            // モーダルを開いているときは、そちらの検索欄を邪魔しない
            if (!inEditor && document.querySelector('.fixed.inset-0.z-50:not(.hidden)')) return;
            e.preventDefault();
            openFind(k === 'h');
        });

        renderLineNumbers();
    })();

    window.renderLineNumbers = renderLineNumbers;
    window.luminaOpenFind = openFind;
    window.luminaCloseFind = closeFind;
    window.luminaFindState = () => ({
        open: findState.open, term: findState.term,
        hits: findState.hits.length, index: findState.index, caseSensitive: findState.caseSensitive
    });
    window.luminaReplaceAll = replaceAll;
    window.luminaMatchBracketAt = matchBracketAt;
    window.luminaDescribeSuggestion = describeSuggestion;
    window.luminaFnSignature = (n) => FN_SIGNATURES[String(n).toUpperCase()] || null;

    // ============================================================================
    // [SQL status] - 書いている途中の文が読める形かどうか
    //
    // 打ち間違いは**必ず 1 回失敗してから**判っていた。実行して、赤い枠を読んで、
    // 戻って直す。読めるかどうかだけなら、走らせずに判る。
    //
    // SELECT 系は EXPLAIN に掛ける（計画を立てるだけで、行は読まない）。
    // 書き込む文は下見に落とせないものがあるので、ここでは数だけ数える
    // ——「読める」と言い切れないものを緑にしない
    // ============================================================================
    (function initSqlStatus() {
        const el = document.getElementById('sqlStatus');
        const ta = document.getElementById('queryInput');
        if (!el || !ta) return;
        const MAX_LEN = 4000;      // これ以上は掛けない（打鍵ごとの負担にしない）
        let timer = null;

        function statements(sql) {
            // 素朴に数える。引用符の中の ; は数えない
            let n = 0, q = null;
            for (let i = 0; i < sql.length; i++) {
                const c = sql[i];
                if (q) { if (c === q) q = null; continue; }
                if (c === "'" || c === '"') { q = c; continue; }
                if (c === ';') n++;
            }
            const tail = sql.replace(/;\s*$/, '').trim();
            return Math.max(1, n + (sql.trim().endsWith(';') ? 0 : (tail ? 1 : 0)));
        }

        function set(cls, text, title) {
            el.className = 'text-xs truncate max-w-[20rem] ' + cls;
            el.textContent = text;
            el.title = title || text;
        }

        function check() {
            const whole = ta.value.trim();
            if (!whole) { set('text-gray-500', '', ''); return; }
            const n = statements(whole);
            const count = n > 1 ? i18nT('{0} 文', n) : '';
            const stmt = (typeof statementAtCursor === 'function'
                ? (statementAtCursor(ta.value, ta.selectionStart) || whole) : whole).trim().replace(/;$/, '').trim();
            if (!stmt || stmt.length > MAX_LEN || !/^(select|with|table|values)\b/i.test(stmt)) {
                // 判定できないものは、黙って数だけ言う（間違った太鼓判を押さない）
                set('text-gray-500', count, count ? i18nT('セミコロンで区切られた文の数です。') : '');
                return;
            }
            let err = null;
            try {
                const res = db.executeQuery('EXPLAIN ' + stmt);
                err = res && res.error ? String(res.error) : null;
            } catch (e) { err = String(e && e.message ? e.message : e); }
            // 「読める / 読めません」では何が読めないのか（人か機械か）が
            // 読み取れなかった。見ているのは文法だけなので、そう言う
            if (err) {
                set('text-amber-700', (count ? count + ' · ' : '') + i18nT('⚠ 文法エラーがあります'), err);
            } else {
                set('text-green-700', (count ? count + ' · ' : '') + i18nT('✓ 文法は通ります'),
                    i18nT('文法としては通ります（結果が正しいかどうかは別です）。'));
            }
        }
        // 「実行せずに確認する」は SELECT なら実行計画、UPDATE / DELETE なら対象の行を出す。
        // 名前は 1 つなのに出すものが 2 つあるので、いまの文に合わせて説明を変える
        function describeExplain() {
            const btn = document.getElementById('explainBtn');
            if (!btn) return;
            const stmt = (typeof statementAtCursor === 'function'
                ? (statementAtCursor(ta.value, ta.selectionStart) || ta.value) : ta.value).trim();
            const write = /^\s*(update|delete|insert|merge)\b/i.test(stmt);
            btn.title = write
                ? i18nT('実行せずに確認する (Ctrl+Shift+E) — この文が書き換える行を、書き換えずに一覧します')
                : i18nT('実行せずに確認する (Ctrl+Shift+E) — この文の読み方（実行計画）を出します');
        }
        function schedule() { clearTimeout(timer); timer = setTimeout(() => { check(); describeExplain(); }, 500); }
        ta.addEventListener('input', schedule);
        ta.addEventListener('click', schedule);
        ta.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow')) schedule(); });
        window.luminaCheckSqlStatus = check;
        window.luminaSqlStatusText = () => el.textContent;
    })();

