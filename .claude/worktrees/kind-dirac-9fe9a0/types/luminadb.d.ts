// LuminaDB の公開 API の型。実装は素のスクリプトなので、ここは手書きで追随させる。
// window.LuminaDB（ブラウザ）と index.mjs（Node / Bun）で同じ形を指す。
//
// 以前はエンジン（DatabaseEngine / Table / createDatabase）だけを書いていて、
// README が例示している `LuminaDB.query(sql, params)` も worker も
// 1 行も無かった。TypeScript から使う人には「無い API」に見えていたことになる。

/** 1 行ぶんの結果。列名 -> 値 */
export type Row = Record<string, string | number | boolean | null>;

/** バインドする値。配列は IN (:ids) のリストへ展開される */
export type BindValue = string | number | boolean | null | Date | Array<string | number | boolean | null>;
/** `:name` / `@name` / `?` に渡す値 */
export type Params = Record<string, BindValue> | BindValue[];

/**
 * executeQuery / query の戻り。エラーは throw ではなく error に入る。
 *
 * 成功と失敗で形が違う（失敗時は `data` が付かない）ので、
 * **必ず `error` を先に見る**こと。見忘れると `data` が undefined のまま先へ渡る。
 * 見忘れたら止めたいときは `queryOrThrow` / `executeQueryOrThrow` を使う。
 */
/**
 * 失敗の種類。文言を読まずに分岐するための短い印。
 *
 * 文言（`error`）は他DBと見比べられるように英語で、何を直せばよいかを名指しする
 * 形を保つ。そこへコードを埋めると全部の文言が変わるので、**別の欄**にしてある。
 * 分類が増えると、以前 `'OTHER'` だったものが別の印になる——
 * **印が付いていないことに意味を持たせない**こと。
 */
export type QueryErrorCode =
  | 'EMPTY' | 'BIND' | 'TIMEOUT' | 'READ_ONLY' | 'SYNTAX'
  | 'TABLE_NOT_FOUND' | 'TABLE_EXISTS' | 'COLUMN_NOT_FOUND' | 'COLUMN_EXISTS'
  | 'VIEW_NOT_FOUND' | 'INDEX_NOT_FOUND' | 'ROUTINE_NOT_FOUND'
  | 'CONSTRAINT_PRIMARY_KEY' | 'CONSTRAINT_UNIQUE' | 'CONSTRAINT_NOT_NULL'
  | 'CONSTRAINT_CHECK' | 'CONSTRAINT_FOREIGN_KEY' | 'VIEW_CHECK_OPTION'
  | 'TYPE' | 'DIVISION_BY_ZERO' | 'COLLATION' | 'TRANSACTION' | 'LIMIT'
  | 'AGGREGATE' | 'INVALID_BACKUP'
  | 'REGEXP_REFUSED' | 'RESERVED' | 'UNSUPPORTED' | 'OTHER';

export interface QueryResult {
  data?: Row[];
  error?: string;
  /** 失敗の種類。`error` があるときだけ付く */
  errorCode?: QueryErrorCode;
  /** 実行時間 (ms) */
  executionTime?: number;
  /** 走査した行数 */
  scannedRows?: number;
  /** DML が触れた行数 */
  affectedRows?: number;
  /** 実行時の警告（NO_WHERE など） */
  warnings?: Array<{ Level: string; Code: string; Message: string }>;
}

export interface SelectOptions {
  columns?: string[];
  where?: Record<string, unknown>;
  orderBy?: string;
  limit?: number;
  offset?: number;
}

export interface CSVOptions {
  /** 表が無ければ作る */
  create?: boolean;
  /** 取り込み前に既存行を消す */
  replace?: boolean;
  /** 区切り文字（1 文字。既定 ','） */
  delimiter?: string;
  /** 1 行目を見出しとして扱う（既定 true） */
  header?: boolean;
  /** 列名を呼ぶ側で決める（日本語の見出しはここで置き換える） */
  columns?: string[];
  /** 列の型。省略すると中身から推定する（DATE / INTEGER / FLOAT / BOOLEAN / TEXT） */
  types?: string[] | Record<string, string>;
}

export interface CSVResult extends QueryResult {
  /** 取り込んだ行数 */
  rows?: number;
  /** 実際に作られた列名 */
  columns?: string[];
}

export interface StorageInfo {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

export interface StatusResult {
  status: {
    version: string;
    tables: number | null;
    total_rows: number | null;
    [k: string]: unknown;
  };
  storage?: StorageInfo;
}

/** ワーカー側の複製に対する操作。書き込みは既定で断られる */
export interface WorkerAPI {
  query(sql: string, params?: Params): Promise<QueryResult>;
  /** 書き込みを含む場合は { allowWrites: true } が要る。pull() を呼ぶまで本体へは戻らない */
  exec(script: string, opts?: { allowWrites?: boolean }): Promise<QueryResult>;
  /** ワーカー側の変更をメインスレッドへ取り込む */
  pull(): Promise<unknown>;
  /** メインスレッドの状態をワーカーへ送る */
  push(): Promise<unknown>;
  tables(): Promise<string[]>;
  terminate(): void;
  /** 差し替えると、複数文の実行中に進み具合を受け取れる */
  onProgress?: ((p: { done: number; total: number }) => void) | null;
}

/** ブラウザの window.LuminaDB / index.mjs の既定エクスポートが指す公開 API */
export interface LuminaDBAPI {
  readonly version: string;
  /** 1 文を実行する。params の値はエスケープして埋め込まれる（本物のバインドではない） */
  query(sql: string, params?: Params): QueryResult;
  /** ';' 区切りの複数文を順に実行する */
  exec(script: string): QueryResult;
  insert(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): QueryResult;
  upsert(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): QueryResult;
  update(table: string, changes: Record<string, unknown>, where: Record<string, unknown>): QueryResult;
  remove(table: string, where: Record<string, unknown>): QueryResult;
  select(table: string, opts?: SelectOptions): QueryResult;
  count(table: string, where?: Record<string, unknown>): { count: number } & QueryResult;
  /** throw したら丸ごと巻き戻す */
  transaction<T>(fn: (api: LuminaDBAPI) => T): T;
  tables(): string[];
  status(): StatusResult;
  on(event: string, handler: (payload: unknown) => void): void;
  off(event: string, handler: (payload: unknown) => void): void;
  /** CSV の見出しを調べる（実際の列名と、置き換えが要るかが判る） */
  inspectCSVHeader(text: string, opts?: CSVOptions): { headers: string[]; names: string[]; error?: string };
  importCSV(text: string, table: string, opts?: CSVOptions): CSVResult;
  exportCSV(table: string): string;
  /** タブ間のリーダー選出。戻り値の release() で降りる */
  onLeader(cb: () => void): { release(): void };
  /** 式コンパイルのキャッシュの当たり具合 */
  cacheStats(): { hits: number; misses: number; size: number; hitRate: number };
  /** 別スレッドの複製 */
  worker: WorkerAPI;

  // --- 読み取りの近道（どれもエラーは throw する） -------------------------
  /** 行の配列だけを返す */
  rows(sql: string, params?: Params): Record<string, unknown>[];
  /** 先頭の 1 行。無ければ null */
  row(sql: string, params?: Params): Record<string, unknown> | null;
  /** 先頭行・先頭列の値。無ければ null */
  value(sql: string, params?: Params): unknown;
  /** 1 行取得。where はオブジェクトか、主キーの値そのもの */
  get(table: string, where: Record<string, unknown> | string | number): Record<string, unknown> | null;
  /** 1 列ぶんの値の配列 */
  pluck(table: string, column: string, opts?: SelectOptions): unknown[];
  /** 結果を CSV の文字列で */
  csv(sql: string, params?: Params): string;
  /** DESCRIBE 相当の列定義 */
  schema(table: string): Record<string, unknown>[];
  /** 実行計画 */
  explain(sql: string, params?: Params): Record<string, unknown>[];
  /** 1 行ずつ渡す。false を返すと打ち切り */
  each(sql: string, params: Params | undefined, cb: (row: Record<string, unknown>, i: number) => unknown): number;
  /** LIMIT / OFFSET で切って渡す（ピークメモリを抑える）。SQL に LIMIT を書かないこと */
  eachBatch(sql: string, params: Params | undefined, batch: number,
            cb: (rows: Record<string, unknown>[], i: number) => unknown): { rows: number; batches: number };
  /** eachBatch の反復子版（for...of で回せる） */
  cursor(sql: string, params?: Params, batch?: number): Generator<Record<string, unknown>[], void, unknown>;
  /** 同じ文を繰り返し実行する。値はエスケープして埋め込まれる（本物のバインドではない） */
  prepare(sql: string): {
    all(...params: unknown[]): Record<string, unknown>[];
    get(...params: unknown[]): Record<string, unknown> | null;
    value(...params: unknown[]): unknown;
    run(...params: unknown[]): QueryResult;
  };

  // --- 書き込み ------------------------------------------------------------
  /** remove() の別名 */
  delete(table: string, where: Record<string, unknown>): QueryResult;
  /** JS の配列をそのまま表へ入れる */
  importJSON(table: string, rows: Record<string, unknown>[], opts?: { create?: boolean; replace?: boolean }): QueryResult;
  /** 表を JS のオブジェクトへ出す。省略すると全表 */
  exportJSON(tables?: string | string[]): Record<string, Record<string, unknown>[]>;
  /** SQL ダンプ（CREATE + INSERT）を 1 本の文字列で */
  exportSQL(tables?: string | string[]): string;

  // --- 保存領域 ------------------------------------------------------------
  /** 使用量と、消えない設定になっているか */
  storage(): Promise<StorageInfo & { estimatedBytes?: number; tables?: number; rows?: number }>;
  /** 「勝手に消さない」を OS へ頼む。断られることがある */
  persist(): Promise<{ granted: boolean }>;
  /** 直近の自動保存で何表書いて何表省いたか（差分保存が効いているかの確認用） */
  saveStats(): { tables: number; written: number; writtenColumns: number; skipped: number; removed: number; full: boolean } | null;
  /** 他タブの保存へ自動追従するか。引数なしで現在値 */
  autoReload(flag?: boolean): boolean;

  // --- 控え（ファイル） ----------------------------------------------------
  /** 完全な状態を 1 つの JSON 文字列で */
  backup(): string;
  /** その JSON をファイルとして落とす */
  download(filename?: string): unknown;
  /**
   * 控えから戻す。**外から来たファイルとして扱う**。表名・列名に使えない文字が
   * 1 つでもあれば errorCode: 'INVALID_BACKUP' で丸ごと断る
   */
  restoreBackup(text: string): QueryResult;

  // --- 巻き戻し（メモリ内・保存対象外） ------------------------------------
  snapshot(name: string): QueryResult;
  restore(name: string): QueryResult;
  snapshots(): Record<string, unknown>[];
  dropSnapshot(name: string): QueryResult;

  // --- 変更の購読 ----------------------------------------------------------
  /** SQL の結果が変わったら呼ばれる。戻り値の unsubscribe() で降りる */
  subscribe(sql: string, params: Params | undefined, cb: (rows: Record<string, unknown>[]) => void): { unsubscribe(): void };
  unsubscribe(sub: unknown): boolean;
  /** db.executeQuery を直に呼んだときなど、明示的に見直させる */
  refresh(): number;

  // --- 版とマイグレーション ------------------------------------------------
  /** PRAGMA user_version。引数なしで現在値 */
  schemaVersion(v?: number): number;
  /** version 昇順に、まだ当てていないものだけ当てる */
  migrate(steps: { version: number; up: string | ((api: LuminaDBAPI) => unknown) }[]): QueryResult;

  // --- 測る ----------------------------------------------------------------
  /** 直近クエリの内訳（SHOW PROFILE） */
  profile(): Record<string, unknown> | null;
  /** 遅かったクエリのリングバッファ */
  slowQueries(): Record<string, unknown>[];
  /** 式コンパイルのキャッシュを捨てる */
  clearCache(): unknown;

  // --- そのほか ------------------------------------------------------------
  readonly name: string;
  /** postMessage を受け付けるオリジン。既定は自分自身だけ */
  allowedOrigins: string[];
  /** 文単位の実行時間上限 (ms)。0 で無制限。引数なしで現在値 */
  timeout(ms?: number): number;
  /** 複数タブのうち自分が代表か（onLeader で選出） */
  isLeader(): boolean;
  /** 読み取り専用の切り替え。{ lock: true } を付けると SQL からは戻せない */
  readOnly(value?: boolean, opts?: { lock?: boolean }): boolean;
  /** 区切り文字の見当付け（画面側もこれを呼ぶ）。内部向け */
  _detectCsvDelimiter(text: string): string;
}

/** SQL エンジン本体 */
export declare class DatabaseEngine {
  constructor();
  /** 文単位の時間上限 (ms)。0 で無制限（既定）。式の評価中（正規表現など）は割り込めない */
  statementTimeoutMs: number;
  /** 書き込みを拒否する */
  readOnly: boolean;
  /**
   * 1 文を実行する。
   *
   * **パラメータは受け取らない** — 第 2 引数はエンジン内部の「サブクエリか」の
   * 目印なので、`executeQuery(sql, params)` と書くとエラーになる。
   * 値を差し込むなら下の `query(sql, params)` を使う。
   */
  executeQuery(sql: string): QueryResult;
  /**
   * 値を埋めてから 1 文を実行する。
   *
   *     db.query('SELECT * FROM t WHERE id = ?', [1])
   *     db.query('SELECT * FROM t WHERE id = :id', { id: 1 })
   *     db.query('SELECT * FROM t WHERE id IN (:ids)', { ids: [1, 3] })
   *
   * 値はエスケープしてリテラルとして埋める（**本物のバインド変数ではない**）。
   * 表名・列名は値として渡せないので `quoteIdent` を使う。
   */
  query(sql: string, params?: Params): QueryResult;
  /** query と同じだが、失敗したら例外を投げる */
  queryOrThrow(sql: string, params?: Params): QueryResult;
  /** executeQuery と同じだが、失敗したら例外を投げる */
  executeQueryOrThrow(sql: string): QueryResult;
  /**
   * 表名・列名を SQL へ入れる。使える字（英数字と _、先頭は英字か _）以外は例外。
   *
   *     db.query(`SELECT * FROM ${db.quoteIdent(t)} WHERE id = ?`, [1])
   */
  quoteIdent(name: string): string;
  /**
   * ';' 区切りの複数文を順に実行する。
   * onStatement を渡すと 1 文終えるごとに (done, total, sql) で呼ばれる
   * （メインスレッドでは途中の描き直しができないので、主にワーカーの中で使う）
   */
  executeScript(sql: string, onStatement?: (done: number, total: number, sql: string) => void): QueryResult;
  /** ';' 区切りの文へ分解する（文字列リテラル・BEGIN...END を考慮する） */
  splitStatements(sql: string): string[];
  /** IndexedDB 保存用の素の値へ書き出す */
  exportForIDB(): unknown;
  /** exportForIDB の出力から復元する */
  importFromIDB(dump: unknown): void;
  /** 等価な SQL ダンプを組み立てる（先頭に DROP TABLE IF EXISTS が付き、そのまま読み戻せる） */
  exportSQL(): string;
  /** その SELECT が結果グリッドから編集できるか（できない理由も返る） */
  analyzeEditableSelect(sql: string): {
    editable: boolean;
    reason?: string;
    table?: string;
    keyCols?: string[];
    keyBase?: string[];
    colMap?: Record<string, string>;
  };
  readonly tables: Record<string, Table>;
  readonly views: Record<string, string>;
}

/** 列指向のテーブル（TypedArray ストレージ） */
export declare class Table {
  constructor(capacity?: number);
  readonly rowCount: number;
  readonly colTypes: Record<string, string>;
  getValue(col: string, idx: number): string | number | boolean | null;
  getColumnNames(): string[];
}

export declare const LUMINA_VERSION: string;

/**
 * 新しいインメモリのデータベースを作る。**表は 1 つも無い状態**で返る。
 *
 * `LuminaDB.html` の画面は、最初の 1 分を成立させるために users / products / orders
 * の見本を持った状態で始まる。部品として使う場合は入らない（`sampleData: true` で入る）。
 */
export declare function createDatabase(options?: {
  statementTimeoutMs?: number;
  readOnly?: boolean;
  /** 画面と同じ見本の 3 表を入れて始める。既定は false（空） */
  sampleData?: boolean;
}): DatabaseEngine;

declare const _default: {
  createDatabase: typeof createDatabase;
  DatabaseEngine: typeof DatabaseEngine;
  Table: typeof Table;
  LUMINA_VERSION: string;
};
export default _default;

declare global {
  interface Window {
    LuminaDB: LuminaDBAPI;
  }
}
