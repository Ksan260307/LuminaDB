// Chrome / Edge の実体を探す。ヘッドレスを使う道具（テストランナーと CSS 生成）で共用する。
//
// 以前は Windows の 2 つのパスを直接書いていたので、Linux / macOS では
// 「Chrome も Edge も見つかりません」で必ず止まった。手元が Windows なら
// それで足りていたが、CI（ubuntu-latest）へ載せた瞬間に効いてくる。
//
// 探す順:
//   1. 環境変数 LUMINA_BROWSER（CI から実体を明示できる。いちばん強い）
//   2. PATH の上にある名前（google-chrome / chromium / msedge …）
//   3. OS ごとの既定の置き場所
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const WIN = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];
const MAC = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
];
const NIX = [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
    '/snap/bin/chromium'
];
// PATH から拾う名前。which / where はどちらも「見つからないと非 0」なので try で包む
const ON_PATH = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
                 'microsoft-edge', 'msedge', 'chrome'];

function fromPath(name) {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    try {
        const out = execFileSync(finder, [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const first = out.split(/\r?\n/).find(Boolean);
        return first && existsSync(first) ? first : null;
    } catch (e) { return null; }
}

export function findBrowser() {
    const env = process.env.LUMINA_BROWSER;
    if (env) {
        if (existsSync(env)) return env;
        console.error(`ERROR: LUMINA_BROWSER が指す実体がありません: ${env}`);
        process.exit(2);
    }
    for (const name of ON_PATH) {
        const hit = fromPath(name);
        if (hit) return hit;
    }
    const candidates = process.platform === 'win32' ? WIN : (process.platform === 'darwin' ? MAC : NIX);
    return candidates.find(existsSync) || null;
}

// 見つからなければその場で終わる（呼ぶ側が毎回同じ 2 行を書かなくて済むように）
export function requireBrowser() {
    const b = findBrowser();
    if (!b) {
        console.error('ERROR: Chrome も Edge も見つかりません。');
        console.error('       LUMINA_BROWSER=/path/to/chrome を指定するか、Chrome / Edge を入れてください。');
        process.exit(2);
    }
    return b;
}
