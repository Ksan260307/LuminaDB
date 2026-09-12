    // ============================================================================
    // [IndexedDB Integration] - Asynchronous Storage Engine
    //
    // 保存スナップショットは AES-GCM (256bit) で暗号化する。鍵は Web Crypto API で
    // 「抽出不能 (non-extractable)」として生成し、専用ストアに CryptoKey のまま保持する。
    // これにより JS から鍵素材を取り出すことはできず、ディスク上のスナップショットは
    // 常に暗号文となる（パスワード入力なしの自動読み込みは維持される）。
    // 脅威モデル上の注意: 同一オリジンで実行されるコードは鍵を「使用」できるため、
    // XSS そのものへの防御ではなく、保存ファイルの直接閲覧・持ち出しへの対策である。
    // ============================================================================
    const IDB_NAME = 'LuminaDB';
    const IDB_STORE = 'snapshots';
    const IDB_KEY_STORE = 'keys';
    const IDB_LEGACY_NAME = 'JSLiteDB'; // 旧ブランド名のDB（初回ロード時に移行）

    // ここで投げるエラーは、そのまま画面（トーストと結果欄）に出る。
    //
    // 以前は日本語の直書きだったので、英語表示にしていても保存まわりだけ
    // 日本語が出ていた。エンジンのエラーが常に英語なのとちょうど逆向きのねじれで、
    // どちらの言語で使っていても、どこかで読めないメッセージに当たる状態だった。
    //
    // i18n.js はこのファイルより後に読まれるが、投げるのは実行時なので
    // そのときには居る。居ない環境（ヘッドレスの SQL ランナー等）では
    // 原文の日本語がそのまま出る — 訳が無いより読めるほうがよい、という
    // i18nT() 自体の方針と同じ
    const idbT = (ja, ...args) => (typeof i18nT === 'function') ? i18nT(ja, ...args) : ja;

    // 接続は 1 本にする。
    //
    // ここは以前、呼ばれるたびに indexedDB.open() していた（呼ぶ側は 5 か所。
    // 自動保存は数秒おきに通る）。開いた接続を閉じてもいないので、
    //   ・接続が積み上がる（GC 任せで、いつ閉じるか決まらない）
    //   ・**版を上げた日に別タブが固まる**
    // という 2 つが起きる。2 つ目のほうが重い。IndexedDB は「古い版の接続が
    // 開いたままだと、新しい版の open は待つ」仕様で、その待ちは
    // onblocked でしか観測できない。無ければ await が永久に返らない
    let dbConn = null;      // 開いている接続（キャッシュ）
    let dbOpening = null;   // 開いている最中の Promise（同時に何本も open しない）
    const IDB_VERSION = 2;

    function initDB() {
        if (dbConn) return Promise.resolve(dbConn);
        if (dbOpening) return dbOpening;
        dbOpening = new Promise((resolve, reject) => {
            let req;
            try { req = indexedDB.open(IDB_NAME, IDB_VERSION); }
            catch (e) { dbOpening = null; reject(e); return; }
            req.onupgradeneeded = e => {
                const d = e.target.result;
                if (!d.objectStoreNames.contains(IDB_STORE)) d.createObjectStore(IDB_STORE);
                if (!d.objectStoreNames.contains(IDB_KEY_STORE)) d.createObjectStore(IDB_KEY_STORE);
            };
            // **別のタブがこの DB を古い版で握っている**。以前はここが無かったので、
            // 版を上げた版を配った日、古いタブを開いたままの人は
            // 「保存も読み込みも、何も言わずに返ってこない」状態になった
            req.onblocked = () => {
                const msg = idbT('別のタブがこのデータベースを開いたままなので、保存領域を開けません。ほかのタブを閉じるか、読み込み直してください。');
                if (typeof showToast === 'function') showToast(msg, true);
                if (typeof logConsole === 'function') logConsole('warn', msg);
            };
            req.onsuccess = () => {
                const d = req.result;
                // 別のタブが版を上げようとしたら、こちらは黙って場所を空ける。
                // 閉じないと**相手が固まる**（上の onblocked の裏返し）
                d.onversionchange = () => {
                    try { d.close(); } catch (e) { /* 閉じられなくても続ける */ }
                    dbConn = null;
                    const msg = idbT('別のタブが保存領域を新しくしました。このタブを読み込み直してください。');
                    if (typeof showToast === 'function') showToast(msg, true);
                };
                // 接続が落ちたら（保存領域を消された・容量で切られた）キャッシュも捨てる。
                // 掴んだままだと、以降のすべての読み書きが死んだ接続へ向かう
                d.onclose = () => { dbConn = null; };
                dbConn = d; dbOpening = null;
                resolve(d);
            };
            req.onerror = () => { dbOpening = null; reject(req.error); };
        });
        return dbOpening;
    }

    // --- 暗号化ヘルパー ---
    // 保存を暗号化できるか。crypto.subtle はセキュアコンテキスト
    // （https:// / localhost / file://）でしか生えない。
    //
    // 「古い環境では」と説明していたが、実際にいちばん多いのは
    // **README が案内している python -m http.server に、同僚が LAN の IP で
    // 繋いだとき**（http://192.168.x.x はセキュアコンテキストではない）。
    // そのとき保存は黙って平文に落ちる。画面から見えるようにしておく
    const hasSubtleCrypto = typeof crypto !== 'undefined' && !!crypto.subtle;
    let cachedCryptoKey = null;

    // 暗号鍵の取得（無ければ生成して保存）。「読んで無ければ書く」を単一トランザクションで
    // 行い、複数タブが同時に初期化しても鍵がひとつに定まるようにする
    async function getCryptoKey(idb) {
        if (cachedCryptoKey) return cachedCryptoKey;
        // まず読む。以前はここへ来るたび**先に**鍵を生成してから
        // 「既にあれば捨てる」をやっていた。起動のたびに要らない鍵を 1 本
        // 作っていたことになる（生成そのものは安いが、順番として逆）。
        const existing = await new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_KEY_STORE, 'readonly');
            const req = tx.objectStore(IDB_KEY_STORE).get('aes-key');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        if (existing) { cachedCryptoKey = existing; return cachedCryptoKey; }
        // 無かったときだけ作る。ここは「読んで無ければ書く」を 1 つの
        // トランザクションで行う（複数タブが同時に初期化しても鍵が 1 つに定まる）
        const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        cachedCryptoKey = await new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_KEY_STORE, 'readwrite');
            const store = tx.objectStore(IDB_KEY_STORE);
            const req = store.get('aes-key');
            req.onsuccess = () => {
                if (req.result) { resolve(req.result); }        // 別タブに先を越された
                else { store.put(fresh, 'aes-key'); resolve(fresh); }
            };
            req.onerror = () => reject(req.error);
        });
        return cachedCryptoKey;
    }

    // TypedArray → base64（call stack 制限を避けるためチャンク処理）
    function _bufToB64(u8) {
        let s = '';
        const CHUNK = 0x8000;
        for (let i = 0; i < u8.length; i += CHUNK) {
            s += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
        }
        return btoa(s);
    }
    function _b64ToBuf(b64) {
        const bin = atob(b64);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    }

    // 暗号化のためのシリアライズ: ダンプ中の TypedArray を base64 タグ付きオブジェクトへ変換
    function serializeDump(dump) {
        return JSON.stringify(dump, (k, v) => {
            if (v instanceof Float64Array) return { __f64: _bufToB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
            if (v instanceof Uint32Array) return { __u32: _bufToB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
            return v;
        });
    }
    function deserializeDump(json) {
        return JSON.parse(json, (k, v) => {
            if (v && typeof v === 'object') {
                if (typeof v.__f64 === 'string') { const u8 = _b64ToBuf(v.__f64); return new Float64Array(u8.buffer, 0, u8.byteLength / 8); }
                if (typeof v.__u32 === 'string') { const u8 = _b64ToBuf(v.__u32); return new Uint32Array(u8.buffer, 0, u8.byteLength / 4); }
            }
            return v;
        });
    }

    // 楽観ロック用: このタブが最後に読み込み/保存したスナップショットのバージョン番号
    let dbSnapshotVersion = 0;
    // 列ごとの指紋: table -> col -> fp
    let storedColFingerprints = Object.create(null);

    // 保存済みの世代番号を読む。新形式は 'meta'、旧形式は 'latest' に入っている
    function readStoredVersion(idb) {
        return new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_STORE, 'readonly');
            const store = tx.objectStore(IDB_STORE);
            const mreq = store.get(META_KEY);
            mreq.onsuccess = () => {
                if (mreq.result && typeof mreq.result.__version__ === 'number') { resolve(mreq.result.__version__); return; }
                const lreq = store.get('latest');
                lreq.onsuccess = () => resolve((lreq.result && typeof lreq.result.__version__ === 'number') ? lreq.result.__version__ : 0);
                lreq.onerror = () => reject(lreq.error);
            };
            mreq.onerror = () => reject(mreq.error);
        });
    }

    // ------------------------------------------------------------------------
    // タブ間の書き込み排他 (Web Locks API)
    //
    // 楽観ロックだけだと「バージョン読み取り → 書き込み」の間に他タブが割り込む窓が残る。
    // Web Locks でオリジン単位の名前付きロックを取れば、その区間そのものを直列化できる。
    // 未対応ブラウザでは従来どおり楽観ロックだけで動く（機能低下のみ）。
    // ------------------------------------------------------------------------
    const hasWebLocks = typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function';
    function withWriteLock(fn) {
        if (!hasWebLocks) return fn();
        return navigator.locks.request('luminadb-write', fn);
    }

    async function saveDB(dataObj) {
        return withWriteLock(() => saveDBLocked(dataObj));
    }

    // ------------------------------------------------------------------------
    // 差分（テーブル単位）保存
    //
    // 以前は保存のたびに DB 全体を 1 レコードへ直列化・暗号化していた。行が 1 行
    // 変わっただけでも全テーブルを書き直すため、データが増えるほど自動保存が重くなる。
    // ここではテーブルごとに 'tbl:<name>' レコードへ分け、`fp`（変更世代:行数:容量）が
    // 前回と同じテーブルは書き直さない。カタログ（ビュー/関数/シーケンス等）と
    // 指紋一覧は 'meta' に置く。
    //   旧形式（'latest' 1 レコード）も読み込みだけ引き続き対応する。
    // ------------------------------------------------------------------------
    const META_KEY = 'meta';
    const CHUNK_FORMAT = 'chunked-v1';
    // 列単位の差分保存。chunked-v1 は表 1 つを 1 レコードに書いていたので、
    // 1 列を直しただけでも全列を直列化 + 暗号化していた（20 万行 4 列で 86ms / 12.3MB）。
    // v2 は列ごとにレコードを分け、指紋の変わった列だけを書く。
    // 読み込みは v1 も受けるので、既に保存してある DB はそのまま開ける
    const CHUNK_FORMAT_V2 = 'chunked-v2';
    const tableKey = (name) => 'tbl:' + name;
    const colKey = (name, col) => 'col:' + name + '|' + col;
    // 直近に保存したテーブルの指紋（このタブが把握している保存済みの状態）
    let storedFingerprints = Object.create(null);
    // 統計（テストと SHOW STORAGE 用）: 直近保存で何テーブル書いたか
    let lastSaveStats = { tables: 0, written: 0, skipped: 0, removed: 0, full: true };

    async function encryptRecord(idb, value, version) {
        if (!hasSubtleCrypto) return { __encrypted__: false, __version__: version, plain: value };
        const key = await getCryptoKey(idb);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
            new TextEncoder().encode(serializeDump(value)));
        return { __encrypted__: true, __version__: version, iv, data: cipher };
    }

    async function decryptRecord(idb, rec) {
        if (!rec) return undefined;
        if (!rec.__encrypted__) return rec.plain !== undefined ? rec.plain : rec;
        if (!hasSubtleCrypto) throw new Error(idbT('暗号化されたスナップショットの復号には Web Crypto API（セキュアコンテキスト）が必要です。'));
        const key = await getCryptoKey(idb);
        try {
            const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, key, rec.data);
            return deserializeDump(new TextDecoder().decode(plain));
        } catch (e) {
            throw new Error(idbT("保存データの復号に失敗しました（データ破損または鍵の不一致）。'Clear DB' で初期化できます。"));
        }
    }

    // 保存の途中経過を知りたい画面がいれば呼ぶ（無ければ何もしない）。
    // luminaOnSaveProgress(done, total) を差し替えて使う
    let saveProgressHook = null;
    function setSaveProgressHook(fn) { saveProgressHook = typeof fn === 'function' ? fn : null; }

    // 1 列ぶん進むごとに、イベントループへ 1 度手を離す。
    // これが無いと保存中はクリックも再描画も通らない（実測で応答 2%）
    async function saveYield(done, total) {
        if (saveProgressHook) { try { saveProgressHook(done, total); } catch (e) { /* 表示の失敗で保存を止めない */ } }
        await new Promise(r => setTimeout(r, 0));
    }

    async function saveDBLocked(dataObj) {
        const idb = await initDB();
        // 楽観ロック: 別のタブ/ウィンドウが先に保存していた場合は上書きせずエラーにする。
        // Web Locks が使える環境では、この読み取りから書き込みまでが直列化される
        const stored = await readStoredVersion(idb);
        if (stored !== dbSnapshotVersion) {
            throw new Error(idbT('保存を中止しました: 別のタブ/ウィンドウがデータベースを更新しています。ページを再読み込みして最新の状態を取得してください。'));
        }
        const version = stored + 1;
        dataObj.__version__ = version;

        // テーブルとカタログに分ける
        const tableNames = Object.keys(dataObj).filter(k => !k.startsWith('__'));
        const catalog = Object.create(null);
        Object.keys(dataObj).filter(k => k.startsWith('__')).forEach(k => { catalog[k] = dataObj[k]; });

        const fps = Object.create(null);
        const changed = [];
        tableNames.forEach(n => {
            const fp = dataObj[n].fp !== undefined ? String(dataObj[n].fp) : null;
            fps[n] = fp;
            // 指紋が取れないテーブル（旧ダンプ由来）は毎回書く
            if (fp === null || storedFingerprints[n] !== fp) changed.push(n);
        });
        const removed = Object.keys(storedFingerprints).filter(n => !(n in fps));

        // 変更のあった列だけ暗号化する（暗号化は保存コストの大半を占める）。
        // 表のレコードには列データ以外（スキーマ・制約・文字列プール）を入れ、
        // 列データは 1 列 1 レコードに分ける
        // [キー, 暗号文の約束] を集めて、最後にまとめて待つ
        const pending = [];
        const colFps = Object.create(null);
        const writtenCols = [];
        for (const n of tableNames) {
            const t = dataObj[n];
            const cols = Object.keys(t.cols || {});
            colFps[n] = Object.create(null);
            let wroteAnyCol = false;
            for (const c of cols) {
                const cf = t.cols[c].fp !== undefined ? String(t.cols[c].fp) : null;
                colFps[n][c] = cf;
                const prev = storedColFingerprints[n] && storedColFingerprints[n][c];
                // 指紋が取れない列（旧ダンプ由来）は毎回書く
                if (cf === null || prev !== cf) {
                    writtenCols.push([n, c]);
                    wroteAnyCol = true;
                    // 文字列プールも列に属するので一緒に置く。表側に残すと
                    // テキスト列のある表で毎回プール全体を書き直すことになる。
                    //
                    // 暗号化は 1 列ずつ await していた。crypto.subtle は非同期で
                    // 別スレッドへ渡る仕組みなので、直列に待つと列数ぶん往復する。
                    // 約束だけ集めておいて、あとでまとめて待つ
                    pending.push([colKey(n, c), encryptRecord(idb,
                        { num: t.cols[c].num, meta: t.cols[c].meta, pool: (t.strPools || {})[c] || [] }, version)]);
                    // 暗号化そのものは非同期でも、その手前の直列化
                    // （JSON.stringify + 型付き配列の base64 化）は同期処理。
                    // 42 万行の保存を実測すると 617ms のあいだ画面の応答は 2% で、
                    // 事実上フリーズしていた。列ごとに 1 度手を離して、
                    // 描画とクリックを通す（合計時間はほぼ変わらない）
                    await saveYield(writtenCols.length, null);
                }
            }
            // 表そのものの記述（列データ以外）を書く条件。
            //
            // 列を 1 つでも書いたなら必ず書く。ここを「表の指紋が変わったとき」だけに
            // していると、v1 で保存された DB を開いた直後の初回保存で崩れる:
            // 表の指紋は v1 の meta から引き継がれて「変わっていない」のに、列の指紋は
            // 未知なので全列が書かれる。すると tbl: レコードだけ v1 のまま残り、
            // 読み込み側が __cols__ の無い殻を v2 として読んで列が全部消える
            if (changed.includes(n) || wroteAnyCol || !storedColFingerprints[n]) {
                const shell = Object.create(null);
                for (const k of Object.keys(t)) { if (k !== 'cols' && k !== 'strPools' && k !== 'strMaps') shell[k] = t[k]; }
                shell.__cols__ = cols;
                pending.push([tableKey(n), encryptRecord(idb, shell, version)]);
            }
        }
        // ここで初めて待つ。列数が多いほど、直列に await していたときとの差が開く
        const encrypted = await Promise.all(pending.map(([, p]) => p));
        const records = pending.map(([k], i) => [k, encrypted[i]]);

        const metaRecord = await encryptRecord(idb, { __format__: CHUNK_FORMAT_V2, tables: fps, cols: colFps, catalog }, version);
        metaRecord.__format__ = CHUNK_FORMAT_V2;   // 復号せずに形式を判別できるよう外側にも置く

        await new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_STORE, 'readwrite');
            const store = tx.objectStore(IDB_STORE);
            records.forEach(([k, v]) => store.put(v, k));
            removed.forEach(n => {
                store.delete(tableKey(n));
                const cf = storedColFingerprints[n] || {};
                Object.keys(cf).forEach(c => store.delete(colKey(n, c)));
            });
            store.put(metaRecord, META_KEY);
            // 旧形式の全体レコードが残っていれば、新形式への移行後に片付ける
            store.delete('latest');
            tx.oncomplete = () => resolve();
            // クォータ超過はブラウザDB特有の失敗モードなので、原因が分かる文言へ変換する
            tx.onerror = () => {
                const err = tx.error;
                if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || ''))) {
                    reject(new Error(idbT('ブラウザのストレージ上限に達したため保存できません。不要な表を削除するか、SQL として書き出してください。')));
                } else {
                    reject(err);
                }
            };
        });

        storedFingerprints = fps;
        storedColFingerprints = colFps;
        lastSaveStats = {
            tables: tableNames.length, written: changed.length, writtenColumns: writtenCols.length,
            skipped: tableNames.length - changed.length, removed: removed.length,
            full: changed.length === tableNames.length
        };
        dbSnapshotVersion = version;
        // 他タブへ保存を通知する（相手側は最新版の存在に気づける）
        broadcastSaved(dbSnapshotVersion);
    }

    // 直近保存で「書いたテーブル / 省いたテーブル」の内訳
    function getSaveStats() { return Object.assign({}, lastSaveStats); }

    function idbGet(idb, key) {
        return new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function loadDB() {
        const idb = await initDB();
        // 新形式（テーブル分割）を優先して読む
        const meta = await idbGet(idb, META_KEY);
        if (meta !== undefined) {
            dbSnapshotVersion = (typeof meta.__version__ === 'number') ? meta.__version__ : 0;
            const m = await decryptRecord(idb, meta);
            const dump = Object.create(null);
            Object.keys(m.catalog || {}).forEach(k => { dump[k] = m.catalog[k]; });
            const names = Object.keys(m.tables || {});
            const isV2 = m.__format__ === CHUNK_FORMAT_V2;
            for (const n of names) {
                const rec = await idbGet(idb, tableKey(n));
                if (rec === undefined) continue;   // 破損時はその表だけ落とす（全損より良い）
                const shell = await decryptRecord(idb, rec);
                if (!isV2) { dump[n] = shell; continue; }
                // v2: 列データは 1 列 1 レコード。表のレコードには列以外が入っている
                const cols = Object.create(null);
                const pools = Object.create(null);
                let broken = false;
                for (const c of (shell.__cols__ || [])) {
                    const cr = await idbGet(idb, colKey(n, c));
                    if (cr === undefined) { broken = true; break; }
                    const dec = await decryptRecord(idb, cr);
                    cols[c] = { num: dec.num, meta: dec.meta };
                    pools[c] = dec.pool || [];
                }
                if (broken) continue;              // 列が欠けた表は落とす（半分だけ復元しない）
                delete shell.__cols__;
                shell.cols = cols;
                shell.strPools = pools;            // strMaps は取り込み側がプールから作り直す
                dump[n] = shell;
            }
            storedFingerprints = Object.assign(Object.create(null), m.tables || {});
            storedColFingerprints = Object.create(null);
            if (isV2) {
                for (const n of Object.keys(m.cols || {})) {
                    storedColFingerprints[n] = Object.assign(Object.create(null), m.cols[n]);
                }
            }
            dump.__version__ = dbSnapshotVersion;
            return dump;
        }
        // 旧形式（1 レコード）。読み込みは維持し、次回保存で新形式へ移行される
        const data = await idbGet(idb, 'latest');
        if (data !== undefined) {
            dbSnapshotVersion = (typeof data.__version__ === 'number') ? data.__version__ : 0;
            storedFingerprints = Object.create(null);
            storedColFingerprints = Object.create(null);   // 表側と必ず一緒に捨てる
            if (data.__encrypted__) return decryptRecord(idb, data);
            return data;
        }
        return migrateLegacyDB();
    }

    // 旧 'JSLiteDB' に保存されたスナップショットがあれば新DBへ移行する。
    //
    // 注意: indexedDB.open() は **無ければ作る**。以前はここで無条件に open していたため、
    // 旧 DB を一度も使ったことのない利用者の環境にも空の 'JSLiteDB' が作られ、
    // 移行するものが無い（legacyData === undefined）ときは消さずに残していた。
    // その結果、改名後に入った人の環境にも旧名の DB が永久に居座っていた。
    //   1. databases() が使えるなら、存在しない場合は open せずに帰る
    //   2. 開いた場合は、移行の成否にかかわらず必ず消す
    async function migrateLegacyDB() {
        try {
            // 1. 事前確認。Safari の一部など databases() が無い環境では従来どおり開いて確かめる
            if (typeof indexedDB.databases === 'function') {
                try {
                    const names = (await indexedDB.databases()).map(d => d && d.name);
                    if (!names.includes(IDB_LEGACY_NAME)) return undefined;
                } catch (e) { /* 問い合わせに失敗したら開いて確かめる */ }
            }
            const legacy = await new Promise((resolve, reject) => {
                const req = indexedDB.open(IDB_LEGACY_NAME, 1);
                req.onupgradeneeded = e => {
                    e.target.result.createObjectStore(IDB_STORE);
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            const legacyData = await new Promise((resolve, reject) => {
                const tx = legacy.transaction(IDB_STORE, 'readonly');
                const req = tx.objectStore(IDB_STORE).get('latest');
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            legacy.close();
            if (legacyData !== undefined) {
                await saveDB(legacyData);
                console.log('Migrated legacy JSLiteDB snapshot to LuminaDB.');
            }
            // 2. 中身の有無にかかわらず後片付けする。
            //    移行済みなら不要、空ならこの関数が作ってしまったもの
            indexedDB.deleteDatabase(IDB_LEGACY_NAME);
            return legacyData;
        } catch (e) {
            console.warn('Legacy DB migration skipped:', e);
            return undefined;
        }
    }

    // このブラウザに残る LuminaDB の痕跡。「初期化」で消す対象の一覧。
    //
    // 表のデータは IndexedDB に AES-GCM で入っているが、
    // **クエリの履歴・エディタのタブの中身・保存済みクエリ・パラメータの値**は
    // localStorage に平文で入る。パラメータは「クエリに差し込む実データ」
    // そのものなので、氏名や識別子がいちばん入りやすい場所でもある。
    //
    // clearDB() は以前スナップショットのストアだけを消していた。それでいて
    // 画面には「このブラウザの保存データを削除し、初期状態へ戻しました」と
    // 出していたので、端末を渡す前に押した人を裏切る形になっていた。
    //
    // 追加したキーの入れ忘れは tools/lint.mjs が見つける（js/ui/* に出てくる
    // 'luminadb_*' が、この表か LOCAL_KEYS_KEEP のどちらかに載っていること）
    // 下の 4 つは v1.48 から IndexedDB へ暗号化して置く（SQL には値がそのまま
    // 書かれるので、表より素通しで残るという逆転が起きていた）。
    // 旧版が残した平文を掃除するため、消す対象としては残しておく
    const LOCAL_KEYS_CLEARED = [
        'luminadb_query_history',   // 実行したクエリの履歴（editor.js。旧・平文）
        'luminadb_editor_tabs',     // 開いていたタブと、その中の SQL（editor.js。旧・平文）
        'luminadb_saved_queries',   // 名前を付けて残したクエリ（saved.js。旧・平文）
        'luminadb_param_values',    // パラメータの値（params.js。旧・平文）
        'luminadb_stmt_timeout'     // 文の時間上限（query-runner.js）
    ];
    // 暗号化した置き場（'secret:<名前>'）は IDB_STORE の中に居るので、
    // clearDB の objectStore.clear() で一緒に消える。消し忘れが起きないよう、
    // 別の入れ物へ移すときはここのコメントも一緒に直すこと
    // 「データ」ではなく画面の設定なので、初期化しても残すもの。
    // ここを消すと、データを消したい人が毎回 表示言語・配色・レイアウトを
    // やり直すことになる（消したいのはそこではない）
    const LOCAL_KEYS_KEEP = [
        'luminadb_lang',            // 表示言語（i18n.js）
        'luminadb_theme',           // 配色（theme.js）
        'luminadb_editor_height',   // エディタの高さ（editor.js）
        'luminadb_sidebar_width',   // 表の一覧の幅（modals.js）
        'luminadb_console_visible', // コンソールの開閉（console.js）
        'luminadb_display_limit',   // 画面に出す件数（results.js）
        'luminadb_er_zoom'          // ER 図の倍率（schema-insight.js）
    ];

    async function clearDB() {
         const idb = await initDB();
         await new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_STORE, 'readwrite');
            // 分割保存した各テーブルのレコードも残らず消す
            tx.objectStore(IDB_STORE).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        // 暗号鍵も捨てる。残しても新しいデータを暗号化できるだけだが、
        // 「消した」と言った以上、古いスナップショットを復号できる鍵を
        // 置いていく理由が無い（次の保存で作り直される）
        try {
            await new Promise((resolve, reject) => {
                const tx = idb.transaction(IDB_KEY_STORE, 'readwrite');
                tx.objectStore(IDB_KEY_STORE).clear();
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            });
            cachedCryptoKey = null;
        } catch (e) { /* 鍵ストアが無い古い形なら何もしなくてよい */ }
        // localStorage 側（旧版が残した平文の履歴・タブ・保存済みクエリ・パラメータ）
        try { LOCAL_KEYS_CLEARED.forEach(k => localStorage.removeItem(k)); }
        catch (e) { /* プライベートモード等では元から書けていない */ }
        // 画面が手元に持っている写しも捨てる。IndexedDB から消しても、
        // 開いたままのページはメモリ上の履歴・タブを持ち続けてしまう
        try { if (typeof window !== 'undefined' && typeof window.luminaSecretForget === 'function') window.luminaSecretForget(); }
        catch (e) { /* 画面がまだ無ければ何もしなくてよい */ }
        dbSnapshotVersion = 0;
        storedFingerprints = Object.create(null);
        storedColFingerprints = Object.create(null);   // 表側と必ず一緒に捨てる
        lastSaveStats = { tables: 0, written: 0, skipped: 0, removed: 0, full: true };
    }

    // 保存が暗号化されているか。画面（データ画面）が読んで、そのまま出す。
    // ここが false になるのは「古い環境」ではなく、たいてい
    // http:// の LAN アドレスで開いたとき。黙って平文になるのがいちばん困る
    // ------------------------------------------------------------------
    // 小さな値を、表と同じ鍵で暗号化して置く
    //
    //   表のデータは AES-GCM で保存しているのに、画面が覚えておく値は
    //   localStorage に平文で入っていた。中でも**パラメータの値**は
    //   「クエリに差し込む実データ」そのもので、氏名や識別子がいちばん
    //   入りやすい場所なのに、いちばん無防備という逆転が起きていた。
    //
    //   スナップショットと同じストア・同じ鍵を使う（`secret:` を前置）。
    //   初期化がストアごと消すので、消し忘れも起きない。
    //   非同期になるが、これらは最初の描画に要らない値なので後から差し込める。
    // ------------------------------------------------------------------
    const secretKey = (name) => 'secret:' + name;

    async function saveSecret(name, value) {
        const idb = await initDB();
        const rec = await encryptRecord(idb, value, 0);
        await new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).put(rec, secretKey(name));
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async function loadSecret(name) {
        const idb = await initDB();
        const rec = await new Promise((resolve, reject) => {
            const tx = idb.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(secretKey(name));
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        if (rec === undefined) return undefined;
        // 鍵が変わっている・壊れている場合は「無かった」ことにする。
        // 覚えていた値が読めないだけなので、止める理由が無い
        try { return await decryptRecord(idb, rec); } catch (e) { return undefined; }
    }

    window.luminaSaveSecret = saveSecret;
    window.luminaLoadSecret = loadSecret;
    // 保存の途中経過を受け取る差し込み口（data-io.js が「保存中…」を出すのに使う）
    window.luminaSetSaveProgressHook = setSaveProgressHook;

    window.luminaStorageEncrypted = () => hasSubtleCrypto;
    // 使用量・上限・永続化の状態を画面から読めるようにする。
    // これまで LuminaDB.status() 経由でしか取れず、UI は一度も出していなかった。
    // ブラウザDBがいちばん多く失敗するのは容量なので、壁に当たる前に見せる
    window.luminaNoteSkippedTables = noteSkippedTables;
    window.luminaStorageInfo = getStorageInfo;
    window.luminaRequestPersistence = requestPersistence;

    window.luminaLocalKeysCleared = LOCAL_KEYS_CLEARED;
    window.luminaLocalKeysKept = LOCAL_KEYS_KEEP;

    // --- Auto Save ---
    let autoSaveTimer = null;
    function triggerAutoSave() {
        if (isTesting) return;
        // 排他制御: トランザクション中は自動保存しない（未コミット状態の永続化を防ぐ）
        if (db.inTransaction) return;
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(async () => {
            autoSaveTimer = null;
            if (db.inTransaction) return; // タイマー発火時点で開始されたトランザクションにも対応
            try {
                await saveDB(db.exportForIDB());
                if (typeof window.refreshStorageState === 'function') window.refreshStorageState();
                // ここには console.log("Database auto-saved.") があった。数秒おきに書き込むので
                // 利用者のコンソールが自動保存だけで埋まり、しかもその 1 行だけ英語の直書きだった。
                // 「いつ書けたか」は下の luminaNoteSaved() が画面の保存状態へ出すので、そちらで足りる
                // 画面の状態表示へ「いつ書けたか」を渡す（時刻が出る）
                if (typeof luminaNoteSaved === 'function') luminaNoteSaved();
            } catch (e) {
                console.error("Auto-save error:", e);
                if (typeof showToast === 'function') showToast(`自動保存に失敗しました: ${e.message}`, true);
            }
        }, 1000);
        // サイドバーの保存状態表示（v1.34）。保存ボタンをモーダルへ移したので、
        // 「まだ書けていない変更がある」ことはこの 1 行だけが伝える
        if (typeof window.refreshStorageState === 'function') window.refreshStorageState();
    }

    // デバウンス待機中の自動保存を即時実行する（タブ非表示/クローズ間際の取りこぼし対策）。
    // 保存を開始できた場合のみ true を返す
    function flushAutoSave() {
        if (!autoSaveTimer) return false;
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
        if (isTesting || db.inTransaction) return false;
        saveDB(db.exportForIDB())
            .then(() => {
                if (typeof luminaNoteSaved === 'function') luminaNoteSaved();
            })
            .catch(e => console.error("Auto-save flush error:", e));
        return true;
    }
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushAutoSave();
    });

    // 未保存の変更を抱えたままタブを閉じようとしたら確認ダイアログを出す。
    // visibilitychange のフラッシュを取りこぼした場合（クラッシュ・強制終了）の最後の砦
    function hasUnsavedChanges() { return autoSaveTimer !== null; }
    window.addEventListener('beforeunload', (e) => {
        if (typeof isTesting !== 'undefined' && isTesting) return;
        if (!hasUnsavedChanges()) return;
        flushAutoSave();       // まず保存を試みる（同期的には完了しない）
        e.preventDefault();
        e.returnValue = '';    // 仕様上、離脱確認を出すには returnValue の設定が要る
    });

    // 他タブの保存に追従して自動で読み直すモード（既定は警告のみ）。
    // 「編集は 1 タブ・閲覧は複数タブ」という使い方で効く
    let autoReloadOnRemoteSave = false;
    function setAutoReload(flag) {
        if (flag === undefined) return autoReloadOnRemoteSave;
        autoReloadOnRemoteSave = !!flag;
        return autoReloadOnRemoteSave;
    }
    // 名前が使えない表を飛ばしたときは黙らない。
    //
    // 飛ばした表は SQL から名指しできないので使える形では何も無いが、
    // **次の自動保存で保存領域からも消える**。消える前に何が起きたかを言う
    function noteSkippedTables() {
        const skipped = (db && db.importSkippedNames) || [];
        if (!skipped.length) return;
        const shown = skipped.slice(0, 3).join(', ');
        const msg = i18nT('名前に使えない文字が入っている表を {0} 個読み飛ばしました（{1}{2}）。SQL から名指しできない表なので、そのまま消えます。',
            skipped.length, shown, skipped.length > 3 ? ', …' : '');
        if (typeof showToast === 'function') showToast(msg, true);
        if (typeof logConsole === 'function') logConsole('warn', msg);
    }

    async function reloadFromStorage() {
        const dump = await loadDB();
        if (dump === undefined) return false;
        db.importFromIDB(dump);
        noteSkippedTables();
        if (typeof renderTree === 'function') renderTree();
        if (typeof LuminaDB !== 'undefined' && LuminaDB._notifySubscribers) LuminaDB._notifySubscribers();
        return true;
    }

    // ========================================================================
    // [Backup] - スナップショットのファイル入出力
    //
    // IndexedDB は「ブラウザを消したら消える」保存先なので、ユーザーの手元へ
    // 取り出せる経路が要る。TypedArray を base64 化した JSON 1 ファイルで
    // 完全な状態（スキーマ・データ・ビュー・関数・シーケンス）を往復できる。
    // ========================================================================
    const BACKUP_FORMAT = 'luminadb-backup';

    // 現在のDBをバックアップ用の JSON 文字列にする。
    //
    // 保存済みクエリ（画面側の資産）も一緒に入れる。ファイルは「別の端末で
    // 開き直す」ための持ち運び手段なので、データだけ運べてクエリが置き去りに
    // なると、移った先で作り直す羽目になる。エンジンのダンプ（payload）とは
    // 別の階層に置くので、古いファイルを読んでも新しいファイルを古い版で読んでも壊れない
    function serializeBackup(dump) {
        const meta = {
            __format__: BACKUP_FORMAT,
            __app_version__: (typeof LUMINA_VERSION !== 'undefined') ? LUMINA_VERSION : null,
            __created_at__: new Date().toISOString(),
            payload: dump
        };
        try {
            const saved = (typeof window !== 'undefined' && typeof window.luminaExportSavedQueries === 'function')
                ? window.luminaExportSavedQueries() : null;
            if (saved) meta.__saved_queries__ = saved;
        } catch (e) { /* 画面側が無い（ライブラリ利用・テスト）ならデータだけ書く */ }
        return serializeDump(meta);
    }

    // バックアップ JSON をダンプへ戻す（形式チェック付き）
    function parseBackup(text) {
        let obj;
        try { obj = deserializeDump(String(text)); }
        catch (e) { throw new Error(idbT('バックアップの解析に失敗しました（JSON として読めません）。')); }
        if (!obj || obj.__format__ !== BACKUP_FORMAT || !obj.payload) {
            throw new Error(idbT('LuminaDB のバックアップファイルではありません。'));
        }
        // 同梱された保存済みクエリは**足す**（手元のものを消さない）。
        // ここで失敗しても表の復元は続ける — データの復元がクエリの都合で
        // 止まるのは本末転倒なので、握り潰してよい唯一の場所
        try {
            if (obj.__saved_queries__ && typeof window !== 'undefined'
                && typeof window.luminaImportSavedQueries === 'function') {
                window.luminaImportSavedQueries(obj.__saved_queries__);
            }
        } catch (e) { /* 画面側が無い環境では何もしない */ }
        return obj.payload;
    }

    // バックアップをファイルとしてダウンロードさせる（ブラウザ環境のみ）
    function downloadBackup(filename) {
        const text = serializeBackup(db.exportForIDB());
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || `luminadb-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { bytes: text.length, filename: a.download };
    }

    // ========================================================================
    // [Storage Quota] - ブラウザDB特有の運用情報
    //
    // ブラウザのストレージには origin 単位のクォータがあり、超過すると保存が
    // QuotaExceededError で失敗する。またベストエフォート保存の場合、ディスク
    // 逼迫時にブラウザがデータを退避（eviction）することがある。両者はサーバDBに
    // 存在しない失敗モードなので、利用状況の可視化と永続化要求の手段を提供する。
    // ========================================================================

    // 現在の使用量・クォータ・永続化状態を返す（未対応ブラウザでは supported:false）
    async function getStorageInfo() {
        const info = {
            supported: !!(navigator.storage && navigator.storage.estimate),
            usage: null, quota: null, usagePercent: null, persisted: null
        };
        if (info.supported) {
            try {
                const est = await navigator.storage.estimate();
                info.usage = est.usage != null ? est.usage : null;
                info.quota = est.quota != null ? est.quota : null;
                if (info.usage != null && info.quota) {
                    info.usagePercent = Number(((info.usage / info.quota) * 100).toFixed(2));
                }
            } catch (e) { /* 権限や実装差で失敗しても情報なしとして扱う */ }
        }
        if (navigator.storage && navigator.storage.persisted) {
            try { info.persisted = await navigator.storage.persisted(); } catch (e) { /* 同上 */ }
        }
        return info;
    }

    // 永続化ストレージ（eviction されない保存）を要求する。付与されたかを返す
    async function requestPersistence() {
        if (!(navigator.storage && navigator.storage.persist)) return false;
        try { return await navigator.storage.persist(); } catch (e) { return false; }
    }

    // ========================================================================
    // [Multi-tab Sync] - 同一オリジンの他タブへ保存を通知する
    //
    // saveDB は楽観ロックで他タブの上書きを「拒否」するが、それだけでは利用者は
    // 保存に失敗するまで競合に気づけない。保存のたびに通知を送り、他タブ側で
    // 「別タブが更新した」ことを即座に知らせる。
    // ========================================================================
    let syncChannel = null;
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            syncChannel = new BroadcastChannel('luminadb-sync');
            syncChannel.onmessage = (ev) => {
                const msg = ev && ev.data;
                if (!msg || msg.type !== 'saved') return;
                if (typeof isTesting !== 'undefined' && isTesting) return;
                // 自分より新しいスナップショットが他タブで保存された
                if (typeof msg.version === 'number' && msg.version > dbSnapshotVersion) {
                    // 自動追従モード: 手元に未保存の変更が無ければ最新を読み直す
                    if (autoReloadOnRemoteSave && !hasUnsavedChanges() && !db.inTransaction) {
                        reloadFromStorage()
                            .then(ok => { if (ok && typeof showToast === 'function') showToast(`別のタブの更新を反映しました (v${msg.version})`); })
                            .catch(e => console.error('Auto-reload failed:', e));
                        return;
                    }
                    // 直し方は「データ ▸ このブラウザ ▸ 読み込む」。
                    // 以前は 'Load DB' と案内していたが、その名前のボタンは
                    // v1.34 で無くなっており、画面のどこを探しても見つからなかった。
                    //
                    // それに、消えるトーストで消えない状態を伝えていたのも誤りだった。
                    // 3 秒後には「自分が古い写しを見ている」ことを示すものが
                    // 画面から消え、そのまま書き込むと 2 つのタブが黙って分かれる。
                    // 状態は帯として出しっぱなしにし、書き込みの前に一度止める
                    if (typeof logConsole === 'function') {
                        logConsole('warn', `別のタブがデータベースを更新しました (v${msg.version})`,
                            'データ画面の「読み込む」で最新を取り込めます');
                    }
                    if (typeof luminaSetStaleState === 'function') luminaSetStaleState(msg.version);
                }
            };
        } catch (e) { syncChannel = null; }
    }
    function broadcastSaved(version) {
        if (!syncChannel) return;
        try { syncChannel.postMessage({ type: 'saved', version }); } catch (e) { /* 送信失敗は無視 */ }
    }
