// docs/SQL.md を作る。`bun tools/sql-reference.mjs`（`--check` でずれを見る）
//
// なぜ要るか
// ----------
// 「どんな SQL が通るか」の全量は、画面のリファレンス（js/ui/help.js の helpData）
// にしかありませんでした。採用を検討する人はまずリポジトリを見るので、
// **開かないと判らない**のは順序が逆です。とはいえ 2 か所に書くと必ずずれるので、
// 画面の定義から機械的に写します。
//
// helpData は「分類 -> 例題（名前 + SQL）」の並びで、`{table}` は開いている表の名前
// に差し替わります。ここでは `sales` に固定して書き出します。
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const OUT = join(ROOT, 'docs/SQL.md');

// help.js は素のスクリプト（IIFE の中身）なので、helpData の宣言だけを取り出して評価する
const src = readFileSync(join(ROOT, 'js/ui/help.js'), 'utf8');
const m = src.match(/const helpData = (\[[\s\S]*?\n {4}\]);/);
if (!m) {
    console.error('ERROR: js/ui/help.js の helpData が見つかりません（形が変わりました）。');
    process.exit(2);
}
let helpData;
try {
    helpData = (new Function('return ' + m[1]))();
} catch (e) {
    console.error('ERROR: helpData を読めませんでした — ' + e.message);
    process.exit(2);
}

const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const catCount = helpData.length;
const cmdCount = helpData.reduce((n, c) => n + c.cmds.length, 0);

const lines = [];
lines.push('# 書ける SQL の一覧');
lines.push('');
lines.push('**この文書は自動生成です。** 直すのは `js/ui/help.js` の `helpData` で、');
lines.push('`bun tools/sql-reference.mjs` で作り直します（`bun run check` がずれを見ます）。');
lines.push('');
lines.push(`LuminaDB ${version} — ${catCount} 分類 / ${cmdCount} の例。`);
lines.push('画面の「リファレンス」に出るものと同じ中身です。');
lines.push('');
lines.push('例の中の表名は `sales` にしてあります（画面ではいま開いている表に変わります）。');
lines.push('');
lines.push('標準や他DBと違うところは [DIVERGENCES.md](DIVERGENCES.md)、');
lines.push('型と暗黙の変換は [TYPES.md](TYPES.md) にあります。');
lines.push('');
lines.push('## 分類');
lines.push('');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/\s+/g, '-');
for (const c of helpData) lines.push(`- [${c.cat}](#${slug(c.cat)})（${c.cmds.length}）`);
lines.push('');
for (const c of helpData) {
    lines.push('---');
    lines.push('');
    lines.push(`## ${c.cat}`);
    lines.push('');
    for (const cmd of c.cmds) {
        lines.push(`### ${cmd.name}`);
        lines.push('');
        lines.push('```sql');
        lines.push(String(cmd.sql).replace(/\{table\}/g, 'sales'));
        lines.push('```');
        lines.push('');
    }
}
const out = lines.join('\n');

if (CHECK) {
    let prev = '';
    try { prev = readFileSync(OUT, 'utf8'); } catch (e) { /* 無ければ作り直しが要る */ }
    if (prev.replace(/\r\n/g, '\n') === out) {
        console.log(`docs/SQL.md は最新です（${catCount} 分類 / ${cmdCount} 例）。`);
    } else {
        console.error('ERROR: docs/SQL.md が js/ui/help.js から作り直されていません。');
        console.error('       bun tools/sql-reference.mjs を回してからコミットしてください。');
        process.exit(1);
    }
} else {
    writeFileSync(OUT, out);
    console.log(`docs/SQL.md written（${catCount} 分類 / ${cmdCount} 例）`);
}
