    // ============================================================================
    // [Chart] - 結果セットをグラフで見る
    //
    //   集計は書けるのに、返ってくるのは常に表だった。「月別の売上」を出しても
    //   数字が縦に並ぶだけで、傾きも山も読み取れない。
    //
    //   ここは結果グリッドと同じデータ（絞り込み後）を、棒 / 折れ線 / 円で描く。
    //   外部ライブラリは使わず SVG を直に組み立てる。ER 図と同じ方針で、
    //   「開くだけで動く・外へ通信しない」を崩さないため。
    //
    //   軸の割り当ては、結果の形から推測して既定を置く（1 列目が文字なら横軸、
    //   数値の列が縦軸）。合わなければツールバーで選び直せる。
    // ============================================================================

    // 系列の色。明るい配色でも暗い配色でも読める中間の明度から選んである
    // （淡い色は白地で、濃い色は暗い地で消える）
    const CHART_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6',
                          '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1'];
    // 描く点の上限。これを超えると 1 本 1px 未満になり、描いても読めないうえに
    // SVG のノード数だけが増えて操作が重くなる
    const CHART_MAX_POINTS = 300;
    const CHART_MAX_SLICES = 20;

    // { type: 'bar'|'line'|'pie', x: 列名, ys: [列名] }
    let chartSpec = { type: 'bar', x: null, ys: [] };

    // 書き出し（レポート）のときだけ配色を固定するための逃げ道。
    // 画面が暗い配色でも、渡す HTML は白地で作りたい
    let chartForceTheme = null;

    function chartTheme() {
        const dark = chartForceTheme
            ? chartForceTheme === 'dark'
            : ((typeof luminaCurrentTheme === 'function') && luminaCurrentTheme() === 'dark');
        return dark
            ? { fg: '#e6edf3', muted: '#8b949e', grid: '#30363d', axis: '#484f58', surface: '#161b22' }
            : { fg: '#1f2937', muted: '#6b7280', grid: '#e5e7eb', axis: '#9ca3af', surface: '#ffffff' };
    }

    // 数値として扱える列か。値が 1 つも無い列（全部 NULL）は数えない
    function chartNumericColumns(rows) {
        if (!rows || rows.length === 0) return [];
        const keys = Object.keys(rows[0]);
        // 先頭 200 行だけ見る。5 万行の結果で全部走査すると、
        // 軸の候補を出すためだけに体感できる待ちが出る
        const probe = rows.slice(0, 200);
        return keys.filter(k => {
            let seen = 0;
            for (const r of probe) {
                const v = r[k];
                if (v === null || v === undefined || v === '') continue;
                if (typeof v === 'number') { seen++; continue; }
                // '1,234' のような表示用の書式は数値と見なさない（誤変換のもと）
                if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) { seen++; continue; }
                return false;
            }
            return seen > 0;
        });
    }

    function chartNumber(v) {
        if (typeof v === 'number') return Number.isFinite(v) ? v : null;
        if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
        return null;
    }

    // 結果の形から既定の割り当てを決める。
    // 横軸は「数値でない最初の列」、無ければ最初の列。縦軸は残りの数値列（最大 4 本）
    function chartAutoSpec(rows) {
        if (!rows || rows.length === 0) return { type: 'bar', x: null, ys: [] };
        const keys = Object.keys(rows[0]);
        const nums = chartNumericColumns(rows);
        const numSet = new Set(nums);
        const x = keys.find(k => !numSet.has(k)) || keys[0];
        const ys = nums.filter(k => k !== x).slice(0, 4);
        // 分類が少ないうえに系列が 1 本なら、内訳として円が読みやすい
        const type = (ys.length === 1 && rows.length <= 8) ? 'pie' : 'bar';
        return { type, x, ys };
    }

    // いまの結果がグラフにできるか。
    // 数値の列が 1 本あれば足りる（横軸はその列の添字でも描ける）。
    // DML/DDL の状態行（{Result, Message}）は結果セットではないので外す
    function chartable(rows) {
        if (!Array.isArray(rows) || rows.length === 0) return false;
        if (typeof isResultSet === 'function' && !isResultSet(rows)) return false;
        return chartNumericColumns(rows).length > 0;
    }

    // ------------------------------------------------------------------
    // SVG の組み立て
    // ------------------------------------------------------------------
    const svgEsc = (s) => escapeHtml(s);

    // 目盛りに使う「きりのよい」刻み幅（1 / 2 / 5 × 10^n）
    function niceStep(span, count) {
        if (!(span > 0)) return 1;
        const raw = span / count;
        const mag = Math.pow(10, Math.floor(Math.log10(raw)));
        const norm = raw / mag;
        const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
        return step * mag;
    }

    function fmtNum(v) {
        if (!Number.isFinite(v)) return '';
        const a = Math.abs(v);
        if (a !== 0 && (a >= 1e7 || a < 1e-3)) return v.toExponential(1);
        return Number(v.toFixed(a < 10 ? 2 : a < 1000 ? 1 : 0)).toLocaleString();
    }

    // 横軸のラベルは、入る本数だけ間引く（全部出すと重なって読めなくなる）
    function labelStride(n, width) {
        const per = 56;   // 1 ラベルに要る最小の幅
        return Math.max(1, Math.ceil(n / Math.max(1, Math.floor(width / per))));
    }

    function buildAxisChart(rows, spec, w, h, th) {
        const M = { top: 16, right: 16, bottom: 64, left: 72 };
        const iw = Math.max(80, w - M.left - M.right);
        const ih = Math.max(80, h - M.top - M.bottom);
        const cats = rows.map(r => {
            const v = r[spec.x];
            return v === null || v === undefined ? '(NULL)' : String(v);
        });
        const series = spec.ys.map((col, si) => ({
            col,
            color: CHART_COLORS[si % CHART_COLORS.length],
            vals: rows.map(r => chartNumber(r[col]))
        }));
        const flat = series.flatMap(s => s.vals).filter(v => v !== null);
        let lo = Math.min(0, ...flat);
        let hi = Math.max(0, ...flat);
        if (lo === hi) { hi = lo + 1; }
        const step = niceStep(hi - lo, 5);
        lo = Math.floor(lo / step) * step;
        hi = Math.ceil(hi / step) * step;
        const y = (v) => M.top + ih - ((v - lo) / (hi - lo)) * ih;
        const bandW = iw / Math.max(1, cats.length);

        let out = '';
        // 目盛りと横罫。値の桁は左に寄せて右端で揃える
        for (let v = lo; v <= hi + step / 2; v += step) {
            const yy = y(v);
            out += `<line x1="${M.left}" y1="${yy.toFixed(1)}" x2="${(M.left + iw).toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${th.grid}" stroke-width="1"/>`;
            out += `<text x="${M.left - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${th.muted}">${svgEsc(fmtNum(v))}</text>`;
        }
        // 0 の線だけは濃くする（負の値があるときに基準が判るように）
        if (lo < 0 && hi > 0) {
            out += `<line x1="${M.left}" y1="${y(0).toFixed(1)}" x2="${(M.left + iw).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="${th.axis}" stroke-width="1.5"/>`;
        }

        if (spec.type === 'bar') {
            const gap = Math.min(6, bandW * 0.2);
            const bw = Math.max(1, (bandW - gap) / series.length);
            series.forEach((s, si) => {
                s.vals.forEach((v, i) => {
                    if (v === null) return;
                    const x0 = M.left + i * bandW + gap / 2 + si * bw;
                    const yv = y(v), y0 = y(0);
                    const top = Math.min(yv, y0), hgt = Math.max(1, Math.abs(yv - y0));
                    out += `<rect x="${x0.toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1, bw - 0.5).toFixed(1)}" height="${hgt.toFixed(1)}"`
                        + ` fill="${s.color}" rx="1"><title>${svgEsc(cats[i])} · ${svgEsc(s.col)} = ${svgEsc(fmtNum(v))}</title></rect>`;
                });
            });
        } else {
            series.forEach(s => {
                // 欠測（NULL）で線を切る。繋いでしまうと「そこにも値がある」と読めてしまう
                let run = [];
                const flush = () => {
                    if (run.length >= 2) {
                        out += `<polyline points="${run.map(p => p.join(',')).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
                    }
                    run = [];
                };
                s.vals.forEach((v, i) => {
                    if (v === null) { flush(); return; }
                    run.push([(M.left + i * bandW + bandW / 2).toFixed(1), y(v).toFixed(1)]);
                });
                flush();
                // 点は本数が少ないときだけ打つ（300 点に丸を打つと潰れて帯になる）
                if (rows.length <= 60) {
                    s.vals.forEach((v, i) => {
                        if (v === null) return;
                        out += `<circle cx="${(M.left + i * bandW + bandW / 2).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.5" fill="${s.color}">`
                            + `<title>${svgEsc(cats[i])} · ${svgEsc(s.col)} = ${svgEsc(fmtNum(v))}</title></circle>`;
                    });
                }
            });
        }

        // 軸線
        out += `<line x1="${M.left}" y1="${M.top}" x2="${M.left}" y2="${M.top + ih}" stroke="${th.axis}" stroke-width="1"/>`;
        out += `<line x1="${M.left}" y1="${M.top + ih}" x2="${M.left + iw}" y2="${M.top + ih}" stroke="${th.axis}" stroke-width="1"/>`;

        // 横軸のラベル。斜めにして、間引いてもなお長いものは省略する
        const stride = labelStride(cats.length, iw);
        cats.forEach((c, i) => {
            if (i % stride !== 0) return;
            const cx = M.left + i * bandW + bandW / 2;
            const label = c.length > 18 ? c.slice(0, 17) + '…' : c;
            out += `<text x="${cx.toFixed(1)}" y="${(M.top + ih + 14).toFixed(1)}" font-size="11" fill="${th.muted}"`
                + ` text-anchor="end" transform="rotate(-35 ${cx.toFixed(1)} ${(M.top + ih + 14).toFixed(1)})">${svgEsc(label)}</text>`;
        });
        return out;
    }

    function buildPieChart(rows, spec, w, h, th) {
        const col = spec.ys[0];
        const slices = rows.slice(0, CHART_MAX_SLICES).map((r, i) => ({
            label: r[spec.x] === null || r[spec.x] === undefined ? '(NULL)' : String(r[spec.x]),
            value: chartNumber(r[col]),
            color: CHART_COLORS[i % CHART_COLORS.length]
        })).filter(s => s.value !== null && s.value > 0);
        const total = slices.reduce((a, s) => a + s.value, 0);
        if (total <= 0) {
            return `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="12" fill="${th.muted}">`
                + `${svgEsc(i18nT('正の値が無いため円グラフにできません。'))}</text>`;
        }
        const cx = Math.min(w * 0.34, 220), cy = h / 2, R = Math.min(cy - 20, cx - 20, 150);
        let a0 = -Math.PI / 2, out = '';
        slices.forEach(s => {
            const a1 = a0 + (s.value / total) * Math.PI * 2;
            const large = (a1 - a0) > Math.PI ? 1 : 0;
            const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0);
            const x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
            const pct = (s.value / total) * 100;
            // 1 枚しかないときは円弧では閉じられないので、まるごと円を描く
            const d = slices.length === 1
                ? `M ${cx} ${cy - R} A ${R} ${R} 0 1 1 ${(cx - 0.01).toFixed(3)} ${cy - R} Z`
                : `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
            out += `<path d="${d}" fill="${s.color}" stroke="${th.surface}" stroke-width="1.5">`
                + `<title>${svgEsc(s.label)} = ${svgEsc(fmtNum(s.value))}（${pct.toFixed(1)}%）</title></path>`;
            a0 = a1;
        });
        // 凡例（割合まで出す。円だけだと 12% と 15% が見分けられない）
        const lx = cx + R + 32;
        slices.forEach((s, i) => {
            const ly = 28 + i * 18;
            if (ly > h - 8) return;
            const pct = ((s.value / total) * 100).toFixed(1);
            const label = s.label.length > 22 ? s.label.slice(0, 21) + '…' : s.label;
            out += `<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${s.color}"/>`
                + `<text x="${lx + 16}" y="${ly}" font-size="11" fill="${th.fg}">${svgEsc(label)}</text>`
                + `<text x="${lx + 190}" y="${ly}" font-size="11" fill="${th.muted}" text-anchor="end">${pct}%</text>`;
        });
        return out;
    }

    // 系列の凡例（棒 / 折れ線。1 本のときは出さない — 見出しで足りる）
    function buildLegend(spec, w, th) {
        if (spec.ys.length < 2) return '';
        let out = '', x = 76;
        spec.ys.forEach((col, i) => {
            const label = col.length > 20 ? col.slice(0, 19) + '…' : col;
            out += `<rect x="${x}" y="4" width="10" height="10" rx="2" fill="${CHART_COLORS[i % CHART_COLORS.length]}"/>`
                + `<text x="${x + 15}" y="13" font-size="11" fill="${th.fg}">${svgEsc(label)}</text>`;
            x += 15 + label.length * 6.5 + 18;
        });
        return `<g>${out}</g>`;
    }

    function buildChartSvg(rows, spec, w, h) {
        const th = chartTheme();
        const body = spec.type === 'pie'
            ? buildPieChart(rows, spec, w, h, th)
            : buildAxisChart(rows, spec, w, h - 18, th);
        const legend = spec.type === 'pie' ? '' : buildLegend(spec, w, th);
        // font-family は属性で焼き込む。PNG へ焼き直すときページの CSS は届かない
        return `<svg id="resultChartSvg" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"`
            + ` font-family="ui-sans-serif, system-ui, sans-serif" role="img"`
            + ` aria-label="${svgEsc(i18nT('{0} を横軸、{1} を縦軸にしたグラフ', spec.x, spec.ys.join(', ')))}">`
            + `<rect width="${w}" height="${h}" fill="${th.surface}"/>`
            + legend
            + `<g transform="translate(0, ${spec.type === 'pie' ? 0 : 18})">${body}</g>`
            + `</svg>`;
    }

    // ------------------------------------------------------------------
    // 画面への配置
    // ------------------------------------------------------------------
    // 描く行。表と同じ絞り込みを通したうえで、上限で切る
    function chartRows() {
        const all = (typeof filteredResultData === 'function' ? filteredResultData() : currentResultData) || [];
        const cap = chartSpec.type === 'pie' ? CHART_MAX_SLICES : CHART_MAX_POINTS;
        return { rows: all.slice(0, cap), total: all.length, capped: all.length > cap };
    }

    function renderResultChart() {
        const area = els.resArea;
        if (!area) return;
        const rows = (typeof filteredResultData === 'function' ? filteredResultData() : currentResultData) || [];
        if (!chartable(rows)) {
            area.innerHTML = `<div class="m-auto text-center text-sm text-gray-500 p-6">`
                + `<div class="mb-2">${escapeHtml(i18nT('この結果はグラフにできません（数値の列がありません）。'))}</div>`
                + `<button type="button" id="chartBackToTable" class="text-xs border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 px-3 py-1.5 rounded shadow-sm">`
                + `${escapeHtml(i18nT('表で見る'))}</button></div>`;
            const back = document.getElementById('chartBackToTable');
            if (back) back.addEventListener('click', () => setResultView('table'));
            return;
        }
        // 結果が入れ替わって割り当てが外れていたら選び直す
        const keys = Object.keys(rows[0]);
        if (!chartSpec.x || !keys.includes(chartSpec.x) || chartSpec.ys.some(c => !keys.includes(c)) || chartSpec.ys.length === 0) {
            const auto = chartAutoSpec(rows);
            chartSpec = { type: chartSpec.type === 'pie' && auto.ys.length !== 1 ? 'bar' : chartSpec.type || auto.type, x: auto.x, ys: auto.ys };
            if (!chartSpec.ys.length) chartSpec.ys = chartNumericColumns(rows).slice(0, 1);
        }

        const { rows: drawn, total, capped } = chartRows();
        const box = document.getElementById('resultsContainer');
        const w = Math.max(360, (box ? box.clientWidth : 900) - 48);
        const h = Math.max(300, Math.min(560, (box ? box.clientHeight : 460) - 130));

        area.innerHTML = `
          <div class="rounded-lg border border-gray-200 bg-white shadow-sm w-full flex flex-col">
            <div id="chartControls" class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 border-b border-gray-200 text-xs"></div>
            <div id="chartCanvas" class="p-3 overflow-x-auto"></div>
            <div id="chartNote" class="text-xs text-gray-500 px-3 pb-3"></div>
          </div>`;
        document.getElementById('chartCanvas').innerHTML = buildChartSvg(drawn, chartSpec, w, h);
        renderChartControls(rows);
        const note = document.getElementById('chartNote');
        if (note) {
            note.textContent = capped
                ? i18nT('{0} 件のうち先頭 {1} 件を描いています（並べ替えや絞り込みで対象を変えられます）。',
                    total.toLocaleString(), drawn.length.toLocaleString())
                : i18nT('{0} 件を描いています。', total.toLocaleString());
        }
    }

    // 軸と種類の選び直し。列の候補は「いまの結果セット」から作る
    function renderChartControls(rows) {
        const wrap = document.getElementById('chartControls');
        if (!wrap) return;
        const keys = Object.keys(rows[0]);
        const nums = chartNumericColumns(rows);
        wrap.innerHTML = '';

        const group = (labelText) => {
            const g = document.createElement('div');
            g.className = 'flex items-center gap-1.5';
            const l = document.createElement('span');
            l.className = 'text-gray-600 font-semibold';
            l.textContent = labelText;
            g.appendChild(l);
            wrap.appendChild(g);
            return g;
        };

        // 種類
        const gType = group(i18nT('種類'));
        [['bar', i18nT('棒')], ['line', i18nT('折れ線')], ['pie', i18nT('円')]].forEach(([v, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            const on = chartSpec.type === v;
            b.className = 'px-2 py-1 rounded border transition-colors '
                + (on ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100');
            b.textContent = label;
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            b.addEventListener('click', () => { chartSpec.type = v; renderResultChart(); });
            gType.appendChild(b);
        });

        // 横軸
        const gx = group(i18nT('横軸'));
        const sx = document.createElement('select');
        sx.className = 'bg-white border border-gray-300 text-gray-700 rounded px-1.5 py-1 outline-none focus:border-blue-500 cursor-pointer';
        keys.forEach(k => {
            const o = document.createElement('option');
            o.value = k; o.textContent = k; o.selected = k === chartSpec.x;
            sx.appendChild(o);
        });
        sx.setAttribute('aria-label', i18nT('横軸の列'));
        sx.addEventListener('change', () => {
            chartSpec.x = sx.value;
            chartSpec.ys = chartSpec.ys.filter(c => c !== sx.value);
            if (chartSpec.ys.length === 0) chartSpec.ys = nums.filter(c => c !== sx.value).slice(0, 1);
            renderResultChart();
        });
        gx.appendChild(sx);

        // 縦軸。押して足す / 外す形にする（select multiple は触り方が判りにくい）
        const gy = group(i18nT('縦軸'));
        const candidates = nums.filter(k => k !== chartSpec.x);
        if (candidates.length === 0) {
            const s = document.createElement('span');
            s.className = 'text-gray-500';
            s.textContent = i18nT('数値の列がありません');
            gy.appendChild(s);
        }
        candidates.forEach(k => {
            const on = chartSpec.ys.includes(k);
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'px-2 py-1 rounded border transition-colors '
                + (on ? 'text-white border-transparent' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100');
            if (on) b.style.backgroundColor = CHART_COLORS[chartSpec.ys.indexOf(k) % CHART_COLORS.length];
            b.textContent = k;
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            b.addEventListener('click', () => {
                if (chartSpec.type === 'pie') { chartSpec.ys = [k]; renderResultChart(); return; }
                const i = chartSpec.ys.indexOf(k);
                if (i === -1) chartSpec.ys.push(k);
                else if (chartSpec.ys.length > 1) chartSpec.ys.splice(i, 1);   // 0 本にはしない
                renderResultChart();
            });
            gy.appendChild(b);
        });

        // 書き出し。画像はページの外へ持ち出す用（課題票・報告書へ貼る）
        const gout = group(i18nT('書き出し'));
        [['SVG', downloadChartSvg], ['PNG', downloadChartPng]].forEach(([label, fn]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'px-2 py-1 rounded border bg-white text-gray-700 border-gray-300 hover:bg-gray-100 transition-colors';
            b.textContent = label;
            b.addEventListener('click', fn);
            gout.appendChild(b);
        });
    }

    function chartSvgText() {
        const svg = document.getElementById('resultChartSvg');
        return svg ? new XMLSerializer().serializeToString(svg) : null;
    }

    function downloadChartSvg() {
        const text = chartSvgText();
        if (!text) return;
        downloadText(text, 'luminadb_chart.svg', 'image/svg+xml');
        showToast(i18nT('グラフを SVG として書き出しました。'));
    }

    // SVG を画像に焼き直す。canvas の toBlob を使うので、
    // 外部への通信も一時ファイルも要らない
    function downloadChartPng() {
        const text = chartSvgText();
        const svg = document.getElementById('resultChartSvg');
        if (!text || !svg) return;
        const w = Number(svg.getAttribute('width')) || 900;
        const h = Number(svg.getAttribute('height')) || 400;
        const scale = 2;   // 等倍だと画面に貼ったとき文字が眠い
        const img = new Image();
        const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
        img.onload = () => {
            try {
                const cv = document.createElement('canvas');
                cv.width = w * scale; cv.height = h * scale;
                const ctx = cv.getContext('2d');
                ctx.scale(scale, scale);
                ctx.drawImage(img, 0, 0);
                cv.toBlob((blob) => {
                    URL.revokeObjectURL(url);
                    if (!blob) { showToast(i18nT('PNG に変換できませんでした。'), true); return; }
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = 'luminadb_chart.png';
                    document.body.appendChild(a); a.click(); document.body.removeChild(a);
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                    showToast(i18nT('グラフを PNG として書き出しました。'));
                }, 'image/png');
            } catch (e) {
                URL.revokeObjectURL(url);
                showToast(i18nT('PNG に変換できませんでした: {0}', (e && e.message) || e), true);
            }
        };
        img.onerror = () => { URL.revokeObjectURL(url); showToast(i18nT('PNG に変換できませんでした。'), true); };
        img.src = url;
    }

    // 配色が変わったら描き直す（色は SVG の属性に焼いてあるので CSS では追随しない）
    function redrawResultChart() {
        if (resultView === 'chart' && currentResultData) renderResultChart();
    }

    // ------------------------------------------------------------------
    // 表 / グラフの切り替え
    // ------------------------------------------------------------------
    function setResultView(view) {
        resultView = view === 'chart' ? 'chart' : 'table';
        renderResultViewToggle();
        renderDisplay(true);
    }

    function renderResultViewToggle() {
        const wrap = document.getElementById('resultViewToggle');
        if (!wrap) return;
        wrap.querySelectorAll('button[data-view]').forEach(b => {
            const on = b.dataset.view === resultView;
            b.classList.toggle('bg-blue-600', on);
            b.classList.toggle('text-white', on);
            b.classList.toggle('text-gray-600', !on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    (function initChartToggle() {
        const wrap = document.getElementById('resultViewToggle');
        if (!wrap) return;
        wrap.addEventListener('click', (e) => {
            const b = e.target.closest('button[data-view]');
            if (b) setResultView(b.dataset.view);
        });
        renderResultViewToggle();
    })();

    // 新しい結果が来たら表へ戻す。
    //
    // グラフに切り替えたまま別の SELECT を実行すると、こちらが選んだ覚えの
    // 無いグラフが出る（数値の列が無ければ「グラフにできません」だけが出る）。
    // 見せ方は「いま見ている結果」に付くもので、次の結果には引き継がない
    window.luminaResetResultView = function () {
        if (resultView !== 'table') { resultView = 'table'; renderResultViewToggle(); }
    };

    window.setResultView = setResultView;
    window.renderResultChart = renderResultChart;
    window.redrawResultChart = redrawResultChart;
    window.renderResultViewToggle = renderResultViewToggle;
    window.luminaChartable = chartable;
    window.luminaChartSpec = () => Object.assign({}, chartSpec, { ys: chartSpec.ys.slice() });
    // レポート用: 配色を固定して SVG を組み立てる（画面の配色に引きずられない）
    window.luminaBuildChartSvg = (rows, spec, w, h, theme) => {
        const prev = chartForceTheme;
        chartForceTheme = theme || null;
        try { return buildChartSvg(rows, spec, w, h); } finally { chartForceTheme = prev; }
    };
    window.luminaChartAutoSpec = chartAutoSpec;
    window.chartNumericColumns = chartNumericColumns;
