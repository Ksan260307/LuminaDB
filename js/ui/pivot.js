    // ============================================================================
    // [Pivot] - SQL を書かずにクロス集計する
    //
    //   README の 3 つの用途のうち「手元のデータを集計したい」だけは、
    //   最後の一歩が SQL に残っていた。CSV を放り込むところまでは誰でもできるのに、
    //   `GROUP BY` を書けない人はそこで止まる。
    //
    //   ここは「行・列・値・集計方法」を選ぶと SQL を組み立てて実行する画面。
    //   組み立てた SQL は**必ずエディタに出す**ので、そこから手で育てられる
    //   （画面が裏で実行して結果だけ返す作りにすると、覚える機会が消える）。
    //
    //   列の展開は PIVOT 構文ではなく条件付き集計
    //   （`SUM(CASE WHEN c = 'A' THEN v END)`）で書く。読んで意味が判る形で、
    //   そのまま他の DB へ持って行けるため。
    // ============================================================================

    // 列に展開する値の上限。これを超える分類軸は表として読めない
    const PIVOT_MAX_COLUMNS = 30;
    const PIVOT_AGGS = [
        { v: 'SUM', ja: '合計' },
        { v: 'COUNT', ja: '件数' },
        { v: 'AVG', ja: '平均' },
        { v: 'MIN', ja: '最小' },
        { v: 'MAX', ja: '最大' },
        { v: 'COUNT_DISTINCT', ja: '相異なり数' }
    ];

    let pivotState = { table: '', rows: [], col: '', valueCol: '', agg: 'SUM', where: '' };
    // 絞り込み欄の打鍵をまとめるためのタイマー（下の initPivot で使う）
    let pivotPreviewTimer = null;

    function pivotTables() {
        return Object.keys(db.tables).filter(t => !t.startsWith('__') && !db.tables[t].isTemp).sort();
    }
    function pivotColumns(tbl) {
        const t = db.tables[tbl];
        return t ? Object.keys(t.cols) : [];
    }
    function pivotNumericColumns(tbl) {
        const t = db.tables[tbl];
        if (!t) return [];
        return Object.keys(t.cols).filter(c => {
            const ty = String((t.colTypes && t.colTypes[c]) || '').toUpperCase();
            return ty === 'INTEGER' || ty === 'FLOAT' || ty === 'INT' || ty === 'NUMERIC' || ty === 'DECIMAL' || ty === 'REAL';
        });
    }

    // 分類の値を列名にする。識別子として使える形へ均し、重なりは連番で解く
    function pivotAlias(value, used) {
        let base = String(value === null || value === undefined ? 'null' : value)
            .toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
        if (base === '') base = 'v';
        if (/^[0-9]/.test(base)) base = 'v_' + base;
        base = base.slice(0, 40);
        let out = base, k = 2;
        while (used.has(out)) out = base + '_' + (k++);
        used.add(out);
        return out;
    }

    const pivotLit = (v) => {
        if (v === null || v === undefined) return null;
        if (typeof v === 'number') return String(v);
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        return "'" + String(v).replace(/'/g, "''") + "'";
    };

    // 集計の式。COUNT だけは対象列が無くても成立する（* で数える）
    function pivotAggExpr(agg, expr) {
        if (agg === 'COUNT_DISTINCT') return `COUNT(DISTINCT ${expr})`;
        return `${agg}(${expr})`;
    }

    // 組み立ての本体。{ sql } か { error }
    function buildPivotSql(st) {
        const tbl = st.table;
        if (!tbl || !db.tables[tbl]) return { error: i18nT('表を選んでください。') };
        if (st.rows.length === 0) return { error: i18nT('行にする列を 1 つ以上選んでください。') };
        const needsValue = st.agg !== 'COUNT';
        if (needsValue && !st.valueCol) return { error: i18nT('値にする列を選んでください（件数を数えるだけなら「件数」を選びます）。') };

        const where = String(st.where || '').trim();
        const whereSql = where ? `\nWHERE ${where}` : '';
        const rowsSql = st.rows.join(', ');
        const valueExpr = needsValue ? st.valueCol : '*';

        if (!st.col) {
            // 列の分類が無いなら、ただの GROUP BY。無理に横へ広げない
            const alias = needsValue ? `${st.agg.toLowerCase().replace('_', '')}_${st.valueCol}` : 'count';
            return {
                sql: `SELECT ${rowsSql}, ${pivotAggExpr(st.agg, valueExpr)} AS ${alias}\n`
                    + `FROM ${tbl}${whereSql}\n`
                    + `GROUP BY ${rowsSql}\n`
                    + `ORDER BY ${rowsSql}`
            };
        }

        // 列に展開する値は、実データから拾う（並びは値の昇順で固定する）
        const probe = db.executeQuery(
            `SELECT DISTINCT ${st.col} AS v FROM ${tbl}${whereSql ? ' WHERE ' + where : ''} ORDER BY v`);
        if (probe.error) return { error: probe.error };
        const values = (probe.data || []).map(r => r.v);
        if (values.length === 0) return { error: i18nT('列に展開する値がありません。') };
        if (values.length > PIVOT_MAX_COLUMNS) {
            return { error: i18nT('{0} には {1} 種類の値があります（上限 {2}）。絞り込むか、行の側へ回してください。',
                st.col, values.length.toLocaleString(), PIVOT_MAX_COLUMNS) };
        }

        const used = new Set(st.rows.map(r => r.toLowerCase()));
        // 列名 -> 本来の値。`東京` は識別子にできないので別名は v_2 のような形になる。
        // 何の列なのかは結果グリッドに「ラベル」として渡して見出しの下に出す
        // （これが無いと、日本語の分類でクロス集計すると v / v_2 / v_3 だけが並ぶ）
        const labels = Object.create(null);
        const cells = values.map(v => {
            const lit = pivotLit(v);
            const cond = lit === null ? `${st.col} IS NULL` : `${st.col} = ${lit}`;
            const inner = needsValue ? st.valueCol : '1';
            // COUNT(*) は CASE と噛み合わないので、条件に合う行だけ 1 を数える形にする
            const expr = st.agg === 'COUNT'
                ? `COUNT(CASE WHEN ${cond} THEN 1 END)`
                : pivotAggExpr(st.agg, `CASE WHEN ${cond} THEN ${inner} END`);
            const alias = pivotAlias(v, used);
            const shown = v === null || v === undefined ? 'NULL' : String(v);
            if (shown !== alias) labels[alias] = shown;
            // 別名が値と違うときは SQL にも書き添える。エディタへ出す SQL だけを
            // 見た人にも対応が判るように（画面の外へ持ち出したときに効く）。
            // 注釈は行末コメントなので**カンマより後ろ**に置く（前に置くと
            // 区切りのカンマごとコメントに飲まれて SQL が壊れる）
            return { text: `  ${expr} AS ${alias}`, note: shown !== alias ? shown.replace(/\r?\n/g, ' ') : null };
        });
        // 横計も足す。クロス集計を見るときは、まず行の合計から読むため
        const totalExpr = st.agg === 'COUNT' ? 'COUNT(*)' : pivotAggExpr(st.agg, valueExpr);
        const totalAlias = pivotAlias('total', used);
        cells.push({ text: `  ${totalExpr} AS ${totalAlias}`, note: null });
        labels[totalAlias] = i18nT('合計');

        // カンマを先に、注釈をその後ろに
        const cellSql = cells
            .map((c, i) => c.text + (i < cells.length - 1 ? ',' : '') + (c.note ? `   -- ${c.note}` : ''))
            .join('\n');

        return {
            sql: `SELECT ${rowsSql},\n${cellSql}\n`
                + `FROM ${tbl}${whereSql}\n`
                + `GROUP BY ${rowsSql}\n`
                + `ORDER BY ${rowsSql}`,
            columns: values.length,
            labels
        };
    }

    // ------------------------------------------------------------------
    // 画面
    // ------------------------------------------------------------------
    function renderPivot() {
        const box = document.getElementById('pivotBody');
        if (!box) return;
        const tables = pivotTables();
        if (tables.length === 0) {
            box.innerHTML = `<div class="text-sm text-gray-500 text-center py-10">${escapeHtml(i18nT('表がまだありません。'))}</div>`;
            return;
        }
        if (!pivotState.table || !db.tables[pivotState.table]) {
            pivotState.table = tables[0];
            pivotState.rows = []; pivotState.col = ''; pivotState.valueCol = '';
        }
        const cols = pivotColumns(pivotState.table);
        const nums = pivotNumericColumns(pivotState.table);

        const opt = (v, sel, label) => `<option value="${escapeHtml(v)}"${v === sel ? ' selected' : ''}>${escapeHtml(label === undefined ? v : label)}</option>`;

        box.innerHTML = `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label class="flex flex-col gap-1">
              <span class="text-gray-600 font-medium">${escapeHtml(i18nT('表'))}</span>
              <select id="pivotTable" class="bg-gray-50 border border-gray-300 text-gray-800 rounded px-2 py-1.5 outline-none focus:border-blue-500 cursor-pointer">
                ${tables.map(t => opt(t, pivotState.table)).join('')}
              </select>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-gray-600 font-medium">${escapeHtml(i18nT('絞り込み（WHERE。任意）'))}</span>
              <input id="pivotWhere" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(pivotState.where)}"
                     placeholder="${escapeHtml(i18nT('例: amount > 0'))}"
                     class="bg-gray-50 border border-gray-300 text-gray-800 font-mono rounded px-2 py-1.5 outline-none focus:border-blue-500">
            </label>
          </div>

          <div class="mt-3">
            <div class="text-xs text-gray-600 font-medium mb-1">${escapeHtml(i18nT('行にする列（縦に並ぶ分類）'))}</div>
            <div id="pivotRows" class="flex flex-wrap gap-1.5">
              ${cols.map(c => `<button type="button" data-col="${escapeHtml(c)}"
                  class="pivot-row-btn text-xs px-2 py-1 rounded border transition-colors ${pivotState.rows.includes(c)
                      ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'}"
                  aria-pressed="${pivotState.rows.includes(c)}">${escapeHtml(c)}</button>`).join('')}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 text-xs">
            <label class="flex flex-col gap-1">
              <span class="text-gray-600 font-medium">${escapeHtml(i18nT('列にする分類（横に広がる。任意）'))}</span>
              <select id="pivotCol" class="bg-gray-50 border border-gray-300 text-gray-800 rounded px-2 py-1.5 outline-none focus:border-blue-500 cursor-pointer">
                <option value="">${escapeHtml(i18nT('（なし）'))}</option>
                ${cols.filter(c => !pivotState.rows.includes(c)).map(c => opt(c, pivotState.col)).join('')}
              </select>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-gray-600 font-medium">${escapeHtml(i18nT('集計方法'))}</span>
              <select id="pivotAgg" class="bg-gray-50 border border-gray-300 text-gray-800 rounded px-2 py-1.5 outline-none focus:border-blue-500 cursor-pointer">
                ${PIVOT_AGGS.map(a => opt(a.v, pivotState.agg, `${i18nT(a.ja)}（${a.v.replace('_', ' ')}）`)).join('')}
              </select>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-gray-600 font-medium">${escapeHtml(i18nT('値にする列'))}</span>
              <select id="pivotValue" class="bg-gray-50 border border-gray-300 text-gray-800 rounded px-2 py-1.5 outline-none focus:border-blue-500 cursor-pointer"${pivotState.agg === 'COUNT' ? ' disabled' : ''}>
                <option value="">${escapeHtml(i18nT('（選んでください）'))}</option>
                ${(pivotState.agg === 'SUM' || pivotState.agg === 'AVG' ? nums : cols).map(c => opt(c, pivotState.valueCol)).join('')}
              </select>
            </label>
          </div>`;

        box.querySelectorAll('.pivot-row-btn').forEach(b => {
            b.addEventListener('click', () => {
                const c = b.dataset.col;
                const i = pivotState.rows.indexOf(c);
                if (i === -1) pivotState.rows.push(c); else pivotState.rows.splice(i, 1);
                if (pivotState.col === c) pivotState.col = '';
                renderPivot();
                updatePivotPreview();
            });
        });
        const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('change', fn); };
        bind('pivotTable', () => {
            pivotState.table = document.getElementById('pivotTable').value;
            pivotState.rows = []; pivotState.col = ''; pivotState.valueCol = '';
            renderPivot(); updatePivotPreview();
        });
        bind('pivotCol', () => { pivotState.col = document.getElementById('pivotCol').value; updatePivotPreview(); });
        bind('pivotAgg', () => {
            pivotState.agg = document.getElementById('pivotAgg').value;
            renderPivot(); updatePivotPreview();
        });
        bind('pivotValue', () => { pivotState.valueCol = document.getElementById('pivotValue').value; updatePivotPreview(); });
        const w = document.getElementById('pivotWhere');
        // 絞り込み欄は 1 文字ごとに組み立て直さない。
        // buildPivotSql は列に展開する値を拾うために **実データへ問い合わせる**ので、
        // 打鍵ごとに走らせると大きい表で目に見えて重くなる（打っている最中は
        // 大半が構文として不完全でもある）
        if (w) w.addEventListener('input', () => {
            pivotState.where = w.value;
            clearTimeout(pivotPreviewTimer);
            pivotPreviewTimer = setTimeout(updatePivotPreview, 250);
        });

        updatePivotPreview();
    }

    function updatePivotPreview() {
        const pre = document.getElementById('pivotPreview');
        const run = document.getElementById('pivotRunBtn');
        const err = document.getElementById('pivotError');
        if (!pre) return;
        const built = buildPivotSql(pivotState);
        if (built.error) {
            pre.textContent = '';
            if (err) { err.textContent = built.error; err.classList.remove('hidden'); }
            if (run) run.disabled = true;
            return;
        }
        if (err) { err.textContent = ''; err.classList.add('hidden'); }
        if (run) run.disabled = false;
        pre.textContent = built.sql;
    }

    function runPivot() {
        const built = buildPivotSql(pivotState);
        if (built.error) { showToast(built.error, true); return null; }
        closeModal('pivotModal');
        // 組み立てた SQL は必ずエディタへ出す。ここから手で育てられるように
        loadIntoEditor(built.sql);
        // 列見出しに添える本来の値を、この SQL のぶんとして預ける
        if (typeof luminaSetResultColumnLabels === 'function') {
            luminaSetResultColumnLabels(built.labels || null, built.sql);
        }
        runQuery();
        return built;
    }

    function openPivot(table) {
        if (table && db.tables[table]) {
            pivotState.table = table;
            pivotState.rows = []; pivotState.col = ''; pivotState.valueCol = '';
        }
        renderPivot();
        openModal('pivotModal');
    }

    (function initPivot() {
        const open = document.getElementById('openPivotBtn');
        if (open) open.addEventListener('click', () => openPivot());
        const run = document.getElementById('pivotRunBtn');
        if (run) run.addEventListener('click', runPivot);
        const copy = document.getElementById('pivotCopyBtn');
        if (copy) copy.addEventListener('click', () => {
            const built = buildPivotSql(pivotState);
            if (built.error) { showToast(built.error, true); return; }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(built.sql)
                    .then(() => showToast(i18nT('SQL をコピーしました。')))
                    .catch(() => showToast(i18nT('コピーに失敗しました。'), true));
            }
        });
    })();

    window.openPivot = openPivot;
    window.renderPivot = renderPivot;
    window.luminaBuildPivotSql = buildPivotSql;
    window.luminaPivotState = (next) => { if (next) Object.assign(pivotState, next); return pivotState; };
