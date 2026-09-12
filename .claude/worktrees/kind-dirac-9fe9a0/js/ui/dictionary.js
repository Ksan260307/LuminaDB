    // ============================================================================
    // [Data Dictionary] - 全部の表と列を 1 枚で見る
    //
    //   これまで全体像を見る手立ては 3 つに割れていた:
    //     ・ER 図       … 表と表の関係だけ（列の中身は判らない）
    //     ::列プロファイル … 1 表ずつ（横断して探せない）
    //     ・サイドバー   … 一覧はできるが、型と制約が縦に長く伸びるだけ
    //
    //   ここは「表 × 列」を 1 つの検索できる表にする。引き継ぎ資料を作るとき、
    //   仕様書と突き合わせるとき、`COMMENT ON` で書いた説明を読み返すときの面。
    //   COMMENT ON は書けるのに、読む場所が SQL の外にどこにも無かった。
    //
    //   NULL 率と相異なり数は中身を数える必要があるので、行数が大きいときは
    //   自動では出さない（開いた瞬間に数秒固まるほうが困る）。押せば数える。
    // ============================================================================

    // これを超える行数のときは、統計を自動では計算しない。
    // 20 万行 × 10 列で 200 万回の走査になり、開いた瞬間に画面が止まる
    const DICT_AUTO_STAT_ROWS = 50000;

    let dictStatsOn = false;      // 統計まで出すか
    let dictSearchText = '';

    function dictTotalRows() {
        let n = 0;
        for (const t of Object.keys(db.tables)) n += db.tables[t].rowCount || 0;
        return n;
    }

    // 1 行 = 1 列。表の情報は繰り返して持たせる（絞り込んでも表名が消えないように）
    function buildDictRows(withStats) {
        const out = [];
        // ビューも 1 枚に含める。
        //
        // 「全部の表と列を 1 枚で見る（データ辞書）」と説明しているのに、
        // 出ていたのは表だけだった。ビューは列の別名や式で組み立てられている
        // ぶん、どの列が何なのかをまとめて見たい相手そのもの。
        // 索引は列ではなく列の**上に載るもの**なので、印（IDX）として
        // その列の行に足す
        const idxByCol = Object.create(null);
        Object.keys(db.indexNames || {}).forEach(ix => {
            const meta = db.indexNames[ix];
            if (!meta || !meta.table) return;
            (meta.cols || [meta.col]).forEach(c => {
                if (!c) return;
                const key = meta.table + '.' + c;
                (idxByCol[key] || (idxByCol[key] = [])).push(ix);
            });
        });

        Object.keys(db.tables).forEach(tbl => {
            const t = db.tables[tbl];
            if (t.isTemp) return;
            const cols = Object.keys(t.cols);
            cols.forEach(col => {
                // 外部キーは複合のことがある（fk.cols / fk.refCols）。
                // 単一列の形（fk.col / fk.refCol）だけを見ていると、
                // 複合キーの表が「FK なし」に見えてしまう
                const fk = (t.foreignKeys || []).find(f => (f.cols || [f.col]).includes(col)) || null;
                const fkRef = fk
                    ? (() => {
                        const cs = fk.cols || [fk.col];
                        const rs = fk.refCols || [fk.refCol];
                        const i = cs.indexOf(col);
                        return `${fk.refTable}.${rs[i] !== undefined ? rs[i] : rs.join('+')}`;
                    })()
                    : '';
                const isCompositePk = (t.compositeKeys || []).some(ck => ck.isPK && ck.cols.includes(col));
                const flags = [];
                if (t.primaryKey === col || isCompositePk) flags.push('PK');
                if (fk) flags.push('FK');
                if ((t.uniqueCols || []).includes(col)) flags.push('UQ');
                if ((t.notNullCols || []).includes(col)) flags.push('NN');
                if (t.autoIncrementCol === col) flags.push('AI');
                if (t.generatedCols && t.generatedCols[col]) flags.push('GEN');
                if (idxByCol[tbl + '.' + col]) flags.push('IDX');
                // 既定値は式のこともあるので、DESCRIBE と同じ整形を通す
                const def = (t.defaults && col in t.defaults && t.defaults[col] !== null && t.defaults[col] !== undefined)
                    ? String(typeof db._defaultToText === 'function' ? db._defaultToText(t.defaults[col]) : t.defaults[col])
                    : '';
                let stat = null;
                if (withStats) {
                    const values = new Array(t.rowCount);
                    for (let i = 0; i < t.rowCount; i++) values[i] = t.getValue(col, i);
                    stat = profileValues(values, 1);
                }
                out.push({
                    table: tbl,
                    rows: t.rowCount,
                    column: col,
                    type: (t.colTypes && t.colTypes[col]) ? t.colTypes[col] : 'ANY',
                    flags,
                    ref: fkRef,
                    def,
                    nullPct: stat ? stat.nullPct : null,
                    distinct: stat ? stat.distinct : null,
                    comment: db.comments[`column:${tbl}.${col}`] || ''
                });
            });
            // 列を 1 つも持たない表も、存在自体は見えるようにする
            if (cols.length === 0) {
                out.push({
                    table: tbl, rows: t.rowCount, column: '', type: '', flags: [], ref: '', def: '',
                    nullPct: null, distinct: null, comment: db.comments[`table:${tbl}`] || ''
                });
            }
        });

        // ビューの列も同じ 1 枚に並べる。
        // 列の顔ぶれは実際に 1 行取ってみて確かめる（定義の解析はここでは持たない）
        Object.keys(db.views || {}).forEach(vw => {
            let cols = [];
            try {
                const r = db.executeQuery(`SELECT * FROM ${vw} LIMIT 1`);
                if (!r.error && Array.isArray(r.columns) && r.columns.length) cols = r.columns;
                else if (!r.error && r.data && r.data[0]) cols = Object.keys(r.data[0]);
            } catch (e) { cols = []; }
            if (cols.length === 0) {
                out.push({ table: vw, rows: null, column: '', type: '', flags: ['VIEW'], ref: '', def: '',
                           nullPct: null, distinct: null, comment: db.comments[`table:${vw}`] || '' });
                return;
            }
            cols.forEach(col => {
                out.push({
                    table: vw, rows: null, column: col, type: 'ANY', flags: ['VIEW'], ref: '', def: '',
                    nullPct: null, distinct: null, comment: db.comments[`column:${vw}.${col}`] || ''
                });
            });
        });
        return out;
    }

    function dictFilter(rows, q) {
        const s = q.trim().toLowerCase();
        if (!s) return rows;
        return rows.filter(r =>
            r.table.toLowerCase().includes(s)
            || r.column.toLowerCase().includes(s)
            || String(r.type).toLowerCase().includes(s)
            || r.flags.join(' ').toLowerCase().includes(s)
            || r.ref.toLowerCase().includes(s)
            || String(r.comment).toLowerCase().includes(s));
    }

    // 2 文字の略語が何の略なのかは、表の中では読み取れない。
    // サイドバーの木と同じ語を当てる（画面ごとに呼び名が変わらないように）
    const FLAG_WORD = {
        PK: '主キー', FK: '外部キー', UQ: '一意', NN: 'NULL 不可',
        AI: '自動採番', GEN: '生成列', IDX: '索引'
    };

    const DICT_FLAG_CLASS = {
        PK: 'bg-amber-100 text-amber-700 border-amber-200',
        FK: 'bg-sky-100 text-sky-700 border-sky-200',
        UQ: 'bg-violet-100 text-violet-700 border-violet-200',
        NN: 'bg-gray-100 text-gray-600 border-gray-200',
        AI: 'bg-green-100 text-green-700 border-green-200',
        GEN: 'bg-teal-100 text-teal-700 border-teal-200'
    };

    function renderDictionary() {
        const body = document.getElementById('dictBody');
        const count = document.getElementById('dictCount');
        const note = document.getElementById('dictNote');
        if (!body) return;
        const all = buildDictRows(dictStatsOn);
        const rows = dictFilter(all, dictSearchText);
        const tables = new Set(rows.map(r => r.table));
        if (count) {
            count.textContent = dictSearchText.trim()
                ? i18nT('（{0} 表 / {1} 列 — 全 {2} 列から絞り込み）', tables.size, rows.length, all.length)
                : i18nT('（{0} 表 / {1} 列）', tables.size, rows.length);
        }
        if (rows.length === 0) {
            body.innerHTML = `<div class="text-sm text-gray-500 text-center py-10">${escapeHtml(i18nT('一致する列がありません。'))}</div>`;
            return;
        }

        const statCols = dictStatsOn
            ? `<th class="px-3 py-2 font-semibold text-right">NULL%</th><th class="px-3 py-2 font-semibold text-right">${escapeHtml(i18nT('相異なり'))}</th>`
            : '';
        // 同じ表が続く間は表名を出さない（縦に同じ語が並ぶと列の違いが読み取りにくい）
        let prev = null;
        const trs = rows.map(r => {
            const first = r.table !== prev;
            prev = r.table;
            const badges = r.flags.map(f =>
                `<span class="ml-1 text-[10px] leading-none px-1 py-0.5 rounded border font-semibold ${DICT_FLAG_CLASS[f] || ''}"`
                + ` title="${escapeHtml(i18nT(FLAG_WORD[f] || f))}">${f}</span>`).join(' ');
            const stat = dictStatsOn
                ? `<td class="px-3 py-1.5 text-right font-mono">${r.nullPct === null ? '—' : r.nullPct + '%'}</td>`
                  + `<td class="px-3 py-1.5 text-right font-mono">${r.distinct === null ? '—' : r.distinct.toLocaleString()}</td>`
                : '';
            return `<tr class="border-b border-gray-100 last:border-0 hover:bg-gray-50${first ? ' border-t-2 border-t-gray-200' : ''}">`
                + `<td class="px-3 py-1.5 font-mono ${first ? 'text-gray-700 font-semibold' : 'text-gray-500'}">`
                + (first ? `<button type="button" class="dict-table-btn hover:text-blue-600 hover:underline" data-table="${escapeHtml(r.table)}"`
                         + ` title="${escapeHtml(r.rows === null
                                ? i18nT('{0}（ビュー）— クリックで中身を新しいタブに開く', r.table)
                                : i18nT('{0}（{1} 行）— クリックで中身を新しいタブに開く', r.table, r.rows.toLocaleString()))}">${escapeHtml(r.table)}</button>`
                         // 丸めた数だけでは何の数か判らない（列数とも読める）。
                         // 読み札は上のボタンが持つので、飾りは読み上げから外す
                         + `<span aria-hidden="true" class="ml-1.5 text-[10px] text-gray-500 font-sans">${r.rows === null ? '' : r.rows.toLocaleString()}</span>`
                         : '')
                + `</td>`
                + `<td class="px-3 py-1.5 font-mono text-gray-700">${escapeHtml(r.column)}</td>`
                + `<td class="px-3 py-1.5 text-gray-600 uppercase text-[11px]">${escapeHtml(r.type)}</td>`
                + `<td class="px-3 py-1.5 whitespace-nowrap">${badges}</td>`
                + `<td class="px-3 py-1.5 font-mono text-gray-600">${escapeHtml(r.ref)}</td>`
                + `<td class="px-3 py-1.5 font-mono text-gray-600">${escapeHtml(r.def)}</td>`
                + stat
                + `<td class="px-3 py-1.5 text-gray-600">${escapeHtml(r.comment)}</td>`
                + `</tr>`;
        }).join('');

        body.innerHTML = `<table class="w-full text-left text-xs whitespace-nowrap">`
            + `<thead class="bg-gray-100 text-gray-600 sticky top-0 z-10"><tr>`
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('表'))}</th>`
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('列'))}</th>`
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('型'))}</th>`
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('制約'))}</th>`
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('参照先'))}</th>`
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('既定値'))}</th>`
            + statCols
            + `<th class="px-3 py-2 font-semibold">${escapeHtml(i18nT('説明（COMMENT ON）'))}</th>`
            + `</tr></thead><tbody class="font-mono">${trs}</tbody></table>`;

        body.querySelectorAll('.dict-table-btn').forEach(b => {
            b.addEventListener('click', () => {
                closeModal('dictModal');
                loadIntoEditor(`SELECT * FROM ${b.dataset.table} LIMIT 100`);
                runQuery();
            });
        });

        if (note) {
            const total = dictTotalRows();
            note.textContent = dictStatsOn
                ? i18nT('NULL 率と相異なり数は、いま表に入っている値を数えたものです。')
                : i18nT('「統計も出す」を押すと NULL 率と相異なり数を数えます（全 {0} 行）。', total.toLocaleString());
        }
    }

    // 引き継ぎ資料へそのまま貼れる形。Markdown なら課題票にもリポジトリにも置ける
    function dictionaryToMarkdown() {
        const rows = dictFilter(buildDictRows(dictStatsOn), dictSearchText);
        const head = [i18nT('表'), i18nT('列'), i18nT('型'), i18nT('制約'), i18nT('参照先'), i18nT('既定値')]
            .concat(dictStatsOn ? ['NULL%', i18nT('相異なり')] : [])
            .concat([i18nT('説明')]);
        const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/\|/g, '\\|');
        const lines = [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`];
        rows.forEach(r => {
            const cells = [r.table, r.column, r.type, r.flags.join(' '), r.ref, r.def]
                .concat(dictStatsOn ? [r.nullPct === null ? '' : r.nullPct + '%', r.distinct === null ? '' : r.distinct] : [])
                .concat([r.comment]);
            lines.push(`| ${cells.map(esc).join(' | ')} |`);
        });
        return lines.join('\n');
    }

    function openDictionary() {
        // 小さい DB なら黙って数えてしまう（押させる意味が無い）
        if (dictTotalRows() <= DICT_AUTO_STAT_ROWS) dictStatsOn = true;
        renderDictionary();
        syncDictStatsBtn();
        openModal('dictModal');
    }

    function syncDictStatsBtn() {
        const b = document.getElementById('dictStatsBtn');
        if (!b) return;
        b.textContent = dictStatsOn ? i18nT('統計を隠す') : i18nT('統計も出す');
        b.setAttribute('aria-pressed', dictStatsOn ? 'true' : 'false');
    }

    (function initDictionary() {
        const open = document.getElementById('openDictBtn');
        if (open) open.addEventListener('click', openDictionary);
        const search = document.getElementById('dictSearch');
        if (search) {
            search.addEventListener('input', () => { dictSearchText = search.value; renderDictionary(); });
        }
        const clear = document.getElementById('dictSearchClear');
        if (clear) clear.addEventListener('click', () => {
            const s = document.getElementById('dictSearch');
            if (s) { s.value = ''; dictSearchText = ''; renderDictionary(); s.focus(); }
        });
        const stats = document.getElementById('dictStatsBtn');
        if (stats) stats.addEventListener('click', () => {
            dictStatsOn = !dictStatsOn;
            syncDictStatsBtn();
            renderDictionary();
        });
        const copy = document.getElementById('dictCopyBtn');
        if (copy) copy.addEventListener('click', () => {
            const md = dictionaryToMarkdown();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(md)
                    .then(() => showToast(i18nT('データ辞書を Markdown としてコピーしました。')))
                    .catch(() => showToast(i18nT('コピーに失敗しました。'), true));
            } else {
                showToast(i18nT('この環境ではコピーできません。'), true);
            }
        });
    })();

    // 言語を切り替えたときの描き直し。**開いているときだけ**やる
    // （閉じたまま呼ぶと、見えない表のために全表を数え直すことになる）
    function redrawDictionary() {
        const el = document.getElementById('dictModal');
        if (!el || el.classList.contains('hidden')) return;
        renderDictionary();
        syncDictStatsBtn();
    }

    window.openDictionary = openDictionary;
    window.renderDictionary = renderDictionary;
    window.redrawDictionary = redrawDictionary;
    window.luminaDictionaryRows = buildDictRows;
    window.luminaDictionaryMarkdown = dictionaryToMarkdown;
