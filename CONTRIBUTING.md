# 手を入れるときに

## この形を選んでいる理由

ビルドが要りません。`LuminaDB.html` を開けば動きます。
そのために、素のスクリプトを `<script>` で 40 本並べ、**1 つのグローバルスコープを
共有**しています。この形だからこそ起きる事故があるので、いくつか約束があります。

- **同じ名前を 2 つのファイルで宣言しない**。後から読まれたほうが黙って勝ちます
- **1 か所の構文エラーで、そのファイルのグローバルが丸ごと消えます**。他のファイルは
  動くので、症状は「どこか別の関数が undefined」という遠い形で出ます
- `bun tools/lint.mjs` がこの 2 つを含めて 9 種類を見ます。**コミット前に必ず**

## 生成物は手で触らない

| 生成物 | 作り直し |
|---|---|
| `dist/luminadb.mjs` | `bun tools/build-esm.mjs` |
| `dist/luminadb.min.mjs` | `bun tools/build-min.mjs` |
| `css/tailwind.css` | `bun tools/build-tailwind.mjs` |
| `css/dark.css` | `bun tools/build-dark.mjs`（tailwind.css から作る） |
| `?v=` と CSP のハッシュ | `bun tools/stamp-assets.mjs` |
| `test/INDEX.md` | `bun tools/test-index.mjs` |
| `docs/SQL.md` | `bun tools/sql-reference.mjs`（`js/ui/help.js` から） |

`bun run check` が「作り直し忘れ」を見ます。

暗い配色に `dark:` を書かないでください。`css/dark.css` は `css/tailwind.css` から
機械的に写したものです。

## コミット前

```
bun run check          # 生成物が最新か
bun tools/lint.mjs     # 9 種類の検査
bun test/run-suite.mjs all      # SQL 47,556 件（DOM 不要・数十秒）
bun test/browser-test.mjs       # 実ブラウザ 53,519 件（数分）
bun test/fuzz.mjs               # 乱択 10,750 通り
bun test/esm-smoke.mjs          # 配る形（dist / index.mjs / index.cjs）を通す
bun test/timezone.mjs           # 日付の答えが時間帯に左右されないか（6 時間帯）
bun tools/bench.mjs             # 速さ（数字を書き換えるときは必ず）

乱択の種は回してください（fuzz: 10,750 通り検証 / 不一致 0 件（種 2） など）。固定の種 1 本では
通らない範囲があります——[docs/TESTING.md](docs/TESTING.md) に実例があります。
```

`?v=` は自動生成なので、手で書き換えないでください。

## 文言を足すとき

画面に出る日本語は `js/ui/i18n-en.js` に英語を足します。足し忘れは
`V64Cov`（実ブラウザ検査）が落として教えます。

動的に組み立てる文言（`i18nT('列 {0}…', name)`）は、描いた時点の言語で焼き付きます。
言語を切り替えたときに描き直す関数を `js/ui/i18n.js` の `i18nRerender()` の一覧へ
足してください。

## 何を配るか

npm へ出すのは**エンジンだけ**です（`package.json` の `files`）。

- 入る: `dist/` `types/` `docs/` `index.mjs` `index.cjs` `README*.md` `CHANGELOG.md` `LICENSE`
- 入らない: `js/` `css/` `LuminaDB.html` `test/` `tools/`

画面ごと使う人はリポジトリを取得して `LuminaDB.html` を開きます。
1.2MB の画面一式（と 2.7MB の検査）を、エンジンだけ欲しい人へ配らないための線引きです。

## 変更履歴の置き方

 /  には**直近 3 版だけ**を置きます。
4 版目を足すときは、いちばん古いものを  の先頭へ移してください
（52 版ぶんで 3,590 行になり、開いた人が最新の版に辿り着けなくなっていました）。

## 版数の付け方

`MAJOR.MINOR.PATCH`。

- **MAJOR** — 既存の問い合わせの**結果が変わる**変更（集約の NULL 扱い、比較規則、
  識別子の畳み方など）。`docs/DIVERGENCES.md` の行が動く変更はここ
- **MINOR** — 構文・関数・画面の機能の追加。既存の結果は変えない
- **PATCH** — 不具合の修正、文言、性能

版数は `package.json` と `js/engine/engine-core.js` の 2 か所にあり、
`bun run check:version` が食い違いを見ます。

## 最初の 1 つに向いている仕事

いまのところ作者 1 人で書いています。**そこが弱いところ**なので、
「小さくて、中身に踏み込まなくても片が付き、確かめ方がはっきりしている」ものを
並べておきます。どれも半日で終わる大きさです。

| 仕事 | どこを触るか | 確かめ方 |
|---|---|---|
| 英語の文言の抜け | `js/ui/i18n-en.js` | `bun test/browser-test.mjs`（`V64Cov` が落として教えます） |
| 例文を足す | `js/ui/help.js` の `helpData` | `bun tools/sql-reference.mjs` で `docs/SQL.md` も更新 |
| 他DBとの違いを 1 行足す | `docs/DIVERGENCES.md` | 実際に流して確かめてから書く |
| 検査の薄いところを埋める | `js/tests/test-suite-v*.js` | `bun tools/coverage.mjs --detail` が未通過を並べます |
| 乱択を種を変えて回す | 手を動かすだけ | `for s in 1 2 3 4 5; do bun test/fuzz.mjs all $s; done` |
| 速さを測り直す | 手を動かすだけ | `bun tools/bench.mjs` の出力を `docs/PERFORMANCE.md` へ |
| 画面写真を撮り直す | 手を動かすだけ | `bun tools/screenshot.mjs` |
| `docs/FEATURES.md` の棚卸し | 使ってみて判定を直す | — |

**中身に踏み込むもの**（式エンジン・結合・ウィンドウ関数）は、
先に `docs/ARCHITECTURE.md` と `docs/TESTING.md` を読んでください。
`js/engine/engine-expr-lib.js` と `engine-expression.js` は合わせて 5,700 行あります。

## これから（v2.0 以降）

**機能を足す段は終わりです。** SQL の構文・関数・画面の機能はもう十分あり、
これ以上増やすと「一通り動く」を保つ費用のほうが大きくなります。
v2.0 からは**安定化**に寄せます。

- **足す**: 検査（踏まれていない経路・時間帯・配る形）、計測、文書
- **直す**: 黙って壊れる／黙って誤る箇所、他DBと理由なく違う箇所
- **足さない**: 新しい構文、新しい関数、新しい画面の機能

新しい構文や関数の提案は歓迎しますが、「無いと業務が回らない」が示せるものだけ
受け取ります。**代わりの書き方があるなら、それが答えです。**

## 方針として直さないもの（非目標）

直せる／直したほうがよいとは思うが、**やらないと決めた**もの。
理由も一緒に書いてあるので、蒸し返す前にここを見てください。

| やらないこと | 理由 |
|---|---|
| `unsafe-eval` を外す | 式エンジンは 5,600 行、掛かっている検査は 47,000 件。AST インタプリタへ移す価値はあるが、いま着手すると他が止まる（`SECURITY.md`） |
| 識別子を大小文字で区別する | 記憶域・`SHOW`・結果の見出し・検査に広く及ぶ。**綴りを覚えて返す**ようにしたので（v2.0）、往復の目減りは解決済み |
| 五十音順（ICU の `ja` 照合） | 漢字の読みは字の中に無い。読み仮名の列を作るのが確実で、それ以上は嘘になる |
| 日本語の識別子 | 式の書き換えが正規表現なので、識別子の文字種を広げると解析が壊れる。列名は英数字、表示名は別に持つ |
| 集約に互換切り替えを付ける | `SET aggregate_null = zero` のような逃げ道は「どちらの意味か判らない SQL」を作る。v2.0 で標準へ寄せたのが答え |
| エラーの文言を日本語にする | 他DBのメッセージと見比べられなくなる。**種類の印**（`errorCode`）を足したので、機械が読む用はそちらで |
| 複数人での同時書き込み | 1 つのブラウザの中で完結する道具、という前提そのもの |
| 数百万行 | すべてメモリの上。列指向にしても桁は変わらない |

`docs/DIVERGENCES.md` に、標準や他 DB と違う挙動を理由付きで並べてあります。
新しい違いを作ったら、そこへ 1 行足してください。
