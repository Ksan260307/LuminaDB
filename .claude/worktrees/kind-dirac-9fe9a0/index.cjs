// ============================================================================
// [Package entry / CommonJS] - `require` でエンジンを使う
//
// 本体は ESM（dist/luminadb.mjs）。CJS からは同期 require できないので、
// ここでは **生成物を読んで、その場で評価する** 形にしている。
// バンドラも Node もこの 1 ファイルだけを見ればよい。
//
//     const { createDatabase } = require('luminadb');
//     const db = createDatabase();
//     db.query('SELECT * FROM t WHERE id = ?', [1]);
//
// ESM が使えるなら `import` のほうが速い（この評価を通さない）。
// package.json の exports は import に .mjs を、require にこれを割り当てている。
// ============================================================================
'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// 生成物は「末尾に export を並べた 1 本のモジュール」なので、
// export 行だけ落として関数の本体として評価する。
// 中身は js/engine/*.js の連結で、外の環境には触らない（window / document /
// self はスコープ内の const として与えられている）
const src = readFileSync(join(__dirname, 'dist', 'luminadb.mjs'), 'utf8');
const body = src
    .replace(/^export\s+const\s+([A-Za-z_$][\w$]*)\s*=/gm, 'const $1 =')
    .replace(/^export\s+function\s+/gm, 'function ')
    .replace(/^export\s+default\s+[\s\S]*?;\s*$/gm, '');

const exportsOut = {};
const fn = vm.runInThisContext(
    '(function (__out) {\n' + body
    + '\n__out.DatabaseEngine = DatabaseEngine;'
    + '\n__out.Table = Table;'
    + '\n__out.LUMINA_VERSION = LUMINA_VERSION;'
    + '\n__out.createDatabase = createDatabase;'
    + '\n})',
    { filename: 'luminadb.cjs' }
);
fn(exportsOut);

module.exports = exportsOut;
module.exports.default = exportsOut;
