// 性能を測る。`bun tools/bench.mjs`
//
//   bun tools/bench.mjs                 全部
//   bun tools/bench.mjs --rows 500000   行数を変える
//   bun tools/bench.mjs --json          機械が読む形
//   bun tools/bench.mjs --only scan      一部だけ（scan / agg / join / write / io / memory）
//
// なぜ要るか
// ----------
// README に「20 万行の走査 + LIKE が実測で約 26ms」と書いてありましたが、
// **どの機械で、どんな形の行で、何回測ったのか**がどこにも無く、読む側が
// 自分の環境に当てはめようがありませんでした。数字を書くなら、
// 誰でも同じ数字を出し直せる手段を一緒に置くべきです。
//
// ここで出す数字はすべて「同じ問い合わせを N 回流した中央値」です。
// 中央値にするのは、GC が挟まった 1 回に引きずられないため。
// 環境（CPU・実行系・行数）も一緒に出すので、そのまま引用できます。
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cpus, totalmem } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => {
    const i = process.argv.indexOf('--' + name);
    return i === -1 ? dflt : process.argv[i + 1];
};
const ROWS = Number(arg('rows', 200000));
const JSON_OUT = process.argv.includes('--json');
const ONLY = arg('only', null);

const { createDatabase, LUMINA_VERSION } = await import(join(ROOT, 'index.mjs').replace(/\\/g, '/'));

// --- 環境 -------------------------------------------------------------------
const env = {
    version: LUMINA_VERSION,
    runtime: typeof Bun !== 'undefined' ? `bun ${Bun.version}` : `node ${process.version}`,
    cpu: (cpus()[0] || {}).model || 'unknown',
    cores: cpus().length,
    memGB: Math.round(totalmem() / 1024 / 1024 / 1024),
    platform: `${process.platform} ${process.arch}`,
    rows: ROWS,
};

// --- 測り方 -----------------------------------------------------------------
// 同じことを N 回やって中央値を取る。最初の 1 回は JIT の温まりぶんとして捨てる
const median = (a) => {
    const b = a.slice().sort((x, y) => x - y);
    const m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const results = [];
function bench(group, name, fn, runs = 7) {
    if (ONLY && group !== ONLY) return;
    fn();                                  // 温め（測らない）
    const times = [];
    for (let i = 0; i < runs; i++) {
        const t0 = performance.now();
        fn();
        times.push(performance.now() - t0);
    }
    const ms = median(times);
    results.push({ group, name, ms, runs, min: Math.min(...times), max: Math.max(...times) });
    if (!JSON_OUT) {
        console.log(`  ${name.padEnd(46)} ${ms.toFixed(2).padStart(9)} ms   `
            + `(${times.length} 回の中央値 / 最小 ${Math.min(...times).toFixed(1)} / 最大 ${Math.max(...times).toFixed(1)})`);
    }
}

// --- データ -----------------------------------------------------------------
// 「業務のありがちな形」に寄せる: 整数の鍵・区分の文字列・金額・日付・自由文
const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel'];
const REGIONS = ['R0', 'R1', 'R2', 'R3', 'R4', 'R5'];

if (!JSON_OUT) {
    console.log(`LuminaDB ${env.version} — 性能`);
    console.log(`  ${env.cpu} / ${env.cores} コア / ${env.memGB}GB / ${env.platform} / ${env.runtime}`);
    console.log(`  行数 ${ROWS.toLocaleString()}（id INT PK, region TEXT, qty INT, amount FLOAT, d DATE, note TEXT）\n`);
}

const db = createDatabase();
db.executeQuery('CREATE TABLE f (id INT PRIMARY KEY, region TEXT, qty INT, amount FLOAT, d DATE, note TEXT)');

// 積み方の速さそのものも見る（INSERT の一括）
// 1 文には 100 万文字の上限があるので、刻んで流す。
// **ここを刻まずに流すと文ごと断られ、空の表を相手に測ってしまう**
// （最初にそれをやって「20 万行の走査が 0.05ms」という有り得ない数字が出た）。
// 積んだあとに必ず行数を確かめる
const CHUNK = 5000;
const chunks = [];
{
    let buf = [];
    for (let i = 1; i <= ROWS; i++) {
        buf.push(`(${i},'${REGIONS[i % 6]}',${i % 100},${(i % 1000) / 10},'2026-0${(i % 9) + 1}-1${i % 9}','${WORDS[i % 8]} ${WORDS[(i * 3) % 8]} ${i}')`);
        if (buf.length === CHUNK) { chunks.push('INSERT INTO f VALUES ' + buf.join(',')); buf = []; }
    }
    if (buf.length) chunks.push('INSERT INTO f VALUES ' + buf.join(','));
}
const CREATE_SQL = 'CREATE TABLE f (id INT PRIMARY KEY, region TEXT, qty INT, amount FLOAT, d DATE, note TEXT)';
const fill = (target) => {
    for (const sql of chunks) {
        const r = target.executeQuery(sql);
        if (r.error) { console.error('ERROR: データを積めませんでした — ' + r.error); process.exit(2); }
    }
};

if (!ONLY || ONLY === 'write') {
    if (!JSON_OUT) console.log('■ 書き込み');
    const t0 = performance.now();
    const d2 = createDatabase();
    d2.executeQuery(CREATE_SQL);
    fill(d2);
    const insertMs = performance.now() - t0;
    const n2 = d2.executeQuery('SELECT COUNT(*) AS c FROM f').data[0].c;
    if (n2 !== ROWS) { console.error(`ERROR: ${ROWS} 行のはずが ${n2} 行しか入っていません`); process.exit(2); }
    results.push({ group: 'write', name: `${ROWS.toLocaleString()} 行の INSERT（${CHUNK} 行ずつ）`, ms: insertMs, runs: 1, min: insertMs, max: insertMs });
    if (!JSON_OUT) console.log(`  ${`${ROWS.toLocaleString()} 行の INSERT（${CHUNK} 行ずつ）`.padEnd(46)} ${insertMs.toFixed(2).padStart(9)} ms   (1 回)`);
}

fill(db);
{
    const n = db.executeQuery('SELECT COUNT(*) AS c FROM f').data[0].c;
    if (n !== ROWS) { console.error(`ERROR: ${ROWS} 行のはずが ${n} 行しか入っていません`); process.exit(2); }
}

// --- 走査 -------------------------------------------------------------------
if (!JSON_OUT && (!ONLY || ONLY === 'scan')) console.log('\n■ 走査（索引なし）');
bench('scan', '全件 COUNT(*)', () => db.executeQuery('SELECT COUNT(*) FROM f'));
bench('scan', '整数の等値で絞る', () => db.executeQuery('SELECT COUNT(*) FROM f WHERE qty = 42'));
bench('scan', '整数の範囲で絞る', () => db.executeQuery('SELECT COUNT(*) FROM f WHERE qty > 50'));
bench('scan', '文字列の等値で絞る', () => db.executeQuery("SELECT COUNT(*) FROM f WHERE region = 'R3'"));
bench('scan', 'LIKE（前方一致）', () => db.executeQuery("SELECT COUNT(*) FROM f WHERE note LIKE 'alpha%'"));
bench('scan', 'LIKE（中間一致）— README の 26ms の中身', () => db.executeQuery("SELECT COUNT(*) FROM f WHERE note LIKE '%charlie%'"));
bench('scan', '日付の範囲で絞る', () => db.executeQuery("SELECT COUNT(*) FROM f WHERE d >= '2026-05-01'"));
bench('scan', '条件 3 つの AND', () => db.executeQuery("SELECT COUNT(*) FROM f WHERE qty > 10 AND region = 'R2' AND amount < 50"));
bench('scan', '式を計算しながら走査', () => db.executeQuery('SELECT COUNT(*) FROM f WHERE qty * amount > 1000'));

// --- 集約 -------------------------------------------------------------------
if (!JSON_OUT && (!ONLY || ONLY === 'agg')) console.log('\n■ 集約');
bench('agg', 'SUM 1 列', () => db.executeQuery('SELECT SUM(qty) FROM f'));
bench('agg', 'SUM / AVG / MIN / MAX を同時に', () => db.executeQuery('SELECT SUM(qty), AVG(amount), MIN(qty), MAX(amount) FROM f'));
bench('agg', 'GROUP BY 6 群', () => db.executeQuery('SELECT region, COUNT(*), SUM(qty) FROM f GROUP BY region'));
bench('agg', 'GROUP BY 100 群', () => db.executeQuery('SELECT qty, COUNT(*) FROM f GROUP BY qty'));
bench('agg', 'COUNT(DISTINCT)', () => db.executeQuery('SELECT COUNT(DISTINCT note) FROM f'));
bench('agg', 'ORDER BY + LIMIT 10', () => db.executeQuery('SELECT id FROM f ORDER BY amount DESC LIMIT 10'));
bench('agg', 'ORDER BY 全件', () => db.executeQuery('SELECT id FROM f ORDER BY amount'), 3);
bench('agg', 'ウィンドウ関数（区分ごとの順位）', () => db.executeQuery('SELECT id, RANK() OVER (PARTITION BY region ORDER BY qty) FROM f'), 3);

// --- 索引 -------------------------------------------------------------------
if (!JSON_OUT && (!ONLY || ONLY === 'scan')) console.log('\n■ 索引の効き');
db.executeQuery('CREATE INDEX ix_region ON f (region)');
db.executeQuery('CREATE INDEX ix_qty ON f (qty)');
bench('scan', '索引あり: 文字列の等値', () => db.executeQuery("SELECT COUNT(*) FROM f WHERE region = 'R3'"));
bench('scan', '索引あり: 整数の等値', () => db.executeQuery('SELECT COUNT(*) FROM f WHERE qty = 42'));
bench('scan', '索引あり: 主キーで 1 行', () => db.executeQuery(`SELECT * FROM f WHERE id = ${Math.floor(ROWS / 2)}`));

// --- 結合 -------------------------------------------------------------------
if (!JSON_OUT && (!ONLY || ONLY === 'join')) console.log('\n■ 結合');
db.executeQuery('CREATE TABLE dim (code TEXT PRIMARY KEY, zone TEXT)');
db.executeQuery("INSERT INTO dim VALUES ('R0','east'),('R1','east'),('R2','west'),('R3','west'),('R4','north'),('R5','south')");
bench('join', `${ROWS.toLocaleString()} 行 × 6 行のハッシュ結合`, () =>
    db.executeQuery('SELECT COUNT(*) FROM f JOIN dim ON f.region = dim.code'), 3);
bench('join', '結合してから集約', () =>
    db.executeQuery('SELECT dim.zone, SUM(f.qty) FROM f JOIN dim ON f.region = dim.code GROUP BY dim.zone'), 3);
bench('join', '相関 EXISTS', () =>
    db.executeQuery('SELECT COUNT(*) FROM f WHERE EXISTS (SELECT 1 FROM dim WHERE dim.code = f.region)'), 3);

// --- 書き換え ---------------------------------------------------------------
if (!JSON_OUT && (!ONLY || ONLY === 'write')) console.log('\n■ 書き換え');
bench('write', '1 行 UPDATE（主キー指定）', () => db.executeQuery(`UPDATE f SET qty = 1 WHERE id = ${Math.floor(ROWS / 3)}`));
bench('write', '1 万行 UPDATE', () => db.executeQuery('UPDATE f SET qty = qty WHERE id <= 10000'), 3);
bench('write', '1 行 INSERT', (() => { let n = ROWS; return () => db.executeQuery(`INSERT INTO f VALUES (${++n},'R1',1,1.0,'2026-01-01','x')`); })());

// --- 入出力 -----------------------------------------------------------------
if (!JSON_OUT && (!ONLY || ONLY === 'io')) console.log('\n■ 入出力');
bench('io', 'exportForIDB（保存の前段）', () => db.exportForIDB(), 3);
{
    const dump = db.exportForIDB();
    bench('io', 'importFromIDB（復元）', () => { const d2 = createDatabase(); d2.importFromIDB(dump); }, 3);
}
bench('io', 'exportSQL（ダンプ文字列）', () => db.exportSQL(), 3);
bench('io', '結果 1 万行を JS のオブジェクト配列で受け取る', () => db.executeQuery('SELECT * FROM f LIMIT 10000'), 3);
bench('io', '結果 2 万行（画面の描画上限と同じ数）', () => db.executeQuery('SELECT * FROM f LIMIT 20000'), 3);

// --- メモリ -----------------------------------------------------------------
if (!ONLY || ONLY === 'memory') {
    if (!JSON_OUT) console.log('\n■ メモリ');
    // 別のプロセスで測る。
    //
    // 同じプロセスで測ると、それまでの計測で作った表が回収されるかどうかに
    // 引きずられて **負の値**まで出た（実際に -66.6MB と出た）。
    // 「空のプロセス」と「表を 1 つ積んだプロセス」の差なら、そのぶれが無い
    const CHILD = join(ROOT, '_bench_mem.mjs');
    const childSrc = `
import { createDatabase } from ${JSON.stringify(join(ROOT, 'index.mjs').replace(/\\/g, '/'))};
const ROWS = ${ROWS};
const WORDS = ${JSON.stringify(WORDS)};
const REGIONS = ${JSON.stringify(REGIONS)};
const collect = () => { if (typeof Bun !== 'undefined' && Bun.gc) Bun.gc(true); else if (global.gc) global.gc(); };
collect();
const before = process.memoryUsage().heapUsed;
const db = createDatabase();
db.executeQuery(${JSON.stringify(CREATE_SQL)});
let buf = [];
for (let i = 1; i <= ROWS; i++) {
    buf.push(\`(\${i},'\${REGIONS[i % 6]}',\${i % 100},\${(i % 1000) / 10},'2026-0\${(i % 9) + 1}-1\${i % 9}','\${WORDS[i % 8]} \${WORDS[(i * 3) % 8]} \${i}')\`);
    if (buf.length === ${CHUNK}) { db.executeQuery('INSERT INTO f VALUES ' + buf.join(',')); buf = []; }
}
if (buf.length) db.executeQuery('INSERT INTO f VALUES ' + buf.join(','));
collect();
const after = process.memoryUsage().heapUsed;
const n = db.executeQuery('SELECT COUNT(*) AS c FROM f').data[0].c;
process.stdout.write(JSON.stringify({ bytes: after - before, rows: n }));
`;
    writeFileSync(CHILD, childSrc);
    let mem = null;
    try {
        const r = spawnSync(process.execPath, [CHILD], { cwd: ROOT, encoding: 'utf8' });
        if (r.status === 0) mem = JSON.parse(r.stdout);
    } finally {
        try { unlinkSync(CHILD); } catch (e) { /* 消せなくても数字は変わらない */ }
    }
    if (!mem || mem.rows !== ROWS) {
        if (!JSON_OUT) console.log('  （測れませんでした）');
    } else {
        const bytes = mem.bytes;
        const cols = 6;
        const floor = ROWS * cols * 12;   // Float64Array + Uint32Array の下限
        results.push({ group: 'memory', name: `${ROWS.toLocaleString()} 行 6 列の占有`,
                       bytes, perRow: bytes / ROWS, typedArrayFloor: floor });
        if (!JSON_OUT) {
            console.log(`  ${`${ROWS.toLocaleString()} 行 6 列の占有`.padEnd(46)} ${(bytes / 1024 / 1024).toFixed(1).padStart(9)} MB   `
                + `(1 行あたり ${Math.round(bytes / ROWS)} バイト)`);
            console.log(`  ${'うち型付き配列の下限（行 × 列 × 12B）'.padEnd(46)} ${(floor / 1024 / 1024).toFixed(1).padStart(9)} MB`);
            console.log(`  ${'差（文字列プールと索引）'.padEnd(46)} ${((bytes - floor) / 1024 / 1024).toFixed(1).padStart(9)} MB`);
        }
    }
}

// --- まとめ -----------------------------------------------------------------
if (JSON_OUT) {
    console.log(JSON.stringify({ env, results }, null, 2));
} else {
    console.log('\n読み方: どれも「同じ問い合わせを複数回流した中央値」です。');
    console.log('        この数字は上に出ている機械のもので、環境が違えば変わります。');
    console.log('        README へ引用するときは、必ず環境も一緒に書いてください。');
}
