// 生成物の大きさと SRI ハッシュを出す。`bun tools/sri.mjs`
//
// CDN 経由で <script src> から読む人向け。integrity= に貼る値は生成物が変われば
// 変わるので、リポジトリに書き込まず、リリースのたびにこれを回して出す。
//
//     bun tools/sri.mjs            人が読む形
//     bun tools/sri.mjs --json     機械が読む形
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JSON_OUT = process.argv.includes('--json');
const FILES = ['dist/luminadb.mjs', 'dist/luminadb.min.mjs'];

const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

const rows = [];
for (const rel of FILES) {
    const abs = join(ROOT, rel);
    if (!existsSync(abs)) {
        console.error(`ERROR: ${rel} がありません。先に bun run build を回してください。`);
        process.exit(2);
    }
    const buf = readFileSync(abs);
    rows.push({
        file: rel,
        bytes: buf.length,
        gzip: gzipSync(buf, { level: 9 }).length,
        brotli: brotliCompressSync(buf).length,
        integrity: 'sha384-' + createHash('sha384').update(buf).digest('base64'),
    });
}

if (JSON_OUT) {
    console.log(JSON.stringify({ version, files: rows }, null, 2));
} else {
    console.log(`LuminaDB ${version}\n`);
    for (const r of rows) {
        console.log(r.file);
        console.log(`  そのまま ${kb(r.bytes)} / gzip ${kb(r.gzip)} / brotli ${kb(r.brotli)}`);
        console.log(`  integrity="${r.integrity}"`);
        console.log('');
    }
    console.log('CDN から読む場合:');
    console.log(`  <script type="module" integrity="${rows[1].integrity}" crossorigin="anonymous"`);
    console.log(`          src="https://cdn.jsdelivr.net/npm/luminadb@${version}/dist/luminadb.min.mjs"></script>`);
}
