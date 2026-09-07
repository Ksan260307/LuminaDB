// 「データは外へ出ない」を、思想ではなく**実測**で示す。`bun test/no-network.mjs`
//
// なぜ要るか
// ----------
// README も SECURITY.md も「外部ホストへの参照はゼロ」と書いていますが、
// 読む側からすれば作者の申告でしかありません。**証明する手立て**を置きます。
//
// 見るのは 3 つ:
//   1. 静的に — ソースに外向きの通信を始める呼び出しが無いこと
//   2. 静的に — HTML に外部ホストを指す参照（src / href / url()）が無いこと
//   3. 動いた状態で — 実ブラウザで画面を一通り触り、**ネットワーク要求が
//      すべて自分のオリジンだった**こと（CDP の Network で数える）
//
// 3 は `tools/find-browser.mjs` が見つけたブラウザで回します。
// ブラウザが無い環境では 1 と 2 だけを見て、3 は「回せなかった」と言います。
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const note = (msg) => problems.push(msg);

// --- 1. 外向きの通信を始める呼び出し ----------------------------------------
// 外部ホストへ出られる API だけを見る。`lumina://` の横取りは fetch を
// **置き換える**側なので、その定義自体は対象外にする
const OUTBOUND = [
    [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
    [/\bnew\s+WebSocket\s*\(/, 'WebSocket'],
    [/\bnew\s+EventSource\s*\(/, 'EventSource'],
    [/\bnavigator\s*\.\s*sendBeacon\s*\(/, 'navigator.sendBeacon'],
    [/\bimportScripts\s*\(\s*['"`]https?:/, 'importScripts(http…)'],
    [/\bfetch\s*\(\s*['"`]https?:/, "fetch('http…')"],
    [/\bnew\s+Worker\s*\(\s*['"`]https?:/, 'Worker(http…)'],
];
const walk = (dir, out = []) => {
    for (const name of readdirSync(dir)) {
        if (name === '.git' || name === 'node_modules' || name === '.claude') continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else out.push(p);
    }
    return out;
};
const SRC = walk(join(ROOT, 'js')).filter(p => p.endsWith('.js') && !p.includes('tests'));
for (const p of SRC) {
    const text = readFileSync(p, 'utf8');
    text.split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\*)/.test(line)) return;          // 注釈は見ない
        for (const [re, what] of OUTBOUND) {
            if (re.test(line)) note(`${relative(ROOT, p)}:${i + 1} 外向きの通信 (${what}): ${line.trim().slice(0, 80)}`);
        }
    });
}

// --- 2. HTML / CSS の中の外部ホスト ------------------------------------------
const html = readFileSync(join(ROOT, 'LuminaDB.html'), 'utf8');
for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
    const url = m[1];
    if (/^(https?:)?\/\//.test(url)) note(`LuminaDB.html: 外部を指す参照 ${url}`);
}
for (const f of ['css/tailwind.css', 'css/dark.css']) {
    const css = readFileSync(join(ROOT, f), 'utf8');
    for (const m of css.matchAll(/url\(\s*["']?([^"')]+)/g)) {
        if (/^(https?:)?\/\//.test(m[1])) note(`${f}: 外部を指す url() ${m[1]}`);
    }
}
// CSP そのものも見る。connect-src 'none' が外れていたら、静的な検査の意味が薄れる
const csp = (html.match(/Content-Security-Policy"\s+content="([\s\S]*?)"/) || [])[1] || '';
for (const want of ["default-src 'self'", "connect-src 'none'", "form-action 'none'", "object-src 'none'"]) {
    if (!csp.includes(want)) note(`CSP に ${want} がありません`);
}

// --- 3. 実ブラウザで、実際の要求を数える -------------------------------------
let browserResult = null;
try {
    const { findBrowser } = await import(join(ROOT, 'tools/find-browser.mjs').replace(/\\/g, '/'));
    const bin = findBrowser();
    if (!bin) throw new Error('no browser');
    browserResult = await runInBrowser(bin);
} catch (e) {
    browserResult = { skipped: String(e.message || e) };
}

async function runInBrowser(bin) {
    const PORT = 8899, DEBUG = 9899;
    const server = spawn('python', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
    const profile = mkdtempSync(join(tmpdir(), 'lumina-net-'));
    const browser = spawn(bin, [
        '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`,
        '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank',
    ], { stdio: 'ignore' });
    const cleanup = () => {
        try { browser.kill(); } catch (e) { /* 既に落ちている */ }
        try { server.kill(); } catch (e) { /* 同上 */ }
        try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 消せなくても結果は変わらない */ }
    };
    try {
        await new Promise(r => setTimeout(r, 1200));
        const list = await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json();
        const page = list.find(t => t.type === 'page');
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        const requests = [];
        let id = 0;
        const pending = new Map();
        const send = (method, params) => new Promise((res) => {
            const n = ++id;
            pending.set(n, res);
            ws.send(JSON.stringify({ id: n, method, params }));
        });
        await new Promise(r => { ws.onopen = r; });
        ws.onmessage = (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
            if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url);
        };
        await send('Network.enable', {});
        await send('Page.enable', {});
        await send('Page.navigate', { url: `http://localhost:${PORT}/LuminaDB.html` });
        await new Promise(r => setTimeout(r, 3000));
        // 画面を一通り触る。読み書き・保存・書き出し・グラフまで動かす
        const script = `
            (async () => {
                db.executeQuery("CREATE TABLE IF NOT EXISTS netchk (id INT, s TEXT)");
                db.executeQuery("INSERT INTO netchk VALUES (1,'a'),(2,'b')");
                await runQuery('SELECT * FROM netchk');
                LuminaDB.csv('SELECT * FROM netchk');
                LuminaDB.exportSQL ? LuminaDB.exportSQL() : db.exportSQL();
                try { await saveDB(db.exportForIDB()); } catch (e) {}
                db.executeQuery('DROP TABLE netchk');
                return 'ok';
            })()`;
        await send('Runtime.evaluate', { expression: script, awaitPromise: true, returnByValue: true });
        await new Promise(r => setTimeout(r, 1500));
        ws.close();
        return { requests };
    } finally {
        cleanup();
    }
}

// --- まとめ -----------------------------------------------------------------
let outside = [];
if (browserResult && browserResult.requests) {
    outside = browserResult.requests.filter(u =>
        !u.startsWith('http://localhost:8899/') && !u.startsWith('data:') && !u.startsWith('blob:'));
    for (const u of outside) note(`実行中に外部への要求: ${u}`);
}

if (problems.length === 0) {
    console.log('no-network: 外向きの通信は 0 件');
    console.log(`  静的  : js/ ${SRC.length} ファイル・HTML・CSS に外部ホストへの参照なし`);
    console.log(`  CSP   : default-src 'self' / connect-src 'none' / form-action 'none' / object-src 'none'`);
    if (browserResult && browserResult.requests) {
        console.log(`  実行中: 要求 ${browserResult.requests.length} 件、すべて自分のオリジン`);
    } else {
        console.log(`  実行中: 回せませんでした（${browserResult.skipped}）— 静的な検査だけ通しています`);
    }
} else {
    console.error(`no-network: ${problems.length} 件`);
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
}
