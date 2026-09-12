// dist/luminadb.mjs を組み立てる。
//
// エンジンは素のスクリプト（トップレベルの class 宣言）で、ブラウザからは
// <script> で読み込む。この形は「ビルド不要」というこのプロジェクトの前提そのもの
// なので変えていない。一方バンドラ（Vite / webpack / esbuild）は `import` できる
// 1 本のモジュールを欲しがるので、ここで生成して置いておく。
//
// 生成物はリポジトリへコミットする。利用する側にビルド手順は要らない
// （このスクリプトは、エンジンを直したときに作り直すためのもの）。
//
//   bun tools/build-esm.mjs            生成し直す
//   bun tools/build-esm.mjs --check    回し忘れていないかだけ見る（書き込まない）
//
// --check は「いまのソースから組み立てた中身」と「コミットされている生成物」を
// 1 バイトずつ比べ、違えば exit 1 で落ちる。ここが無かったあいだ、dist は
// エンジンの修正から 3 日ぶん取り残されていた（多行 INSERT の二乗解消が入らず、
// `import 'luminadb'` した人だけ 4,000 行の INSERT に 18 秒かかっていた）。
//
// 中身は関数スコープで包むだけで、エンジンのコードには一切手を入れない。
// window / document / self はスコープ内の const として与えるので、
// 実行環境のグローバルを書き換えない（ライブラリが勝手に汚さないため）。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE = [
    'table.js', 'engine-params.js', 'engine-core.js', 'engine-expr-lib.js', 'engine-expression.js', 'engine-subquery.js',
    'engine-select.js', 'engine-dml.js', 'engine-ddl.js', 'engine-transaction.js',
    'engine-io.js'
];

let body = '';
for (const f of ENGINE) {
    body += `\n// ---- js/engine/${f} ----\n` + readFileSync(join(ROOT, 'js/engine', f), 'utf8') + '\n';
}

const version = (readFileSync(join(ROOT, 'js/engine/engine-core.js'), 'utf8')
    .match(/LUMINA_VERSION\s*=\s*'([^']+)'/) || [, '0.0.0'])[1];

const out = `// ============================================================================
// LuminaDB ${version} — generated bundle. DO NOT EDIT.
//
// Rebuild with:  bun tools/build-esm.mjs
// Source of truth: js/engine/*.js
//
// Bundler- and browser-friendly ES module:
//     import { createDatabase } from 'luminadb';
//     const db = createDatabase();
//     db.executeQuery("CREATE TABLE t (id INT)");
// ============================================================================
const __lumina = (() => {
    // エンジンは DOM のある環境を前提に書かれている箇所がある。
    // グローバルを書き換えず、このスコープの中だけで名前を与える
    const __g = typeof globalThis !== 'undefined' ? globalThis : {};
    const window = __g;
    const self = __g;
    const document = __g.document || {
        createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }),
        getElementById: () => null,
        addEventListener() {},
        head: { appendChild() {} },
        body: { appendChild() {} }
    };
${body}
    return { DatabaseEngine, Table, LUMINA_VERSION };
})();

export const DatabaseEngine = __lumina.DatabaseEngine;
export const Table = __lumina.Table;
export const LUMINA_VERSION = __lumina.LUMINA_VERSION;

/**
 * 新しいインメモリのデータベースを作る。
 *
 * DatabaseEngine のコンストラクタは、画面で最初の 1 分を成立させるために
 * users / products / orders の見本を入れる。部品として使う側にとっては
 * 「作った覚えのない表が 3 つある」「CREATE TABLE users が既存として弾かれる」
 * という驚きにしかならないので、ここでは**空で返す**。
 * 見本が要るときだけ sampleData: true を渡す。
 *
 * @param {{ statementTimeoutMs?: number, readOnly?: boolean, sampleData?: boolean }} [options]
 */
export function createDatabase(options = {}) {
    const db = new __lumina.DatabaseEngine();
    // 辞書ごと差し替えず、中身だけ消す。tables には相関サブクエリ用の
    // 非列挙の後方参照が張ってある（差し替えると EXISTS が黙って 0 行になる）
    if (!options.sampleData) {
        for (const name of Object.keys(db.tables)) delete db.tables[name];
    }
    if (options.statementTimeoutMs !== undefined) {
        db.statementTimeoutMs = Math.max(0, Math.trunc(Number(options.statementTimeoutMs) || 0));
    }
    if (options.readOnly !== undefined) db.readOnly = !!options.readOnly;
    return db;
}

export default { createDatabase, DatabaseEngine, Table, LUMINA_VERSION };
`;

const DIST = join(ROOT, 'dist/luminadb.mjs');

if (process.argv.includes('--check')) {
    // 生成物が無い / 中身が違う、どちらも「回し忘れ」なので同じように落とす
    const current = existsSync(DIST) ? readFileSync(DIST, 'utf8') : null;
    if (current === out) {
        console.log(`dist/luminadb.mjs は最新です（LuminaDB ${version}）。`);
    } else {
        console.error('ERROR: dist/luminadb.mjs が js/engine/*.js から作り直されていません。');
        console.error('       bun tools/build-esm.mjs を回してからコミットしてください。');
        if (current !== null) {
            console.error(`       生成物 ${current.length.toLocaleString()} 文字 / いまのソースから ${out.length.toLocaleString()} 文字`);
        } else {
            console.error('       （dist/luminadb.mjs がありません）');
        }
        process.exit(1);
    }
} else {
    mkdirSync(join(ROOT, 'dist'), { recursive: true });
    writeFileSync(DIST, out, 'utf8');
    console.log(`dist/luminadb.mjs written (${(Buffer.byteLength(out, 'utf8') / 1024).toFixed(0)} KB, LuminaDB ${version})`);
}
