// 使われなくなった訳語を js/ui/i18n-en.js から取り除く。
//
//   bun tools/i18n-prune.mjs           取り除く
//   bun tools/i18n-prune.mjs --list    取り除く候補を並べるだけ
//
// なぜ要るか
// ----------
// 辞書のキーは**ソースに書かれた日本語そのもの**。原文を 1 文字でも書き換えると、
// 対応するキーは誰からも引かれなくなり、その文言は二度と訳されない。
// 画面は日本語のまま出るので、英語で使っている人にしか症状が出ず、
// その人も「元々訳が無い」のか「取り残された」のかを区別できない。
//
// 実際に「エクスポート」→「書き出し」の言い換えで 1 件取り残されていた
// （コマンドリファレンスの例文が英語表示でも日本語のままだった）。
//
// tools/lint.mjs が件数を見張り、この道具が実際に片付ける。
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DICT = join(ROOT, 'js/ui/i18n-en.js');
const LIST_ONLY = process.argv.includes('--list');

const src = readFileSync(DICT, 'utf8');
const dict = Object.create(null);
new Function('LUMINA_I18N_EN', src)(dict);

// 辞書以外のソースを 1 本に繋いで、そこにキーが現れるかを見る
const files = [];
(function walk(d) {
    for (const n of readdirSync(d)) {
        if (['.git', 'node_modules', '.claude', 'dist'].includes(n)) continue;
        const p = join(d, n);
        statSync(p).isDirectory() ? walk(p) : files.push(p);
    }
})(ROOT);
const hay = files
    .filter(f => /\.(js|html)$/.test(f) && !/i18n-en\.js$/.test(f))
    .map(f => readFileSync(f, 'utf8'))
    .join('\n')
    .replace(/\s+/g, ' ');

// エスケープ（\n など）や引用符を含むキーは、ソース側では逃がして書かれていて
// 素朴な部分一致では当たらない。当たらないものを「死んでいる」と誤判定して
// 実際に 1 件消してしまったので、触らない。短すぎる語も誤検出しやすいので外す
const dead = Object.keys(dict).filter(k =>
    !/[\\\n'"`]/.test(k) && k.length >= 4 && !hay.includes(k.replace(/\s+/g, ' ')));

if (LIST_ONLY) {
    console.log(`取り除く候補 ${dead.length} 件 / 全 ${Object.keys(dict).length} 件`);
    dead.forEach(k => console.log('  ' + JSON.stringify(k)));
    process.exit(0);
}

const deadSet = new Set(dead);
const lines = src.split('\n');
const out = [];
let removed = 0;
for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    const m = L.match(/^\s*(['"])((?:(?!\1).)*)\1\s*:/);
    if (m && deadSet.has(m[2])) {
        removed++;
        // 値が次の行にある書き方（キー行が ':' で終わる）なら 2 行まとめて落とす
        if (/:\s*$/.test(L)) i++;
        continue;
    }
    out.push(L);
}

const next = out.join('\n');
// 消しすぎていないかを、書く前に必ず確かめる
const check = Object.create(null);
try {
    new Function('LUMINA_I18N_EN', next)(check);
} catch (e) {
    console.error('ERROR: 取り除いた結果が評価できません。書き込みを中止しました:', e.message);
    process.exit(2);
}
const before = Object.keys(dict).length, after = Object.keys(check).length;
if (before - after !== removed) {
    console.error(`ERROR: 数が合いません（${before} → ${after}、取り除いたのは ${removed} 行）。書き込みを中止しました。`);
    process.exit(2);
}
writeFileSync(DICT, next, 'utf8');
console.log(`訳語を ${removed} 件取り除きました（${before} → ${after} 件）。`);
