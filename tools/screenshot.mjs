// 画面の写真を撮る。`bun tools/screenshot.mjs`
//
//   bun tools/screenshot.mjs                     docs/images/screen-ja.png（日本語）
//   bun tools/screenshot.mjs --lang en           docs/images/screen-en.png
//   bun tools/screenshot.mjs --width 1600        大きさを変える
//
// なぜ道具にするか
// ----------------
// README に画面写真が 1 枚も無く、「ブラウザで開くだけ」を文章でしか言えていません。
// ただ手で撮った写真は版を追うごとに古くなるので、**撮り直せる形**にします。
// ヘッドレスの Chrome / Edge を CDP で動かし、見本のデータで問い合わせを 1 本流して
// 結果が出た状態を撮ります（＝写真の中身も毎回ソースから作られます）。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { requireBrowser } from './find-browser.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i === -1 ? d : process.argv[i + 1]; };
const LANG = arg('lang', 'ja');
const WIDTH = Number(arg('width', 1440));
const HEIGHT = Number(arg('height', 900));
const OUT_DIR = join(ROOT, 'docs/images');
const OUT = join(OUT_DIR, `screen-${LANG}.png`);

const PORT = 8877, DEBUG = 9877;
const BROWSER = requireBrowser();
const server = spawn('python', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'lumina-shot-'));
const browser = spawn(BROWSER, [
    '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    `--window-size=${WIDTH},${HEIGHT}`, 'about:blank',
], { stdio: 'ignore' });

const cleanup = () => {
    try { browser.kill(); } catch (e) { /* 既に落ちている */ }
    try { server.kill(); } catch (e) { /* 同上 */ }
    try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 残っても写真は撮れている */ }
};

try {
    await new Promise(r => setTimeout(r, 1500));
    const list = await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json();
    const page = list.find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    await new Promise(r => { ws.onopen = r; });
    ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => {
        const n = ++id; pending.set(n, res);
        ws.send(JSON.stringify({ id: n, method, params }));
    });

    await send('Page.enable', {});
    await send('Emulation.setDeviceMetricsOverride',
        { width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: `http://localhost:${PORT}/LuminaDB.html` });
    await new Promise(r => setTimeout(r, 3000));

    // 見本のデータで、結合と集計を含む問い合わせを 1 本流す。
    // 「開いてすぐこれが動く」ことが写真の主張なので、見本の 3 表だけを使う
    const SQL = LANG === 'en'
        ? "-- Join three tables and compute a total. Ctrl + Enter runs it.\nSELECT u.name AS customer, p.name AS product, o.amount AS qty,\n       o.amount * p.price AS total\nFROM orders o\n  JOIN users u    ON u.id = o.user_id\n  JOIN products p ON p.id = o.product_id\nORDER BY total DESC"
        // 識別子は英数字と _ だけなので、別名も英字で書く（日本語の別名は作れない）
        : "-- 3 つの表を結合して金額を出す。Ctrl + Enter で実行\nSELECT u.name AS customer, p.name AS product, o.amount AS qty,\n       o.amount * p.price AS total\nFROM orders o\n  JOIN users u    ON u.id = o.user_id\n  JOIN products p ON p.id = o.product_id\nORDER BY total DESC";
    const setup = `
        (async () => {
            ${LANG === 'en' ? "if (typeof luminaSetLang === 'function') luminaSetLang('en');" : ''}
            // 入力欄は els.query（構文着色つき）。値を入れたら着色を更新する
            if (typeof els !== 'undefined' && els.query) {
                els.query.value = ${JSON.stringify(SQL)};
                if (typeof updateHighlight === 'function') updateHighlight();
                els.query.dispatchEvent(new Event('input'));
            }
            await runQuery(${JSON.stringify(SQL)});
            await new Promise(r => setTimeout(r, 900));
            return document.querySelectorAll('#resultsArea tbody tr').length;
        })()`;
    const res = await send('Runtime.evaluate', { expression: setup, awaitPromise: true, returnByValue: true });
    const rows = res && res.result ? res.result.value : 0;
    if (!rows) {
        console.error('ERROR: 結果が出ていない状態で撮ろうとしています（問い合わせが失敗しました）。');
        process.exit(2);
    }
    await new Promise(r => setTimeout(r, 500));
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
    ws.close();
    console.log(`${OUT.replace(ROOT + '\\', '').replace(ROOT + '/', '')} を撮りました（${WIDTH}x${HEIGHT} @2x / 結果 ${rows} 行）`);
} finally {
    cleanup();
}
