# テストの索引

<!-- 生成物です。直接編集しないこと。作り直しは bun tools/test-index.mjs -->

スイートは入った順（`v2` … `v78`）に並んでいます。全 81 本・4,917 件。
「いつ入ったか」ではなく **「どこで何を守っているか」**から引くための索引です。
見出しは各ファイルが自分で書いているものをそのまま集めているので、
テストを動かせば索引も動きます。

実行方法は [README.md](README.md) にあります。

| スイート | 見るもの | 件数 |
|---|---|---|
| [`test-suite-extra.js`](../js/tests/test-suite-extra.js) | 追加テスト群 | 352 |
| [`test-suite-features.js`](../js/tests/test-suite-features.js) | 新規追加機能のテスト | 101 |
| [`test-suite-fixes.js`](../js/tests/test-suite-fixes.js) | 索引スキャン・日付・DEFAULT・HAVING・LIMIT・並べ替え・トランザクションの修正 | 68 |
| [`test-suite-v2.js`](../js/tests/test-suite-v2.js) | 数値関数・集約・ウィンドウ・DDL/DML・RETURNING・グリッド・JS API | 158 |
| [`test-suite-v3.js`](../js/tests/test-suite-v3.js) | 相関サブクエリ・再帰 CTE・一時表・比較演算・SHOW 系 | 112 |
| [`test-suite-v4.js`](../js/tests/test-suite-v4.js) | トリガー・ユーザー変数・FROM 句の形・INSERT の派生形 | 61 |
| [`test-suite-v5.js`](../js/tests/test-suite-v5.js) | DEFAULT 値・結合の種類・集合演算・入力補完 | 36 |
| [`test-suite-v6.js`](../js/tests/test-suite-v6.js) | ハッシュ関数（MD5 / CRC32）・JSON・ROLLUP・日付・文字列・複文 | 131 |
| [`test-suite-v7.js`](../js/tests/test-suite-v7.js) | 左辺に関数を置く比較・PREPARE・QUALIFY・シーケンス・エスケープ | 86 |
| [`test-suite-v8.js`](../js/tests/test-suite-v8.js) | 集約の FILTER 句・生成列・ウィンドウ関数・SQL の整形 | 52 |
| [`test-suite-v9.js`](../js/tests/test-suite-v9.js) | リファレンスの検索・スキーマ編集・保存の一貫性（画面） | 14 |
| [`test-suite-v10.js`](../js/tests/test-suite-v10.js) | DECODE / NVL2 などの条件関数・日付・数値・文字列・実行ログ | 46 |
| [`test-suite-v11.js`](../js/tests/test-suite-v11.js) | TO_NUMBER / TO_DATE の型変換・ビット演算・引用符付き識別子 | 28 |
| [`test-suite-v12.js`](../js/tests/test-suite-v12.js) | TO_CHAR の書式・MERGE・ON CONFLICT・TOP 句 | 86 |
| [`test-suite-v13.js`](../js/tests/test-suite-v13.js) | 網羅性拡大（商用DB頻用の関数/演算子/クエリ機能の総当たり） | 1 |
| [`test-suite-v14.js`](../js/tests/test-suite-v14.js) | 結合の総当たり・PIVOT・マテビュー・GROUPING・SELECT INTO・識別子の引用 | 106 |
| [`test-suite-v15.js`](../js/tests/test-suite-v15.js) | 網羅性拡大 第2弾（v1.12 の新構文＋既存機能の総当たり） | 22 |
| [`test-suite-v16.js`](../js/tests/test-suite-v16.js) | 超複雑・大型クエリのテスト | 35 |
| [`test-suite-v17.js`](../js/tests/test-suite-v17.js) | v1.14 で追加した SQL コマンド / ブラウザDB運用機能の回帰テスト | 18 |
| [`test-suite-v18.js`](../js/tests/test-suite-v18.js) | セキュリティテスト（約 520 件） | 112 |
| [`test-suite-v19.js`](../js/tests/test-suite-v19.js) | パフォーマンステスト（約 500 件） | 47 |
| [`test-suite-v20.js`](../js/tests/test-suite-v20.js) | v1.15 で追加した SQL コマンド / ブラウザDB必須機能のテスト | 54 |
| [`test-suite-v21.js`](../js/tests/test-suite-v21.js) | v1.16 で追加した SQL / ブラウザDB機能のテスト | 36 |
| [`test-suite-v22.js`](../js/tests/test-suite-v22.js) | v1.17 で追加した SQL / ブラウザDB機能のテスト | 39 |
| [`test-suite-v23.js`](../js/tests/test-suite-v23.js) | v1.18 で追加した商用DB互換機能のテスト | 97 |
| [`test-suite-v24.js`](../js/tests/test-suite-v24.js) | v1.19 で追加した商用DB互換機能のテスト | 86 |
| [`test-suite-v25.js`](../js/tests/test-suite-v25.js) | v1.20 で追加した商用DB互換機能のテスト | 41 |
| [`test-suite-v26.js`](../js/tests/test-suite-v26.js) | v1.21 で追加した商用DB互換機能のテスト | 48 |
| [`test-suite-v27.js`](../js/tests/test-suite-v27.js) | v1.22 で追加した商用DB互換機能のテスト | 39 |
| [`test-suite-v28.js`](../js/tests/test-suite-v28.js) | v1.23 の修正・追加のテスト | 88 |
| [`test-suite-v29.js`](../js/tests/test-suite-v29.js) | v1.24 の修正・追加のテスト | 69 |
| [`test-suite-v30.js`](../js/tests/test-suite-v30.js) | v1.25 の修正・追加のテスト | 42 |
| [`test-suite-v31.js`](../js/tests/test-suite-v31.js) | v1.26 の修正・追加のテスト | 36 |
| [`test-suite-v32.js`](../js/tests/test-suite-v32.js) | v1.27 の修正・追加のテスト | 112 |
| [`test-suite-v33.js`](../js/tests/test-suite-v33.js) | v1.27 の後半（v32 で「未着手」として残した項目の消化） | 71 |
| [`test-suite-v34.js`](../js/tests/test-suite-v34.js) | 大型クエリの網羅検証 | 334 |
| [`test-suite-v35.js`](../js/tests/test-suite-v35.js) | v1.28: v34（大型クエリ）で見つかった取りこぼしの修正 | 33 |
| [`test-suite-v36.js`](../js/tests/test-suite-v36.js) | 多段 JOIN の網羅 | 8 |
| [`test-suite-v37.js`](../js/tests/test-suite-v37.js) | 大規模な集計の網羅 | 20 |
| [`test-suite-v38.js`](../js/tests/test-suite-v38.js) | ウィンドウ関数の網羅 | 56 |
| [`test-suite-v39.js`](../js/tests/test-suite-v39.js) | CTE・サブクエリ・集合演算の網羅 | 6 |
| [`test-suite-v40.js`](../js/tests/test-suite-v40.js) | 式・関数・並べ替え・ページングの網羅 | 19 |
| [`test-suite-v41.js`](../js/tests/test-suite-v41.js) | 大量行の DML・表関数・索引・総合シナリオ | 76 |
| [`test-suite-v42.js`](../js/tests/test-suite-v42.js) | v1.29: 総当たりテスト（v36〜v41）で見つかった欠陥の修正 | 13 |
| [`test-suite-v43.js`](../js/tests/test-suite-v43.js) | コマンド全網羅 (1/6): 数値関数 53 種・文字列関数 60 種 | 21 |
| [`test-suite-v44.js`](../js/tests/test-suite-v44.js) | コマンド全網羅 (2/6): 日付時刻 61 種・変換 9 種・正規表現 5 種・ | 6 |
| [`test-suite-v45.js`](../js/tests/test-suite-v45.js) | コマンド全網羅 (3/6): JSON 21 種・集約 33 種・ウィンドウ 11 種・ | 99 |
| [`test-suite-v46.js`](../js/tests/test-suite-v46.js) | コマンド全網羅 (4/6): DDL | 38 |
| [`test-suite-v47.js`](../js/tests/test-suite-v47.js) | コマンド全網羅 (5/6): DML・トランザクション・手続き型・セッション | 54 |
| [`test-suite-v48.js`](../js/tests/test-suite-v48.js) | コマンド全網羅 (6/6): SELECT の句・演算子・述語とメタ照会 | 112 |
| [`test-suite-v49.js`](../js/tests/test-suite-v49.js) | v1.30: コマンド全網羅（v43〜v48）で見つかった欠陥の回帰と、 | 57 |
| [`test-suite-v50.js`](../js/tests/test-suite-v50.js) | コマンド全網羅（補遺）: スカラー式の総当たり | 12 |
| [`test-suite-v51.js`](../js/tests/test-suite-v51.js) | 書き味 (1/5): 字句とレイアウト | 1 |
| [`test-suite-v52.js`](../js/tests/test-suite-v52.js) | 書き味 (2/5): 同じ意味の別の書き方 | 1 |
| [`test-suite-v53.js`](../js/tests/test-suite-v53.js) | 書き味 (3/5): 句の組み合わせと組み立て方 | 1 |
| [`test-suite-v54.js`](../js/tests/test-suite-v54.js) | 書き味 (4/5): 関数呼び出しと式の書き方 | 1 |
| [`test-suite-v55.js`](../js/tests/test-suite-v55.js) | 書き味 (5/5): DML・DDL・トランザクション | 5 |
| [`test-suite-v56.js`](../js/tests/test-suite-v56.js) | 書き味 (補遺): 実務の整形スタイルと総合シナリオ | 2 |
| [`test-suite-v57.js`](../js/tests/test-suite-v57.js) | 特殊なクエリ構成 (1/4): 深さと幅 | 6 |
| [`test-suite-v58.js`](../js/tests/test-suite-v58.js) | 特殊なクエリ構成 (2/4): 縮退したデータと境界 | 34 |
| [`test-suite-v59.js`](../js/tests/test-suite-v59.js) | 特殊なクエリ構成 (3/4): 句とスコープの相互作用 | 2 |
| [`test-suite-v60.js`](../js/tests/test-suite-v60.js) | 特殊なクエリ構成 (4/4): 極端な値と型 | 13 |
| [`test-suite-v61.js`](../js/tests/test-suite-v61.js) | 特殊なクエリ構成 (補遺): 実行条件を変えても答えは変わらない | 11 |
| [`test-suite-v62.js`](../js/tests/test-suite-v62.js) | v1.33 で足した命令・関数の総点検 | 72 |
| [`test-suite-v63.js`](../js/tests/test-suite-v63.js) | データ画面（保存 / 読み込み / 入出力）の再編 | 41 |
| [`test-suite-v64.js`](../js/tests/test-suite-v64.js) | 画面表示の日本語 / 英語切り替え | 35 |
| [`test-suite-v65.js`](../js/tests/test-suite-v65.js) | 複合キーのハッシュ結合が入れ子ループと同じ答えを返すか | 18 |
| [`test-suite-v66.js`](../js/tests/test-suite-v66.js) | WHERE に連言があるときの索引選択 | 18 |
| [`test-suite-v67.js`](../js/tests/test-suite-v67.js) | ORDER BY ... LIMIT を全件並べ替えずに解く | 25 |
| [`test-suite-v68.js`](../js/tests/test-suite-v68.js) | 数値と時刻の「黙って誤る」ところ | 40 |
| [`test-suite-v69.js`](../js/tests/test-suite-v69.js) | 行数に対して二乗・線形だった処理の作り直し | 36 |
| [`test-suite-v70.js`](../js/tests/test-suite-v70.js) | 範囲検索を索引で引く / MIN・MAX を 1 度のなめで求める | 27 |
| [`test-suite-v71.js`](../js/tests/test-suite-v71.js) | 全文検索の転置索引 | 24 |
| [`test-suite-v72.js`](../js/tests/test-suite-v72.js) | 画面から機能へ辿り着くための 8 つの仕掛け | 63 |
| [`test-suite-v73.js`](../js/tests/test-suite-v73.js) | 実データで詰まる 10 箇所 | 69 |
| [`test-suite-v74.js`](../js/tests/test-suite-v74.js) | 集約の NULL・0 除算・精度の警告（v2.0 で動かした意味論） | 53 |
| [`test-suite-v75.js`](../js/tests/test-suite-v75.js) | 一度も踏まれていなかった経路 | 50 |
| [`test-suite-v77.js`](../js/tests/test-suite-v77.js) | 一般の利用者が最初に触るところ | 74 |
| [`test-suite-v78.js`](../js/tests/test-suite-v78.js) | 画面の配分と、迷わないための道 | 50 |
| [`test-suite-v76.js`](../js/tests/test-suite-v76.js) | 外から来たファイルと、区切り文字 | 117 |
| [`test-suite.js`](../js/tests/test-suite.js) | "runtest" で実行される回帰テスト（エンジン / UI / IDB） | 534 |

---

## 節の一覧

### `test-suite-extra.js` — 追加テスト群

- JOIN 複合
- サブクエリ複合
- CTE 複合
- 集合演算 複合
- ウィンドウ関数 複合
- 集計・式 複合
- CASE / 関数チェーン
- ビュー 複合
- 複合DML / トランザクション
- 生成テスト: users/products/orders ミラー定数との突き合わせ
- 制約違反まとめ (専用テーブル)
- 生成テスト: 不正構文
- 生成テスト: 型違反マトリクス
- 生成テスト: 未知の識別子
- LIMIT / OFFSET 境界
- 空テーブル境界
- 1行テーブル境界
- NULL 境界
- 数値境界
- 数値式 生成テスト
- 文字列境界
- SUBSTRING 生成テスト
- 日付境界
- BOOLEAN 境界
- 制約・その他境界
- 式コンパイルのコード注入防御
- SQLインジェクション（パラメータバインド）
- XSS（結果描画のエスケープ）
- プロトタイプ汚染
- DoS ガード境界
- 外部API・postMessage 防御
- escapeHtml 単体

### `test-suite-features.js` — 新規追加機能のテスト

- ON DELETE CASCADE
- ON DELETE SET NULL
- ON DELETE RESTRICT (明示 / 既定 / NO ACTION)
- 多段 CASCADE 連鎖
- 自己参照 CASCADE
- 混在: CASCADE 子 と RESTRICT 子
- ON UPDATE CASCADE / SET NULL / RESTRICT
- ALTER ADD FK with action
- トランザクション: CASCADE 削除の ROLLBACK
- 永続化: 参照アクションが往復で保持される
- ネガティブ: 参照先が無いFKアクション付き INSERT はやはり弾く
- 列レベル CHECK
- テーブルレベル CHECK
- CHECK with IN list (括弧内カンマ)
- 複合 CHECK / 関数 / 文字列
- 名前付き CHECK
- ODKU / IGNORE と CHECK
- ALTER ADD / DROP CHECK
- CHECK ロールバック / 永続化
- 文字列
- 三角関数
- 数値
- 日付・時刻
- 実データ上での利用

### `test-suite-v10.js` — DECODE / NVL2 などの条件関数・日付・数値・文字列・実行ログ

- 条件・NULL処理 (V10Cond)
- 文字列 (V10Str)
- 数値 (V10Num)
- 日付 (V10Date)
- SHOW FUNCTIONS への登録確認
- コンソール (V10Console): 画面左下の実行ログパネル

### `test-suite-v11.js` — TO_NUMBER / TO_DATE の型変換・ビット演算・引用符付き識別子

- 変換関数 (V11Conv)
- 文字列 (V11Str)
- ビット演算 (V11Bit)
- 日付ビルダー (V11Date)
- LISTAGG（Oracle 集計） (V11Agg)
- コンソール: 結果件数表示・クリック再読込 (V11Console)

### `test-suite-v12.js` — TO_CHAR の書式・MERGE・ON CONFLICT・TOP 句

- 変換・整形 (V12Conv)
- 文字列 (V12Str)
- 数値・ビット (V12Num)
- 日付 (V12Date)
- メタ / セッション (V12Meta)
- SQL Server TOP (V12Top)
- MERGE (V12Merge)
- PostgreSQL ON CONFLICT (V12Conflict)
- MERGE / TOP のクリーンアップ

### `test-suite-v13.js` — 網羅性拡大（商用DB頻用の関数/演算子/クエリ機能の総当たり）

- シード（engine-core の _initDefaultData と一致）

### `test-suite-v14.js` — 結合の総当たり・PIVOT・マテビュー・GROUPING・SELECT INTO・識別子の引用

- 準備
- クリーンアップ

### `test-suite-v15.js` — 網羅性拡大 第2弾（v1.12 の新構文＋既存機能の総当たり）

- シード（engine-core の _initDefaultData と一致）

### `test-suite-v16.js` — 超複雑・大型クエリのテスト

- A. 大型 SQL 文（文そのものが巨大なケース）
- A1. 長い IN / NOT IN リスト
- A2. 多段 UNION ALL / UNION
- A3. 長い AND / OR チェーン
- A4. 深くネストした CASE
- A5. 深くネストした関数呼び出し
- A6. 多数の SELECT 列
- A7. 長い CONCAT / 算術チェーン / 深い括弧
- A8. 巨大な VALUES / 複数行 INSERT のラウンドトリップ
- B. 多段ネストのサブクエリ
- B1. スカラーサブクエリの入れ子
- B2. FROM サブクエリの入れ子
- B3. FROM サブクエリを重ねながら段階的に絞る
- B4. IN サブクエリの連鎖
- B5. EXISTS / NOT EXISTS（小さい表に限定）
- B6. 相関サブクエリ（顧客 50 行のみを走査）
- B7. サブクエリ + 集計 + HAVING の複合
- C. 多重結合（3〜5 表 + 集計 + 絞り込み）
- C1. 3 表結合の行数と売上合計
- C2. 地域別・階層別・カテゴリ別・状態別の集計（4 表結合 + GROUP BY）
- C3. GROUP BY の結果セット全体を照合（キーでソートして比較）
- C4. LEFT / FULL OUTER を絡めた結合（未発注顧客を含む）
- C5. 自己結合
- C6. 日次しきい値を変えた 4 表結合レポート
- D. CTE + ウィンドウ関数 + 集計の複合パイプライン
- D1. 多段 CTE チェーン
- D2. CTE + 結合 + 集計
- D3. 再帰 CTE（深さを変えて等差数列を生成）
- D4. ウィンドウ関数でグループ内順位（Top-N per group）
- D5. QUALIFY による Top-N
- D6. 累計（running total）とウィンドウフレーム
- D7. 移動平均（直近 3 行）
- D8. ROLLUP / CUBE / GROUPING SETS を大きめデータで
- D9. CTE → ウィンドウ → 外側集計の 3 段パイプライン
- E. 大量データに対する集計・DISTINCT・ソート
- F. 実務的な複合レポート（複数機能を1本に詰め込む）
- F1. 顧客別売上ランキング（結合 + 集計 + ウィンドウ + 絞り込み）
- F2. 全体に占める割合（percent of total）
- F3. カテゴリ×階層のクロス集計を PIVOT で
- F4. 階段状のしきい値レポート（CASE で区分 → 集計）
- F5. HAVING + ORDER BY + LIMIT を重ねたレポート
- F6. UNION で複数レポートを縦に連結
- F7. INTERSECT / EXCEPT を大きめ集合で
- F8. MERGE で集計結果を差分反映（大きめソース）
- F9. 相関サブクエリを含む複合レポート（顧客 50 行に限定）
- G. 集計を内包した式（ROUND(AVG(x),2) / 比率計算 など実務頻出形）
- H. 追加の大型集計マトリクス（地域 × 階層 × カテゴリ × 状態）
- I. 顧客・商品ごとの網羅集計（相関のない結合ベース）
- J. 大型クエリのストレステスト（多段 UNION + 結合 + ネストの複合）
- J1. N 本の集計を UNION ALL で束ねた「レポート束」
- J2. サブクエリを段重ねしながら結合も挟む
- J3. CTE + 結合 + ウィンドウ + QUALIFY + ORDER BY + LIMIT の全部入り
- J4. 大きな IN リストを結合と併用
- J5. DISTINCT を大きな結合結果に適用
- J6. ORDER BY 複合キー（安定性を一意キーで担保）
- K. 巨大な派生テーブル・CTE を跨いだ多段変換
- K1. 明細 → 受注小計 → 顧客小計 → 地域小計 の 3 段ロールアップ
- K2. 各段の中間結果も個別に検証
- K3. 地域ごとに 3 段パイプラインを個別検証
- K4. 上位 N 顧客だけを CTE で絞ってから再結合
- L. ウィンドウ関数の大型パーティション検証
- L1. 地域ごとの顧客順位（パーティション内の件数と最大順位が一致すること）
- L2. パーティションごとの合計がグループ集計と一致すること
- L3. LAG / LEAD の値を JS 側と突き合わせ
- L4. NTILE の分割サイズ
- L5. 大きめデータの累計がグループ合計に収束すること
- L6. RANGE / GROUPS フレームを大きめデータで
- M. 追加の商品×受注クロス検証（網羅を厚くする）
- N. 総仕上げ: 条件式・集合演算・並べ替えを重ねた大型クエリ
- N1. CASE を多段に重ねた区分集計（区分境界を変えながら）
- N2. CASE を集計の内側に置く（条件付き集計）
- N3. 複数条件付き集計を一度に（1 本で 4 状態の内訳を出す横持ちレポート）
- N4. CTE 内で UNION ALL してから集計
- N5. ORDER BY に式を書く（計算列での並べ替え）
- N6. 「顧客 → 受注 → 明細」の 3 階層絞り込み。
- N7. IN + NOT IN を同時に使った差集合的な絞り込み
- N8. 量化比較を大型データで
- N9. 集合演算 + 集計の複合

### `test-suite-v21.js` — v1.16 で追加した SQL / ブラウザDB機能のテスト

- 列単位の差分保存（chunked-v2）

### `test-suite-v32.js` — v1.27 の修正・追加のテスト

- A. データを失う・原子性が壊れる
- B. 問い合わせ・型の誤り
- C. トランザクション文
- D. ブラウザ DB として足りなかったもの
- E. 画面
- A1. 失敗した REPLACE INTO は表を変えない
- A2. TRUNCATE と外部キー（既定 RESTRICT / CASCADE / 自己参照）
- A3. ROLLBACK が ON UPDATE CURRENT_TIMESTAMP と生成列も戻す
- A4. AFTER トリガーの失敗で文全体が巻き戻る
- A5. FK ON UPDATE CASCADE の波及値も子表の制約を通る
- B1. EXPLAIN は SELECT 以外を実行しない
- B2. JOIN の ON に無い列はエラー
- B3. 別名の無い式の列名に内部トークンを出さない
- D1. SET FOREIGN_KEY_CHECKS
- D2. ディスクのファイルとして開く / 保存する（API の存在と土台）
- E1. Tailwind CDN が読めないときのフォールバック
- E2. 複数文スクリプトの結果選択とタブ
- E3. Result という別名の列で書き出しが無効化されない
- E4. 文脈を見る補完
- E5. ダブルクリック編集がセル詳細に壊されない
- E6. 状態色は「結果の形」で決める（セルの文字列内容では決めない）

### `test-suite-v33.js` — v1.27 の後半（v32 で「未着手」として残した項目の消化）

- A. 修飾なしの曖昧な列名を拒否する（実DB互換）
- B. 組み込み関数の引数個数を検査する
- C. 16 進リテラル X'..' / 0x..
- D. ALTER TABLE ADD CHECK の 3 値論理
- E. EXPLAIN の充実（行数見積り / DISTINCT・WINDOW・AGGREGATE 段 /
- A. 修飾なしの曖昧な列名
- B. 組み込み関数の引数個数
- C. 16 進リテラル
- D. ALTER TABLE ADD CHECK と NULL（3 値論理）
- E. EXPLAIN の充実
- F. DECIMAL(p,s) / VARCHAR(n) を格納時にも適用する
- G. 述語の押し下げ（結合より前に基底表を絞る）
- H. 空の結果でも列名の誤りを検出する
- I. エラーメッセージに内部トークンを出さない

### `test-suite-v34.js` — 大型クエリの網羅検証

- A. フィクスチャと素性の確認        G. 巨大な式・リスト・列
- B. 多段 JOIN                        H. 大量行の DML
- C. 大規模な集計                     I. 並べ替え・ページング・重複除去
- D. ウィンドウ関数                   J. 表関数 / PIVOT / JSON / 配列
- E. CTE とサブクエリ                 K. 索引・EXPLAIN・結果の不変性
- F. 集合演算                         L. 総合シナリオ
- A. フィクスチャと素性の確認
- B. 多段 JOIN
- B1. fact x cust x prod x reg の 4 表結合を 24 通りに絞り込む
- B2. 外部結合の 4 種別 x ON 句の中の絞り込み
- B3. 結合順序を入れ替えても答えは変わらない
- B4. USING / NATURAL / ON が同じ結合を表す
- B5. 自己結合・交差結合の連鎖
- B6. APPLY / LATERAL
- B7. 準結合・反結合
- B8. 結合してから集計する
- C. 大規模な集計
- C1. 6 通りのまとめ方 x 8 個の集計関数を全件突き合わせ
- C2. HAVING でグループを絞る
- C3. ROLLUP / CUBE / GROUPING SETS
- C4. FILTER 句
- C5. DISTINCT を伴う集計
- C6. 文字列を畳み込む集計
- C7. 統計集計
- C8. WITHIN GROUP を伴う集計
- D. ウィンドウ関数
- D1. 順位付けの関数
- D2. フレーム指定
- D3. 位置を取り出す関数
- D4. ウィンドウ集計とグループ集計の一致
- D5. QUALIFY / 名前付きウィンドウ
- D6. ウィンドウと他の句の組合せ
- E. CTE とサブクエリ
- E1. 派生表の入れ子を 1 段ずつ深くする
- E2. CTE の本数を増やす
- E3. 再帰 CTE
- E4. 相関サブクエリ
- E5. 派生表と VALUES
- F. 集合演算
- F1. UNION ALL の長い連結
- F2. UNION による重複除去
- F3. INTERSECT / EXCEPT / MINUS
- F4. 括弧・混在・後段の句
- G. 巨大な式・リスト・列
- G1. 巨大な IN リスト
- G2. 分岐の多い CASE
- G3. 長い演算・連結の連鎖
- G4. 関数の深い入れ子
- G5. 列数の多い問い合わせ
- G6. 引数の多い関数
- G7. 長い WHERE 節
- H. 大量行の DML
- H1. まとまった行の投入
- H2. まとまった行の更新
- H3. まとまった行の削除
- H4. MERGE
- H5. upsert
- H6. RETURNING
- H7. トランザクション
- H8. 複数表にまたがる DML
- H9. 大量投入と制約
- I. 並べ替え・ページング・重複除去
- I1. 複数キーの並べ替え
- I2. NULL の並び
- I3. LIMIT / OFFSET によるページング
- I4. 重複除去
- I5. TOP / WITH TIES
- J. 表関数 / PIVOT / JSON / 配列
- J1. GENERATE_SERIES
- J2. STRING_SPLIT / UNNEST
- J3. JSON
- J4. PIVOT / UNPIVOT
- J5. 配列
- J6. 全文検索
- K. 索引・EXPLAIN・結果の不変性
- K2. EXPLAIN の段
- K3. 表の情報
- K4. 同じ意味の書き換えは同じ答えになる
- L. 総合シナリオ
- L1. 地域ごとの上位 n 顧客
- L2. 階層ごとの売上構成
- L3. 月次の推移
- L4. 全部入りの分析クエリ
- M. 片付け

### `test-suite-v35.js` — v1.28: v34（大型クエリ）で見つかった取りこぼしの修正

- A. LAG / LEAD の第 3 引数（既定値）が無視されていた
- B. GROUP_CONCAT(x, 'sep')（SQLite 形）が区切り文字を値として連結していた
- C. DATE(x) + n が NULL に落ちていた（DATE '...' + n は正しかった）
- D. GROUP BY 付きで別名を付けた列を ORDER BY / OVER(ORDER BY) に
- E. ウィンドウ関数を式の一部に書けなかった
- F. FILTER (WHERE ...) を式の一部・HAVING に書けなかった／
- G. CTE 付きの CREATE TABLE AS が通らなかった
- H. GROUPING SETS (()) 単独が拒否されていた
- I. IS JSON の左辺に関数呼び出しを置けなかった
- J. APPLY / LATERAL: 連続した 2 つ目が外側の列を見られない／
- K. 括弧付きの集合演算を FROM の派生表に置けなかった
- A. LAG / LEAD の既定値
- B. GROUP_CONCAT の区切り文字と集計の引数個数
- C. DATE(x) の算術
- D. 別名を付けた列を元の名前で並べ替える
- E. 式の一部に書いたウィンドウ関数
- F. FILTER を式の中に書く
- G. CTE 付きの CREATE TABLE AS
- H. GROUPING SETS (())
- I. IS JSON の左辺
- J. APPLY / LATERAL
- K. 括弧付きの集合演算を FROM に置く

### `test-suite-v36.js` — 多段 JOIN の網羅

- A. フィクスチャ            F. 準結合・反結合
- B. 4 表結合 x 生成述語     G. USING / NATURAL
- C. 結合種別 x ON 条件      H. 結合してから集計
- D. 結合順序の入れ替え      I. APPLY / LATERAL
- E. 自己結合・非等価結合    J. 外部結合の連鎖 / 並べ替え / 索引の不変性
- A. フィクスチャ
- B. 4 表結合 x 生成述語
- 複合述語（AND / OR / NOT）
- 表をまたぐ述語（列 x 列）
- C. 結合種別 x ON 条件
- D. 結合順序を入れ替えても答えは変わらない
- E. 自己結合・非等価結合
- F. 準結合・反結合
- G. USING / NATURAL
- H. 結合してから集計
- I. APPLY / LATERAL
- J. 外部結合の連鎖 / 並べ替え / 索引の不変性

### `test-suite-v37.js` — 大規模な集計の網羅

- A. フィクスチャ                F. 文字列を畳み込む集計
- B. まとめ方 x 集計関数         G. 統計集計
- C. HAVING                      H. WITHIN GROUP
- D. ROLLUP / CUBE / SETS        I. 集計を含む式・比率・順位
- E. FILTER / DISTINCT           J. 絞り込み x 集計の総当たり
- A. フィクスチャ
- B. まとめ方 x 集計関数（結果セットを丸ごと突き合わせる）
- C. HAVING
- D. ROLLUP / CUBE / GROUPING SETS
- E. FILTER / DISTINCT
- F. 文字列を畳み込む集計
- G. 統計集計
- H. WITHIN GROUP
- I. 集計を含む式・比率・順位
- J. 絞り込み x 集計の総当たり

### `test-suite-v38.js` — ウィンドウ関数の網羅

- A. フィクスチャ            F. RANGE / GROUPS
- B. 順位付けの関数          G. QUALIFY / 名前付きウィンドウ
- C. フレーム x 集計         H. 式に埋めたウィンドウ / 複数ウィンドウ
- D. EXCLUDE                 I. GROUP BY 結果への窓
- E. LAG / LEAD / 位置関数   J. 累積・移動平均の検算
- A. フィクスチャ
- B. 順位付けの関数
- C. フレーム x 集計
- D. EXCLUDE
- E. LAG / LEAD / 位置関数
- F. RANGE / GROUPS
- G. QUALIFY / 名前付きウィンドウ
- H. 式に埋めたウィンドウ / 複数ウィンドウ / FILTER
- I. GROUP BY 結果への窓
- J. 累積・移動平均の検算

### `test-suite-v39.js` — CTE・サブクエリ・集合演算の網羅

- A. フィクスチャ            F. 集合演算の連結
- B. 派生表の入れ子          G. INTERSECT / EXCEPT
- C. CTE                     H. 括弧・混在・後段の句
- D. 再帰 CTE                I. VALUES / 派生表の列リスト
- E. 相関・スカラーサブクエリ J. 述語 x 書き方の総当たり
- A. フィクスチャ
- B. 派生表の入れ子
- C. CTE
- D. 再帰 CTE
- E. 相関・スカラーサブクエリ
- F. 集合演算の連結
- G. INTERSECT / EXCEPT
- H. 括弧・混在・後段の句
- I. VALUES / 派生表の列リスト
- J. 述語 x 書き方の総当たり

### `test-suite-v40.js` — 式・関数・並べ替え・ページングの網羅

- A. フィクスチャ        E. LIKE / 正規表現
- B. 数値関数            F. 並べ替え
- C. 文字列関数          G. ページング
- D. 条件・NULL・型変換  H. DISTINCT / 巨大な式
- I. 述語 x 並べ替え x ページングの総当たり
- A. フィクスチャ
- B. 数値関数
- C. 文字列関数
- D. 条件・NULL・型変換
- E. LIKE / 正規表現
- F. 並べ替え
- G. ページング
- H. DISTINCT / 巨大な式

### `test-suite-v41.js` — 大量行の DML・表関数・索引・総合シナリオ

- A. フィクスチャ        E. RETURNING / トランザクション
- B. UPDATE の総当たり   F. 表関数 / JSON / 配列 / PIVOT
- C. DELETE の総当たり   G. 索引の有無による不変性・EXPLAIN・メタデータ
- D. INSERT / MERGE / upsert / 複数表 DML / 制約   H. 総合シナリオ
- A. フィクスチャ
- B. UPDATE の総当たり
- C. DELETE の総当たり
- D. INSERT / MERGE / upsert / 複数表 DML / 制約
- E. RETURNING / トランザクション
- F. 表関数 / JSON / 配列 / PIVOT
- G. 索引の有無による不変性 / EXPLAIN / メタデータ
- 述語 x 集計の総当たり（読み取りのみ）
- H. 総合シナリオ

### `test-suite-v42.js` — v1.29: 総当たりテスト（v36〜v41）で見つかった欠陥の修正

- A. APPLY / LATERAL の本体にある文字列リテラルが失われ、条件が常に偽になっていた
- B. `SELECT a.id AS id FROM a JOIN b ...` が「曖昧な列」として拒否されていた
- C. GROUP BY の結果に対する ROWS フレームが使えなかった
- D. 0 件になった派生表・CTE が列まで失い、外側から参照できなくなっていた
- A. APPLY / LATERAL の本体の文字列リテラル
- B. 別名が結合先と同名でも曖昧にならない
- C. GROUP BY 結果への ROWS フレーム
- D. 0 件の派生表・CTE でも列は残る

### `test-suite-v43.js` — コマンド全網羅 (1/6): 数値関数 53 種・文字列関数 60 種

- A. 単項数値関数 × 入力バッテリ
- B. 二項数値関数 × 入力行列
- C. 数値関数の NULL 伝播（引数のどれが NULL でも NULL）
- D. 数値関数を列へ適用し全行を突き合わせる
- E. 単項文字列関数 × 入力バッテリ
- F. 二項・三項文字列関数 × 引数の組
- G. 文字列関数を列へ適用し全行を突き合わせる
- H. 関数の入れ子・合成
- I. WHERE / GROUP BY / ORDER BY / HAVING の中での関数
- J. 引数個数の誤りは拒否される
- C. 数値関数の NULL 伝播
- D. 数値関数を列へ適用して全行を突き合わせる
- F. 二項・三項文字列関数
- G. 文字列関数を列へ適用して全行を突き合わせる
- I. 句の中での関数
- J. 引数個数・型の誤りは拒否される

### `test-suite-v44.js` — コマンド全網羅 (2/6): 日付時刻 61 種・変換 9 種・正規表現 5 種・

- A. 日付部分を取り出す関数 × 日付バッテリ
- B. EXTRACT / DATEPART / DATE_PART / DATENAME × 全単位
- C. 加算・減算（DATE_ADD / DATE_SUB / DATEADD / TIMESTAMPADD）× 8 単位 × 符号
- D. 差を取る（DATEDIFF / TIMESTAMPDIFF）× 8 単位
- E. 切り捨てと組み立て
- F. 書式（DATE_FORMAT の指定子 / TO_CHAR）
- G. 現在日時 14 関数の形
- H. うるう年・月末・年跨ぎの境界
- I. 型変換 × 型行列
- J. 正規表現 5 関数
- K. 符号化とハッシュ 9 関数
- L. 列へ適用して全行を突き合わせる
- M. 単位名・書式の誤りは拒否される
- B. EXTRACT / DATEPART / DATE_PART / DATENAME
- C. 加算・減算
- D. 差を取る
- F. 書式
- H. うるう年・月末・年跨ぎ
- I. 型変換
- J. 正規表現
- K. 符号化とハッシュ
- M. 単位名・引数の誤りは拒否される

### `test-suite-v45.js` — コマンド全網羅 (3/6): JSON 21 種・集約 33 種・ウィンドウ 11 種・

- A. JSON 関数 21 種 × 入力
- B. 集約関数 33 種 × データ形（通常・NULL 混在・単一行・空集合・DISTINCT）
- C. 集約をグループごとに全件突き合わせ
- D. ウィンドウ関数 11 種 × 区画と並び
- E. 条件と NULL の関数 17 種
- F. メタ関数 14 種
- G. シーケンス 3 種
- H. FILTER / WITHIN GROUP / DISTINCT の組み合わせ
- I. 引数と用法の誤りは拒否される
- A. JSON 関数 21 種
- B. 集約関数 33 種
- D. ウィンドウ関数 11 種
- I. 誤った用法は拒否される
- J. 集約 × 絞り込み × まとめ方 の総当たり
- K. ウィンドウ集計 × フレーム の総当たり（毎回 80 行すべてを突き合わせる）
- L. JSON パス × 文書 の総当たり
- M. 条件・NULL 関数 × 入力の総当たり

### `test-suite-v46.js` — コマンド全網羅 (4/6): DDL

- A. CREATE TABLE の列定義・制約・オプションの総当たり
- B. データ型の総当たり（別名を含む）と格納・読み出し
- C. ALTER TABLE の全アクション × 表の状態
- D. 索引（CREATE / ALTER / DROP、単一・複合・一意・部分）
- E. ビューと実体化ビュー
- F. プロシージャ・関数・トリガ
- G. ドメイン・列挙型・シーケンス・ユーザー・ロール・スキーマ
- H. DROP の全対象 × IF EXISTS × CASCADE
- I. TRUNCATE / RENAME / VACUUM / OPTIMIZE / CHECK TABLE / ANALYZE TABLE
- J. CTAS（CREATE TABLE AS SELECT）と SELECT INTO
- K. DDL の誤りは拒否される
- A. CREATE TABLE の列定義・制約・オプション
- B. データ型の総当たり
- C. ALTER TABLE の全アクション
- D. 索引
- H. DROP の全対象
- I. TRUNCATE / RENAME / 保守コマンド
- J. CTAS と SELECT INTO
- L. 型 × 値 の格納・読み出し行列
- M. ALTER のアクション × 表の状態
- N. 索引の有無でクエリ結果が変わらないこと
- O. CREATE TABLE のオプション × 実データ

### `test-suite-v47.js` — コマンド全網羅 (5/6): DML・トランザクション・手続き型・セッション

- A. INSERT の全形式 × 列指定 × 値の作り方
- B. UPDATE の代入 × 絞り込み の総当たり
- C. DELETE の全形式
- D. MERGE / UPSERT の分岐
- E. RETURNING
- F. トランザクション・セーブポイント・巻き戻し
- G. プリペアドステートメント
- H. 変数・セッション設定
- I. スナップショット
- J. プロシージャの手続き型構文
- K. VALUES 文・TABLE 文
- L. セッション制御・権限系（受理のみ）
- M. DML の誤りは拒否される
- A. INSERT の全形式
- D. MERGE / UPSERT
- F. トランザクション
- L. セッション制御・権限系
- N. INSERT する値 × 受け側の列型 の行列
- O. トランザクション × 操作種別 × 結末
- P. セッション変数 × 値の型
- Q. 制約違反は変更を残さない

### `test-suite-v48.js` — コマンド全網羅 (6/6): SELECT の句・演算子・述語とメタ照会

- A. 演算子の総当たり（比較・算術・論理・連結・ビット）
- B. 述語の総当たり（IN / BETWEEN / LIKE / EXISTS / ANY / ALL / IS）
- C. SELECT 句の要素
- D. FROM と結合
- E. WHERE × ORDER BY × LIMIT / OFFSET の行列
- F. GROUP BY と HAVING
- G. 集合演算
- H. サブクエリの置ける位置
- I. SHOW / DESCRIBE / EXPLAIN / PRAGMA / INFORMATION_SCHEMA の全網羅
- J. 表関数・配列・PIVOT・全文検索
- K. 誤りは拒否される
- A. 演算子の総当たり
- B. 述語の総当たり
- I. メタ照会の全網羅

### `test-suite-v49.js` — v1.30: コマンド全網羅（v43〜v48）で見つかった欠陥の回帰と、

- A. v1.30 で直した欠陥の回帰
- B. 三値論理の完全な真理値表
- C. 同じ関数をあらゆる句の位置で使う
- D. 結合 × 述語 × 並べ替え の行列
- E. 集約とウィンドウの組み合わせ
- F. 部品を積み上げた大きなクエリ
- A1. 桁数・長さが NULL なら結果も NULL
- A2. 定義域の外は NaN ではなく NULL
- A3. 日付の単位名の誤りは知らせる
- A4. 式の中の意図した誤りは NULL に丸めない
- A5. INITCAP の語の区切り
- A6. 引数個数の検査
- A7. TO_CHAR の書式
- A8. CAST の型名の検査
- A9. 三値論理
- B. 三値論理の完全な真理値表（列に対して）
- D. 結合 × 述語 × 並べ替え
- G. BETWEEN / IN の左辺 × 値の総当たり
- H. OVER 句の入れ子と ORDER BY の中の式

### `test-suite-v50.js` — コマンド全網羅（補遺）: スカラー式の総当たり

- A. 算術演算子 × 被演算子の全組み合わせ
- B. 比較演算子 × 被演算子の全組み合わせ（三値論理）
- C. 文字列の比較と連結
- D. CASE 式の全分岐
- E. NULL を含む式の伝播
- F. 演算子の結合順序
- G. 入れ子にした式
- H. 列に対して同じ式を評価する
- A. 算術演算子 × 被演算子
- B. 比較演算子 × 被演算子（三値論理）

### `test-suite-v51.js` — 書き味 (1/5): 字句とレイアウト

- A. 大文字小文字（キーワードも識別子も区別しない）
- B. 空白・改行・タブ・CRLF・前後の余白・末尾のセミコロン
- C. コメント（行コメント / ブロックコメント / 併用）
- D. 空白 1 個ずつを改行へ差し替える総当たり
- E. 空白 1 個ずつをブロックコメントへ差し替える総当たり
- F. 空白 1 個ずつを「行コメント＋改行」へ差し替える総当たり
- G. 識別子・別名・修飾の書き分け
- H. 受け付けない書き方（MySQL 系の方言に寄せた仕様）
- A. 大文字小文字
- B. 空白・改行・セミコロン
- C. コメント
- H. 受け付けない書き方（LuminaDB は MySQL 寄りの仕様）

### `test-suite-v52.js` — 書き味 (2/5): 同じ意味の別の書き方

- A. 述語の言い換え（= / <> / < / BETWEEN / IN / IS NULL）
- B. 論理演算の言い換え（交換法則・ド・モルガン・分配法則・二重否定）
- C. 結合の言い換え（JOIN / カンマ / CROSS+WHERE / 副問い合わせ / 左右の入れ替え）
- D. 集約の言い換え（COUNT(*) / GROUP BY の書き方 / HAVING と副問い合わせ）
- E. 副問い合わせ・CTE・派生表の言い換え
- F. 並べ替えとページングの言い換え
- G. 式と関数の同義形（|| と CONCAT / SUBSTRING の各形 / COALESCE の各形 など）
- H. 集合演算の言い換え
- A. 述語の言い換え
- B. 論理演算の言い換え（3 値論理でも成り立つ形だけを並べる）
- C. 結合の言い換え
- D. 集約の言い換え
- E. 副問い合わせ・CTE・派生表
- F. 並べ替えとページング
- G. 式と関数の同義形
- H. 集合演算

### `test-suite-v53.js` — 書き味 (3/5): 句の組み合わせと組み立て方

- A. 句の有無の総当たり × 書き方
- B. 結合の並べ替え（内部結合は順序を変えても同じ）
- C. ウィンドウ句の書き分け（インライン / WINDOW 句 / フレームの綴り）
- D. まとめ方の書き分け（ROLLUP / CUBE / GROUPING SETS / UNION ALL）
- E. 集合演算の括り方と ORDER BY / LIMIT の位置
- F. FROM の書き分け（表 / 派生表 / CTE / VALUES）
- A. 句の有無の総当たり
- B. 結合の並べ替え
- C. ウィンドウ句の書き分け
- D. まとめ方の書き分け
- E. 集合演算の括り方
- F. FROM の書き分け

### `test-suite-v54.js` — 書き味 (4/5): 関数呼び出しと式の書き方

- A. 関数呼び出しの書き味（9 通り × 関数）
- B. 引数の書き方（リテラル / 式 / 入れ子 / 括弧の重ね掛け）
- C. 演算子の優先順位と括弧
- D. CASE 式の書き分け
- E. 型変換の綴り
- F. 日付・時刻の式の書き方
- G. JSON の取り出し方
- H. 配列・文字列関数の別綴り
- A. 関数呼び出しの書き味
- B. 引数の書き方
- F. 日付・時刻の式
- H. 文字列関数の別綴り

### `test-suite-v55.js` — 書き味 (5/5): DML・DDL・トランザクション

- A. INSERT の書き方（列リスト・複数行・SELECT 挿入・SET 形・UPSERT）
- B. UPDATE の書き方（SET の並び・別名・副問い合わせ・FROM 併用）
- C. DELETE の書き方
- D. DDL の書き方（列定義・制約・ALTER・索引）
- E. トランザクション文の綴り
- F. 書き換え系の字句変換（大小文字・空白・改行・コメント・セミコロン）
- G. 空白 1 個ずつを改行 / ブロックコメントへ差し替える総当たり
- H. 受け付けない書き方
- F. 字句変換（すべての基準文に掛ける）
- G. 空白 1 個ずつの置き換え（改行 / ブロックコメント）
- D. DDL の書き方

### `test-suite-v56.js` — 書き味 (補遺): 実務の整形スタイルと総合シナリオ

- A. クエリ全体に効く整形スタイル
- B. 空白 1 個ずつを改行へ差し替える総当たり
- C. 空白 1 個ずつをブロックコメントへ差し替える総当たり
- D. 整形ツール風の体裁（先頭カンマ・句ごとの改行・インデント）
- E. メタ照会（SHOW / DESCRIBE / EXPLAIN / INFORMATION_SCHEMA）の書き味
- F. 同じ集計を別の組み立て方で書く（総合）
- D. 整形ツール風の体裁
- E. メタ照会の書き味
- F. 同じ集計を別の組み立て方で書く

### `test-suite-v57.js` — 特殊なクエリ構成 (1/4): 深さと幅

- A. 入れ子の深さ（派生表 / CTE 連鎖 / 関数 / 括弧 / CASE / 副問い合わせ）
- B. 句の幅（SELECT 項目 / IN リスト / 演算項 / WHEN / GROUP BY / ORDER BY / JOIN 表数）
- C. 深い構造 × 外側の句（WHERE / GROUP BY / ORDER BY / ウィンドウ）
- D. 集合演算の枝数と括り方
- E. 深い構造を整形して書く（改行・コメントを挟む）
- F. 限界（受け付けない深さ・大きさ）
- A. 入れ子の深さ
- A1. 派生表を n 段重ねる
- A2. CTE を n 本つなぐ
- A3. 関数を n 段重ねる（値は変わらない関数を選ぶ）
- A4. 括弧を n 重にする
- A5. CASE を n 段入れ子にする（内側ほど先に効くので、外側は常に内側へ流す）
- A6. 副問い合わせを n 段入れ子にする（IN は 1 段ごとに全行走査が増えるので浅めに）
- B. 句の幅
- B1. SELECT 項目を n 個並べる（最後の項目だけを見る）
- B2. IN リストを n 個にする
- B3. 演算項を n 個つなぐ
- B4. CASE の WHEN を n 個並べる（どれにも当たらない ELSE へ落とす）
- B5. ORDER BY のキーを n 本にする（先頭が効くので結果は同じ）
- B6. GROUP BY の列数を増やす（一意な列を混ぜるので 1 行 1 グループ）
- B7. 同じ表を n 回結合する（1 対 1 なので行数は変わらない）。
- C. 深い構造 × 外側の句
- E. 深い構造を整形して書く

### `test-suite-v58.js` — 特殊なクエリ構成 (2/4): 縮退したデータと境界

- A. 集約（表 × 集約関数）
- B. まとめ方（GROUP BY / DISTINCT / HAVING）
- C. ページング（LIMIT × OFFSET の格子）
- D. 述語（常に真・常に偽・NULL 比較・境界値）
- E. 並べ替え（全同値・全 NULL・NULLS FIRST / LAST）
- F. 結合（空表・1 行・重複との組み合わせ）
- G. 集合演算（空集合・自分自身・重複）
- H. ウィンドウ関数
- I. 書き換え（空表・全行・0 行に当たる UPDATE / DELETE）
- A. 集約 × 縮退した表
- B. まとめ方
- D. 述語（常に真・常に偽・NULL 比較・境界）
- G. 集合演算
- I. 書き換え（0 行に当たる / 全行に当たる）

### `test-suite-v59.js` — 特殊なクエリ構成 (3/4): 句とスコープの相互作用

- A. 副問い合わせの置き場所 × 形（スカラー / IN / EXISTS / 相関）
- B. 名前の衝突とスコープ（別名・CTE・派生表・シャドーイング）
- C. 句の同時使用（DISTINCT / GROUP BY / HAVING / QUALIFY / ORDER BY / LIMIT）
- D. 相関の位置（SELECT / WHERE / HAVING / ORDER BY / JOIN ON）
- E. 集合演算と句の相互作用
- F. 結合条件の特殊形（定数 / NULL / OR / 不等号 / 関数 / 副問い合わせ）
- G. ウィンドウ関数と GROUP BY・QUALIFY の相互作用
- H. 受け付けない組み合わせ
- A. 副問い合わせの置き場所 × 形
- B. 名前の衝突とスコープ
- C. 句の同時使用
- D. 相関の位置
- F. 結合条件の特殊形

### `test-suite-v60.js` — 特殊なクエリ構成 (4/4): 極端な値と型

- A. 極端な数値 × 演算子
- B. 極端な数値 × 数値関数
- C. 特殊な文字列 × 文字列関数
- D. 遠い日付・境界の日付 × 日付関数
- E. 型の混在（比較・並べ替え・集約）
- F. 極端な値を列に入れて操作する
- G. JSON の特殊な形
- H. 丸めと精度
- D. 遠い日付・境界の日付
- E. 型の混在

### `test-suite-v61.js` — 特殊なクエリ構成 (補遺): 実行条件を変えても答えは変わらない

- A. 索引の有無（なし / 単一列 / 複合 / UNIQUE）
- B. 行の挿入順序（昇順 / 降順 / 入り混じり）
- C. トランザクションの内外・ロールバック後
- D. ビュー・一時表・CTE を経由しても同じ
- E. 式キャッシュが温まっていても同じ
- F. 書き換え文の特殊な構成（自己参照 UPDATE / FROM 併用 / UPSERT の連鎖）
- G. 制約・トリガーのある表でも読み出しは同じ
- A. 索引の有無
- B. 行の挿入順序
- F. 書き換え文の特殊な構成

### `test-suite-v62.js` — v1.33 で足した命令・関数の総点検

- A. BTRIM(s [, chars])
- B. ENCODE(s, fmt)
- C. ORD(s)
- D. UNISTR(s)
- E. CONTAINS(s, sub)
- F. TIMEDIFF(a, b)
- G. YEARWEEK(d)
- H. PERIOD_ADD / PERIOD_DIFF
- I. JULIAN_DAY / JULIANDAY
- J. CONVERT_TZ
- K. LOCALTIME / LOCALTIMESTAMP
- L. JSON_SEARCH / JSON_MERGE_PRESERVE
- M. ARRAY_DISTINCT / ARRAY_CAT / ARRAY_REVERSE
- N. 集計: EVERY / PRODUCT / APPROX_COUNT_DISTINCT
- O. 文: CREATE/DROP DATABASE と USE
- P. 文: ALTER VIEW / CREATE TEMPORARY VIEW
- Q. 文: UNLOGGED / インデックスの USING
- R. 文: EXPLAIN VERBOSE / SHOW ENGINES / SHOW COLUMNS LIKE / DESCRIBE col
- S. 文: SET @@var / RESET / DO / EXECUTE IMMEDIATE
- T. 文: PRAGMA foreign_keys / CHECKSUM / REPAIR / REFRESH CONCURRENTLY
- U. 文: ORDER BY ... USING
- V. 総合: 新機能どうしの組み合わせ
- W. 広い総当たり（値の組み合わせ）
- W1. CONTAINS: 文字列 × 部分文字列の総当たり
- W2. BTRIM: 文字列 × 文字集合の総当たり
- W3. CONVERT_TZ: 時間帯の全ペア
- W4. TIMEDIFF: 時刻の全ペア
- W5. ORD: 1 文字ずつ UTF-8 の畳み込みと突き合わせる
- W6. PERIOD_ADD / PERIOD_DIFF: より広い期間と移動量
- W7. JULIAN_DAY: 日付と参照値（1970-01-01 00:00 = 2440587.5）
- W8. YEARWEEK: WEEK() との整合を広い日付で
- W9. ENCODE: 入力の総当たり（既存の同義関数と突き合わせる）

### `test-suite-v65.js` — 複合キーのハッシュ結合が入れ子ループと同じ答えを返すか

- A. 結合種別 x ON の形（複合 2 列・3 列・等価 + 不等号・等価 + 関数）
- B. 型寄せ（__eq と同じ規則で一致するか: 数値らしい文字列・真偽値・日付の綴り違い）
- C. NULL を含むキー（等価結合に参加しない / 外部結合では行が残る）
- D. 多対多・重複キー・行の並び
- E. 計画が実際にハッシュ結合になっているか（入れ子ループへの逆戻りを検出する）
- F. キーに出来ない ON はハッシュへ載せない（OR・照合順序付き列）
- A. 結合種別 x ON の形
- B. 型寄せ — キーは __eq と同じ規則で一致しなければならない
- C. NULL を含むキー
- D. 多対多・行の並び
- E. 計画が実際にハッシュ結合になっているか
- F. キーに出来ない ON はハッシュへ載せない

### `test-suite-v66.js` — WHERE に連言があるときの索引選択

- A. 索引経路と全表走査経路が同じ答えを返す
- B. どの索引が選ばれるか（主キー / UNIQUE 優先、次に相異なりキー数）
- C. 型寄せ（BOOLEAN 列への `ok = 1`、INTEGER 列への文字列）
- D. NULL と三値論理
- E. 索引に載せない WHERE（OR・式・列同士の比較・照合順序付き）
- F. 索引を張った後・消した後で答えが変わらない
- B. どの索引が選ばれるか
- C. 型寄せ — 索引のキーは生値なので、比較側の寄せと食い違わせない
- E. 索引に載せない WHERE
- F. 索引を張った / 消した で答えが変わらない

### `test-suite-v67.js` — ORDER BY ... LIMIT を全件並べ替えずに解く

- A. 全件並べ替え + JS 側で切った参照と総当たりで一致する
- B. 上位 k 件を使わない条件（TOP n PERCENT / WITH TIES / DISTINCT ON）
- C. 閾値の境目（切り替わる大きさの前後で答えが変わらない）
- D. 句の組み合わせ（GROUP BY / DISTINCT / 結合 / 派生表 / 集合演算）
- A. 参照との総当たり
- B. 上位 k 件では解けない形は、従来どおり全件を並べ替える
- C. 閾値の境目
- D. 句の組み合わせ

### `test-suite-v68.js` — 数値と時刻の「黙って誤る」ところ

- A. 十進の和が合う       SUM(0.10 + 0.20) が 0.30000000000000004 だった
- B. 整数の桁落ちを断る   9007199254740993 が黙って ...992 で格納されていた
- C. IANA タイムゾーン    'Asia/Tokyo' が Unknown time zone で落ちていた
- A. 十進の和
- 式の中の加減乗も十進で合う（v1.38）
- B. 整数の桁落ち
- C. IANA タイムゾーン

### `test-suite-v69.js` — 行数に対して二乗・線形だった処理の作り直し

- A. ウィンドウのフレーム集計   行ごとにフレームを作り直していた（32,000 行で 27 秒）
- B. LIMIT の打ち切り           全行を組み立ててから捨てていた（40 万行で 164ms）
- C. 文字列プールの自動回収     UPDATE のたびに伸び続け、上限で挿入不能になっていた
- D. IN (副問い合わせ) の重複   相異なり 1,000 個を 20 万要素として毎行確保していた
- A. ウィンドウのフレーム集計
- B. LIMIT の打ち切り
- C. 文字列プールの自動回収
- D. IN (副問い合わせ) の重複除去

### `test-suite-v70.js` — 範囲検索を索引で引く / MIN・MAX を 1 度のなめで求める

- A. 範囲の索引経路と全表走査が一致する
- B. 境界（>, >=, <, <=, BETWEEN）と空区間
- C. 索引に載せない範囲（型混在・照合順序・広すぎる区間）
- D. データを変えたら並べたキーも作り直される
- E. MIN / MAX が 1 度のなめで正しい値を返す
- C. 索引に載せない範囲
- D. データを変えたら並べたキーも作り直す
- E. MIN / MAX
- F. EXPLAIN の見積り

### `test-suite-v71.js` — 全文検索の転置索引

- A. 索引の有無で答えが一致する（語・句・前方一致・ブール演算子）
- B. 候補を作れない問い合わせは全表走査へ落とす
- C. 索引の DDL（重複・IF NOT EXISTS・存在しない列）
- D. データを変えたら索引も追随する
- E. 語の切り方が照合側と一致している
- A. 索引の有無で答えが一致する
- B. 候補を作れない問い合わせは全表走査
- C. DDL
- F. 相関 EXISTS の非相関化

### `test-suite-v72.js` — 画面から機能へ辿り着くための 8 つの仕掛け

- A. 配色     … 選択の往復と、暗い側の CSS が実際に効いていること
- B. パレット … 打った語が種別を跨いで当たること / '>' の絞り込み
- C. 保存済み … 追加・重複の扱い・削除・ファイルへの同梱
- D. グラフ   … 軸の推測、描けない結果の見分け、SVG が出ること
- E. グリッド … 列の要約・列幅・セルからの絞り込み SQL の組み立て
- F. エラー   … 位置の当て方（当てられないときに出さないこと）
- G. 辞書     … 表 × 列の行と Markdown
- H. 共有     … 往復と、**自動実行しないこと**
- A. 表示テーマ
- B. コマンドパレット
- C. 保存済みクエリ
- D. 結果のグラフ
- E. 結果グリッドの列操作
- F. エラーの位置
- G. データ辞書
- H. 共有リンク

### `test-suite-v73.js` — 実データで詰まる 10 箇所

- A. CSV     … 文字コードの判定・日本語の見出し・列名と型の割り当て
- B. 表の作成 … GUI から CREATE TABLE
- C. 下見     … UPDATE / DELETE を実行せずに対象行を見る
- D. パラメータ … :name / ? と、`::` キャストを取り違えないこと
- E. エディタ  … 検索置換・括弧の対応・行番号
- F. 比較     … 追加 / 削除 / 変更の突き合わせ
- G. グリッド  … 行番号・範囲選択・集計・NULL と空文字
- H. 集計画面  … 組み立てた SQL が実際に通ること
- I. レポート  … 自己完結した HTML
- J. 実行時間  … 記録の画面
- A. CSV — 日本語のデータで詰まっていた 2 箇所
- B. 表の作成（GUI）
- C. 下見（実行せずに確かめる）
- D. パラメータ
- E. エディタ（検索置換 / 括弧 / 行番号）
- F. 結果の比較
- G. 結果グリッド（行番号 / 範囲選択 / NULL と空文字）
- H. クロス集計
- I. レポート
- J. 実行時間の記録

### `test-suite-v74.js` — 集約の NULL・0 除算・精度の警告（v2.0 で動かした意味論）

- A. 空集合・全 NULL の集約
- B. 集約が式の途中にいる場合
- C. PIVOT の空セルだけは 0
- D. 統計関数は丸めない
- E. SET division_by_zero
- F. 倍精度で表せない整数リテラルの警告
- A. 空集合・全 NULL の集約は NULL（COUNT だけ 0）
- B. 集約が式の途中にいる場合。ここが 0 だと「該当なし」が数字になる
- C. PIVOT の空セルだけは 0 で埋める（集計表として読めるように）
- D. 統計関数は丸めない（4 桁で切ると小さい散らばりが 0 になる）
- F. 倍精度で表せない整数リテラル
- G. 書かれた綴りを覚えている（照合は小文字のまま）
- H. 同じ形の式でも、リテラルが違えば別の答え

### `test-suite-v75.js` — 一度も踏まれていなかった経路

- A. 更新可能ビュー
- B. WITH CHECK OPTION
- C. INSTEAD OF トリガ
- D. 階層問い合わせ（CONNECT BY）
- E. 分位数と GROUP BY ALL
- F. 名前付き制約 / 手続きの CASE
- G. 列の位置と容量の拡張
- A. 更新可能ビュー — ビュー越しの INSERT / UPDATE / DELETE
- B. WITH CHECK OPTION — 書いた行がビューの外へ出るのを止める
- C. INSTEAD OF トリガ — ビューへの書き込みを別の動作へ差し替える
- H. 転んだときの経路（例外の包み方・途中まで書いた行の巻き戻し）
- I. 失敗の返し方（生の例外を漏らさない・種類の印が付く）
- J. 一時表の後片付け（転んだ経路でも残らない）

### `test-suite-v77.js` — 一般の利用者が最初に触るところ

- A. 落とす   … 落とせる場所がデータ画面の奥だけだった。画面のどこへでも
- B. 貼る     … 表計算からコピーしたタブ区切りの受け口が無かった
- C. 振り分け … .xlsx を落としても黙って何も起きなかった
- D. 文言     … 「ファイルを選ぶ」が 2 つ並んでいて区別が付かない
- A. 画面のどこへでも落とせる
- B. 貼り付け — 受けてよい形だけを受ける
- C. 読めないものは、黙らずに理由を言う
- D. 文言 — 同じ名前のボタンが 2 つ並ばない
- E. 取り込んだら、そのまま見せる
- F. 初めて開いた人へ出す帯
- G. 名前で何が起きるかが読めること
- H. 初回のエディタは 1 文だけ
- I. 危ない実行のあと、何が起きたかが画面に残る
- J. 表ごと消したときも戻せる
- K. いまどの表を見ているか
- L. エラーは日本語で意味を先に言う
- M. 取り消しは 1 段ではなく積む
- N. 結果バーは、よく使うもの以外を畳む
- O. パレットの語が、ボタンの名前と揃っている
- P. 左上を片付ける — 毎回は触らないものは「設定」へ
- P2. キー操作の一覧は「設定」の中にあり、別モーダルではない
- P3. モーダルの前後関係は「開いた順」で決まる
- Q. 実行ログの窓 — 動かせる / 出さないでおける

### `test-suite-v78.js` — 画面の配分と、迷わないための道

- A. 配分   … 1280x800 で結果が見えていたのは画面の 39%、9 行だけだった
- B. 結果   … 行の高さ・列幅・脚注の数・0 件のときの手掛かり
- C. 書く   … 候補の確定のしかた・文法が通るかどうか・取り消しの指す先
- D. データ … 見本の業務データ・書き出しの選び方・札のまとめ方
- E. 迷子   … 設定の中身・開いている画面の名前・戻る・保存クエリの検索
- F. 手応え … 進み具合の分母・コピーの件数・作った表の在り処
- G. ログ   … 窓の大きさと置き場
- H. 安心   … 消す前のバックアップ
- A. 画面の配分
- B. 結果を読む
- C. 書く
- D. データ
- E. 迷子にならない
- F. 手応え
- G. 実行ログの窓
- H. 安心して使う

### `test-suite-v76.js` — 外から来たファイルと、区切り文字

- A. 控えの復元 … 表名・列名を検査していなかった。細工した控えを渡すと
- B. 読み込み側 … 既に汚れた保存領域を丸ごと読めなくしないため、
- C. 逃げ道の閉じ … 画面側も表名をエスケープする。入口で塞いだあとも
- D. 区切り文字 … `;` の CSV（独・仏ロケールの Excel）・TSV・縦棒が
- E. 騙されない … 引用符の中の区切り文字、見出しにだけ入っている区切り文字
- A. 控えの復元 — 名前を検査する
- B. 読み込み側は飛ばす（既に汚れた保存領域を全損にしない）
- C. 画面側も閉じる — 入口を塞いだあとの二重の守り
- D. 区切り文字の見当付け
- E. 騙されないこと
- F. 指定したときは指定に従い、外れていれば添える
- G. LIMIT / OFFSET — 黙って読み替えない
- H. FROM 句の呼び名が重なっていないか
- I. ワーカーはセッションも受け取る
- J. 失敗の印（errorCode）— OTHER に寄せ集めない
- K. GROUP BY に無い裸の列（MySQL 方式。DIVERGENCES に書いた）
- L. 文字と背景のコントラスト
- M. 訳が当たっているか
- N. 打ち間違いの助言 — 当てる先を間違えない
- O. 結合で曖昧な列は左（維持すると決めた。DIVERGENCES に明記）
- P. LIMIT を走査そのものへ押し下げる
- 打ち切ってよい形（値まで確かめる）
- 打ち切ってはいけない形（先頭 k 行では答えが出ない）
- Q. 同じ引数式の集約は 1 回だけ走らせる

