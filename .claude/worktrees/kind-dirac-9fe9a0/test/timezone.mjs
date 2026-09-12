// 日付・時刻の答えが、動かす端末の時間帯に左右されないことを見る。
// `bun test/timezone.mjs`
//
// 53,413 件の検査はすべて 1 つの時間帯（作者の Asia/Tokyo）で回っている。
// ブラウザで動くデータベースなので、利用者の端末は世界中の時間帯にある。
// `new Date('2026-01-01')` は UTC として読まれるのに、getFullYear() などは
// 端末の時間帯で答える——この食い違いを踏むと、UTC より西の端末では
// 「1 月 1 日」が 12 月 31 日として集計され、月次の締めが 1 日ずれる。
//
// ここでは同じ式を 6 つの時間帯で評価し、**答えが 1 文字でも違ったら落とす**。
// 正しい値そのものは既存のスイートが見ているので、ここが見るのは一致だけ。
import { spawnSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// UTC を挟んで東西に振る。半端なオフセット（+05:30 / +05:45）と、
// 日付変更線の両側（-11 / +14）を入れる
const ZONES = [
    'UTC',
    'Asia/Tokyo',            // +09:00
    'America/Los_Angeles',   // -08:00 / -07:00（夏時間あり）
    'Pacific/Kiritimati',    // +14:00（世界でいちばん進む）
    'Pacific/Midway',        // -11:00
    'Asia/Kathmandu',        // +05:45（45 分ずれ）
];

// 端末の時間帯で答えが変わりうる式だけを並べる。
// NOW() のような「今」を返すものは当然変わるので入れない
const EXPRS = [
    "DATE '2026-01-01'",
    "CAST('2026-01-01' AS DATE)",
    "TIMESTAMP '2026-01-01 00:00:00'",
    "YEAR(DATE '2026-01-01')",
    "MONTH(DATE '2026-01-01')",
    "DAY(DATE '2026-01-01')",
    "DAY(DATE '2025-12-31')",
    "YEAR(TIMESTAMP '2026-01-01 00:00:00')",
    "DAY(TIMESTAMP '2026-01-01 00:00:00')",
    "HOUR(TIMESTAMP '2026-01-01 00:00:00')",
    "DAYOFWEEK(DATE '2026-01-01')",
    "DAYOFYEAR(DATE '2026-01-01')",
    "DAYNAME(DATE '2026-01-01')",
    "MONTHNAME(DATE '2026-01-01')",
    "QUARTER(DATE '2026-01-01')",
    "WEEK(DATE '2026-01-01')",
    "WEEKOFYEAR(DATE '2026-01-01')",
    "WEEKDAY(DATE '2026-01-01')",
    "LAST_DAY(DATE '2026-02-05')",
    "DATEDIFF('2026-03-05', '2026-03-01')",
    "DATEDIFF('2026-01-01', '2025-12-31')",
    "DATE_ADD(DATE '2026-01-31', INTERVAL 1 MONTH)",
    "DATE_SUB(DATE '2026-03-01', INTERVAL 1 DAY)",
    "DATE_ADD(TIMESTAMP '2026-01-01 00:00:00', INTERVAL 1 HOUR)",
    "TIMESTAMPDIFF(DAY, '2026-01-01', '2026-03-01')",
    "TIMESTAMPADD(MONTH, 2, '2026-01-31')",
    "EXTRACT(DAY FROM DATE '2026-03-05')",
    "EXTRACT(DAY FROM TIMESTAMP '2026-03-05 00:00:00')",
    "EXTRACT(EPOCH FROM TIMESTAMP '2026-01-01 00:00:00')",
    "DATE_TRUNC('month', TIMESTAMP '2026-03-05 12:34:56')",
    "DATE_TRUNC('day', TIMESTAMP '2026-03-05 12:34:56')",
    "DATE_FORMAT(DATE '2026-01-01', '%Y-%m-%d')",
    "DATE_FORMAT(TIMESTAMP '2026-01-01 00:00:00', '%Y-%m-%d %H:%i:%s')",
    "STR_TO_DATE('01/01/2026', '%d/%m/%Y')",
    "UNIX_TIMESTAMP('2026-01-01 00:00:00')",
    "FROM_UNIXTIME(UNIX_TIMESTAMP('2026-03-05 00:00:00'))",
    "FROM_UNIXTIME(0)",
    "TO_DAYS('2026-01-01')",
    "FROM_DAYS(TO_DAYS('2026-01-01'))",
    "MAKEDATE(2026, 1)",
    "MAKETIME(1, 2, 3)",
    "SEC_TO_TIME(3661)",
    "TIME_TO_SEC('01:01:01')",
    "JULIAN_DAY('2026-01-01')",
    "YEARWEEK('2026-01-01')",
    "PERIOD_ADD(202601, 1)",
    "PERIOD_DIFF(202601, 202512)",
    "ADD_MONTHS(DATE '2026-01-31', 1)",
    "MONTHS_BETWEEN('2026-03-01', '2026-01-01')",
    "NEXT_DAY(DATE '2026-01-01', 'Monday')",
    "CONVERT_TZ('2026-01-01 00:00:00', '+00:00', '+09:00')",
    "TIMESTAMP '2026-01-01 00:00:00' AT TIME ZONE '+09:00'",
    "DATE '2026-01-01' = '2026-01-01'",
    "TIMESTAMP '2026-01-01 00:00:00' = '2026-01-01 00:00:00'",
    "DATE '2026-01-01' < DATE '2026-01-02'",
    "AGE(TIMESTAMP '2026-03-01 00:00:00', TIMESTAMP '2026-01-01 00:00:00')",
    "DATE_BIN('1 day', TIMESTAMP '2026-03-05 12:34:56', TIMESTAMP '2026-01-01 00:00:00')",
];

// 子プロセスで走らせる本体。時間帯だけを変えて同じものを流す
const CHILD = join(ROOT, '_tz_child.mjs');
const childSrc = `
import { createDatabase } from '${JSON.stringify(join(ROOT, 'index.mjs')).slice(1, -1).replace(/\\\\/g, '/')}';
const EXPRS = ${JSON.stringify(EXPRS)};
const db = createDatabase();
// 行に載せた形でも同じか見る（列の型づけを通る経路が別なので）
db.executeQuery("CREATE TABLE tz (d DATE, ts TIMESTAMP)");
db.executeQuery("INSERT INTO tz VALUES ('2026-01-01', '2026-01-01 00:00:00'), ('2025-12-31', '2025-12-31 23:59:59')");
const out = {};
for (const e of EXPRS) {
    const r = db.executeQuery('SELECT ' + e + ' AS r');
    out[e] = r.error ? 'ERR ' + r.error : JSON.stringify(r.data[0].r);
}
for (const [name, sql] of [
    ['col YEAR',      'SELECT YEAR(d) AS r FROM tz ORDER BY d'],
    ['col DAY',       'SELECT DAY(d) AS r FROM tz ORDER BY d'],
    ['col ts HOUR',   'SELECT HOUR(ts) AS r FROM tz ORDER BY ts'],
    ['col round-trip','SELECT d AS r FROM tz ORDER BY d'],
    ['col ts trip',   'SELECT ts AS r FROM tz ORDER BY ts'],
    ['col DATEDIFF',  "SELECT DATEDIFF(d, '2026-01-01') AS r FROM tz ORDER BY d"],
    ['col group',     "SELECT YEAR(d) AS y, COUNT(*) AS c FROM tz GROUP BY YEAR(d) ORDER BY y"],
]) {
    const r = db.executeQuery(sql);
    out[name] = r.error ? 'ERR ' + r.error : JSON.stringify(r.data);
}
process.stdout.write(JSON.stringify(out));
`;
writeFileSync(CHILD, childSrc);

const results = {};
try {
    for (const tz of ZONES) {
        const r = spawnSync('bun', [CHILD], {
            cwd: ROOT,
            env: { ...process.env, TZ: tz },
            encoding: 'utf8',
        });
        if (r.status !== 0) {
            console.error(`ERROR: ${tz} で子プロセスが落ちました。`);
            console.error(r.stderr || r.stdout);
            process.exit(2);
        }
        results[tz] = JSON.parse(r.stdout);
    }
} finally {
    try { unlinkSync(CHILD); } catch (e) { /* 消せなくても検査の結果は変わらない */ }
}

const base = ZONES[0];
const keys = Object.keys(results[base]);
const diffs = [];
for (const k of keys) {
    const want = results[base][k];
    for (const tz of ZONES.slice(1)) {
        const got = results[tz][k];
        if (got !== want) diffs.push({ expr: k, base: `${base}=${want}`, other: `${tz}=${got}` });
    }
}

const checks = keys.length * (ZONES.length - 1);
if (diffs.length === 0) {
    console.log(`timezone: ${keys.length} 式 × ${ZONES.length} 時間帯 = ${checks} 通り / 不一致 0 件`);
    console.log(`          (${ZONES.join(', ')})`);
} else {
    console.error(`timezone: ${checks} 通り中 ${diffs.length} 件が時間帯で変わります`);
    for (const d of diffs.slice(0, 40)) {
        console.error(`  ${d.expr}`);
        console.error(`      ${d.base}`);
        console.error(`      ${d.other}`);
    }
    if (diffs.length > 40) console.error(`  ... 他 ${diffs.length - 40} 件`);
    process.exit(1);
}
