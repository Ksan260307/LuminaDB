// LuminaDB.html と js/tests/manifest.js の `?v=` を、中身のハッシュから振り直す。
//
//   bun tools/stamp-assets.mjs            振り直す
//   bun tools/stamp-assets.mjs --check    ずれていないかだけ見る（書き込まない）
//
// なぜ要るか
// ----------
// キャッシュ避けの版数は、これまで手で数えて上げていた。40 本以上あるので
// 取りこぼす。実際 js/main.js だけ `?v=` が最初から付いておらず、あのファイルを
// 直した人だけがブラウザのキャッシュに刺さっていた。
//
// 版数の中身は「そのファイルの内容から作った短いハッシュ」にする。
// 手で数えるのをやめられるうえ、**中身が変わっていないファイルの版数は動かない**
// ので、1 行直しただけで全ファイルを取り直させることもない。
//
// 番号（?v=22）からハッシュ（?v=a3f19c）へ移るが、ブラウザから見れば
// 「URL が変わったかどうか」だけなので、意味は同じ。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

// 書き換え途中の中身を持つ作業机。--check がディスクへ一切触らずに済むよう、
// 「振り直したあとの姿」はここにだけ作り、最後に書き出すかどうかを後で決める
const pending = Object.create(null);
const contentOf = (relPath) => {
    if (relPath in pending) return pending[relPath];
    const abs = join(ROOT, relPath);
    return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
};

// 版数はそのファイルの中身から作る 6 桁。
// 参照される側（manifest.js）が書き換わっていれば、その**書き換え後**で数える
function stampOf(relPath) {
    const c = contentOf(relPath);
    return c === null ? null : createHash('sha256').update(c, 'utf8').digest('hex').slice(0, 6);
}

// `src="js/ui/foo.js?v=12"` / `href="css/tailwind.css?v=3"` / `'js/tests/x.js?v=2'`
// のいずれの書き方も同じ形で拾う。`?v=` が付いていないものにも新しく付ける
const REF = /(["'])((?:js|css)\/[A-Za-z0-9_./-]+\.(?:js|css))(?:\?v=[A-Za-z0-9]+)?\1/g;

// ワーカーは importScripts('../engine/table.js') のように **自分の位置からの相対**で
// 読む。上の REF は js/ か css/ で始まる書き方しか拾わないので、ワーカーだけ
// 版数が振られず、本体と違う版のエンジンをキャッシュから載せうる状態だった
// （1 ページの中で 2 つの版が動く）。相対の書き方も拾い、
// ハッシュを取るときだけ実体の位置へ直す
const REL_REF = /(["'])(\.\.?\/[A-Za-z0-9_./-]+\.(?:js|css))(?:\?v=[A-Za-z0-9]+)?\1/g;
// 対象ファイル -> その中の相対参照が起点にするディレクトリ
const REL_BASE = { 'js/worker/lumina-worker.js': 'js/worker' };

// `js/worker` + `../engine/table.js` -> `js/engine/table.js`
function resolveRel(base, rel) {
    const parts = base.split('/');
    for (const seg of rel.split('/')) {
        if (seg === '.' || seg === '') continue;
        if (seg === '..') parts.pop();
        else parts.push(seg);
    }
    return parts.join('/');
}

// 版数を振る側が、版数を振られる側でもある:
// LuminaDB.html は js/tests/manifest.js を読み、その manifest.js の中身は
// スイートの `?v=` を書き換えると変わる。参照される側から先に確定させないと、
// 1 回目の書き換えのあと LuminaDB.html の側だけが古いハッシュを指したままになる
// （--check がその場で落ちる）。並びは「参照される順」— 末尾ほど上流
const TARGETS = ['js/tests/manifest.js', 'LuminaDB.html', 'js/worker/lumina-worker.js'];

let changed = [], missing = [], scanned = 0;

// 不動点まで回す。相互参照は無いので 2 巡目で必ず止まるが、
// 対象が増えたときのために回数で縛らずに「変化が無くなるまで」で書く
for (let pass = 0; pass < 5; pass++) {
    let touched = false;
    scanned = 0;
    for (const target of TARGETS) {
        const before = contentOf(target);
        let after = before.replace(REF, (whole, q, path) => {
            scanned++;
            const v = stampOf(path);
            if (v === null) { missing.push(`${target}: ${path}`); return whole; }
            return `${q}${path}?v=${v}${q}`;
        });
        // 相対で読むファイル（ワーカー）はここで拾う
        const relBase = REL_BASE[target];
        if (relBase) {
            after = after.replace(REL_REF, (whole, q, path) => {
                scanned++;
                const v = stampOf(resolveRel(relBase, path));
                if (v === null) { missing.push(`${target}: ${path}`); return whole; }
                return `${q}${path}?v=${v}${q}`;
            });
        }
        if (after === before) continue;
        touched = true;
        if (!changed.includes(target)) changed.push(target);
        pending[target] = after;
    }
    if (!touched) break;
}

if (missing.length) {
    console.error('ERROR: 参照先のファイルがありません:');
    missing.forEach(m => console.error('  ' + m));
    process.exit(2);
}

// ---------------------------------------------------------------------------
// CSP の script-src からインライン許可（'unsafe-inline'）を外す。
//
// LuminaDB.html には `<script>` が 3 つある（配色の先行適用・CSS が当たっているかの
// 判定・辞書の URL）。そのために `'unsafe-inline'` を書いていたが、これがあると
// **注入されたスクリプトも同じ資格で走る**。画面は innerHTML で描く箇所が多いので、
// ここを閉じられるかどうかは守りの厚みがそのまま変わる。
//
// 中身のハッシュを列挙すれば、その 3 つだけを許可できる。手で維持するのは無理
// （1 文字直すたびに変わる）なので、`?v=` と同じくここで機械的に振り直す。
// --check がずれを見つけるので、直し忘れたままコミットはできない
// ---------------------------------------------------------------------------
{
    const target = 'LuminaDB.html';
    const html = pending[target] !== undefined ? pending[target] : contentOf(target);
    // src の無い <script> の中身をすべて拾う。
    //
    // コメントの中は先に落とす。説明文に `<script src>` と書いただけで
    // 「4 本目のインラインスクリプト」として拾われ、実在しない中身の
    // ハッシュが CSP に並んだ（`script-src` の 3 文字をコメントから拾って
    // meta を壊した v1.48 と同じ形の罠）。
    // 落とすのは走査のあいだだけで、書き戻す本文には手を付けない
    const hashes = [];
    const scan = html.replace(/<!--[\s\S]*?-->/g, '');
    const inlineRe = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi;
    let im;
    while ((im = inlineRe.exec(scan))) {
        // CRLF を LF へ畳んでから取る。
        // ブラウザは構文解析の時点で改行を畳んでおり、CSP のハッシュは
        // **畳んだあと**の中身に対して計算される。生のバイトから取ると、
        // CRLF を含むスクリプトだけが永久に一致しない
        const body = im[1].replace(/\r\n/g, '\n');
        hashes.push(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
    }
    // **meta タグの中の** script-src だけを狙う。
    //
    // 最初は /(script-src\s+)([^;]*)(;)/ で探していたが、その手前の
    // 説明コメントに `script-src` の 3 文字が入っていたため、そちらを書き換えて
    // meta タグを丸ごと壊した（CSP が DOM から消え、守りが全部外れた状態になった）。
    // 起点を meta の content 属性に固定する
    const metaAt = html.indexOf('<meta http-equiv="Content-Security-Policy"');
    if (metaAt === -1) {
        console.error("ERROR: LuminaDB.html に CSP の meta が見つかりません。");
        process.exit(2);
    }
    const cspRe = /(script-src\s+)([^;]*)(;)/;
    const cm = cspRe.exec(html.slice(metaAt));
    if (!cm) {
        console.error("ERROR: LuminaDB.html の CSP に script-src が見つかりません。");
        process.exit(2);
    }
    // 'self' と 'unsafe-eval' は残す（式評価が new Function を使うので eval は外せない）。
    // インライン許可はハッシュで置き換える
    const next = `${cm[1]}'self' 'unsafe-eval' ${hashes.join(' ')}${cm[3]}`;
    if (cm[0] !== next) {
        // meta の位置から先だけを置き換える（手前のコメントには触れない）
        const head = html.slice(0, metaAt);
        const tail = html.slice(metaAt).replace(cspRe, next);
        pending[target] = head + tail;
        if (!changed.includes(target)) changed.push(target);
    }
    scanned += hashes.length;
}

if (CHECK) {
    // 見るだけ。pending は書き出さないので、ディスクには一切触っていない
    if (changed.length === 0) {
        console.log(`?v= は最新です（参照 ${scanned} 件）。`);
    } else {
        console.error(`ERROR: ?v= が中身とずれています: ${changed.join(' / ')}`);
        console.error('       bun tools/stamp-assets.mjs を回してからコミットしてください。');
        process.exit(1);
    }
} else {
    for (const target of changed) writeFileSync(join(ROOT, target), pending[target], 'utf8');
    console.log(changed.length
        ? `?v= を振り直しました（参照 ${scanned} 件 / 更新 ${changed.join(' / ')}）。`
        : `?v= は最新です（参照 ${scanned} 件）。`);
}
