// dist/luminadb.min.mjs を作る。`bun tools/build-min.mjs`
//
// dist/luminadb.mjs は 1.3MB（無圧縮・未圧縮化）で、注釈をすべて残している。
// 読める形の生成物はそのまま置いておきたいので、配る用は別に出す。
//
// 最小化には bun 内蔵のものだけを使う（依存ゼロを崩さない）。
// --check を付けると、作り直しが要るかどうかだけを見る（CI 用）。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'dist', 'luminadb.mjs');
const OUT = join(ROOT, 'dist', 'luminadb.min.mjs');
const CHECK = process.argv.includes('--check');

if (!existsSync(SRC)) {
    console.error('ERROR: dist/luminadb.mjs がありません。先に bun tools/build-esm.mjs を回してください。');
    process.exit(2);
}

const built = await Bun.build({
    entrypoints: [SRC],
    target: 'browser',
    format: 'esm',
    minify: { whitespace: true, identifiers: true, syntax: true },
});

if (!built.success) {
    console.error('ERROR: 最小化に失敗しました。');
    for (const log of built.logs) console.error('  ' + log.message);
    process.exit(2);
}

const code = await built.outputs[0].text();
const banner = `// LuminaDB ${(readFileSync(SRC, 'utf8').match(/LUMINA_VERSION\s*=\s*'([^']+)'/) || [, '0.0.0'])[1]}`
    + ` — minified. Source: dist/luminadb.mjs (MIT)\n`;
const next = banner + code;

const prev = existsSync(OUT) ? readFileSync(OUT, 'utf8') : null;
const kb = (s2) => (Buffer.byteLength(s2, 'utf8') / 1024).toFixed(0) + ' KB';

if (CHECK) {
    if (prev === next) {
        console.log(`dist/luminadb.min.mjs は最新です（${kb(next)}）。`);
    } else {
        console.error('ERROR: dist/luminadb.min.mjs が dist/luminadb.mjs から作り直されていません。');
        console.error('       bun tools/build-min.mjs を回してください。');
        process.exit(1);
    }
} else {
    writeFileSync(OUT, next);
    const from = readFileSync(SRC, 'utf8');
    const ratio = 100 - Buffer.byteLength(next, 'utf8') / Buffer.byteLength(from, 'utf8') * 100;
    console.log(`dist/luminadb.min.mjs written (${kb(next)}, ${kb(from)} から ${ratio.toFixed(0)}% 減)`);
}
