    // ============================================================================
    // [Report] - 結果を 1 枚の HTML にして人へ渡す
    //
    //   共有リンク（#sql=…）は「この道具を持っている人」向けの経路だった。
    //   持っていない人へ渡すには、結果そのものを外へ出せないといけない。
    //   CSV は数字だけ、Markdown は表だけで、**何を実行した結果なのか**が落ちる。
    //
    //   ここでは SQL・実行日時・件数・表・グラフを 1 つの自己完結した HTML に畳む。
    //   外部への参照はゼロ（CSS もグラフも中に入っている）ので、
    //   メールに添付しても、共有フォルダへ置いても、そのまま開ける。
    //   配色は画面が暗くても白地で作る（印刷と貼り付けを想定した紙面なので）
    // ============================================================================

    // 1 枚に入れる行数の上限。これを超えると開くだけで重くなるうえ、
    // 「渡して読んでもらう」用途からも外れる（そこは CSV の仕事）
    const REPORT_MAX_ROWS = 5000;

    // ここで作る HTML は、この道具を持っていない人へメールで渡す成果物になる。
    // 中身は利用者のデータそのものなので、エスケープの取りこぼしは
    // 「添付を開いたら script が動く」に直結する。
    // シングルクォートも落とす（属性を ' で括る書き方をいつ足しても崩れないように）
    // 逃がし方は js/ui/state.js の escapeHtml 1 か所へ寄せる。
    // ここで作る HTML はメールで配る成果物なので、取りこぼしが直接
    // 「添付を開いたら script が動く」に繋がる（NULL / undefined は空文字にする）
    const reportEscape = (s) => escapeHtml(s === null || s === undefined ? '' : s);

    function reportCell(v) {
        if (v === null || v === undefined) return '<span class="nul">NULL</span>';
        if (v === '') return '<span class="nul">(empty)</span>';
        if (typeof v === 'number') return `<span class="num">${reportEscape(v)}</span>`;
        return reportEscape(v);
    }

    function buildReportHtml(opts) {
        opts = opts || {};
        const all = (typeof filteredResultData === 'function' ? filteredResultData() : currentResultData) || [];
        if (all.length === 0) return { error: i18nT('書き出す結果がありません。') };
        const rows = all.slice(0, REPORT_MAX_ROWS);
        const cols = Object.keys(rows[0]);
        const sql = (lastResultSql || els.query.value || '').trim();
        const when = new Date();
        // 題は「何の結果か」を含める。
        // 常に同じ 1 語だったので、何枚書き出してもブラウザのタブでも
        // ファイル一覧でも見分けが付かなかった。
        // 表名（無ければ文の頭）と日付を添える
        const title = opts.title || (() => {
            const src = String(opts.sql || (typeof els !== 'undefined' && els.query ? els.query.value : '') || '');
            const m = src.match(/\bfrom\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
            const what = m ? m[1] : (src.trim().split(/\s+/)[0] || '').toUpperCase();
            const when = new Date().toLocaleDateString();
            return what ? i18nT('{0} の結果 — {1}', what, when) : i18nT('LuminaDB の実行結果');
        })();

        // グラフは描ける形のときだけ入れる。無理に入れても意味の無い 1 本棒になる
        let chart = '';
        if (typeof luminaChartable === 'function' && luminaChartable(rows) && typeof luminaBuildChartSvg === 'function') {
            const spec = (typeof luminaChartSpec === 'function') ? luminaChartSpec() : null;
            const auto = (typeof luminaChartAutoSpec === 'function') ? luminaChartAutoSpec(rows) : null;
            const use = (spec && spec.x && spec.ys && spec.ys.length && cols.includes(spec.x)
                         && spec.ys.every(y => cols.includes(y))) ? spec : auto;
            if (use && use.ys && use.ys.length) {
                try {
                    chart = `<section><h2>${reportEscape(i18nT('グラフ'))}</h2><div class="chart">`
                        + luminaBuildChartSvg(rows.slice(0, 300), use, 900, 420, 'light')
                        + `</div></section>`;
                } catch (e) { chart = ''; }
            }
        }

        const head = cols.map(c => `<th>${reportEscape(c)}</th>`).join('');
        const body = rows.map((r, i) =>
            `<tr><td class="no">${i + 1}</td>${cols.map(c => `<td>${reportCell(r[c])}</td>`).join('')}</tr>`).join('\n');
        const capped = all.length > rows.length
            ? `<p class="note">${reportEscape(i18nT('{0} 行のうち先頭 {1} 行を載せています。全件は CSV で書き出してください。',
                all.length.toLocaleString(), rows.length.toLocaleString()))}</p>`
            : '';

        // 自己完結。外部の CSS もフォントも読まない（閉じた網でもそのまま開ける）
        const html = `<!DOCTYPE html>
<html lang="${(typeof getLang === 'function' && getLang() === 'en') ? 'en' : 'ja'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<!-- この 1 枚は「動かない紙」であることを、開いた側のブラウザに強制させる。
     script は 1 行も入れていないので script-src 'none' で通る。
     外部への参照もゼロなので connect-src / form-action も塞ぐ。
     受け取った人は、中身を確かめずに開いても何も起きないと判る -->
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>${reportEscape(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 2rem; background: #f9fafb; color: #1f2937;
         font: 14px/1.6 ui-sans-serif, system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif; }
  /* 受け取った人の設定に合わせる。1 枚で完結する書類なので、
     切り替えの道具は置かず OS の設定にだけ従う。
     印刷は下の @media print が明るい側へ戻す */
  @media (prefers-color-scheme: dark) {
    body { background: #0d1117; color: #c9d1d9; }
    main { background: #161b22 !important; border-color: #2a3038 !important; }
    .meta, h2 { color: #8b949e !important; }
    th { background: #21262d !important; color: #c9d1d9 !important; }
    td, th { border-color: #2a3038 !important; }
    tr:nth-child(even) td { background: #1b2027 !important; }
  }
  main { max-width: 1100px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb;
         border-radius: 8px; padding: 1.5rem 1.75rem; }
  h1 { font-size: 1.15rem; margin: 0 0 .25rem; }
  .meta { color: #6b7280; font-size: 12px; margin-bottom: 1.25rem; }
  h2 { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: #6b7280;
       margin: 1.5rem 0 .5rem; font-weight: 700; }
  pre.sql { background: #1f2937; color: #d1fae5; padding: .9rem 1rem; border-radius: 6px;
            font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            white-space: pre-wrap; word-break: break-word; margin: 0; }
  .wrap { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 6px; }
  table { border-collapse: collapse; width: 100%; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  th, td { padding: .35rem .6rem; border-bottom: 1px solid #f3f4f6; text-align: left; white-space: nowrap; }
  th { position: sticky; top: 0; background: #f3f4f6; color: #4b5563; font-weight: 600; }
  td.no { color: #9ca3af; text-align: right; }
  .num { color: #2563eb; }
  .nul { color: #9ca3af; font-style: italic; }
  tr:hover td { background: #f9fafb; }
  .note { color: #6b7280; font-size: 12px; margin: .5rem 0 0; }
  .chart { overflow-x: auto; }
  footer { color: #9ca3af; font-size: 11px; margin-top: 1.5rem; }
  /* 紙は常に明るい側で刷る（暗い配色のまま出すとインクを食う） */
  @media print {
    body { background: #fff !important; color: #1f2937 !important; padding: 0; }
    main { background: #fff !important; border: 0; }
    th { position: static; background: #f3f4f6 !important; color: #1f2937 !important; }
    td, th { border-color: #999 !important; }
    tr:nth-child(even) td { background: #fff !important; }
  }
</style>
</head>
<body>
<main>
  <h1>${reportEscape(title)}</h1>
  <div class="meta">${reportEscape(when.toLocaleString())} · ${reportEscape(i18nT('{0} 行 / {1} 列', all.length.toLocaleString(), cols.length))}</div>
  ${sql ? `<section><h2>SQL</h2><pre class="sql">${reportEscape(sql)}</pre></section>` : ''}
  ${chart}
  <section><h2>${reportEscape(i18nT('結果'))}</h2>
    <div class="wrap"><table><thead><tr><th class="no">#</th>${head}</tr></thead><tbody>
${body}
    </tbody></table></div>
    ${capped}
  </section>
  <footer>${reportEscape(i18nT('LuminaDB で書き出しました。この HTML は自己完結していて、外部への通信はありません。'))}</footer>
</main>
</body>
</html>`;
        return { html, rows: rows.length, total: all.length };
    }

    function downloadReport() {
        const r = buildReportHtml();
        if (r.error) { showToast(r.error, true); return null; }
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '');
        downloadText(r.html, `luminadb_report_${stamp}.html`, 'text/html');
        showToast(i18nT('レポート（HTML）を書き出しました（{0} 行）。', r.rows.toLocaleString()));
        return r;
    }

    (function initReport() {
        const btn = document.getElementById('exportReportBtn');
        if (btn) btn.addEventListener('click', downloadReport);
    })();

    window.luminaBuildReportHtml = buildReportHtml;
    window.luminaDownloadReport = downloadReport;
