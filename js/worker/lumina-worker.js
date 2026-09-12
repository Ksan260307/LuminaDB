// ============================================================================
// [Worker] - SQL エンジンをワーカースレッドで動かす
//
// ブラウザDB最大の弱点は「クエリが UI スレッドを止める」こと。statement_timeout は
// 暴走を切れるが、正当な重いクエリ（数十万行の集計・結合）の間は画面が固まったままになる。
// このワーカーはエンジン一式（DOM 非依存）を importScripts で読み込み、
// メインスレッドとは独立した DatabaseEngine インスタンスを持つ。
//
// メインスレッド側の窓口は js/api/api.js の LuminaDB.worker.*:
//   start() でこのファイルを起動 → sync() で現在のDBを転送 → query()/exec() を await
//   → 書き込んだ場合は pull() でメインスレッドへ書き戻す
//
// プロトコル: { id, op, ... } を受け、{ id, ok, result } / { id, ok:false, error } を返す
// ============================================================================
importScripts(
    '../engine/table.js?v=71cd72',
    '../engine/engine-params.js?v=a0fb02',
    '../engine/engine-core.js?v=0bbffa',
    '../engine/engine-expr-lib.js?v=5862b8',
    '../engine/engine-expression.js?v=b35b25',
    '../engine/engine-subquery.js?v=d74f00',
    '../engine/engine-select.js?v=4117f8',
    '../engine/engine-dml.js?v=92f279',
    '../engine/engine-ddl.js?v=2f1a85',
    '../engine/engine-transaction.js?v=6a3436',
    '../engine/engine-io.js?v=116889'
);

// eslint-disable-next-line no-undef
let wdb = new DatabaseEngine();

const OPS = {
    // 単文クエリ。メインスレッドと同じ { data, executionTime, scannedRows } を返す
    query: (m) => wdb.executeQuery(String(m.sql)),
    // 複数文スクリプト。
    // 1 文終えるごとに進み具合を送る（id を添えて、答えとは別の便りとして送る）。
    // メインスレッドは同期で走るので途中の描き直しができない——
    // 長い実行のために用意した道がこちらなので、進み具合もこちらから出す
    exec: (m) => wdb.executeScript(String(m.sql), (done, total) => {
        self.postMessage({ id: m.id, progress: { done, total } });
    }),
    // メインスレッドの状態を丸ごと受け取る（構造化複製で TypedArray もそのまま渡る）
    sync: (m) => { wdb.importFromIDB(m.dump); return { tables: Object.keys(wdb.tables).length }; },
    // ワーカー側の状態をメインスレッドへ返す
    dump: () => wdb.exportForIDB(),
    // 破棄して作り直す
    reset: () => { wdb = new DatabaseEngine(); return { ok: true }; },
    tables: () => wdb.executeQuery('SHOW TABLES'),
    // 文単位タイムアウト（ワーカー側にも独立して設定できる）
    timeout: (m) => { wdb.statementTimeoutMs = Math.max(0, Math.trunc(Number(m.ms) || 0)); return { timeout: wdb.statementTimeoutMs }; },
    // 読み取り専用は、錠（SQL からは解除できない）も一緒に受け取る。
    // メイン側が LuminaDB.readOnly(true, { lock: true }) を掛けているのに
    // ワーカーの写しだけ書き込み可能、という抜けを塞ぐ
    readOnly: (m) => {
        wdb.readOnly = !!m.value;
        wdb.readOnlyLocked = !!m.locked;
        return { readOnly: wdb.readOnly, locked: wdb.readOnlyLocked };
    },
    // セッションを受け取る。
    //
    // これが無かったあいだ、sync() は**表だけ**を送っていた。ワーカーは
    // 新しい DatabaseEngine なので設定は既定のまま——つまり
    //
    //   SET division_by_zero = error して SELECT 7/0
    //     本体   … エラー（DIVISION_BY_ZERO）
    //     ワーカー … NULL          ← 同じ問い合わせ・違う答え
    //   SET @greeting = 'hi' して SELECT @greeting
    //     本体   … 'hi'
    //     ワーカー … NULL
    //
    // 画面には「ワーカーで実行」のボタンがある。押すと答えが変わる、という状態だった
    session: (m) => {
        const s = m.session || {};
        if (typeof s.divisionByZero === 'string') wdb.divisionByZero = s.divisionByZero;
        if (typeof s.fkChecksEnabled === 'boolean') wdb.fkChecksEnabled = s.fkChecksEnabled;
        wdb.userVars = Object.assign(Object.create(null), s.userVars || {});
        wdb.sessionSettings = Object.assign(Object.create(null), s.sessionSettings || {});
        return {
            divisionByZero: wdb.divisionByZero,
            fkChecksEnabled: wdb.fkChecksEnabled,
            userVars: Object.keys(wdb.userVars).length
        };
    },
    ping: () => ({ pong: true, version: (typeof LUMINA_VERSION !== 'undefined' ? LUMINA_VERSION : '?') })
};

self.onmessage = (e) => {
    const m = e.data || {};
    const id = m.id;
    if (!m.op || !OPS[m.op]) {
        self.postMessage({ id, ok: false, error: `Unknown worker op '${m.op}'.` });
        return;
    }
    try {
        const result = OPS[m.op](m);
        self.postMessage({ id, ok: true, result });
    } catch (err) {
        // errorCode も一緒に返す。ここで落とすと、同じ失敗でも
        // **本体で実行したときだけ機械が読める印が付く**という差になる
        self.postMessage({
            id, ok: false,
            error: err && err.message ? err.message : String(err),
            errorCode: (err && err.errorCode) || undefined
        });
    }
};
