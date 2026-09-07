    // ============================================================================
    // [Performance] - 重いのはどのクエリか
    //
    //   エンジンは前から `SHOW PROFILE`（直前の 1 本）と
    //   `SHOW SLOW QUERIES`（閾値を超えたものの履歴）を持っていて、
    //   コマンドリファレンスの例文にも載っている。ところが**画面が無かった**ので、
    //   知っている人が思い出したときにだけ手で打つものになっていた。
    //
    //   「どのクエリが重いか」は自分では覚えていられない種類の情報なので、
    //   一覧として置いておく。閾値もここで変えられる（既定 50ms）。
    //   行をクリックすると、その SQL がエディタへ戻る
    // ============================================================================

    // 閾値はエンジンが持っている値をそのまま読む。
    // SHOW VARIABLES は「明示的に設定した分」しか返さないので、
    // 既定のままだと空になり、画面には常に 50 と出てしまっていた
    function perfThreshold() {
        const v = Number(db.slowLogThresholdMs);
        return Number.isFinite(v) ? v : 50;
    }

    function perfRows(sql) {
        const r = db.executeQuery(sql);
        return r.error ? { error: r.error } : { data: r.data || [] };
    }

    // SQL は長いので 1 行に畳んで出す。全文は title で読める
    function perfSqlCell(sql) {
        const one = String(sql || '').replace(/\s+/g, ' ').trim();
        const short = one.length > 110 ? one.slice(0, 107) + '…' : one;
        return `<button type="button" class="perf-sql text-left font-mono text-gray-700 hover:text-blue-700 hover:underline truncate w-full"`
            + ` data-sql="${escapeHtml(one)}" title="${escapeHtml(one.slice(0, 400))}">${escapeHtml(short)}</button>`;
    }

    function renderPerf() {
        const body = document.getElementById('perfBody');
        if (!body) return;
        const th = perfThreshold();
        // 直近 10 本を出す。1 本だけだと「さっき遅かったのはどれか」を追えず、
        // パネルを開くまでに別のクエリを流すと、見たいものが押し出されていた
        const last = perfRows('SHOW PROFILE 10');
        const slow = perfRows('SHOW SLOW QUERIES');
        const thInput = document.getElementById('perfThreshold');
        if (thInput && document.activeElement !== thInput) thInput.value = String(th);

        const section = (title, note, inner) =>
            `<div class="mb-4"><div class="text-xs font-semibold text-gray-700 mb-1">${escapeHtml(title)}</div>`
            + (note ? `<div class="text-xs text-gray-500 mb-1.5">${escapeHtml(note)}</div>` : '')
            + inner + `</div>`;

        const table = (rows, empty) => {
            if (!rows || rows.length === 0) {
                return `<div class="text-xs text-gray-500 border border-gray-200 rounded px-3 py-4 text-center">${escapeHtml(empty)}</div>`;
            }
            return `<div class="border border-gray-200 rounded overflow-x-auto"><table class="w-full text-left text-xs">`
                + `<thead class="bg-gray-100 text-gray-600"><tr>`
                + `<th class="px-3 py-1.5 font-semibold w-16 text-right">${escapeHtml(i18nT('ミリ秒'))}</th>`
                + `<th class="px-3 py-1.5 font-semibold w-20 text-right">${escapeHtml(i18nT('走査行'))}</th>`
                + `<th class="px-3 py-1.5 font-semibold">SQL</th></tr></thead><tbody>`
                + rows.map(r => `<tr class="border-t border-gray-100 hover:bg-gray-50">`
                    + `<td class="px-3 py-1.5 text-right font-mono ${Number(r.DurationMs) >= th ? 'text-amber-700 font-semibold' : 'text-gray-700'}">${escapeHtml(String(r.DurationMs))}</td>`
                    + `<td class="px-3 py-1.5 text-right font-mono text-gray-600">${escapeHtml(r.Rows === null || r.Rows === undefined ? '—' : String(r.Rows))}</td>`
                    + `<td class="px-3 py-1.5 max-w-0">${perfSqlCell(r.Statement)}`
                    + (r.Error ? `<div class="text-red-600 mt-0.5">${escapeHtml(String(r.Error))}</div>` : '')
                    + `</td></tr>`).join('')
                + `</tbody></table></div>`;
        };

        body.innerHTML =
            section(i18nT('直近に実行したクエリ'), i18nT('新しい順に 10 本まで。'),
                last.error ? `<div class="text-xs text-red-600">${escapeHtml(last.error)}</div>`
                           : table(last.data, i18nT('まだ何も実行していません。')))
            + section(i18nT('遅かったクエリ'),
                i18nT('{0} ミリ秒を超えたものが新しい順に並びます。', th.toLocaleString()),
                slow.error ? `<div class="text-xs text-red-600">${escapeHtml(slow.error)}</div>`
                           : table(slow.data, i18nT('閾値を超えたクエリはまだありません。')));

        body.querySelectorAll('.perf-sql').forEach(b => {
            b.addEventListener('click', () => {
                closeModal('perfModal');
                loadIntoEditor(b.dataset.sql);
                els.query.focus();
            });
        });
    }

    function openPerf() {
        renderPerf();
        openModal('perfModal');
    }

    (function initPerf() {
        const btn = document.getElementById('perfRefreshBtn');
        if (btn) btn.addEventListener('click', renderPerf);
        const th = document.getElementById('perfThreshold');
        if (th) {
            th.addEventListener('change', () => {
                const v = Math.max(0, Math.round(Number(th.value) || 0));
                // 閾値はエンジンの設定なので SET で変える（画面だけで持たない）
                const r = db.executeQuery(`SET slow_query_threshold = ${v}`);
                if (r.error) { showToast(r.error, true); return; }
                showToast(i18nT('遅いクエリの閾値を {0} ミリ秒にしました。', v.toLocaleString()));
                renderPerf();
            });
        }
        const clear = document.getElementById('perfClearBtn');
        if (clear) clear.addEventListener('click', () => {
            // 記録の消し方はエンジン側にコマンドが無いので、閾値の入れ直しで代用せず
            // 直接空にする（画面の都合で SQL を増やさない）
            try { db.slowLog.length = 0; } catch (e) { /* 触れなければ何もしない */ }
            renderPerf();
            showToast(i18nT('遅いクエリの記録を消しました。'));
        });
    })();

    window.openPerf = openPerf;
    window.renderPerf = renderPerf;
