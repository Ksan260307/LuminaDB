// npm から入れた人が最初に触る面だけを見る。`bun test/esm-smoke.mjs`
//
// 53,413 件の検査はすべて `<script>` で読み込んだエンジンを見ていて、
// **生成物（dist/）と入口（index.mjs / index.cjs）を通らない**。
// そのせいで v1.53 で 2 つ通り抜けた:
//
//   ・js/engine/engine-params.js を LuminaDB.html に並べ忘れた（実ブラウザ検査が拾った）
//   ・createDatabase() で見本の表を落とすとき tables 辞書を差し替えてしまい、
//     相関サブクエリ用の非列挙の後方参照が外れて EXISTS が黙って 0 行になった
//     （乱択が拾った。SQL スイートは緑のままだった）
//
// どちらも「配る形でだけ壊れる」種類なので、その形で触る検査をここに置く。
import { createDatabase, DatabaseEngine, Table, LUMINA_VERSION } from '../index.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
const fails = [];

const eq = (name, got, want) => {
    const g = JSON.stringify(got), w = JSON.stringify(want);
    if (g === w) pass++;
    else fails.push(`${name}\n    got  ${g}\n    want ${w}`);
};
const ok = (name, cond, detail = '') => {
    if (cond) pass++; else fails.push(`${name}${detail ? '\n    ' + detail : ''}`);
};

// --- 入口がそろっている ---------------------------------------------------
ok('createDatabase がある', typeof createDatabase === 'function');
ok('DatabaseEngine がある', typeof DatabaseEngine === 'function');
ok('Table がある', typeof Table === 'function');
const pkgVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
eq('版数が package.json と揃っている', LUMINA_VERSION, pkgVersion);

// --- 空で始まる -----------------------------------------------------------
// 画面は見本の 3 表を持って始まるが、部品として使う側には入らない
eq('既定は表が無い', Object.keys(createDatabase().tables), []);
eq('sampleData: true で 3 表', Object.keys(createDatabase({ sampleData: true }).tables),
    ['users', 'products', 'orders']);
{
    const db = createDatabase();
    const r = db.executeQuery('CREATE TABLE users (id INT, name TEXT)');
    ok('自分の users を作れる', !r.error, r.error || '');
}

// --- 値の渡し方（js/api/api.js を通らない経路） ----------------------------
const db = createDatabase();
db.executeQuery('CREATE TABLE t (id INT, s TEXT)');
db.executeQuery("INSERT INTO t VALUES (1,'a'),(2,'b'),(3,'c')");

eq('位置指定', db.query('SELECT id FROM t WHERE id = ?', [2]).data, [{ id: 2 }]);
eq('名前指定', db.query('SELECT id FROM t WHERE id = :id', { id: 3 }).data, [{ id: 3 }]);
eq('@名前', db.query('SELECT id FROM t WHERE id = @id', { id: 1 }).data, [{ id: 1 }]);
eq('IN に配列', db.query('SELECT id FROM t WHERE id IN (:ids)', { ids: [1, 3] }).data, [{ id: 1 }, { id: 3 }]);
eq('空配列は 0 行', db.query('SELECT id FROM t WHERE id IN (:ids)', { ids: [] }).data, []);
eq('注入されない', db.query('SELECT id FROM t WHERE s = ?', ["a' OR '1'='1"]).data, []);
eq('引用符を含む値', db.query('SELECT id FROM t WHERE s = ?', ["a'b"]).data, []);
ok('渡せない型は断る', !!db.query('SELECT * FROM t WHERE id = ?', [{}]).error);
// 位置指定と名前指定は混ぜられない。混ぜたときに何が悪いのか名指しするか
{
    const mixed1 = db.query('SELECT id FROM t WHERE id = ? AND s = :s', [1]);
    const mixed2 = db.query('SELECT id FROM t WHERE id = :id AND s = ?', { id: 1 });
    ok('? と :name を混ぜたら断る（位置→名前）', !!mixed1.error && mixed1.error.includes('mixes'), mixed1.error || '');
    ok('? と :name を混ぜたら断る（名前→位置）', !!mixed2.error && mixed2.error.includes('mixes'), mixed2.error || '');
}
// 文字列リテラルの中の ? / :name は取り違えない
eq('文字列の中の ? は素通り', db.query("SELECT id FROM t WHERE s = 'a?b' OR id = :id", { id: 1 }).data, [{ id: 1 }]);
eq("文字列の中の :name は素通り", db.query("SELECT id FROM t WHERE s <> ':x' AND id = ?", [1]).data, [{ id: 1 }]);
// 同じ名前を何度でも使える / 使わなかった名前は無視する
eq('同じ名前を 2 回', db.query('SELECT :a AS x, :a AS y', { a: 7 }).data, [{ x: 7, y: 7 }]);
eq('使わない名前は無視', db.query('SELECT :a AS x', { a: 7, unused: 1 }).data, [{ x: 7 }]);
// PostgreSQL のキャスト演算子は名前付きに見えない
eq('a::TEXT は壊れない', db.query('SELECT id::TEXT AS x FROM t WHERE id = :id', { id: 1 }).data, [{ x: '1' }]);
eq('quoteIdent', db.quoteIdent('users'), '"users"');
{
    let threw = false;
    try { db.quoteIdent('users; DROP TABLE t'); } catch (e) { threw = true; }
    ok('quoteIdent は使えない名前を断る', threw);
}
{
    let threw = false;
    try { db.queryOrThrow('SELECT * FROM nope'); } catch (e) { threw = true; }
    ok('queryOrThrow は投げる', threw);
}
ok('query は error を返す（投げない）', !!db.query('SELECT * FROM nope').error);

// --- 相関サブクエリが生きている -------------------------------------------
// tables 辞書に張った非列挙の後方参照が外れると、ここが黙って 0 行になる
{
    const d = createDatabase();
    d.executeQuery('CREATE TABLE o (id INT, g INT)');
    d.executeQuery('CREATE TABLE i (g INT)');
    d.executeQuery('INSERT INTO o VALUES (1,10),(2,20)');
    d.executeQuery('INSERT INTO i VALUES (10)');
    eq('相関 EXISTS', d.executeQuery('SELECT id FROM o WHERE EXISTS (SELECT 1 FROM i WHERE i.g = o.g)').data, [{ id: 1 }]);
    // 辞書を差し替えられても、次の 1 文で張り直す
    d.tables = {};
    d.executeQuery('CREATE TABLE o (id INT, g INT)');
    d.executeQuery('CREATE TABLE i (g INT)');
    d.executeQuery('INSERT INTO o VALUES (1,10),(2,20)');
    d.executeQuery('INSERT INTO i VALUES (10)');
    eq('辞書を差し替えた後の相関 EXISTS',
        d.executeQuery('SELECT id FROM o WHERE EXISTS (SELECT 1 FROM i WHERE i.g = o.g)').data, [{ id: 1 }]);
}

// --- 最小化した生成物と CJS の入口 ----------------------------------------
{
    const min = await import('../dist/luminadb.min.mjs');
    eq('min の版数', min.LUMINA_VERSION, pkgVersion);
    const d = min.createDatabase();
    d.executeQuery('CREATE TABLE t (id INT)');
    d.executeQuery('INSERT INTO t VALUES (1),(2)');
    eq('min で query', d.query('SELECT id FROM t WHERE id = ?', [2]).data, [{ id: 2 }]);
}
{
    const require = createRequire(import.meta.url);
    const cjs = require('../index.cjs');
    eq('require() の版数', cjs.LUMINA_VERSION, pkgVersion);
    const d = cjs.createDatabase();
    d.executeQuery('CREATE TABLE t (id INT)');
    d.executeQuery('INSERT INTO t VALUES (1),(2)');
    eq('require() で query', d.query('SELECT id FROM t WHERE id = ?', [2]).data, [{ id: 2 }]);
}

// --- 結果 -----------------------------------------------------------------
if (fails.length === 0) {
    console.log(`esm-smoke: ${pass} 件 / 失敗 0 件（dist・index.mjs・index.cjs を通した）`);
} else {
    console.error(`esm-smoke: ${pass} 件成功 / ${fails.length} 件失敗`);
    for (const f of fails) console.error('  ' + f);
    process.exit(1);
}
