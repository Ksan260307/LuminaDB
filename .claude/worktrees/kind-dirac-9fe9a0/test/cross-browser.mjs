// Firefox / WebKit（Safari の中身）でも全テストを回す。
//
//   bunx playwright install firefox webkit     一度だけ（実体を取り寄せる）
//   bun test/cross-browser.mjs                 firefox と webkit で回す
//   bun test/cross-browser.mjs firefox         1 つだけ
//   bun test/cross-browser.mjs chromium firefox webkit
//
// なぜ要るか
// ----------
// README は Chrome / Edge / Firefox / Safari で動くと書いているのに、
// 自動テストはヘッドレスの Chrome / Edge しか回していなかった。
// ブラウザ差で落ちる類（実際にあった例: a.click() の直後に
// URL.revokeObjectURL を呼ぶと Firefox で 0 バイトのファイルになる）は、
// 構造上ひとつもテストに映らない。
//
// 本命の test/browser-test.mjs は Chrome DevTools Protocol を直に叩くので
// Chromium 系でしか動かない。こちらは Playwright に任せて 3 エンジンを回す。
// Playwright が入っていなければ、入れ方を出して終わる（失敗にはしない）。
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.LUMINA_PORT) || 8823;
const URL_ = `http://localhost:${PORT}/LuminaDB.html?autotest=1`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const asked = process.argv.slice(2).filter(a => !a.startsWith('-'));
const TARGETS = asked.length ? asked : ['firefox', 'webkit'];

let pw;
try {
    pw = await import('playwright');
} catch (e) {
    console.log('Playwright が入っていないので、この経路は飛ばします。');
    console.log('  bun add -d playwright && bunx playwright install firefox webkit');
    console.log('（Chromium 系の全件テストは bun test/browser-test.mjs で回せます）');
    process.exit(0);
}

// 静的サーバー。`?autotest=1` は保存データを読まずに全件走らせ、
// 結果を #autotest-result へ base64 で書き出す（js/main.js のフック）
const server = spawn('python', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
const stop = () => { try { server.kill(); } catch (e) { /* 既に落ちていれば何もしない */ } };
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(2); });
await sleep(1200);

let failed = 0, skipped = 0;
for (const name of TARGETS) {
    const engine = pw[name];
    if (!engine) { console.error(`未知のブラウザ: ${name}`); failed++; continue; }
    let browser;
    try {
        browser = await engine.launch({ headless: true });
    } catch (e) {
        // 「まだ入れていない」だけなら未実行として飛ばす（手元の人の手を止めない）。
        // それ以外の起動失敗——起動が返ってこない・権限で弾かれる等——は失敗として出す。
        // ここを一緒くたに飛ばすと、CI で「回っているつもりで一度も回っていない」
        // という、いちばん質の悪い緑になる
        const msg = String((e && e.message) || e);
        if (/Executable doesn't exist|playwright install/i.test(msg)) {
            console.log(`SKIP  ${name.padEnd(9)} 実体がありません（bunx playwright install ${name}）`);
            skipped++;
        } else {
            console.error(`FAIL  ${name.padEnd(9)} 起動できません: ${msg.split('\n')[0]}`);
            failed++;
        }
        continue;
    }
    try {
        const page = await browser.newPage();
        const consoleErrors = [];
        page.on('pageerror', e => consoleErrors.push(String(e.message).slice(0, 200)));
        await page.goto(URL_, { waitUntil: 'load', timeout: 60000 });
        // 結果が書き込まれるまで待つ（全件なので数分かかることがある）
        await page.waitForFunction(
            () => { const el = document.getElementById('autotest-result'); return el && el.textContent.startsWith('AUTOTEST_B64:'); },
            null, { timeout: 15 * 60 * 1000 });
        const raw = await page.textContent('#autotest-result');
        const json = JSON.parse(decodeURIComponent(escape(atob(raw.replace('AUTOTEST_B64:', '')))));
        const mark = json.ok ? 'PASS' : 'FAIL';
        console.log(`${mark}  ${name.padEnd(9)} ${json.pass ?? 0} / ${json.total ?? 0}`
            + (json.error ? `  ${json.error}` : ''));
        (json.fails || []).slice(0, 10).forEach(f => console.log(`      [FAIL] ${f.name} :: ${f.error}`));
        if (consoleErrors.length) {
            console.log(`      （読み込み時のエラー ${consoleErrors.length} 件）`);
            consoleErrors.slice(0, 5).forEach(m => console.log(`      ! ${m}`));
        }
        if (!json.ok) failed++;
    } catch (e) {
        console.error(`FAIL  ${name.padEnd(9)} ${e.message}`);
        failed++;
    } finally {
        await browser.close().catch(() => {});
    }
}
stop();
if (skipped && !failed) console.log(`（${skipped} 個は実体が無いため未実行）`);
process.exit(failed ? 1 : 0);
