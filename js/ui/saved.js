    // ============================================================================
    // [Saved Queries] - 名前を付けて残しておくクエリ
    //
    //   履歴（Ctrl+↑↓ / 履歴パネル）は「実行したものが 50 件まで自動で積まれ、
    //   古いものから押し出される」入れ物で、留め置く手段が無かった。
    //   育てた集計クエリが、翌日には流れて消えている。
    //
    //   ここは逆に「自分で選んだものだけが、名前付きで、消すまで残る」入れ物。
    //   保存先は 2 つある:
    //     ・localStorage — その端末のブラウザに残る（履歴・タブと同じ扱い）
    //     ・.luminadb ファイル — 書き出しに同梱するので、別の端末へ持って行ける
    //   後者があるので「データは持って行けるがクエリは置き去り」にならない。
    // ============================================================================
    // 保存済みクエリも SQL＝値そのものを持つので、履歴・タブと同じく暗号化する。
    // 'luminadb_saved_queries' は旧版の平文の置き場（起動時に引き取って消す）
    const SAVED_STORE = 'saved_queries';
    const SAVED_LEGACY_KEY = 'luminadb_saved_queries';
    const SAVED_MAX = 200;

    // 読めた時点で一覧を描き直す
    luminaSecretLoad(SAVED_STORE, SAVED_LEGACY_KEY, []).then(() => {
        try { renderSavedList(); } catch (e) { /* まだ描けない */ }
    });

    function loadSavedQueries() {
        try {
            const raw = luminaSecretPeek(SAVED_STORE) || [];
            if (!Array.isArray(raw)) return [];
            // 壊れた要素は落として読む（保存済みの資産を 1 件の破損で全部失わない）
            return raw.filter(x => x && typeof x.sql === 'string' && x.sql !== '')
                      .map(x => ({
                          id: String(x.id || ''),
                          name: String(x.name || '').slice(0, 60) || deriveTabName(x.sql),
                          sql: String(x.sql),
                          created: Number(x.created) || Date.now()
                      }));
        } catch (e) { return []; }
    }

    function persistSavedQueries(list) {
        try { luminaSecretSave(SAVED_STORE, list.slice(0, SAVED_MAX)); }
        catch (e) { /* 置き場が使えない環境ではその場限りで続行 */ }
        renderSavedList();
    }

    function nextSavedId() {
        return 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    // 現在のエディタの内容を名前付きで残す。
    // 同じ SQL が既にあるなら二重に積まず、その名前を尋ね直す
    async function saveCurrentQuery() {
        const sql = els.query.value.trim();
        if (!sql) { showToast(i18nT('保存するクエリがありません。'), true); return null; }
        const list = loadSavedQueries();
        const dup = list.find(x => x.sql === sql);
        const suggested = dup ? dup.name : deriveTabName(sql);
        const name = (typeof isTesting !== 'undefined' && isTesting)
            ? window.prompt(i18nT('保存する名前'), suggested)
            : await luminaAskName(i18nT('保存する名前'), suggested);
        if (name === null) return null;
        const trimmed = name.trim().slice(0, 60) || deriveTabName(sql);
        if (dup) {
            dup.name = trimmed;
            persistSavedQueries(list);
            showToast(i18nT('「{0}」の名前を変えました（同じ SQL は二重に保存しません）。', trimmed));
            return dup;
        }
        // 同じ名前が既にあれば連番を付ける。
        //
        // 名前の重複は今まで素通りしていたので、一覧に「日次集計」が 2 行並び、
        // どちらがどれか判らなくなっていた（SQL が違えば別物として両方残る）。
        // 名前は人が呼び出すための取っ手なので、一意でないと用を成さない
        const unique = uniqueSavedName(list, trimmed);
        const rec = { id: nextSavedId(), name: unique, sql, created: Date.now() };
        list.unshift(rec);
        persistSavedQueries(list);
        showToast(unique === trimmed
            ? i18nT('「{0}」を保存しました。左の一覧から呼び出せます。', unique)
            : i18nT('同じ名前があったので「{0}」として保存しました。', unique));
        return rec;
    }

    // 一覧の中で名前が重ならないようにする（「日次集計」「日次集計 (2)」…）。
    // 既存の名前と大小を無視して比べる — 人は大文字小文字で区別しない
    function uniqueSavedName(list, wanted) {
        const taken = new Set(list.map(x => String(x.name || '').toLowerCase()));
        if (!taken.has(wanted.toLowerCase())) return wanted;
        for (let n = 2; n < 1000; n++) {
            const cand = `${wanted} (${n})`;
            if (!taken.has(cand.toLowerCase())) return cand;
        }
        return `${wanted} (${Date.now()})`;
    }

    // 履歴パネルやコマンドパレットから、名前を尋ねずに積む用
    function saveQueryNamed(sql, name) {
        const body = String(sql || '').trim();
        if (!body) return null;
        const list = loadSavedQueries();
        const dup = list.find(x => x.sql === body);
        if (dup) return dup;
        const rec = { id: nextSavedId(),
                      name: uniqueSavedName(list, String(name || deriveTabName(body)).slice(0, 60)),
                      sql: body, created: Date.now() };
        list.unshift(rec);
        persistSavedQueries(list);
        return rec;
    }

    function deleteSavedQuery(id) {
        const list = loadSavedQueries();
        const i = list.findIndex(x => x.id === id);
        if (i === -1) return false;
        const [gone] = list.splice(i, 1);
        persistSavedQueries(list);
        // 消したものは戻せると分かるように、その場で戻す手を出す
        showToast(i18nT('「{0}」を削除しました。', gone.name), false, {
            label: i18nT('元に戻す'),
            fn: () => {
                const cur = loadSavedQueries();
                cur.splice(Math.min(i, cur.length), 0, gone);
                persistSavedQueries(cur);
            }
        });
        return true;
    }

    function renameSavedQuery(id) {
        const list = loadSavedQueries();
        const rec = list.find(x => x.id === id);
        if (!rec) return;
        const ask = (typeof isTesting !== 'undefined' && isTesting)
            ? Promise.resolve(window.prompt(i18nT('保存する名前'), rec.name))
            : luminaAskName(i18nT('保存する名前'), rec.name);
        ask.then((name) => {
            if (name === null) return;
            rec.name = name.trim().slice(0, 60) || deriveTabName(rec.sql);
            persistSavedQueries(list);
            renderSavedList();
        });
    }

    // ------------------------------------------------------------------
    // サイドバーの一覧。1 件も無いときは節ごと隠す（空の見出しを置かない）
    // ------------------------------------------------------------------
    function renderSavedList() {
        const section = document.getElementById('savedSection');
        const list = document.getElementById('savedList');
        const count = document.getElementById('savedCount');
        if (!section || !list) return;
        const items = loadSavedQueries();
        section.classList.toggle('hidden', items.length === 0);
        if (count) count.textContent = items.length ? String(items.length) : '';
        list.innerHTML = '';
        items.forEach(rec => {
            const li = document.createElement('li');
            li.className = 'flex items-center gap-1 group';
            const open = document.createElement('button');
            open.type = 'button';
            open.className = 'flex-1 text-left text-xs text-gray-700 hover:text-blue-700 truncate py-1';
            open.textContent = rec.name;      // textContent なのでエスケープ不要
            open.title = rec.sql.length > 300 ? rec.sql.slice(0, 300) + '…' : rec.sql;
            open.addEventListener('click', () => { loadIntoEditor(rec.sql); els.query.focus(); });
            // 名前の変更は、タブと同じくダブルクリック
            open.addEventListener('dblclick', (e) => { e.preventDefault(); renameSavedQuery(rec.id); });
            const run = document.createElement('button');
            run.type = 'button';
            run.className = 'shrink-0 w-6 h-6 grid place-items-center text-xs text-gray-500 hover:text-blue-600 rounded hover:bg-gray-100 opacity-60 group-hover:opacity-100 transition-opacity';
            run.textContent = '▶';
            run.title = i18nT('「{0}」を実行', rec.name);
            run.setAttribute('aria-label', run.title);
            run.addEventListener('click', () => { loadIntoEditor(rec.sql); runQuery(); });
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'shrink-0 ml-0.5 w-6 h-6 grid place-items-center text-xs text-gray-500 hover:text-red-600 rounded hover:bg-gray-100 opacity-60 group-hover:opacity-100 transition-opacity';
            del.textContent = '✕';
            del.title = i18nT('「{0}」を削除', rec.name);
            del.setAttribute('aria-label', del.title);
            del.addEventListener('click', () => deleteSavedQuery(rec.id));
            li.appendChild(open);
            li.appendChild(run);
            li.appendChild(del);
            list.appendChild(li);
        });
    }

    // ------------------------------------------------------------------
    // ファイルへの同梱。
    // idb.js の serializeBackup / restoreBackup が、この 2 つを見つけたら呼ぶ。
    // 保存済みクエリはエンジンのダンプ（表の中身）とは別の階層に置くので、
    // 古い .luminadb ファイルを読んでも、新しいファイルを古い版で読んでも壊れない
    // ------------------------------------------------------------------
    function exportSavedQueries() {
        const items = loadSavedQueries();
        return items.length ? items : null;
    }

    // 取り込みは「足す」。開いたファイルに入っていたぶんで、
    // いま手元にあるものを消さない（別の端末のクエリを取りこぼさないため）
    function importSavedQueries(incoming) {
        if (!Array.isArray(incoming) || incoming.length === 0) return 0;
        const cur = loadSavedQueries();
        const have = new Set(cur.map(x => x.sql));
        let added = 0;
        incoming.forEach(x => {
            if (!x || typeof x.sql !== 'string' || x.sql.trim() === '') return;
            if (have.has(x.sql)) return;
            have.add(x.sql);
            cur.push({
                id: nextSavedId(),
                name: String(x.name || deriveTabName(x.sql)).slice(0, 60),
                sql: x.sql,
                created: Number(x.created) || Date.now()
            });
            added++;
        });
        if (added) persistSavedQueries(cur);
        return added;
    }

    (function initSavedQueries() {
        const btn = document.getElementById('saveQueryBtn');
        if (btn) btn.addEventListener('click', () => saveCurrentQuery());
        renderSavedList();
    })();

    window.renderSavedList = renderSavedList;
    window.luminaSavedQueries = loadSavedQueries;
    window.luminaSaveQuery = saveQueryNamed;
    window.luminaExportSavedQueries = exportSavedQueries;
    window.luminaImportSavedQueries = importSavedQueries;
