// 最適化が意味を変えていないことを、乱択の総当たりで確かめる。
//
//   bun test/fuzz.mjs              既定の回数で回す
//   bun test/fuzz.mjs 1000         試行回数を増やす
//   bun test/fuzz.mjs 300 42       種を指定して同じ並びを再現する
//
// なぜ要るか
// ----------
// 既存の 53,400 件は「書いた形」を守るテストで、書いていない形は守らない。
// 結合の押し下げや相関 EXISTS の脱相関のように、**速くするために書き換える**
// 変更は、書いていない形でだけ答えが変わる。そこは例を並べても埋まらないので、
// 素直な参照実装（総当たりの JS）と突き合わせて差が出ないことを見る。
//
// 見ているのは 2 つ:
//   1. 結合   INNER / LEFT / RIGHT / FULL × ON に混ぜた片側条件。
//             ON の条件を WHERE へ移す最適化が、外部結合の意味を壊さないこと
//   2. EXISTS 相関 EXISTS の脱相関（集合への所属で答える）が、
//             条件が増えた形・NULL・別名でも同じ答えを返すこと
//   3. 日付   同じ日を指す複数の書き方（区切り・0 埋めの有無・時刻の有無）が
//             同じ答えになること。`2026/03/01` が UTC 以外の時間帯で前日を
//             返していたのを、例を並べたテストは一度も捕まえられなかった
//   4. 集計   NULL を混ぜた集計・グループ分けが参照実装と一致すること
//
// どちらも NULL を 15% 混ぜる。三値論理はここで壊れるのがいちばん多い。
import { createDatabase } from '../index.mjs';

const TRIALS = Number(process.argv[2]) || 250;
// 種は固定（987654）が既定。同じ結果を出し直せることを優先する。
//   bun test/fuzz.mjs all 12345   種を指定する
//   bun test/fuzz.mjs all random  そのつど変える（CI で回して網を広げる用）
//
// 種を 1 つに固定していたので、その 1 本の乱数列が通る範囲しか見ていなかった。
// v2.0 で作り込んだ「2 回目の式が 1 回目の答えを返す」不具合は、既定の種では
// 一度も当たらず、種を 2 に変えた 1 回目で出た。**種は回すこと。**
//     for s in 1 2 3; do bun test/fuzz.mjs all $s; done
// 落ちたときは種が出力に載るので、その種で再現できる
const seedArg = process.argv[3];
const SEED = seedArg === 'random'
    ? (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff
    : (Number(seedArg) || 987654);
let seed = SEED;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const ri = (n) => Math.floor(rnd() * n);
const lit = (v) => v === null ? 'NULL' : (typeof v === 'number' ? String(v) : `'${v}'`);

let trials = 0, bad = 0;
const fail = (msg) => {
    console.error(msg);
    if (++bad > 5) { console.error('不一致が多いので打ち切ります。'); process.exit(1); }
};

// ---------------------------------------------------------------- 1. 結合
// 参照実装: 結合を素直に総当たりで作る（最適化は一切しない）
function refJoin(A, B, type, onFn) {
    const out = [];
    for (const a of A) {
        let matched = false;
        for (const b of B) if (onFn(a, b)) { matched = true; out.push({ a, b }); }
        if (!matched && (type === 'LEFT' || type === 'FULL')) out.push({ a, b: null });
    }
    if (type === 'RIGHT' || type === 'FULL') {
        for (const b of B) if (!A.some(a => onFn(a, b))) out.push({ a: null, b });
    }
    return out;
}

for (let t = 0; t < TRIALS; t++) {
    const db = createDatabase();
    db.executeQuery('CREATE TABLE a (id INTEGER, k INTEGER, n INTEGER)');
    db.executeQuery('CREATE TABLE b (id INTEGER, k INTEGER, m INTEGER)');
    const NK = 2 + ri(6);
    const mk = (n, f) => Array.from({ length: n }, (_, i) =>
        ({ id: i, k: rnd() < 0.15 ? null : ri(NK), [f]: rnd() < 0.15 ? null : ri(15) }));
    const A = mk(3 + ri(12), 'n'), B = mk(3 + ri(12), 'm');
    db.executeQuery('INSERT INTO a VALUES ' + A.map(r => `(${r.id}, ${lit(r.k)}, ${lit(r.n)})`).join(','));
    db.executeQuery('INSERT INTO b VALUES ' + B.map(r => `(${r.id}, ${lit(r.k)}, ${lit(r.m)})`).join(','));

    const thr = ri(15);
    const shapes = [
        ['左だけの条件', `a.k = b.k AND a.n > ${thr}`,
            (a, b) => a.k !== null && b.k !== null && a.k === b.k && a.n !== null && a.n > thr],
        ['右だけの条件', `a.k = b.k AND b.m > ${thr}`,
            (a, b) => a.k !== null && b.k !== null && a.k === b.k && b.m !== null && b.m > thr],
        ['両側', `a.k = b.k AND a.n > ${thr} AND b.m < ${thr}`,
            (a, b) => a.k !== null && b.k !== null && a.k === b.k && a.n !== null && a.n > thr && b.m !== null && b.m < thr],
        ['等価のみ', 'a.k = b.k',
            (a, b) => a.k !== null && b.k !== null && a.k === b.k]
    ];
    for (const type of ['INNER', 'LEFT', 'RIGHT', 'FULL']) {
        for (const [nm, on, onFn] of shapes) {
            trials++;
            const sql = `SELECT a.id AS aid, b.id AS bid FROM a ${type} JOIN b ON ${on} ORDER BY aid, bid`;
            const r = db.executeQuery(sql);
            if (r.error) { fail(`[join t${t} ${type}/${nm}] ERROR ${r.error}\n  ${sql}`); continue; }
            const got = r.data.map(x => `${x.aid}:${x.bid}`).sort().join(' ');
            const exp = refJoin(A, B, type, onFn)
                .map(x => `${x.a ? x.a.id : null}:${x.b ? x.b.id : null}`).sort().join(' ');
            if (got !== exp) fail(`[join t${t} ${type}/${nm}] 不一致\n  ${sql}\n  got ${got}\n  exp ${exp}`);
        }
    }
}

// ------------------------------------------------------------- 2. 相関 EXISTS
for (let t = 0; t < TRIALS; t++) {
    const db = createDatabase();
    db.executeQuery('CREATE TABLE o (id INTEGER, g INTEGER, v REAL, s TEXT)');
    db.executeQuery('CREATE TABLE i (id INTEGER, g INTEGER, v REAL, s TEXT)');
    const NG = 3 + ri(20);
    const mk = (n) => Array.from({ length: n }, (_, k) => ({
        id: k,
        g: rnd() < 0.15 ? null : ri(NG),
        v: rnd() < 0.15 ? null : ri(20),
        s: rnd() < 0.15 ? null : 'a' + ri(5)
    }));
    const O = mk(5 + ri(40)), I = mk(5 + ri(40));
    for (const [tb, rows] of [['o', O], ['i', I]]) {
        db.executeQuery(`INSERT INTO ${tb} VALUES `
            + rows.map(r => `(${r.id}, ${lit(r.g)}, ${lit(r.v)}, ${lit(r.s)})`).join(','));
    }
    const thr = ri(20), sv = 'a' + ri(5);
    // 相関の等値は「両辺が NULL でない」ときだけ真（NULL = NULL は真にならない）
    const eq = (r, o) => r.g !== null && o.g !== null && r.g === o.g;
    const variants = [
        ['等価のみ', 'EXISTS (SELECT 1 FROM i WHERE i.g = o.g)', (r, o) => eq(r, o)],
        ['数値条件', `EXISTS (SELECT 1 FROM i WHERE i.g = o.g AND i.v > ${thr})`, (r, o) => eq(r, o) && r.v !== null && r.v > thr],
        ['文字列条件', `EXISTS (SELECT 1 FROM i WHERE i.g = o.g AND i.s = '${sv}')`, (r, o) => eq(r, o) && r.s === sv],
        ['BETWEEN', `EXISTS (SELECT 1 FROM i WHERE i.g = o.g AND i.v BETWEEN 3 AND ${3 + thr})`, (r, o) => eq(r, o) && r.v !== null && r.v >= 3 && r.v <= 3 + thr],
        ['IS NOT NULL', 'EXISTS (SELECT 1 FROM i WHERE i.g = o.g AND i.s IS NOT NULL)', (r, o) => eq(r, o) && r.s !== null],
        ['不等号', `EXISTS (SELECT 1 FROM i WHERE i.g = o.g AND i.v <> ${thr})`, (r, o) => eq(r, o) && r.v !== null && r.v !== thr],
        ['別名', `EXISTS (SELECT 1 FROM i y WHERE y.g = o.g AND y.v < ${thr})`, (r, o) => eq(r, o) && r.v !== null && r.v < thr],
        ['内側の列どうし', 'EXISTS (SELECT 1 FROM i WHERE i.g = o.g AND i.v > i.id)', (r, o) => eq(r, o) && r.v !== null && r.v > r.id],
        ['OR（脱相関の対象外）', 'EXISTS (SELECT 1 FROM i WHERE i.g = o.g OR i.v > 18)', (r, o) => eq(r, o) || (r.v !== null && r.v > 18)]
    ];
    for (const [nm, pred, inner] of variants) {
        for (const neg of [false, true]) {
            trials++;
            const sql = `SELECT id FROM o WHERE ${neg ? 'NOT ' : ''}${pred} ORDER BY id`;
            const r = db.executeQuery(sql);
            if (r.error) { fail(`[exists t${t} ${nm}${neg ? '/NOT' : ''}] ERROR ${r.error}\n  ${sql}`); continue; }
            const got = r.data.map(x => x.id).join(',');
            const exp = O.filter(o => I.some(x => inner(x, o)) !== neg).map(o => o.id).join(',');
            if (got !== exp) fail(`[exists t${t} ${nm}${neg ? '/NOT' : ''}] 不一致\n  ${sql}\n  got ${got}\n  exp ${exp}`);
        }
    }
}


// --------------------------------------------------------- 3. 日付の解析と書式
//
// `DATE('2026/03/01')` が UTC 以外のすべての時間帯で前日を返していた。
// 例を並べたテストは 0 埋めの ISO しか書いていなかったので、一度も当たらなかった。
// 「同じ日を指す複数の書き方が、同じ答えになる」ことを総当たりで見る。
// TZ 環境変数を変えて回すと、時間帯依存の取りこぼしも捕まえられる:
//     TZ=Asia/Tokyo bun test/fuzz.mjs
{
    const db = createDatabase();
    const two = (n) => String(n).padStart(2, '0');
    for (let t = 0; t < TRIALS; t++) {
        const y = 1970 + ri(80), m = 1 + ri(12);
        const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const d = 1 + ri(dim);
        const iso = `${y}-${two(m)}-${two(d)}`;
        // 同じ日を指す書き方（区切りと 0 埋めの有無）
        const forms = [
            iso,
            `${y}/${two(m)}/${two(d)}`,
            `${y}-${m}-${d}`,
            `${y}/${m}/${d}`,
            `${iso} 00:00:00`,
            `${iso}T00:00:00Z`
        ];
        for (const f of forms) {
            trials++;
            const r = db.executeQuery(`SELECT DATE('${f}') AS d, YEAR('${f}') AS y, MONTH('${f}') AS m, DAY('${f}') AS dd`);
            if (r.error) { fail(`[date] ${f}: ERROR ${r.error}`); continue; }
            const got = r.data[0];
            if (String(got.d).slice(0, 10) !== iso || got.y !== y || got.m !== m || got.dd !== d) {
                fail(`[date] ${f} → ${JSON.stringify(got)} / 期待 ${iso}`);
            }
        }
        // 加減算と差
        trials++;
        const days = ri(400);
        const base = Date.UTC(y, m - 1, d);
        const want = new Date(base + days * 86400000);
        const wantIso = `${want.getUTCFullYear()}-${two(want.getUTCMonth() + 1)}-${two(want.getUTCDate())}`;
        const r2 = db.executeQuery(`SELECT DATE(DATE_ADD(DATE('${iso}'), INTERVAL ${days} DAY)) AS d, `
            + `DATEDIFF(DATE('${wantIso}'), DATE('${iso}')) AS n`);
        if (r2.error) fail(`[date add] ${iso}+${days}: ERROR ${r2.error}`);
        else if (String(r2.data[0].d).slice(0, 10) !== wantIso || r2.data[0].n !== days) {
            fail(`[date add] ${iso} + ${days} → ${JSON.stringify(r2.data[0])} / 期待 ${wantIso} / ${days}`);
        }
    }
}

// ------------------------------------------------------------- 4. 集計と NULL
//
// 参照実装と突き合わせる。NULL を 20% 混ぜて、
// 「NULL は数えない」「グループの切り方」「空集合」の 3 つを見る。
// 空集合の SUM / AVG が 0 になるのは**この方言の決まり**（docs/DIVERGENCES.md）なので、
// 参照側もそれに合わせてある — 標準へ寄せるならここも一緒に変えること
{
    for (let t = 0; t < TRIALS; t++) {
        const db = createDatabase();
        db.executeQuery('CREATE TABLE a (g INTEGER, v REAL)');
        const NG = 1 + ri(5);
        const rows = Array.from({ length: 1 + ri(25) }, () => ({
            g: rnd() < 0.2 ? null : ri(NG),
            v: rnd() < 0.2 ? null : (ri(200) - 100) / 4
        }));
        db.executeQuery('INSERT INTO a VALUES ' + rows.map(r => `(${lit(r.g)}, ${lit(r.v)})`).join(','));

        const nn = (rs) => rs.map(r => r.v).filter(v => v !== null);
        const near = (x, y) => (x === null && y === null) || (Math.abs(Number(x) - Number(y)) < 1e-9);

        // 全体
        trials++;
        const all = db.executeQuery('SELECT COUNT(*) c, COUNT(v) cv, SUM(v) s, AVG(v) av, MIN(v) mn, MAX(v) mx FROM a');
        if (all.error) fail(`[agg] ERROR ${all.error}`);
        else {
            const x = all.data[0], k = nn(rows);
            const wantSum = k.reduce((p, q) => p + q, 0);          // 空なら 0（この方言の決まり）
            const wantAvg = k.length ? wantSum / k.length : 0;
            if (x.c !== rows.length || x.cv !== k.length || !near(x.s, wantSum) || !near(x.av, wantAvg)
                || !near(x.mn, k.length ? Math.min(...k) : null) || !near(x.mx, k.length ? Math.max(...k) : null)) {
                fail(`[agg] ${JSON.stringify(x)} / 期待 c=${rows.length} cv=${k.length} s=${wantSum}`);
            }
        }

        // グループごと（NULL のグループも 1 つ）
        trials++;
        const gr = db.executeQuery('SELECT g, COUNT(*) c, SUM(v) s FROM a GROUP BY g');
        if (gr.error) fail(`[group] ERROR ${gr.error}`);
        else {
            const byG = new Map();
            for (const r of rows) {
                const key = r.g === null ? 'N' : r.g;
                if (!byG.has(key)) byG.set(key, []);
                byG.get(key).push(r);
            }
            if (gr.data.length !== byG.size) fail(`[group] ${gr.data.length} グループ / 期待 ${byG.size}`);
            else for (const row of gr.data) {
                const src = byG.get(row.g === null ? 'N' : row.g);
                if (!src) { fail(`[group] 余分なグループ ${row.g}`); break; }
                const k = nn(src);
                if (row.c !== src.length || !near(row.s, k.reduce((p, q) => p + q, 0))) {
                    fail(`[group] g=${row.g} c=${row.c}/${src.length} s=${row.s}`);
                    break;
                }
            }
        }
    }
}

console.log(`fuzz: ${trials.toLocaleString()} 通り検証 / 不一致 ${bad} 件（種 ${SEED}）`);
if (bad > 0) console.error(`同じものを出し直すには: bun test/fuzz.mjs ${process.argv[2] || 'all'} ${SEED}`);
process.exit(bad ? 1 : 0);
