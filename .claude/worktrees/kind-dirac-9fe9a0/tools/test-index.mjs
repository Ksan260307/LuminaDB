// テストの索引（test/INDEX.md）を作る。
//
//   bun tools/test-index.mjs            作り直す
//   bun tools/test-index.mjs --check    ソースとずれていないかだけ見る
//
// なぜ要るか
// ----------
// スイートは `test-suite-v2.js` から**入った順**に並んでいる（範囲は下で数えて出す）。
// 「いつ入ったか」は判るが、「ウィンドウ関数の挙動はどこで守られているか」は引けない。
// 74 本 3.1MB あるので、直す前にどこを見ればよいか判らないと、
// 結局どこも見ずに直すことになる。
//
// ファイルを機能ごとに割り直すのが本筋だが、スイートは共有フィクスチャの上に
// 積んであるので、割ると土台を複製することになる。ここでは並びを変えずに、
// 各ファイルが自分で書いている見出し（`[Test Suite vNN] - …` と
// `---- B3. 結合順序を…… ----` の類）を集めて索引にする。
// 見出しはテストの隣にあるので、索引だけが古くなることは起きない。
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'js/tests');
const OUT = join(ROOT, 'test/INDEX.md');
const CHECK = process.argv.includes('--check');

// 並び順は manifest.js が持っている依存順そのもの。そこから読む
function suiteOrder() {
    const src = readFileSync(join(DIR, 'manifest.js'), 'utf8');
    const open = src.indexOf('[', src.indexOf('LUMINA_TEST_FILES'));
    const close = src.indexOf('];', open);
    return (src.slice(open, close).match(/js\/tests\/([A-Za-z0-9_.-]+\.js)/g) || [])
        .map(p => p.replace('js/tests/', ''));
}

// ファイル冒頭の `[Test Suite v34] - 大型クエリの網羅検証` の右側
const titleOf = (src) => (src.match(/\[[^\]\n]*\]\s*-\s*(.+)/) || [, ''])[1].trim();

// 節の見出し。2 つの書き方を拾う:
//   // ---- B3. 結合順序を入れ替えても答えは変わらない ----
//   // C. 大規模な集計
function sectionsOf(src) {
    const out = [];
    for (const line of src.split('\n')) {
        let m = line.match(/^\s*\/\/\s*-{2,}\s*(.+?)\s*-{2,}\s*$/);
        if (!m) m = line.match(/^\s*\/\/\s*([A-Z]\d?\.\s+\S.*?)\s*$/);
        if (!m) continue;
        const text = m[1].trim();
        if (!text || text.length > 90) continue;
        if (/^-+$/.test(text)) continue;
        if (!out.includes(text)) out.push(text);
    }
    return out;
}

const files = suiteOrder().filter(f => f !== 'test-helpers.js');
const rows = [];
for (const f of files) {
    const p = join(DIR, f);
    if (!existsSync(p)) { rows.push({ file: f, title: '(ファイルがありません)', count: 0, sections: [] }); continue; }
    const src = readFileSync(p, 'utf8');
    rows.push({
        file: f,
        title: titleOf(src),
        // 件数の目安。新しいスイートは t('...') / fn('...') で登録し、
        // 古いスイートは { name: '...', sql, check } を配列へ push する。両方数える
        count: (src.match(/\b(?:t|fn)\s*\(\s*['"`]/g) || []).length
             + (src.match(/\bname\s*:\s*['"`]/g) || []).length,
        sections: sectionsOf(src)
    });
}
// 並びだけからは漏れるファイルがあれば拾う（manifest への入れ忘れの手掛かりになる）
const known = new Set(files);
const orphans = readdirSync(DIR).filter(f => /^test-suite.*\.js$/.test(f) && !known.has(f));

// 前書きの「v2 … v73」と件数は、以前ここに手で書いてあった。
// 表は生成されるので動くのに、**そのすぐ上の 1 行だけが止まったまま**古くなり、
// v75 まであるのに v73 と書いてある状態になっていた。ここも数えて埋める
const vNums = rows.map(r => /^test-suite-v(\d+)\.js$/.exec(r.file)).filter(Boolean).map(m => Number(m[1]));
const vRange = vNums.length ? `\`v${Math.min(...vNums)}\` … \`v${Math.max(...vNums)}\`` : '（版番号のスイートなし）';
const totalCount = rows.reduce((s, r) => s + (Number(r.count) || 0), 0);

let md = `# テストの索引

<!-- 生成物です。直接編集しないこと。作り直しは bun tools/test-index.mjs -->

スイートは入った順（${vRange}）に並んでいます。全 ${rows.length} 本・${totalCount.toLocaleString('en-US')} 件。
「いつ入ったか」ではなく **「どこで何を守っているか」**から引くための索引です。
見出しは各ファイルが自分で書いているものをそのまま集めているので、
テストを動かせば索引も動きます。

実行方法は [README.md](README.md) にあります。

| スイート | 見るもの | 件数 |
|---|---|---|
`;
for (const r of rows) md += `| [\`${r.file}\`](../js/tests/${r.file}) | ${r.title || '—'} | ${r.count || '—'} |\n`;

md += `\n---\n\n## 節の一覧\n\n`;
for (const r of rows) {
    if (r.sections.length === 0) continue;
    md += `### \`${r.file}\` — ${r.title}\n\n`;
    for (const s of r.sections) md += `- ${s}\n`;
    md += '\n';
}
if (orphans.length) {
    md += `---\n\n## manifest.js に載っていないファイル\n\n`;
    md += `読み込まれないので、書いても走りません。\n\n`;
    for (const o of orphans) md += `- \`${o}\`\n`;
}

if (CHECK) {
    const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8') : null;
    if (cur === md) { console.log(`test/INDEX.md は最新です（${rows.length} スイート）。`); }
    else {
        console.error('ERROR: test/INDEX.md がスイートの見出しとずれています。');
        console.error('       bun tools/test-index.mjs を回してください。');
        process.exit(1);
    }
} else {
    writeFileSync(OUT, md, 'utf8');
    console.log(`test/INDEX.md を書きました（${rows.length} スイート / 節 ${rows.reduce((n, r) => n + r.sections.length, 0)} 個）。`);
    if (orphans.length) console.log(`（manifest.js に載っていないファイル: ${orphans.join(' ')}）`);
}
