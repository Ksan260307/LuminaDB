// エンジンのどこがテストで一度も通っていないかを数える。
//
//   bun tools/coverage.mjs            まとめだけ
//   bun tools/coverage.mjs --detail   通っていない関数を並べる
//   bun tools/coverage.mjs --file engine-select.js   1 ファイルだけ
//
// なぜ要るか
// ----------
// 53,400 件のテストが緑でも、それは「書いた形」を守っているだけで、
// **どこを一度も通っていないか**は判らない。実際、3 巡目に見つけた
// 「ビュー名で列を修飾できない」「USING が結合列を 2 本返す」
// 「INSERT VALUES の中の関数エラーが型エラーに化ける」は、どれも
// 47,449 件が一度も踏んでいない経路だった。
//
// 計測のしかた
// ------------
// V8 のカバレッジ API は使わない（ビルド不要を崩さないため）。
// 代わりに、エンジンのソースからメソッド定義を拾い、
// **実行中に呼ばれたメソッド名**を Proxy で数える。
// 行単位ではなく「関数を 1 度でも通ったか」の粒度。粗いが、
// 「まるごと踏まれていない機能」を見つけるにはこれで足りる。
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE = ['table.js', 'engine-core.js', 'engine-expr-lib.js', 'engine-expression.js', 'engine-subquery.js',
                'engine-select.js', 'engine-dml.js', 'engine-ddl.js', 'engine-transaction.js',
                'engine-io.js'];
const DETAIL = process.argv.includes('--detail');

// 抽出器が関数名として拾ってしまう予約語。`if (` `for (` `while (` は
// メソッド定義ではない。数に入れると分母が水増しされ、割合が実際より低く見える
const NOT_A_METHOD = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'constructor', 'function']);

// このランナーでは踏めないが、別の検査が踏んでいる関数。
// 「未通過」に並べたままだと、本当に踏まれていないものが埋もれる。
// 名前 -> どこが踏んでいるか。**実際に踏まれたら下の検査が落とす**ので、
// 直したあとに消し忘れることはない
const COVERED_ELSEWHERE = {
    // DOM / IndexedDB が要るので SQL だけのランナーには載らない
    exportForIDB: 'test/browser-test.mjs（V17Api / V21Pf）',
    importFromIDB: 'test/browser-test.mjs（V17Api / V21Pf）',
    executeScript: 'test/browser-test.mjs（V17Api exec）',
    splitStatements: 'test/browser-test.mjs（V17Api exec）',
    generateDummyData: 'test/browser-test.mjs（V30Gen）',
    exportSQLParts: 'test/browser-test.mjs（V22Io）',
    _isRoutineDef: 'test/browser-test.mjs（V22Io）',
    cloneData: 'test/browser-test.mjs（V24Snap スナップショット）',
    restoreData: 'test/browser-test.mjs（V24Snap スナップショット）',
    analyzeEditableSelect: 'test/browser-test.mjs（V28Edit 結果セルの直接編集）',
    // 配る形の入口。ここは esm-smoke が通す
    query: 'test/esm-smoke.mjs',
    queryOrThrow: 'test/esm-smoke.mjs',
    executeQueryOrThrow: 'test/esm-smoke.mjs',
    quoteIdent: 'test/esm-smoke.mjs',
    getColumnLabels: 'test/esm-smoke.mjs / V74 G（書かれた綴り）',
    // コンストラクタの中だけで使う内部関数（メソッドではない）
    createTableFromData: 'DatabaseEngine のコンストラクタ（見本の 3 表）',
};
const onlyFile = (() => {
    const i = process.argv.indexOf('--file');
    return i === -1 ? null : process.argv[i + 1];
})();

globalThis.window = globalThis;
globalThis.self = globalThis;
if (!globalThis.document) {
    globalThis.document = {
        createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }),
        getElementById: () => null, addEventListener() {}, body: { appendChild() {} }
    };
}

// --- 1. エンジンを読む -------------------------------------------------------
let src = '';
const ownerOf = Object.create(null);          // メソッド名 -> 定義ファイル
for (const f of ENGINE) {
    const text = readFileSync(join(ROOT, 'js/engine', f), 'utf8');
    // `      name(args) {` の形（プロトタイプへ載せるメソッド定義）
    for (const m of text.matchAll(/^ {4,8}([_a-zA-Z][\w$]*)\s*\(/gm)) {
        if (NOT_A_METHOD.has(m[1])) continue;
        if (!ownerOf[m[1]]) ownerOf[m[1]] = f;
    }
    src += text + '\n;\n';
}
src += readFileSync(join(ROOT, 'js/tests/test-helpers.js'), 'utf8') + '\n;\n';
src += 'globalThis.DatabaseEngine = DatabaseEngine; globalThis.Table = Table;\n';
(0, eval)(src);

// --- 2. 呼ばれたメソッドを数える ---------------------------------------------
const called = new Set();
for (const proto of [globalThis.DatabaseEngine.prototype, globalThis.Table.prototype]) {
    for (const name of Object.getOwnPropertyNames(proto)) {
        if (name === 'constructor') continue;
        const d = Object.getOwnPropertyDescriptor(proto, name);
        if (!d || typeof d.value !== 'function') continue;
        const orig = d.value;
        Object.defineProperty(proto, name, {
            configurable: true, writable: true, enumerable: d.enumerable,
            value: function (...args) { called.add(name); return orig.apply(this, args); }
        });
    }
}

// --- 3. SQL だけで完結するスイートを全部流す ---------------------------------
const SQL_ONLY = readFileSync(join(ROOT, 'test/run-suite.mjs'), 'utf8')
    .match(/const SQL_ONLY = \[([\s\S]*?)\];/)[1]
    .match(/'v\d+'/g).map(s => s.slice(1, -1));

let ran = 0;
for (const name of SQL_ONLY) {
    const ver = name.replace(/^v/, '');
    let suiteSrc;
    try { suiteSrc = readFileSync(join(ROOT, 'js/tests', `test-suite-v${ver}.js`), 'utf8'); }
    catch (e) { continue; }
    (0, eval)(suiteSrc + `\nglobalThis.__mk = () => { globalThis.db = new DatabaseEngine(); return getV${ver}Tests; };\n`);
    let tests;
    try { tests = globalThis.__mk()(); } catch (e) { continue; }
    for (const t of tests) {
        try {
            if (t.sql !== undefined && t.sql !== null) { const r = globalThis.db.executeQuery(t.sql); t.check(r); }
            else if (t.fn) await t.fn();
        } catch (e) { /* 落ちても「通った」ことに変わりはない */ }
        ran++;
    }
}

// --- 4. まとめ ---------------------------------------------------------------
const all = Object.keys(ownerOf).filter(n => !onlyFile || ownerOf[n] === onlyFile);
// 別の検査が踏んでいるものは「通った」に数える（どこが踏むかは上の表に書く）
const covered = (n) => called.has(n) || (n in COVERED_ELSEWHERE);
const missed = all.filter(n => !covered(n));
// 表が腐らないようにする。ここで踏まれたのに表へ残っている名前があれば言う
const staleElsewhere = Object.keys(COVERED_ELSEWHERE).filter(n => called.has(n));
const byFile = Object.create(null);
for (const n of all) {
    const f = ownerOf[n];
    byFile[f] = byFile[f] || { total: 0, hit: 0, missed: [] };
    byFile[f].total++;
    if (covered(n)) byFile[f].hit++; else byFile[f].missed.push(n);
}

console.log(`テスト ${ran.toLocaleString()} 件を流しました（SQL だけで完結するスイート ${SQL_ONLY.length} 本）\n`);
console.log('ファイル                       関数   通った   未通過   割合');
for (const f of Object.keys(byFile).sort()) {
    const b = byFile[f];
    const pct = b.total === 0 ? 100 : Math.round(b.hit / b.total * 100);
    console.log(`  ${f.padEnd(26)} ${String(b.total).padStart(5)} ${String(b.hit).padStart(8)} ${String(b.total - b.hit).padStart(8)} ${String(pct).padStart(5)}%`);
}
const pctAll = Math.round((all.length - missed.length) / all.length * 100);
console.log(`  ${'合計'.padEnd(25)} ${String(all.length).padStart(5)} ${String(all.length - missed.length).padStart(8)} ${String(missed.length).padStart(8)} ${String(pctAll).padStart(5)}%`);

if (DETAIL) {
    console.log('\n--- 一度も通っていない関数 ---');
    for (const f of Object.keys(byFile).sort()) {
        if (byFile[f].missed.length === 0) continue;
        console.log(`\n[${f}]`);
        console.log('  ' + byFile[f].missed.sort().join(' '));
    }
} else if (missed.length > 0) {
    console.log('\n--detail を付けると、通っていない関数の名前が出ます。');
}

const elsewhereCount = Object.keys(COVERED_ELSEWHERE).filter(n => n in ownerOf && !called.has(n)).length;
if (elsewhereCount > 0) {
    console.log(`\nうち ${elsewhereCount} 個は、このランナーでは踏めないが別の検査が踏んでいる`
        + `（tools/coverage.mjs の COVERED_ELSEWHERE に、どこが踏むかを書いてある）。`);
}
if (staleElsewhere.length > 0) {
    console.error(`\nERROR: COVERED_ELSEWHERE に載っているのに、このランナーでも踏まれている関数があります:`);
    console.error('  ' + staleElsewhere.sort().join(' '));
    console.error('  tools/coverage.mjs の表から消してください（表が実態とずれています）。');
    process.exit(1);
}
