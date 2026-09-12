    // ============================================================================
    // [Result Diff] - 「直す前」と「直した後」を突き合わせる
    //
    //   データを直す作業では、実行そのものより **検算** に時間がかかる。
    //   これまでは結果を目で覚えておくしかなく、100 行を超えると成立しなかった。
    //
    //   ここでは結果を 1 つ「留め」ておき、次に出した結果と行単位で比べる。
    //   追加・削除・変更を 1 つの結果セットとして出すので、
    //   並べ替え・絞り込み・書き出しといったグリッドの機能がそのまま効く。
    //
    //   突き合わせの鍵は、両側で値が一意な最初の列を自動で選ぶ。
    //   鍵が見つからないときは行まるごとの一致で見る（変更は追加＋削除として出る）。
    //   **推測した鍵は画面に出す** — 何を基準に比べたのか判らない差分は読めない
    // ============================================================================
    let pinnedResult = null;   // { data, sql, at, columns }

    function pinCurrentResult() {
        const rows = currentResultData;
        if (!Array.isArray(rows) || rows.length === 0) {
            showToast(i18nT('ピン留めできる結果がありません。'), true);
            return null;
        }
        if (typeof isResultSet === 'function' && !isResultSet(rows)) {
            showToast(i18nT('この結果は比較できません（SELECT の結果ではありません）。'), true);
            return null;
        }
        pinnedResult = {
            data: rows.map(r => Object.assign({}, r)),
            columns: Object.keys(rows[0]),
            sql: lastResultSql || '',
            at: new Date()
        };
        renderDiffButtons();
        showToast(i18nT('この結果をピン留めしました（{0} 行）。次の実行と比べられます。', rows.length.toLocaleString()));
        return pinnedResult;
    }

    function clearPinnedResult() {
        pinnedResult = null;
        renderDiffButtons();
    }

    // 両側で値が一意な最初の列。見つからなければ null
    function inferDiffKey(a, b, cols) {
        for (const c of cols) {
            const av = new Set(), bv = new Set();
            let ok = true;
            for (const r of a) { const v = keyOf(r[c]); if (av.has(v)) { ok = false; break; } av.add(v); }
            if (!ok) continue;
            for (const r of b) { const v = keyOf(r[c]); if (bv.has(v)) { ok = false; break; } bv.add(v); }
            if (ok) return c;
        }
        return null;
    }

    // 値を突き合わせ用の文字列にする。型が違えば別物として扱う
    // （1 と '1' を同じにすると、型が変わった変更を取りこぼす）
    function keyOf(v) {
        if (v === null || v === undefined) return '\u0000null';
        return typeof v + ':' + String(v);
    }
    const rowKey = (r, cols) => cols.map(c => keyOf(r[c])).join('\u0001');

    // 差分の本体。列の並びが違えば比べない（列がずれた表を無理に並べても読めない）
    function diffResults(before, after) {
        const bc = before.length ? Object.keys(before[0]) : [];
        const ac = after.length ? Object.keys(after[0]) : [];
        if (bc.length !== ac.length || bc.some((c, i) => c !== ac[i])) {
            return { error: i18nT('列の並びが違うので比べられません（ピン留めした側: {0} / いまの側: {1}）。', bc.join(', '), ac.join(', ')) };
        }
        const cols = bc;
        const key = inferDiffKey(before, after, cols);
        const out = [];
        let same = 0;

        if (key) {
            const bmap = new Map(before.map(r => [keyOf(r[key]), r]));
            const amap = new Map(after.map(r => [keyOf(r[key]), r]));
            // 留めた側にあって今は無い → 削除
            before.forEach(r => {
                if (!amap.has(keyOf(r[key]))) out.push(Object.assign({ 差分: '削除', 変更列: '' }, r));
            });
            after.forEach(r => {
                const k = keyOf(r[key]);
                const b = bmap.get(k);
                if (!b) { out.push(Object.assign({ 差分: '追加', 変更列: '' }, r)); return; }
                const changed = cols.filter(c => keyOf(b[c]) !== keyOf(r[c]));
                if (changed.length === 0) { same++; return; }
                // 変更は「今の値（→ 前の値）」の形で 1 行に畳む。
                // 2 行に分けると、どちらが今なのか毎回読み解くことになる
                const row = { 差分: '変更', 変更列: changed.join(', ') };
                cols.forEach(c => {
                    row[c] = changed.includes(c) ? `${fmt(r[c])} ← ${fmt(b[c])}` : r[c];
                });
                out.push(row);
            });
        } else {
            const bcount = new Map(), acount = new Map();
            before.forEach(r => { const k = rowKey(r, cols); bcount.set(k, (bcount.get(k) || 0) + 1); });
            after.forEach(r => { const k = rowKey(r, cols); acount.set(k, (acount.get(k) || 0) + 1); });
            const seen = new Set();
            before.forEach(r => {
                const k = rowKey(r, cols);
                if (seen.has(k)) return;
                seen.add(k);
                const d = (bcount.get(k) || 0) - (acount.get(k) || 0);
                for (let i = 0; i < d; i++) out.push(Object.assign({ 差分: '削除', 変更列: '' }, r));
                same += Math.min(bcount.get(k) || 0, acount.get(k) || 0);
            });
            after.forEach(r => {
                const k = rowKey(r, cols);
                if (seen.has(k)) {
                    const d = (acount.get(k) || 0) - (bcount.get(k) || 0);
                    if (d > 0 && !seen.has('+' + k)) {
                        seen.add('+' + k);
                        for (let i = 0; i < d; i++) out.push(Object.assign({ 差分: '追加', 変更列: '' }, r));
                    }
                    return;
                }
                seen.add(k);
                for (let i = 0; i < (acount.get(k) || 0); i++) out.push(Object.assign({ 差分: '追加', 変更列: '' }, r));
            });
        }
        return { rows: out, key, same, cols };
    }

    function fmt(v) {
        if (v === null || v === undefined) return 'NULL';
        if (v === '') return '(empty)';
        return String(v);
    }

    function runDiff() {
        if (!pinnedResult) { showToast(i18nT('先に結果をピン留めしてください。'), true); return null; }
        const now = currentResultData;
        if (!Array.isArray(now) || now.length === 0) {
            showToast(i18nT('比べる相手の結果がありません。'), true);
            return null;
        }
        const res = diffResults(pinnedResult.data, now);
        if (res.error) { showToast(res.error, true); return null; }

        clearResultTabs();
        currentResultData = res.rows;
        currentSort = { col: null, asc: true };
        lastResultSql = null;          // 差分は SQL の結果ではないので、絞り込みの土台にしない
        setEditContext(null, 'it is a comparison of two results');
        if (res.rows.length === 0) {
            els.resArea.innerHTML = `<div class="m-auto text-center text-sm text-gray-500 p-6">`
                + escapeHtml(i18nT('差分はありません（{0} 行が一致）。', res.same.toLocaleString())) + `</div>`;
            setResultExportEnabled(false, i18nT('差分の表は書き出しの対象外です。'));
        } else {
            renderDisplay(true);
            setResultExportEnabled(true);
        }
        els.mRows.textContent = res.rows.length.toLocaleString();
        showDiffBanner(res);
        logToConsole('info', i18nT('結果の比較'),
            i18nT('追加 {0} · 削除 {1} · 変更 {2} · 一致 {3}',
                res.rows.filter(r => r.差分 === '追加').length,
                res.rows.filter(r => r.差分 === '削除').length,
                res.rows.filter(r => r.差分 === '変更').length,
                res.same));
        return res;
    }

    // 何と何を、どの列を鍵にして比べたのかを必ず出す
    function showDiffBanner(res) {
        const added = res.rows.filter(r => r.差分 === '追加').length;
        const removed = res.rows.filter(r => r.差分 === '削除').length;
        const changed = res.rows.filter(r => r.差分 === '変更').length;
        const when = pinnedResult.at.toLocaleTimeString();
        const html = `<div class="mb-3 shrink-0 rounded border border-blue-300 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-900">`
            + `<div class="font-semibold mb-0.5">${escapeHtml(i18nT('ピン留めした結果（{0}）との差分', when))}</div>`
            + `<div>${escapeHtml(i18nT('追加 {0} · 削除 {1} · 変更 {2} · 一致 {3}', added, removed, changed, res.same))}`
            + ` — ${escapeHtml(res.key
                  ? i18nT('{0} を鍵にして突き合わせました。', res.key)
                  : i18nT('鍵になる列が無いので、行まるごとの一致で見ています（変更は追加と削除に分かれます）。'))}</div>`
            + (pinnedResult.sql ? `<div class="mt-1 font-mono text-[11px] opacity-80">${escapeHtml(pinnedResult.sql.replace(/\s+/g, ' ').slice(0, 160))}</div>` : '')
            + `</div>`;
        els.resArea.insertAdjacentHTML('afterbegin', html);
    }

    function renderDiffButtons() {
        const pin = document.getElementById('pinResultBtn');
        const cmp = document.getElementById('diffResultBtn');
        if (pin) {
            pin.setAttribute('aria-pressed', pinnedResult ? 'true' : 'false');
            pin.title = pinnedResult
                ? i18nT('ピン留めしてある結果（{0} 行 / {1}）。もう一度押すと今の結果に置き換えます。',
                    pinnedResult.data.length.toLocaleString(), pinnedResult.at.toLocaleTimeString())
                : i18nT('いまの結果をピン留めする（あとで次の結果と比べる）');
            // 文字も変える。色と aria-pressed だけだと、
            // 押したのか押していないのかが見た目からは読み取りにくい。
            // 書き換えるのは見出しの span だけ（ボタン直下には説明文の div も居る）
            const pinLabel = document.getElementById('pinResultLabel');
            if (pinLabel) pinLabel.textContent = pinnedResult ? i18nT('📌 ピン留め済み') : i18nT('📌 この結果をピン留め');
            pin.setAttribute('aria-label', pin.title);
            pin.classList.toggle('text-blue-700', !!pinnedResult);
            pin.classList.toggle('border-blue-300', !!pinnedResult);
            pin.classList.toggle('bg-blue-50', !!pinnedResult);
        }
        if (cmp) {
            cmp.title = pinnedResult
                ? i18nT('ピン留めした結果といまの結果を比べる')
                : i18nT('先に 📌 で結果をピン留めしてください');
            // disabled にせず、押されたら理由を言う（results.js の setUnavailable と同じ考え方）。
            // 灰色のボタンに説明が隠れていても、読む人はまずいない
            cmp.disabled = false;
            cmp.setAttribute('aria-disabled', pinnedResult ? 'false' : 'true');
            cmp.classList.toggle('opacity-50', !pinnedResult);
            cmp.dataset.why = pinnedResult ? '' : i18nT('先に 📌 で結果をピン留めしてください');
        }
        // ピン留めのボタンは「その他 ▾」の中にある。**開かないと見えない**ので、
        // ピン留めしているあいだだけ、畳まれていない場所へ印を出す。
        // 押すとそのまま比較へ行く（ピン留めした目的はたいていそれ）
        const badge = document.getElementById('pinnedBadge');
        if (badge) {
            badge.classList.toggle('hidden', !pinnedResult);
            badge.classList.toggle('flex', !!pinnedResult);
            if (pinnedResult) {
                const what = String(pinnedResult.sql || '').replace(/\s+/g, ' ').slice(0, 40);
                badge.textContent = i18nT('📌 ピン留めした結果あり（{0} 行）· 比較',
                    pinnedResult.data.length.toLocaleString());
                badge.title = i18nT('{0} — 押すといまの結果と比べます', what || i18nT('ピン留めした結果'));
            }
        }
    }

    (function initDiff() {
        const pin = document.getElementById('pinResultBtn');
        const cmp = document.getElementById('diffResultBtn');
        if (pin) pin.addEventListener('click', pinCurrentResult);
        if (cmp) cmp.addEventListener('click', runDiff);
        const badge = document.getElementById('pinnedBadge');
        if (badge) badge.addEventListener('click', runDiff);
        renderDiffButtons();
    })();

    window.luminaPinResult = pinCurrentResult;
    window.luminaClearPin = clearPinnedResult;
    window.luminaRunDiff = runDiff;
    window.luminaDiffResults = diffResults;
    window.luminaPinnedResult = () => pinnedResult;
    window.renderDiffButtons = renderDiffButtons;
