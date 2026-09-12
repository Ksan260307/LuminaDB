    // ============================================================================
    // [CSV Import] - 読む前に見せる取り込み
    //
    //   以前はファイルを選んで「取り込む」を押すだけで、結果は押した後にしか
    //   判らなかった。日本のデータでは、そこで 2 つの失敗が**黙って**起きる。
    //
    //   1. **文字コード**。Excel（日本語 Windows）が「CSV として保存」で書くのは
    //      CP932 だが、`FileReader.readAsText(file)` は UTF-8 として読む。
    //      不正なバイト列は例外にならず U+FFFD へ置き換わるので、
    //      「商品名,数量 / 鉛筆,3」が列名 `___i__` / `____`、値 `���M` になって
    //      **成功したように見える表**ができていた。
    //   2. **日本語の見出し**。この方言の識別子は [A-Za-z0-9_] だけなので、
    //      日本語のヘッダーは丸ごと落ちて空になる。結果として
    //      `Duplicate column names in the CSV header.` で弾かれていた
    //      — 重複しているのではなく、使える文字が 1 つも無い。実態とずれた案内。
    //
    //   どちらも「押す前に見えていれば起きない」失敗なので、
    //   先頭 20 行を必ず見せ、文字コード・区切り・列名・型をその場で直せるようにする。
    //   落とした日本語の見出しは `COMMENT ON COLUMN` として残すので、
    //   データ辞書で元の名前が読める。
    // ============================================================================

    const CSV_PREVIEW_ROWS = 20;
    const CSV_NEW = '__new__';
    // 型の選択肢。エンジンが CREATE TABLE で受ける型に合わせてある
    const CSV_TYPES = ['TEXT', 'INTEGER', 'FLOAT', 'DATE', 'BOOLEAN'];

    // 読み込んだファイルの生バイト列と、いまの読み方
    let csvState = { bytes: null, fileName: '', text: '', enc: 'utf-8', delim: ',', names: [], types: [], headers: [] };

    // ------------------------------------------------------------------
    // 文字コード
    // ------------------------------------------------------------------
    // BOM を見て、無ければ「UTF-8 として厳密に読めるか」で決める。
    // 読めなければ CP932（日本語圏でいちばん多い）を既定にする。
    // 当てずっぽうにはしない — 判定結果は画面に出して、手で変えられるようにしてある
    // 判定に使う先頭バイト数。
    //
    // 以前はファイル全体を厳密デコードして判定し、そのあと本文をもう一度
    // デコードし、さらに置換文字を数えるために全文字を走査していた。
    // 100MB の CSV なら、開くだけで 3 往復ぶん主スレッドが止まる。
    // 文字コードは先頭を見れば決まるので、そこだけ見る
    const CSV_SNIFF_BYTES = 256 * 1024;
    function csvDetectEncoding(bytes) {
        if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return 'utf-8';
        if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return 'utf-16le';
        if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return 'utf-16be';
        // 多バイト文字の途中で切ると、正しい UTF-8 でも「壊れている」と判定してしまう。
        // 末尾の 4 バイトを落として、切れ目の巻き添えを避ける
        let head = bytes;
        if (bytes.length > CSV_SNIFF_BYTES) head = bytes.subarray(0, CSV_SNIFF_BYTES - 4);
        try {
            new TextDecoder('utf-8', { fatal: true }).decode(head);
            return 'utf-8';
        } catch (e) {
            return 'shift_jis';
        }
    }

    function csvDecode(bytes, enc) {
        try { return new TextDecoder(enc).decode(bytes); }
        catch (e) { return new TextDecoder('utf-8').decode(bytes); }
    }

    // 置換文字が混ざっていたら、読み方が合っていない。
    // 全文を数える必要は無い（1 個でも出れば読み方が違う）ので、先頭だけ見る
    const CSV_MOJIBAKE_SCAN = 200 * 1000;
    function csvMojibake(text) {
        let n = 0;
        const end = Math.min(text.length, CSV_MOJIBAKE_SCAN);
        for (let i = 0; i < end; i++) if (text.charCodeAt(i) === 0xFFFD) n++;
        return n;
    }

    // ------------------------------------------------------------------
    // 区切り文字
    // ------------------------------------------------------------------
    // 判定は API 側（js/api/api.js の detectCsvDelimiter）に 1 本だけ置く。
    //
    // ここには「1 行目に出てくる回数で決める」別実装があった。引用符は見ていたが、
    // **見出しにだけ区切り文字が入っている形**（`a;b` という 1 列の見出しに、
    // 本文は 1 列）に騙される。API 側は候補ごとに解析して本文の列数まで見る。
    // 2 つ持つと、画面と API で結果が違う——という不具合をまた作る
    function csvDetectDelimiter(text) {
        if (window.LuminaDB && typeof LuminaDB._detectCsvDelimiter === 'function') {
            return LuminaDB._detectCsvDelimiter(text);
        }
        return ',';
    }

    // ------------------------------------------------------------------
    // プレビューの組み立て
    // ------------------------------------------------------------------
    function csvCurrentDelim() {
        const v = (document.getElementById('csvDelimiter') || {}).value;
        return (!v || v === 'auto') ? csvDetectDelimiter(csvState.text) : v;
    }
    function csvHasHeader() {
        const el = document.getElementById('csvHasHeader');
        return el ? el.checked : true;
    }

    // 日付と見なす書き方。エンジンの __date_parse が受ける形に合わせる
    // （`YYYY-M-D` / `YYYY/M/D` に、任意で時刻）。Excel が書き出すのはこの形。
    const CSV_DATE_RE = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[ T]\d{1,2}:\d{1,2}(?::\d{1,2}(?:\.\d{1,3})?)?)?$/;
    // 整数と見なす書き方。桁区切りや小数点が入ったら FLOAT へ倒す
    const CSV_INT_RE = /^[+-]?\d+$/;

    // 中身から型を見当付ける（画面の初期値。取り込み時は選ばれた型を使う）
    //
    // DATE と INTEGER を見ていなかったので、Excel の CSV は
    //   ・日付列が TEXT になり、`ORDER BY` が文字列順（`2026/1/6` が `2026/02/10` の後）
    //   ・整数列が FLOAT になる
    // という状態で入っていた。エンジン側は `2026/1/6` を正しく読めるので、
    // 足りなかったのは型推定だけ
    function csvGuessType(values) {
        let num = true, int = true, bool = true, date = true, seen = false;
        for (const v of values) {
            if (v === undefined || v === '') continue;
            seen = true;
            const s = String(v).trim();
            if (isNaN(Number(s))) num = false;
            if (!CSV_INT_RE.test(s)) int = false;
            if (!/^(true|false)$/i.test(s)) bool = false;
            if (!CSV_DATE_RE.test(s)) date = false;
            if (!num && !bool && !date) break;
        }
        if (!seen) return 'TEXT';
        // 日付を数値より先に見る（`20260105` のような数字だけの形は日付にしない
        // ＝ CSV_DATE_RE が区切りを要求しているので衝突しない）
        if (date) return 'DATE';
        if (num) return int ? 'INTEGER' : 'FLOAT';
        return bool ? 'BOOLEAN' : 'TEXT';
    }

    function csvRebuild(keepNames) {
        const enc = (document.getElementById('csvEncoding') || {}).value || 'auto';
        csvState.enc = enc === 'auto' ? csvDetectEncoding(csvState.bytes) : enc;
        csvState.text = csvDecode(csvState.bytes, csvState.enc);
        csvState.delim = csvCurrentDelim();

        const info = LuminaDB.inspectCSVHeader(csvState.text, {
            delimiter: csvState.delim,
            header: csvHasHeader()
        });
        if (info.error) {
            csvState.headers = []; csvState.names = []; csvState.types = [];
            csvRenderPreview(info.error);
            return;
        }
        csvState.headers = info.headers;
        // 名前は「見出しが使えるならそのまま、駄目なら col1…」。
        // 利用者が手で直した名前は、読み方を変えただけでは捨てない
        if (!keepNames || csvState.names.length !== info.names.length) csvState.names = info.names.slice();
        const rows = csvSampleRows();
        if (!keepNames || csvState.types.length !== info.names.length) {
            csvState.types = info.names.map((_, i) => csvGuessType(rows.map(r => r[i])));
        }
        csvRenderPreview(null);
        csvSyncReadyState();
    }

    // プレビューに出す行（見出し行を除いた先頭 N 行）
    function csvSampleRows() {
        const all = parseCsv(csvState.text, csvState.delim);
        const body = csvHasHeader() ? all.slice(1) : all;
        return body.slice(0, CSV_PREVIEW_ROWS);
    }

    function csvSetWarn(kind, html) {
        const el = document.getElementById('csvWarn');
        if (!el) return;
        if (!html) { el.classList.add('hidden'); el.innerHTML = ''; return; }
        el.className = 'shrink-0 text-xs rounded border px-3 py-2 leading-relaxed '
            + (kind === 'error' ? 'border-red-300 bg-red-50 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-800');
        el.innerHTML = html;
    }

    function csvRenderPreview(errorText) {
        const box = document.getElementById('csvPreview');
        const hint = document.getElementById('csvHint');
        if (!box) return;
        if (errorText) {
            box.innerHTML = `<div class="p-6 text-center text-sm text-gray-500">${escapeHtml(errorText)}</div>`;
            csvSetWarn('error', escapeHtml(errorText));
            return;
        }
        const rows = csvSampleRows();
        const n = csvState.names.length;

        // --- 気づいてほしいことだけ帯に出す ---
        const bad = csvMojibake(csvState.text);
        const renamed = csvState.headers
            .map((h, i) => ({ h: String(h).trim(), i }))
            .filter(({ h, i }) => h !== '' && h !== csvState.names[i]);
        const parts = [];
        if (bad > 0) {
            parts.push(escapeHtml(i18nT('読めない文字が {0} 個あります。文字コードが合っていません（Excel の CSV なら Shift_JIS）。', bad.toLocaleString())));
        }
        if (renamed.length > 0) {
            const sample = renamed.slice(0, 3).map(({ h, i }) => `${escapeHtml(h)} → ${escapeHtml(csvState.names[i])}`).join(' / ');
            parts.push(escapeHtml(i18nT('列名に使えない見出しが {0} 件あるので別名を当てました。元の見出しは列の説明として残します。', renamed.length))
                + `<br><span class="font-mono">${sample}${renamed.length > 3 ? ' …' : ''}</span>`);
        }
        csvSetWarn(bad > 0 ? 'error' : 'warn', parts.length ? parts.join('<br>') : null);

        if (n === 0) {
            box.innerHTML = `<div class="p-6 text-center text-sm text-gray-500">${escapeHtml(i18nT('読み取れる列がありません。区切り文字を確かめてください。'))}</div>`;
            return;
        }

        // --- 表 ---
        // 1 行目: 元の見出し（読めた文字そのまま）
        // 2 行目: 実際に作る列名（編集できる）と型
        const headRow = csvState.headers.map((h, i) => {
            const s = String(h == null ? '' : h);
            const usable = s.trim() !== '' && s.trim() === csvState.names[i];
            return `<th class="px-2 py-1 text-left font-normal ${usable ? 'text-gray-500' : 'text-amber-700'} whitespace-nowrap">`
                + (s.trim() === '' ? '<span class="text-gray-500">—</span>' : escapeHtml(s)) + `</th>`;
        }).join('');
        const nameRow = csvState.names.map((name, i) => `<th class="px-2 py-1.5 align-top">
              <input type="text" data-csv-name="${i}" value="${escapeHtml(name)}" spellcheck="false"
                     aria-label="${escapeHtml(i18nT('{0} 列目の列名', i + 1))}"
                     class="w-full min-w-[7rem] bg-white border border-gray-300 text-gray-800 font-mono text-xs rounded px-1.5 py-1 outline-none focus:border-blue-500">
              <select data-csv-type="${i}" aria-label="${escapeHtml(i18nT('{0} 列目の型', i + 1))}"
                      class="mt-1 w-full bg-white border border-gray-300 text-gray-600 text-[11px] rounded px-1 py-0.5 outline-none focus:border-blue-500 cursor-pointer">
                ${CSV_TYPES.map(t => `<option value="${t}"${csvState.types[i] === t ? ' selected' : ''}>${t}</option>`).join('')}
              </select></th>`).join('');
        const body = rows.map(r => `<tr class="border-t border-gray-100">`
            + csvState.names.map((_, i) => {
                const v = r[i];
                return `<td class="px-2 py-1 font-mono text-xs text-gray-700 max-w-xs truncate">`
                    + (v === undefined || v === '' ? '<span class="text-gray-500 italic">[empty]</span>' : escapeHtml(v))
                    + `</td>`;
            }).join('') + `</tr>`).join('');

        box.innerHTML = `<table class="w-full text-left text-xs whitespace-nowrap">`
            + `<thead class="bg-gray-100 sticky top-0 z-10">`
            + `<tr class="border-b border-gray-200">${headRow}</tr>`
            + `<tr class="border-b border-gray-200 bg-gray-50">${nameRow}</tr>`
            + `</thead><tbody>${body}</tbody></table>`;

        box.querySelectorAll('input[data-csv-name]').forEach(inp => {
            inp.addEventListener('input', () => { csvState.names[Number(inp.dataset.csvName)] = inp.value.trim(); });
        });
        box.querySelectorAll('select[data-csv-type]').forEach(sel => {
            sel.addEventListener('change', () => { csvState.types[Number(sel.dataset.csvType)] = sel.value; });
        });

        const total = parseCsv(csvState.text, csvState.delim).length - (csvHasHeader() ? 1 : 0);
        if (hint) {
            hint.textContent = i18nT('{0} 行 / {1} 列。先頭 {2} 行を表示しています。列名と型はここで直せます。',
                Math.max(0, total).toLocaleString(), n, Math.min(rows.length, CSV_PREVIEW_ROWS));
        }
    }

    // ------------------------------------------------------------------
    // 取り込み先の選択肢
    // ------------------------------------------------------------------
    function csvFillDest(preferName) {
        const sel = document.getElementById('csvDestSelect');
        if (!sel) return;
        const names = Object.keys(db.tables).filter(t => !t.startsWith('__')).sort();
        sel.innerHTML = `<option value="${CSV_NEW}">${escapeHtml(i18nT('新しい表を作る'))}</option>`
            + names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
        sel.value = CSV_NEW;
        const nameEl = document.getElementById('csvDestName');
        if (nameEl && preferName) nameEl.value = preferName;
        csvSyncDest();
    }

    function csvSyncDest() {
        const sel = document.getElementById('csvDestSelect');
        const wrap = document.getElementById('csvDestNameWrap');
        if (!sel || !wrap) return;
        wrap.classList.toggle('hidden', sel.value !== CSV_NEW);
    }

    // ファイル名から表の名前をひねり出す（sales_2026.csv -> sales_2026）
    function csvNameFromFile(fileName) {
        const base = String(fileName).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
        if (/^[a-z_][a-z0-9_]*$/.test(base)) return base.slice(0, 40);
        // 日本語のファイル名は列名と同じく表名にも使えないので、そのままでは落ちる。
        // それでも「いつも imported_csv」だと、続けて取り込んだときに同じ名前がぶつかる。
        // 使える字だけ拾い、何も残らなければ日付を付けて重ならないようにする
        const kept = base.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').replace(/_{2,}/g, '_');
        if (/^[a-z_][a-z0-9_]*$/.test(kept)) return kept.slice(0, 40);
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        return `imported_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
    }

    // ------------------------------------------------------------------
    // 入口: ファイルを受け取って画面を開く
    // ------------------------------------------------------------------
    // 生バイト列を受け取って画面を組み立てる（ファイル読み取りと分けてあるのは、
    // 検査がファイルを作らずに同じ道を通れるようにするため）
    function csvLoadBytes(bytes, fileName, sizeBytes) {
        csvState.bytes = bytes;
        csvState.fileName = fileName || 'data.csv';
        csvState.names = []; csvState.types = [];
        const enc = document.getElementById('csvEncoding');
        const del = document.getElementById('csvDelimiter');
        const hdr = document.getElementById('csvHasHeader');
        const rep = document.getElementById('csvReplaceRows');
        if (enc) enc.value = 'auto';
        if (del) del.value = 'auto';
        if (hdr) hdr.checked = true;
        if (rep) rep.checked = false;
        const info = document.getElementById('csvFileInfo');
        const size = sizeBytes === undefined ? bytes.length : sizeBytes;
        if (info) info.textContent = `— ${csvState.fileName}（${(size / 1024).toFixed(1)} KB）`;
        csvFillDest(csvNameFromFile(csvState.fileName));
        csvRebuild(false);
        // 判定した文字コードを選択欄へ映す（「自動」のままだと何と判定したか判らない）
        if (enc) enc.value = csvState.enc;
        openModal('csvModal');
        return csvState;
    }

    function openCsvImport(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => csvLoadBytes(new Uint8Array(reader.result), file.name || 'data.csv', file.size);
        reader.onerror = () => showToast(i18nT('ファイルを読めませんでした。'), true);
        reader.readAsArrayBuffer(file);
    }

    // ------------------------------------------------------------------
    // 取り込む
    // ------------------------------------------------------------------
    // ファイルの有無で、取り込みボタンと案内を切り替える。
    // 「押せるのに何も起きない」状態を残さない
    function csvSyncReadyState() {
        const run = document.getElementById('csvImportRunBtn');
        const has = !!csvState.bytes;
        if (run) {
            run.disabled = !has;
            run.classList.toggle('opacity-50', !has);
            run.classList.toggle('cursor-not-allowed', !has);
            run.title = has ? '' : i18nT('先に CSV ファイルを選んでください。');
        }
        const box = document.getElementById('csvPreview');
        if (box && !has) {
            box.innerHTML = `<div class="p-8 text-center text-sm text-gray-500">`
                + escapeHtml(i18nT('CSV ファイルを選ぶと、ここに中身と列の割り当てが出ます。'))
                + `</div>`;
        }
    }

    function csvRunImport() {
        if (!csvState.bytes) {
            csvSetWarn('error', escapeHtml(i18nT('先に CSV ファイルを選んでください。')));
            return;
        }
        const sel = document.getElementById('csvDestSelect');
        const create = sel.value === CSV_NEW;
        const table = create ? (document.getElementById('csvDestName').value || '').trim() : sel.value;
        const replace = !!(document.getElementById('csvReplaceRows') || {}).checked;

        if (create && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)) {
            csvSetWarn('error', escapeHtml(i18nT('新しい表の名前を英数字とアンダースコアで入力してください（先頭は英字か _）。')));
            return;
        }
        if (create && db.tables[table.toLowerCase()]) {
            csvSetWarn('error', escapeHtml(i18nT('表 \'{0}\' はすでにあります。取り込み先から選ぶか、別の名前にしてください。', table)));
            return;
        }
        // 列名の作り直しはここで最後に検証する（利用者が入力欄を空にしたまま押せるため）
        const names = csvState.names.map(s => String(s || '').trim());
        const bad = names.findIndex(n => !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(n));
        if (bad !== -1) {
            csvSetWarn('error', escapeHtml(i18nT('{0} 列目の列名「{1}」が使えません。英数字とアンダースコアで入力してください。', bad + 1, names[bad])));
            return;
        }
        if (new Set(names).size !== names.length) {
            csvSetWarn('error', escapeHtml(i18nT('列名が重複しています。')));
            return;
        }

        const res = LuminaDB.importCSV(csvState.text, table, {
            create, replace,
            delimiter: csvState.delim,
            header: csvHasHeader(),
            columns: names,
            types: csvState.types
        });
        if (res && res.error) {
            csvSetWarn('error', escapeHtml(res.error));
            showToast(i18nT('取り込みに失敗しました: {0}', res.error), true);
            return;
        }

        // 落とした見出し（日本語など）は列の説明として残す。
        // これが無いと、col1 / col2 だけの表になって元が何だったのか判らなくなる
        let commented = 0;
        csvState.headers.forEach((h, i) => {
            const orig = String(h == null ? '' : h).trim();
            if (!orig || orig === names[i]) return;
            const r = db.executeQuery(`COMMENT ON COLUMN ${table}.${names[i]} IS '${orig.replace(/'/g, "''")}'`);
            if (!r.error) commented++;
        });

        const n = (res && res.rows) || 0;
        renderTree();
        // 取り込んだ表が一覧のどこに増えたのかを示す
        if (typeof luminaFlashTable === 'function') luminaFlashTable(table);
        triggerAutoSave();
        closeModal('csvModal');
        showToast(i18nT('{0} 行を {1} に取り込みました。', n.toLocaleString(), table));
        logToConsole('info', i18nT('CSV 取り込み: {0}', csvState.fileName),
            i18nT('{0} 行 / {1} 列 · {2} · 区切り「{3}」{4}', n.toLocaleString(), names.length, csvState.enc,
                csvState.delim === '\t' ? 'TAB' : csvState.delim,
                commented ? i18nT(' · 元の見出し {0} 件を説明として保存', commented) : ''));
        // 取り込んだものをすぐ見せる（「入ったのか？」を確かめに行かせない）。
        // 検査中はエディタと結果を勝手に差し替えない（他の検査の前提を崩すため）
        if (typeof isTesting === 'undefined' || !isTesting) {
            loadIntoEditor(`SELECT * FROM ${table} LIMIT 100`);
            runQuery();
        }
        return res;
    }

    (function initCsvImport() {
        ['csvEncoding', 'csvDelimiter'].forEach(id => {
            const el = document.getElementById(id);
            // 読み方を変えたら列名の割り当ても作り直す（文字化けが直れば見出しも変わる）
            if (el) el.addEventListener('change', () => { csvState.names = []; csvState.types = []; csvRebuild(false); });
        });
        const hdr = document.getElementById('csvHasHeader');
        if (hdr) hdr.addEventListener('change', () => { csvState.names = []; csvState.types = []; csvRebuild(false); });
        const dest = document.getElementById('csvDestSelect');
        if (dest) dest.addEventListener('change', csvSyncDest);
        const run = document.getElementById('csvImportRunBtn');
        if (run) run.addEventListener('click', csvRunImport);
        // 取り込み画面の中からもファイルを選べるようにする。
        // 既存のファイル入力を使い回すので、選んだあとの流れは元と同じ
        const pick = document.getElementById('csvPickBtn');
        const fileInput = document.getElementById('csvFileInput');
        if (pick && fileInput) pick.addEventListener('click', () => fileInput.click());
        // 画面が開かれるたびに、ファイルの有無で見た目を合わせる
        const modal = document.getElementById('csvModal');
        if (modal && typeof MutationObserver === 'function') {
            new MutationObserver(() => {
                if (!modal.classList.contains('hidden')) csvSyncReadyState();
            }).observe(modal, { attributes: true, attributeFilter: ['class'] });
        }
        csvSyncReadyState();
    })();

    window.openCsvImport = openCsvImport;
    // 検査と、ファイルを持たない呼び出し用。文字列を渡すと UTF-8 として読む
    window.luminaCsvLoad = (src, fileName) =>
        csvLoadBytes(typeof src === 'string' ? new TextEncoder().encode(src) : src, fileName);
    window.luminaCsvDetectEncoding = csvDetectEncoding;
    window.luminaCsvDetectDelimiter = csvDetectDelimiter;
    window.luminaCsvState = () => csvState;
    window.luminaCsvRunImport = csvRunImport;
    window.luminaCsvRebuild = csvRebuild;
