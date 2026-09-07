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
  /** ';' 区切りの複数文を順に実行する */
  executeScript(sql: string): QueryResult;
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
