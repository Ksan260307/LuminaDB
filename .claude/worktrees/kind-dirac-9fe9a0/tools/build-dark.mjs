// ============================================================================
// css/dark.css を組み立てる（暗い配色を、生成済み Tailwind から機械的に導く）
//
// 画面のマークアップには `bg-white` `text-gray-800` のような Tailwind の
// ユーティリティが直接書いてある。暗い配色を足す普通のやり方は、その全部に
// `dark:bg-gray-900` を併記することだが、この作りでは筋が悪い:
//
//   ・クラス名は LuminaDB.html だけでなく results.js / table-tree.js /
//     help.js のテンプレートリテラルにも散っている。付け漏らしても
//     **その要素だけ明るいまま**になり、暗い画面の中では見落とす。
//   ・併記すると 1 要素あたりのクラスが倍になり、読む側の負担が増える。
//   ・新しい画面を足すたびに二重に書く手間が増え続ける。
//
// ここでは逆向きに解く。**生成済みの css/tailwind.css を読み、色を宣言して
// いる規則だけを取り出して、暗い側の値へ写した写しを作る**。
// 出力の各規則は `:root[data-theme="dark"]` を前置してあるので、
//   ・詳細度が必ず元の規則より高い（順序に依存せず勝つ）
//   ・`hover:` `focus:` `disabled:` の変種も、選択子を前置するだけで一緒に付いてくる
//   ・マークアップは 1 文字も変えなくてよい
// という性質になる。取りこぼしは原理的に起きない（元に無い色は画面にも出ない）。
//
//   bun tools/build-dark.mjs           生成し直す（網もブラウザも要らない）
//   bun tools/build-dark.mjs --check   ずれていないかだけ見る（CI 向け・終了コード 1）
//
// css/tailwind.css を作り直したら、必ずこちらも回すこと。
// ----------------------------------------------------------------------------
// 【設計】明→暗の写し方は「役割ごと」に分ける
//
// 同じ gray-800 でも、背景色としては「暗い面」、文字色としては「濃い字」で、
// 反転のさせ方が正反対になる。実際 console パネルは bg-gray-900 の上に
// text-gray-100 を載せており、両方を素朴に反転すると**明るい背景に白文字**という
// 読めない組み合わせになる。だから宣言のプロパティを見て、
//   background-color → 面のランプへ写す（暗いものは暗いまま）
//   color            → 文字のランプへ写す（濃い字だけ明るく、元から明るい字は据え置き）
//   border-color     → 罫線のランプへ写す（面より少し明るく）
// と別々に扱う。
// ============================================================================
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'css', 'tailwind.css');
const OUT = join(ROOT, 'css', 'dark.css');

// ---------------------------------------------------------------------------
// Tailwind 3.4 の配色表（使っている色相だけ）。rgb -> {hue, shade} を引くために持つ
// ---------------------------------------------------------------------------
const PALETTE = {
  slate:   [[248,250,252],[241,245,249],[226,232,240],[203,213,225],[148,163,184],[100,116,139],[71,85,105],[51,65,85],[30,41,59],[15,23,42],[2,6,23]],
  gray:    [[249,250,251],[243,244,246],[229,231,235],[209,213,219],[156,163,175],[107,114,128],[75,85,99],[55,65,81],[31,41,55],[17,24,39],[3,7,18]],
  zinc:    [[250,250,250],[244,244,245],[228,228,231],[212,212,216],[161,161,170],[113,113,122],[82,82,91],[63,63,70],[39,39,42],[24,24,27],[9,9,11]],
  red:     [[254,242,242],[254,226,226],[254,202,202],[252,165,165],[248,113,113],[239,68,68],[220,38,38],[185,28,28],[153,27,27],[127,29,29],[69,10,10]],
  orange:  [[255,247,237],[255,237,213],[254,215,170],[253,186,116],[251,146,60],[249,115,22],[234,88,12],[194,65,12],[154,52,18],[124,45,18],[67,20,7]],
  amber:   [[255,251,235],[254,243,199],[253,230,138],[252,211,77],[251,191,36],[245,158,11],[217,119,6],[180,83,9],[146,64,14],[120,53,15],[69,26,3]],
  yellow:  [[254,252,232],[254,249,195],[254,240,138],[253,224,71],[250,204,21],[234,179,8],[202,138,4],[161,98,7],[133,77,14],[113,63,18],[66,32,6]],
  green:   [[240,253,244],[220,252,231],[187,247,208],[134,239,172],[74,222,128],[34,197,94],[22,163,74],[21,128,61],[22,101,52],[20,83,45],[5,46,22]],
  emerald: [[236,253,245],[209,250,229],[167,243,208],[110,231,183],[52,211,153],[16,185,129],[5,150,105],[4,120,87],[6,95,70],[6,78,59],[2,44,34]],
  teal:    [[240,253,250],[204,251,241],[153,246,228],[94,234,212],[45,212,191],[20,184,166],[13,148,136],[15,118,110],[17,94,89],[19,78,74],[4,47,46]],
  cyan:    [[236,254,255],[207,250,254],[165,243,252],[103,232,249],[34,211,238],[6,182,212],[8,145,178],[14,116,144],[21,94,117],[22,78,99],[8,51,68]],
  sky:     [[240,249,255],[224,242,254],[186,230,253],[125,211,252],[56,189,248],[14,165,233],[2,132,199],[3,105,161],[7,89,133],[12,74,110],[8,47,73]],
  blue:    [[239,246,255],[219,234,254],[191,219,254],[147,197,253],[96,165,250],[59,130,246],[37,99,235],[29,78,216],[30,64,175],[30,58,138],[23,37,84]],
  indigo:  [[238,242,255],[224,231,255],[199,210,254],[165,180,252],[129,140,248],[99,102,241],[79,70,229],[67,56,202],[55,48,163],[49,46,129],[30,27,75]],
  violet:  [[245,243,255],[237,233,254],[221,214,254],[196,181,253],[167,139,250],[139,92,246],[124,58,237],[109,40,217],[91,33,182],[76,29,149],[46,16,101]],
  purple:  [[250,245,255],[243,232,255],[233,213,255],[216,180,254],[192,132,252],[168,85,247],[147,51,234],[126,34,206],[107,33,168],[88,28,135],[59,7,100]],
  pink:    [[253,242,248],[252,231,243],[251,207,232],[249,168,212],[244,114,182],[236,72,153],[219,39,119],[190,24,93],[157,23,77],[131,24,67],[80,7,36]],
};
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const NEUTRALS = new Set(['slate', 'gray', 'zinc']);

// rgb 三つ組 -> 'hue-shade'。同じ値を持つ色相は無いので単純な逆引きで足りる
const BY_RGB = new Map();
for (const [hue, ramp] of Object.entries(PALETTE)) {
  ramp.forEach((rgb, i) => {
    const k = rgb.join(',');
    if (!BY_RGB.has(k)) BY_RGB.set(k, { hue, shade: SHADES[i] });
  });
}
BY_RGB.set('255,255,255', { hue: 'white', shade: 0 });
BY_RGB.set('0,0,0', { hue: 'black', shade: 1000 });

const hex = (r, g, b) => [r, g, b];
const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// 面のランプ。GitHub の暗い配色に近い、青みを持った黒〜灰。
// 「ページ地 < カード面 < ツールバー」の順に明るくして、明るい側と同じ段差を保つ
const SURFACE = {
  page:  hex(13, 17, 23),    // bg-gray-50  … 本文の地
  card:  hex(22, 27, 34),    // bg-white    … サイドバー・カード・結果表
  bar:   hex(28, 33, 41),    // bg-gray-100 … ツールバー・列見出し
  sunk:  hex(38, 44, 54),    // bg-gray-200 … 押し込み・区切り
  raise: hex(48, 54, 61),    // bg-gray-300
};

// 背景色の写し先。明るい 5 段は面のランプへ、暗い 3 段は暗いまま少し持ち上げる
// （console のパネルは明るい配色でも暗いので、反転させると読めなくなる）
const BG_NEUTRAL = {
  0:   SURFACE.card,      // white
  50:  SURFACE.page,
  100: SURFACE.bar,
  200: SURFACE.sunk,
  300: SURFACE.raise,
  400: hex(61, 68, 77),
  500: hex(74, 81, 91),
  600: hex(51, 59, 69),
  700: hex(38, 44, 54),
  800: hex(27, 32, 41),
  900: hex(18, 22, 28),
  950: hex(9, 12, 16),
  1000: hex(0, 0, 0),     // black
};

// 文字色の写し先。gray-400 より濃い字だけ明るくし、
// 元から明るい字（暗い面の上に載っている）は据え置く
const FG_NEUTRAL = {
  400: hex(139, 148, 158),
  500: hex(145, 152, 161),
  600: hex(177, 186, 196),
  700: hex(201, 209, 217),
  800: hex(230, 237, 243),
  900: hex(240, 246, 252),
  950: hex(246, 250, 253),
  1000: hex(230, 237, 243),   // black
};

// 罫線の写し先。面より一段明るくしないと、暗い地の上で消える
const BORDER_NEUTRAL = {
  0:   hex(48, 54, 61),   // white
  50:  hex(30, 35, 43),
  100: hex(33, 38, 45),
  200: hex(42, 48, 56),
  300: hex(58, 66, 76),
  400: hex(72, 80, 90),
  500: hex(86, 94, 104),
  600: hex(64, 72, 82),
  700: hex(48, 54, 61),
  800: hex(40, 46, 54),
  900: hex(32, 38, 46),
  950: hex(24, 28, 34),
  1000: hex(48, 54, 61),
};

// 色付きの淡い地（bg-blue-50 など）は、その色相の 500 を面へ溶かして作る。
// hue-950 をそのまま使うと色相ごとに明度がばらつくので、混ぜる比率で揃える
const TINT_MIX = { 50: 0.13, 100: 0.20, 200: 0.28, 300: 0.36 };
// 淡い罫線（border-blue-200 など）は地より濃いめに混ぜる
const TINT_BORDER_MIX = { 50: 0.26, 100: 0.34, 200: 0.44, 300: 0.54 };
// 濃い字（text-blue-700 など）は明るい側の段へ寄せる
const FG_ACCENT_SHIFT = { 500: 400, 600: 400, 700: 400, 800: 300, 900: 300, 950: 300 };

function accentRgb(hue, shade) {
  const i = SHADES.indexOf(shade);
  return i === -1 ? null : PALETTE[hue][i];
}

// role: 'bg' | 'fg' | 'border'
function mapColor(rgb, role) {
  const found = BY_RGB.get(rgb.join(','));
  if (!found) return null;
  const { hue, shade } = found;
  const neutral = NEUTRALS.has(hue) || hue === 'white' || hue === 'black';

  if (role === 'bg') {
    if (neutral) return BG_NEUTRAL[shade] || null;
    if (TINT_MIX[shade] !== undefined) return blend(SURFACE.card, accentRgb(hue, 500), TINT_MIX[shade]);
    return null;   // 400 以上の強い地色（ボタン等）はそのままでよい
  }
  if (role === 'fg') {
    if (neutral) return FG_NEUTRAL[shade] || null;   // 50〜300 は据え置き
    const to = FG_ACCENT_SHIFT[shade];
    return to === undefined ? null : accentRgb(hue, to);
  }
  if (role === 'border') {
    if (neutral) return BORDER_NEUTRAL[shade] || null;
    if (TINT_BORDER_MIX[shade] !== undefined) return blend(SURFACE.card, accentRgb(hue, 500), TINT_BORDER_MIX[shade]);
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 宣言の書き換え
// ---------------------------------------------------------------------------
// プロパティ名 -> 役割。ここに無いプロパティの色は触らない（影・グラデーション等）
const ROLE_OF = {
  'background-color': 'bg',
  'color': 'fg',
  'border-color': 'border',
  'border-top-color': 'border',
  'border-right-color': 'border',
  'border-bottom-color': 'border',
  'border-left-color': 'border',
  'outline-color': 'border',
  'text-decoration-color': 'fg',
  'caret-color': 'fg',
  'fill': 'fg',
  'stroke': 'fg',
  '--tw-ring-offset-color': 'bg',
  '--tw-divide-opacity': null,
};

// `rgb(1 2 3 / var(--x, 1))` `rgb(1, 2, 3)` `rgba(1, 2, 3, 0.4)` `#fff` `#ffffff` を読む。
// `rgba(...)` を取りこぼすと、半透明で塗っている 6 つ（モーダルの覆い・選択行・
// サイドバー見出しなど）だけ明るいまま残る
// 透明度は `0.4` のような数値のほかに `var(--tw-bg-opacity, 1)` も来る。
// 括弧が入れ子になるので `[^)]` では閉じ括弧を取り違える
const RGB_FUNC = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*((?:var\([^()]*\)|[^()])*?))?\s*\)/i;
const HEX = /#([0-9a-f]{3}|[0-9a-f]{6})\b/i;

function parseHex(h) {
  const s = h.slice(1);
  const full = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
}

// 1 つの宣言（`color: rgb(...)`）を暗い側へ写す。変わらなければ null
function mapDeclaration(prop, value) {
  const role = ROLE_OF[prop];
  if (!role) return null;
  const m = RGB_FUNC.exec(value);
  if (m) {
    const next = mapColor([+m[1], +m[2], +m[3]], role);
    if (!next) return null;
    // 透明度は元の書き方（var(--tw-*-opacity) / 数値）をそのまま持ち越す。
    // 空白区切りの `rgb(r g b / a)` はコンマ区切りの rgba() と等価なので統一する
    const alpha = (m[4] || '').trim();
    return value.replace(RGB_FUNC, `rgb(${next[0]} ${next[1]} ${next[2]}${alpha ? ' / ' + alpha : ''})`);
  }
  const h = HEX.exec(value);
  if (h) {
    const next = mapColor(parseHex(h[0]), role);
    if (!next) return null;
    const to = '#' + next.map(v => v.toString(16).padStart(2, '0')).join('');
    return value.replace(HEX, to);
  }
  return null;
}

// 選択子に `:root[data-theme="dark"]` を前置する。
// html / :root / :host はその要素自身なので、子孫結合子ではなく属性で絞る
const DARK = ':root[data-theme="dark"]';
function darkenSelector(sel) {
  return sel.split(',').map(part => {
    const p = part.trim();
    if (p === 'html' || p === ':root' || p === ':host') return 'html[data-theme="dark"]';
    if (p === '::backdrop') return null;   // 前置できない（トップレイヤ）
    return `${DARK} ${p}`;
  }).filter(Boolean).join(', ');
}

function build(css) {
  const out = [];
  let media = null;      // いま入っている @media（1 段だけ想定）
  for (const raw of css.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('/*') || line.startsWith('*') && !line.includes('{')) continue;
    if (line.startsWith('@media')) { media = line.replace(/\s*\{\s*$/, ''); continue; }
    if (line === '}') { media = null; continue; }
    const brace = line.indexOf('{');
    if (brace === -1 || !line.endsWith('}')) continue;
    const sel = line.slice(0, brace).trim();
    const body = line.slice(brace + 1, -1);
    const kept = [];
    for (const decl of body.split(';')) {
      const c = decl.indexOf(':');
      if (c === -1) continue;
      const prop = decl.slice(0, c).trim();
      const value = decl.slice(c + 1).trim();
      if (!value) continue;
      const next = mapDeclaration(prop, value);
      if (next !== null && next !== value) kept.push(`${prop}: ${next}`);
    }
    if (kept.length === 0) continue;
    const dsel = darkenSelector(sel);
    if (!dsel) continue;
    const rule = `${dsel} { ${kept.join('; ')}; }`;
    out.push(media ? `${media} { ${rule} }` : rule);
  }
  return out;
}

const header = `/* ============================================================================
 * 暗い配色 — generated. DO NOT EDIT.
 *
 * Rebuild with:  bun tools/build-dark.mjs
 * css/tailwind.css の色付き規則を、役割（背景 / 文字 / 罫線）ごとに
 * 暗い側へ写したもの。マークアップに dark: を書かずに配色を切り替えるための層で、
 * すべての規則が :root[data-theme="dark"] を前置してあるので詳細度で必ず勝つ。
 * css/tailwind.css を作り直したら、こちらも必ず回すこと。
 * ============================================================================ */
html[data-theme="dark"] { color-scheme: dark; }
`;

function render() {
  const css = readFileSync(SRC, 'utf8');
  const rules = build(css);
  return header + rules.join('\n') + '\n';
}

if (!existsSync(SRC)) {
  console.error(`css/tailwind.css が見つかりません: ${SRC}`);
  process.exit(2);
}

const next = render();
if (process.argv.includes('--check')) {
  const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (cur === next) {
    console.log(`css/dark.css は最新です（${next.split('\n').length - 1} 行）。`);
    process.exit(0);
  }
  console.error('css/dark.css が css/tailwind.css とずれています。bun tools/build-dark.mjs を回してください。');
  process.exit(1);
}
writeFileSync(OUT, next);
console.log(`css/dark.css を書き出しました（${next.split('\n').length - 1} 行）。`);
