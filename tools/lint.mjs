// 依存ゼロの自前検査。`bun tools/lint.mjs`
//
// このプロジェクトは「ビルド不要」を前提に、素のスクリプトを <script> で並べて動かす。
// その形だからこそ起きる事故が決まっているので、汎用の linter を入れる前に
// まずそこを見る。ここで見るのは実際に起きた 4 つ:
//
//   1. 生の制御文字      js/ui/diff.js に生の NUL が入っていて、git がバイナリ扱いに
//                        していた（差分もマージも出ない。改行の正規化も効かない）
//   2. グローバルの衝突  UI の 27 ファイルは 1 つのグローバルスコープを共有している。
//                        同じ名前を 2 ファイルで宣言すると、後から読まれた側が黙って勝つ
//   3. id の重複         LuminaDB.html は 1,283 行 / 500 要素超。同じ id が 2 つあると
//                        getElementById が片方しか返さず、原因に辿り着けない
//   4. エラーの言語      エンジンのエラーは英語（README で明言した仕様）。
//                        ストレージ層のエラーは i18n を通す。取り違えると
//                        「英語表示なのにここだけ日本語」が出る
//   5. 初期化の取りこぼし  「初期化」は localStorage も消すが、消す対象は
//                        js/storage/idb.js の表に手で並べてある。キーを増やした人が
//                        そこへ足し忘れると、消したつもりの履歴やパラメータ値が残る
//   7. 死んだ訳語      原文を書き換えると辞書のキーだけが残り、その文言は
//                        二度と訳されない（画面は日本語で出るので気づけない）
//   8. 構文そのもの      素のスクリプトなので、1 か所の構文エラーで**そのファイルの
//                        グローバルが丸ごと消える**。実際に `const area` を同じ関数で
//                        2 回書いて、query-runner.js が読み込まれず
//                        「runQuery is not defined」という遠い症状で出た。
//                        ここで先に落とす
//   6. 英語辞書の構文    js/ui/i18n-en.js は 721 行の 1 つのオブジェクトリテラル。
//                        訳文に素の ' が 1 個混ざるとリテラルがそこで閉じ、
//                        Object.assign ごと落ちて **辞書が丸ごと空になる**。
//                        画面は日本語のまま何事も無く動くので、気づけない
//   9. 読み込まれない層  js/ 以下にファイルを足しても、LuminaDB.html の <script> と
//                        ワーカーの importScripts に並べなければ読み込まれない。
//                        engine-params.js を足したときに実際に忘れ、検査だけが
//                        「luminaBindParams is not defined」で落ちた
//  10. 誰も呼ばない内部  `_` 前置の内部メソッドは、呼び出しをやめても定義は残る。
//                        20,742 行のエンジンでは目で見つからない。実際
//                        `_atomicStatement` が「文単位で原子的に実行する包み」
//                        として残ったまま、どこからも呼ばれていなかった
//  11. 生成コードの宛先  SQL の関数は `s.replace(/\bABS\(/gi, '__abs(')` のように
//                        書き換えて `new Function` へ渡す。宛先の `__abs` が
//                        式ライブラリに無いと、生成した関数は実行時に投げ、
//                        それが NULL へ丸められる——**その関数だけが黙って
//                        NULL を返す**という形にしかならない。226 個の宛先が
//                        全部そろっているかを、実行せずに突き合わせる
//  12. 公開面の広がり    `_` の付かないメソッドは「外から呼んでよい」という約束に
//                        なる。以前は compileCondition / splitSelectClause /
//                        expandSubqueries といった構文解析の内側まで公開面に
//                        並んでいた（26 個）。**足すときに意識される**ように、
//                        公開する名前を明示して、増えたら落とす
//  13. 関数の登録漏れ    SQL の関数を 1 つ足すには 5 か所を触る（引数個数の表・
//                        実装・ライブラリの return・書き換え・予約語の一覧）。
//                        1 つ漏らすと「その関数だけが黙って NULL」「引数の数を
//                        間違えても通る」という形になる。5 か所がそろっているかを
//                        突き合わせて、足すときに漏れを言う
//  14. HTML の閉じ忘れ  LuminaDB.html は 1,300 行・500 要素超。閉じ忘れた div は
//                        ブラウザが黙って直すので、崩れて初めて気づく。id の重複
//                        （3 番）は見ていたが、入れ子そのものは見ていなかった
//
// 失敗したら exit 1。CI の check ジョブから呼ぶ。
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const report = (file, line, msg) => problems.push(`${file}${line ? ':' + line : ''}  ${msg}`);

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (name === '.git' || name === 'node_modules' || name === 'worktrees') continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else out.push(p);
    }
    return out;
}
const ALL = walk(ROOT).filter(p => !relative(ROOT, p).replace(/\\/g, '/').startsWith('.claude/'));
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');
const SOURCES = ALL.filter(p => /\.(js|mjs|html|css|json|md)$/.test(p));

// ---------------------------------------------------------------- 1. 生の制御文字
// タブ(09) / LF(0A) / CR(0D) 以外の C0 制御文字は、ソースには生で置かない。
// 値として要るなら '\u0000' のようにエスケープで書く（.gitattributes もそう宣言している）
for (const p of SOURCES) {
    if (rel(p) === 'dist/luminadb.mjs') continue;      // 生成物。元を直せば直る
    const buf = readFileSync(p);
    const hits = [];
    for (let i = 0; i < buf.length; i++) {
        const b = buf[i];
        if (b < 32 && b !== 9 && b !== 10 && b !== 13) {
            hits.push([buf.subarray(0, i).toString('utf8').split('\n').length, b]);
        }
    }
    for (const [line, b] of hits.slice(0, 5)) {
        report(rel(p), line, `生の制御文字 0x${b.toString(16).padStart(2, '0')} — '\\u${b.toString(16).padStart(4, '0')}' と書いてください`);
    }
}

// ------------------------------------------------------- 2. グローバル名の衝突（UI 層）
// <script> で並べて読む素のスクリプトなので、トップレベルの宣言はすべてグローバル。
// let / const / class / function のトップレベル宣言を集めて、2 ファイル以上で
// 同じ名前が出たら落とす（後から読まれた側が黙って上書きする＝原因の見えない不具合）
// テストスイートも同じグローバルスコープで動く（ブラウザで <script> として読む）。
// 除外していたので、スイート同士・スイートと UI の名前がぶつかっても気づけなかった。
// 実際の衝突は 0 件だったが、見張っていなかったこと自体が穴なので対象に含める
const CLASSIC = ALL.filter(p => /[\\/]js[\\/](ui|api|storage|engine|tests|worker)[\\/][^\\/]+\.js$/.test(p));
const declaredIn = new Map();                          // 名前 -> [ファイル]
for (const p of CLASSIC) {
    const src = readFileSync(p, 'utf8');
    const seen = new Set();
    // トップレベル＝インデント 4 以下。この並びのファイルは全部 4 スペース始まり
    const re = /^ {0,4}(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
    let m;
    while ((m = re.exec(src))) seen.add(m[1]);
    for (const name of seen) {
        if (!declaredIn.has(name)) declaredIn.set(name, []);
        declaredIn.get(name).push(rel(p));
    }
}
for (const [name, files] of declaredIn) {
    if (files.length > 1) report(files.join(' / '), 0, `グローバル '${name}' を ${files.length} ファイルが宣言しています`);
}

// ----------------------------------------------------------------- 3. HTML の id 重複
{
    const html = readFileSync(join(ROOT, 'LuminaDB.html'), 'utf8');
    const seen = new Map();
    const re = /\sid="([^"]+)"/g;
    let m;
    while ((m = re.exec(html))) {
        const line = html.slice(0, m.index).split('\n').length;
        if (seen.has(m[1])) report('LuminaDB.html', line, `id="${m[1]}" が ${seen.get(m[1])} 行目と重複しています`);
        else seen.set(m[1], line);
    }
}

// ------------------------------------------------------------- 4. エラーメッセージの言語
const JP = /[ぁ-んァ-ヶ一-龥]/;
// エンジンのエラーは英語（他DBのメッセージと見比べられるように、と README にある）
for (const p of ALL.filter(f => /[\\/]js[\\/]engine[\\/].*\.js$/.test(f))) {
    const src = readFileSync(p, 'utf8');
    src.split('\n').forEach((L, i) => {
        const m = L.match(/new Error\((["'`])((?:(?!\1).)*)\1/);
        if (m && JP.test(m[2])) report(rel(p), i + 1, `エンジンのエラーは英語です: ${m[2].slice(0, 40)}`);
    });
}
// UI / ストレージのエラーは i18n を通す（英語表示のとき日本語が出ないように）
for (const p of ALL.filter(f => /[\\/]js[\\/](ui|storage|api)[\\/].*\.js$/.test(f))) {
    const src = readFileSync(p, 'utf8');
    src.split('\n').forEach((L, i) => {
        const m = L.match(/new Error\((["'`])((?:(?!\1).)*)\1/);
        if (m && JP.test(m[2]) && !/i18nT\s*\(/.test(L)) {
            report(rel(p), i + 1, `画面に出る日本語は i18nT() を通してください: ${m[2].slice(0, 40)}`);
        }
    });
}

// --------------------------------------------------- 5. 初期化が消し忘れる localStorage
// js/ui/* が書く 'luminadb_*' が、idb.js の「消す表」か「残す表」の
// どちらかに載っていること。どちらにも無いキーは、初期化しても残り続ける
// （履歴・タブ・保存済みクエリ・パラメータ値は平文で入る場所なので、
//   「削除しました」と言いながら残るのがいちばん困る）
{
    const idbSrc = readFileSync(join(ROOT, 'js/storage/idb.js'), 'utf8');
    const listed = new Set();
    for (const name of ['LOCAL_KEYS_CLEARED', 'LOCAL_KEYS_KEEP']) {
        // 宣言そのものを探す。名前だけで引くと、上のコメント中の言及に当たる
        const at = idbSrc.indexOf('const ' + name + ' = [');
        if (at === -1) { report('js/storage/idb.js', 0, `${name} の宣言が見つかりません`); continue; }
        const open = idbSrc.indexOf('[', at);
        const close = idbSrc.indexOf(']', open);
        if (open === -1 || close === -1) continue;
        for (const q of idbSrc.slice(open, close).match(/'[^']+'/g) || []) listed.add(q.slice(1, -1));
    }
    const used = new Map();                            // キー -> 最初に見つけたファイル
    for (const f of ALL.filter(x => /js[\\/]ui[\\/][^\\/]+\.js$/.test(x))) {
        for (const m of readFileSync(f, 'utf8').matchAll(/'(luminadb_[a-z0-9_]+)'/g)) {
            if (!used.has(m[1])) used.set(m[1], rel(f));
        }
    }
    for (const [key, file] of used) {
        if (!listed.has(key)) {
            report(file, 0, `localStorage の '${key}' が idb.js の LOCAL_KEYS_CLEARED / LOCAL_KEYS_KEEP に載っていません`);
        }
    }
}

// ------------------------------------------------------------- 6. 英語辞書が読めること
// 実際に評価してみる。読めない・空・件数が急減、のどれでも落とす。
// （訳文の中の ' を書き忘れて辞書が全滅していたことがある。
//   画面は日本語で出続けるだけなので、テストも人の目も素通りした）
{
    const p = join(ROOT, 'js/ui/i18n-en.js');
    const src = readFileSync(p, 'utf8');
    const sandbox = { LUMINA_I18N_EN: Object.create(null) };
    try {
        new Function('LUMINA_I18N_EN', src)(sandbox.LUMINA_I18N_EN);
        const n = Object.keys(sandbox.LUMINA_I18N_EN).length;
        if (n < 500) report('js/ui/i18n-en.js', 0, `訳語が ${n} 件しかありません（辞書が途中で切れている可能性）`);
    } catch (e) {
        report('js/ui/i18n-en.js', 0, `辞書を評価できません: ${e.message}`);
    }
}

// ------------------------------------------------------- 7. 使われていない訳語
// 辞書のキーはソースの日本語そのもの。原文を書き換えると、キーだけが取り残される
// （その文言は二度と訳されないが、画面は日本語で出るので気づけない）。
// 実際に「エクスポート」→「書き出し」の言い換えで 1 件取り残されていた。
// エスケープを含むキーは行またぎの比較になるので数えない
{
    const dictSrc = readFileSync(join(ROOT, 'js/ui/i18n-en.js'), 'utf8');
    const dict = Object.create(null);
    try { new Function('LUMINA_I18N_EN', dictSrc)(dict); } catch (e) { /* 上の 6 が報告済み */ }
    const hay = ALL.filter(f => /\.(js|html)$/.test(f) && !/i18n-en\.js$/.test(f))
        .map(f => readFileSync(f, 'utf8')).join('\n').replace(/\s+/g, ' ');
    const dead = Object.keys(dict).filter(k => {
        if (/[\\\n]/.test(k)) return false;              // エスケープ入りは対象外
        if (k.length < 4) return false;                  // 短すぎる語は誤検出しやすい
        return !hay.includes(k.replace(/\s+/g, ' '));
    });
    // 少数なら言い換えの途中ということもあるので、まとまってから報告する
    if (dead.length > 12) {
        report('js/ui/i18n-en.js', 0,
            `ソースに見当たらない訳語が ${dead.length} 件あります（原文を書き換えたまま置き去り？）: `
            + dead.slice(0, 6).map(k => JSON.stringify(k.slice(0, 24))).join(' '));
    }
}
// ------------------------------------------------------- 8. 構文そのもの
// <script> で並べる形なので、1 ファイルの構文エラーは
// 「そのファイルが丸ごと無かったこと」になる。他のファイルは動くので、
// 症状は「どこか別の関数が undefined」という形で遠くに出る。
// new Function で通してみて、通らなければその場で言う
{
    for (const f of ALL.filter(x => /\.js$/.test(x))) {
        const src = readFileSync(f, 'utf8');
        try {
            // 実行はしない。構文が通るかどうかだけを見る
            new Function(src);
        } catch (e) {
            report(relative(ROOT, f), 0, `構文エラー: ${e.message}（このファイルは読み込まれず、中の関数がすべて消えます）`);
        }
    }
}

// ------------------------------------------------------- 9. 読み込まれない層
// js/engine/*.js と js/ui/*.js などは、LuminaDB.html の <script> に並べて初めて動く。
// エンジンは同じ並びをワーカー（js/worker/lumina-worker.js の importScripts）と
// ESM の生成物（tools/build-esm.mjs の ENGINE）も持っているので、3 か所に同じ
// 取りこぼしが起きうる。ファイルを足して並べ忘れると、そのファイルの関数は
// どこからも見えないまま「... is not defined」として遠くに出る
{
    const readAt = (rel2) => {
        const p = join(ROOT, rel2);
        return existsSync(p) ? readFileSync(p, 'utf8') : '';
    };
    // エンジンのファイルの並びは **5 か所**にある。1 つ漏らすと、その入口だけが壊れる
    // （engine-expr-lib.js を切り出したとき、SQL スイートの並びを忘れて 47,053 件が落ちた）
    const html = readAt('LuminaDB.html');
    const worker = readAt('js/worker/lumina-worker.js');
    const engineLists = [
        ['tools/build-esm.mjs', readAt('tools/build-esm.mjs'), 'npm の生成物に入りません'],
        ['tools/coverage.mjs', readAt('tools/coverage.mjs'), 'カバレッジの計測から漏れます'],
        ['test/run-suite.mjs', readAt('test/run-suite.mjs'), 'SQL スイートが読み込みません'],
    ];

    // js/ の下の実装ファイル（検査スイートと worker 自身は別の入口を持つ）
    const impl = ALL
        .map(p => relative(ROOT, p).replace(/\\/g, '/'))
        .filter(p => p.startsWith('js/') && p.endsWith('.js'))
        .filter(p => !p.startsWith('js/tests/') && p !== 'js/worker/lumina-worker.js');

    for (const p of impl) {
        const base = p.slice(p.lastIndexOf('/') + 1);
        if (!html.includes(p + '?v=') && !html.includes(p + '"')) {
            report(p, 0, `LuminaDB.html の <script> に並んでいません（画面では読み込まれません）`);
        }
        if (p.startsWith('js/engine/')) {
            if (!worker.includes('../engine/' + base)) {
                report(p, 0, `js/worker/lumina-worker.js の importScripts に並んでいません（ワーカー実行で落ちます）`);
            }
            for (const [file, body, why] of engineLists) {
                // engine-params.js は式の評価に要らないので、検査用の並びには載せない
                if (base === 'engine-params.js' && file !== 'tools/build-esm.mjs') continue;
                if (!body.includes(`'${base}'`)) {
                    report(p, 0, `${file} の ENGINE に並んでいません（${why}）`);
                }
            }
        }
    }
}

// ------------------------------------------------------- 10. 誰も呼ばない内部メソッド
// エンジンの `_` 前置メソッドは外から使うものではないので、
// 定義した本人以外は呼び出し側を消したことに気づけない。
// 定義だけあって参照が 1 つも無いものを落とす。
// 探すのは js/ 全体（画面やテストから呼ばれていれば「使われている」）
{
    const engineFiles = ALL
        .map(p => relative(ROOT, p).replace(/\\/g, '/'))
        .filter(p => p.startsWith('js/engine/'));
    // 定義: 4〜8 空白の字下がりで `_name(args) {`
    const defs = new Map();   // 名前 -> ファイル
    for (const rel2 of engineFiles) {
        const src = readFileSync(join(ROOT, rel2), 'utf8');
        for (const m of src.matchAll(/^ {4,8}(_[A-Za-z][\w$]*)\s*\(/gm)) {
            if (!defs.has(m[1])) defs.set(m[1], rel2);
        }
    }
    // 参照: js/ 全体から「定義行以外」に名前が出るか
    const allJs = ALL
        .map(p => relative(ROOT, p).replace(/\\/g, '/'))
        .filter(p => p.startsWith('js/') && p.endsWith('.js'));
    const bodies = allJs.map(p => readFileSync(join(ROOT, p), 'utf8'));
    for (const [name, owner] of defs) {
        let uses = 0;
        const re = new RegExp('\\b' + name + '\\b', 'g');
        for (let i = 0; i < bodies.length; i++) {
            const src = bodies[i];
            let m2;
            re.lastIndex = 0;
            while ((m2 = re.exec(src)) !== null) {
                // 定義そのもの（行頭の字下がり + 名前 + 括弧）は数えない
                const lineStart = src.lastIndexOf('\n', m2.index) + 1;
                const line = src.slice(lineStart, src.indexOf('\n', m2.index));
                if (allJs[i] === owner && new RegExp('^ {4,8}' + name + '\\s*\\(').test(line)) continue;
                uses++;
            }
        }
        if (uses === 0) {
            report(owner, 0, `${name} は定義だけで、どこからも呼ばれていません（消すか、呼び出しを戻してください）`);
        }
    }
}

// ------------------------------------------------- 11. 生成コードの宛先がそろっているか
// 式のコンパイルは SQL の関数名を `__helper(` へ書き換えて new Function に渡す。
// 宛先が式ライブラリ（__EXPR_LIB）に無くても、書き換え自体は成功する。
// 落ちるのは行を評価したときで、しかも例外は NULL へ丸められるので、
// 症状は「その関数だけ結果が NULL」という遠い形になる。
// ライブラリが返す名前の一覧と、書き換えの宛先を突き合わせる
{
    const src = readFileSync(join(ROOT, 'js/engine/engine-expr-lib.js'), 'utf8')
              + readFileSync(join(ROOT, 'js/engine/engine-expression.js'), 'utf8');
    // __EXPR_LIB が返すオブジェクトの中身（`return { __a, __b, ... };` の並び）
    // このファイルは CRLF なので、改行は \r?\n で見る
    const retM = src.match(/\r?\n {8}return \{ __btrim,([\s\S]*?)\};\r?\n {4}\}\)\(\);/);
    if (!retM) {
        report('js/engine/engine-expression.js', 0,
            '式ライブラリの return が見つかりません（lint の 11 番目の検査が当てにしている形が変わりました）');
    } else {
        const exported = new Set(
            ('__btrim,' + retM[1]).split(',').map(s => s.trim()).filter(s => /^__[A-Za-z0-9_]+$/.test(s))
        );
        // 書き換えの宛先: 文字列リテラルの中の `__name(`。
        // 引数まで書く形（'__database()' / '__cast(' + x + ')'）もあるので、
        // 閉じ引用符は求めない
        const targets = new Set();
        for (const m of src.matchAll(/'(__[a-z0-9_]+)\(/g)) targets.add(m[1]);
        for (const m of src.matchAll(/`(__[a-z0-9_]+)\(/g)) targets.add(m[1]);
        const missing = [...targets].filter(n => !exported.has(n)).sort();
        for (const n of missing) {
            report('js/engine/engine-expression.js', 0,
                `${n}( へ書き換えていますが、式ライブラリがその名前を返していません`
                + `（その関数を呼ぶと、実行時に落ちて結果が黙って NULL になります）`);
        }
    }
}

// ------------------------------------------------------- 12. 公開面が黙って広がっていないか
// DatabaseEngine の `_` の付かないメソッドは、そのまま外向きの約束になる。
// 「内部だから触らないでほしい」ものは `_` を前置する取り決めなので、
// 公開面へ足すこと自体を意識的な行為にする。
// 名前は types/luminadb.d.ts にも書くこと（型を見て使う人にはそこが約束）
{
    const PUBLIC_ENGINE = new Set([
        // 問い合わせ
        'query', 'queryOrThrow', 'executeQuery', 'executeQueryOrThrow', 'executeScript',
        'quoteIdent', 'splitStatements',
        // 入出力・永続化
        'exportSQL', 'exportSQLParts', 'exportForIDB', 'importFromIDB',
        'insertRows', 'generateDummyData', 'buildCreateTableSQL',
        // 画面が使う
        'analyzeEditableSelect', 'cleanupTempTables', 'tableLabel',
    ]);
    const engineSrc = ['engine-core.js', 'engine-ddl.js', 'engine-dml.js', 'engine-expr-lib.js', 'engine-expression.js',
                       'engine-select.js', 'engine-subquery.js', 'engine-transaction.js', 'engine-io.js']
        .map(f => readFileSync(join(ROOT, 'js/engine', f), 'utf8')).join('\n');
    const declared = new Set();
    // 定義の形だけを見る。`name(args) {` で行が終わる形と、
    // 1 行で閉じる形（`quoteIdent(name) { return ...; }`）の両方。
    // 呼び出し（`createTableFromData('users',` のような行）を定義と取り違えないため
    for (const m of engineSrc.matchAll(/^ {4,8}([a-zA-Z][\w$]*)\s*\([^()]*\)\s*\{/gm)) {
        if (['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'constructor'].includes(m[1])) continue;
        declared.add(m[1]);
    }
    const extra = [...declared].filter(n => !PUBLIC_ENGINE.has(n)).sort();
    for (const n of extra) {
        report('js/engine/', 0, `${n} が公開面に増えています。`
            + `内部なら _${n} へ、外向きなら tools/lint.mjs の PUBLIC_ENGINE と types/luminadb.d.ts へ足してください`);
    }
    const gone = [...PUBLIC_ENGINE].filter(n => !declared.has(n)).sort();
    for (const n of gone) {
        report('tools/lint.mjs', 0, `PUBLIC_ENGINE に ${n} がありますが、エンジンにその名前のメソッドはありません`);
    }
}

// ------------------------------------------------------- 13. 関数の登録が 5 か所そろっているか
// SQL の関数を足すときに触る場所:
//   ① LUMINA_FN_ARITY        引数の個数（載せないと個数の誤りが黙って通る）
//   ② __EXPR_LIB の中の実装
//   ③ ライブラリ末尾の return（① の PRELUDE はここから自動生成される）
//   ④ 書き換え `s.replace(/\bNAME\(/gi, '__name(')`
//   ⑤ protectedKeywords（識別子の置換から守る）
// ここでは ① を起点に ④ と ⑤ を突き合わせる（③ は 11 番目の検査が見ている）。
// 「1 か所へまとめる」代わりに「漏れたら落ちる」で同じ保証を作る
{
    const src = readFileSync(join(ROOT, 'js/engine/engine-expr-lib.js'), 'utf8')
              + readFileSync(join(ROOT, 'js/engine/engine-expression.js'), 'utf8');
    const arityM = src.match(/const LUMINA_FN_ARITY = \{([\s\S]*?)\n {4}\};/);
    if (!arityM) {
        report('js/engine/engine-expression.js', 0,
            'LUMINA_FN_ARITY が見つかりません（lint の 13 番目の検査が当てにしている形が変わりました）');
    } else {
        const names = new Set();
        for (const m of arityM[1].matchAll(/(?:^|[,{\s])([A-Z][A-Z0-9_]*)\s*:\s*\[/g)) names.add(m[1]);
        // ④ 書き換え: 大文字の関数名が正規表現に現れるか
        const protectedM = src.match(/const protectedKeywords = \[([\s\S]*?)\];/);
        const protectedSet = new Set();
        if (protectedM) {
            for (const m of protectedM[1].matchAll(/'(__[a-z0-9_]+)'/g)) protectedSet.add(m[1]);
        }
        const missingRewrite = [];
        const missingProtect = [];
        // 書き換えの行は `s.replace(/\bNAME\(/gi, '__name(')` の形。
        // ソースの中に「\b + 関数名」という並びがあるかを素の文字列として探す
        // （正規表現を組み立てると、この検査自体がエスケープの迷路になる）
        const lines = src.split(/\r?\n/);
        for (const name of names) {
            const needle = '\\b' + name;
            if (!src.includes(needle)) { missingRewrite.push(name); continue; }
            const line = lines.find(l => l.includes(needle) && l.includes("'__"));
            if (!line) continue;
            const tgt = line.match(/'(__[a-z0-9_]+)\(/);
            if (tgt && protectedM && !protectedSet.has(tgt[1])) missingProtect.push(`${name} -> ${tgt[1]}`);
        }
        for (const n of missingRewrite.sort()) {
            report('js/engine/engine-expression.js', 0,
                `${n} は LUMINA_FN_ARITY にありますが、__name( への書き換えが見つかりません`
                + `（そのままでは列名として解決されて "Column not found" になります）`);
        }
        for (const n of missingProtect.sort()) {
            report('js/engine/engine-expression.js', 0,
                `${n} の宛先が protectedKeywords に入っていません`
                + `（識別子の置換で壊れることがあります）`);
        }
    }
}

// ------------------------------------------------------- 14. HTML の入れ子が閉じているか
// ブラウザは閉じ忘れを黙って直すので、崩れた画面を見るまで気づけない。
// 素の走査で開きと閉じを数える（属性の中の '<' '>' は文字列として飛ばす）
{
    const html = readFileSync(join(ROOT, 'LuminaDB.html'), 'utf8');
    // 空要素（閉じタグを書かない）
    const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
                          'link', 'meta', 'param', 'source', 'track', 'wbr']);
    // 中身をそのまま読む要素は、閉じるまで飛ばす
    const RAW = new Set(['script', 'style', 'textarea']);
    const stack = [];
    let i = 0, line = 1;
    const src = html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
    while (i < src.length) {
        const ch = src[i];
        if (ch === '\n') { line++; i++; continue; }
        if (ch !== '<') { i++; continue; }
        const m = /^<(\/?)([a-zA-Z][\w-]*)/.exec(src.slice(i, i + 40));
        if (!m) { i++; continue; }
        const closing = m[1] === '/';
        const name = m[2].toLowerCase();
        // タグの終わりまで進む（属性値の中の '>' を飛ばす）
        let j = i + m[0].length, q = null;
        while (j < src.length) {
            const c = src[j];
            if (q) { if (c === q) q = null; }
            else if (c === '"' || c === "'") q = c;
            else if (c === '>') break;
            j++;
        }
        const selfClosed = src[j - 1] === '/';
        const at = line;
        for (let k = i; k < j; k++) if (src[k] === '\n') line++;
        i = j + 1;
        if (closing) {
            if (VOID.has(name)) continue;
            // 直近の同名まで巻き戻す。見つからなければ「閉じ過ぎ」
            const idx = stack.map(s => s.name).lastIndexOf(name);
            if (idx === -1) {
                report('LuminaDB.html', at, `</${name}> に対応する開始タグがありません`);
            } else {
                const extra = stack.splice(idx);
                if (extra.length > 1) {
                    const un = extra.slice(1).map(s => `<${s.name}>(${s.line} 行)`).join(', ');
                    report('LuminaDB.html', at, `</${name}> の手前で閉じていない要素があります: ${un}`);
                }
            }
            continue;
        }
        if (VOID.has(name) || selfClosed) continue;
        if (RAW.has(name)) {
            // 対応する閉じタグまで飛ばす（中身は HTML として読まない）
            const end = src.toLowerCase().indexOf(`</${name}`, i);
            if (end === -1) { report('LuminaDB.html', at, `<${name}> が閉じていません`); break; }
            for (let k = i; k < end; k++) if (src[k] === '\n') line++;
            i = src.indexOf('>', end) + 1;
            continue;
        }
        stack.push({ name, line: at });
    }
    for (const s of stack) report('LuminaDB.html', s.line, `<${s.name}> が閉じていません`);
}

// ----------------------------------------------------------------------------- 結果
if (problems.length === 0) {
    console.log(`lint: 問題なし（${SOURCES.length} ファイル / グローバル ${declaredIn.size} 個）`);
} else {
    console.error(`lint: ${problems.length} 件`);
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
}
