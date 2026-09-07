    // ============================================================================
    // [DatabaseEngine Expression Library] - 式評価ヘルパーの共有ライブラリ
    // ============================================================================
    // engine-expression.js から切り出した前半。両方とも同じスコープ（<script> を
    // 並べて読む形／ESM の生成物では 1 つの IIFE）に居るので、__EXPR_LIB も
    // LUMINA_FN_ARITY もそのまま向こうから見える。
    //
    // 分けた理由: 1 ファイル 5,666 行は、直す場所を探すのに読み通す必要があり、
    // 差分も読みにくい。境界は自然にここ——**上は「行を評価するための道具」、
    // 下は「SQL のテキストを JavaScript へ組み立てる手続き」**で、
    // 前者は状態を持たず、後者は DatabaseEngine のメソッドとして prototype に載る。
    // ============================================================================
// ============================================================================
    // [DatabaseEngine Expression] - SQL式のJS関数へのコンパイル / 文字列リテラル処理
    // ============================================================================
    // ------------------------------------------------------------------------
    // 式評価ヘルパーライブラリ（モジュール読込時に1度だけ生成される共有オブジェクト）。
    // 以前は _compileCondition が生成する関数の本体に全ヘルパーを文字列として埋め込み、
    // 「行評価のたびに」約190個のクロージャを再生成していた（大規模スキャンの主要コスト）。
    // 現在はコンパイル時に一度だけ分割代入で束縛し、行評価は式本体のみを実行する。
    // 注意: ヘルパーは全て状態を持たない（相関サブクエリは ptrs/dbTables/aliases を
    // 引数で受け取り、シーケンス等は dbTables.__engine__ 経由でエンジンへ到達する）
    // ------------------------------------------------------------------------

    // ------------------------------------------------------------------------
    // 組み込み関数の引数個数（[最小, 最大]。最大 null は可変長）。
    //
    // ここに載せるのは「カンマ区切りの引数しか取らない」関数だけ。
    // EXTRACT / CAST / TRIM / SUBSTRING / POSITION / OVERLAY のように
    // キーワードで引数を区切る綴りを持つ関数は、1 引数と数えてしまうため載せない。
    // 集計・ウィンドウ・ユーザー定義関数も対象外（_checkBuiltinArity 側で除外）。
    // 表に無い名前は従来どおり寛容なままなので、この表は「増やすほど厳しくなる」だけで
    // 既存の動作を狭めることはない
    // ------------------------------------------------------------------------
    // `IN (...)` の照合を O(1) にするための、リストごとの索引。
    //
    // __in はリストを線形に走査していた。`IN (1, 2, 3)` なら何でもないが、
    // `WHERE k IN (SELECT g FROM t)` は同じ 20 万件の配列を 1 行ごとに舐めるので
    // 外側 400 行 × 20 万件 = 8,000 万回の比較になっていた（実測 810ms。
    // 同じ意味を JOIN で書くと 3ms なので、書き方だけで 270 倍違っていた）。
    //
    // WeakMap のキーはリスト配列そのものなので、その配列が生きている間だけ索引も残る。
    // ヘルパーは状態を持たない方針だが、これは配列の同一性に紐づく純粋なメモなので
    // クエリ間へ漏れることはない
    // 全文検索の語切り。転置索引（Table.ftPostings）と照合（__match_against）が
    // 同じ規則で切らないと、索引で拾えない行が出て「索引の有無で答えが変わる」。
    // 1 箇所に置いて両方から使う
    const LUMINA_DEC_PLACES = (v) => {
        if (!isFinite(v)) return -1;
        if (Number.isInteger(v)) return 0;
        const s = String(v);
        const e = s.indexOf('e') !== -1 ? s.indexOf('e') : s.indexOf('E');
        if (e !== -1) {
            const exp = Number(s.slice(e + 1));
            const mant = s.slice(0, e);
            const dot = mant.indexOf('.');
            const mantDec = dot === -1 ? 0 : mant.length - dot - 1;
            const d = mantDec - exp;
            return d > 0 ? d : 0;
        }
        const dot = s.indexOf('.');
        return dot === -1 ? 0 : s.length - dot - 1;
    };
    const LUMINA_FT_TOKENS = (s) => {
        if (s == null) return [];
        return String(s).toLowerCase()
            .replace(/[　-〿・]/g, ' ')
            .split(/[^0-9a-z_À-ɏ぀-ヿ一-鿿]+/)
            .filter(t => t !== '');
    };

    // 検索語の切り出し。転置索引で候補を絞る側（engine-select）と、実際に一致を判定する
    // 側（__match_against）が同じ解釈をしないと、索引経路だけ取りこぼす行が出る
    const LUMINA_FT_PARSE = (query, mode) => {
        const raw = String(query == null ? '' : query);
        const boolean = /bool/i.test(String(mode || ''));
        const terms = [];
        const re = /([+-]?)(?:"([^"]*)"|(\S+))/g;
        let m;
        while ((m = re.exec(raw))) {
            const body = m[2] !== undefined ? m[2] : m[3];
            const toks = LUMINA_FT_TOKENS(body);
            if (toks.length === 0) continue;
            terms.push({ sign: boolean ? m[1] : '', phrase: ' ' + toks.join(' '), prefix: /\*$/.test(body), toks });
        }
        return { boolean, terms };
    };

    const LUMINA_IN_SETS = new WeakMap();

    const LUMINA_FN_ARITY = {
        // 数値
        ABS: [1, 1], SIGN: [1, 1], CEIL: [1, 1], CEILING: [1, 1], FLOOR: [1, 1],
        SQRT: [1, 1], EXP: [1, 1], LN: [1, 1], LOG2: [1, 1], LOG10: [1, 1], LOG: [1, 2],
        POWER: [2, 2], POW: [2, 2], MOD: [2, 2], ROUND: [1, 2], SQUARE: [1, 1],
        GCD: [2, 2], LCM: [2, 2], FACTORIAL: [1, 1], CBRT: [1, 1],
        SIN: [1, 1], COS: [1, 1], TAN: [1, 1], ASIN: [1, 1], ACOS: [1, 1], ATAN: [1, 1],
        ATAN2: [2, 2], DEGREES: [1, 1], RADIANS: [1, 1], PI: [0, 0],
        // 文字列
        LOWER: [1, 1], UPPER: [1, 1], LCASE: [1, 1], UCASE: [1, 1],
        LENGTH: [1, 1], CHAR_LENGTH: [1, 1], CHARACTER_LENGTH: [1, 1], OCTET_LENGTH: [1, 1],
        LEFT: [2, 2], RIGHT: [2, 2], REVERSE: [1, 1], REPEAT: [2, 2], SPACE: [1, 1],
        REPLACE: [3, 3], LPAD: [2, 3], RPAD: [2, 3], CONCAT_WS: [2, null],
        INSTR: [2, 2], STRCMP: [2, 2], INITCAP: [1, 1], ASCII: [1, 1],
        STARTS_WITH: [2, 2], ENDS_WITH: [2, 2], CHARINDEX: [2, 3], SPLIT_PART: [3, 3],
        LEVENSHTEIN: [2, 2], TRANSLATE: [3, 3],
        // 条件・NULL
        NULLIF: [2, 2], IFNULL: [2, 2], ISNULL: [2, 2], NVL: [2, 2], NVL2: [3, 3],
        COALESCE: [1, null], GREATEST: [1, null], LEAST: [1, null],
        ZEROIFNULL: [1, 1], NULLIFZERO: [1, 1],
        // 日付
        YEAR: [1, 1], MONTH: [1, 1], DAY: [1, 1], HOUR: [1, 1], MINUTE: [1, 1], SECOND: [1, 1],
        QUARTER: [1, 1], DAYOFWEEK: [1, 1], DAYOFYEAR: [1, 1], WEEKOFYEAR: [1, 1],
        LAST_DAY: [1, 1], MONTHNAME: [1, 1], DAYNAME: [1, 1], DATEDIFF: [2, 3],
        ADD_MONTHS: [2, 2], MONTHS_BETWEEN: [2, 2], DATE_FORMAT: [2, 2],
        SEC_TO_TIME: [1, 1], TIME_TO_SEC: [1, 1], FROM_UNIXTIME: [1, 2],
        // ハッシュ・符号化
        MD5: [1, 1], SHA1: [1, 1], SHA256: [1, 1], SHA224: [1, 1], CRC32: [1, 1],
        HEX: [1, 1], UNHEX: [1, 1], TO_BASE64: [1, 1], FROM_BASE64: [1, 1],
        BIN: [1, 1], OCT: [1, 1], CONV: [3, 3],
        // JSON
        // JSON_TYPE は省略可能なパスを取る 2 引数形も受ける（実装に合わせる）
        JSON_VALID: [1, 1], JSON_TYPE: [1, 2], JSON_DEPTH: [1, 1], JSON_LENGTH: [1, 2],
        JSON_KEYS: [1, 2], JSON_PRETTY: [1, 1], JSON_QUOTE: [1, 1], JSON_UNQUOTE: [1, 1],
        JSON_EXTRACT: [2, null], JSON_CONTAINS: [2, 3], JSON_SET: [3, null],
        JSON_REMOVE: [2, null], JSON_ARRAY: [0, null], JSON_OBJECT: [0, null],
        // --- v1.30 追加: 引数個数が決まっているのに未登録だった関数 ---
        // 未登録の関数は個数を間違えても黙って NULL を返していた
        // （WIDTH_BUCKET(1, 0, 10) が誤りと分からず NULL になっていた）。
        // なお SUBSTRING / TRIM / POSITION / OVERLAY はカンマを使わない
        // キーワード構文（FROM / FOR / PLACING）も取るため、ここには載せない
        BITAND: [2, 2], BITOR: [2, 2], BITXOR: [2, 2], BITNOT: [1, 1], BIT_COUNT: [1, 1],
        SHIFTLEFT: [2, 2], SHIFTRIGHT: [2, 2], TRUNC: [1, 2], TRUNCATE: [1, 2],
        REMAINDER: [2, 2], NANVL: [2, 2], WIDTH_BUCKET: [4, 4], SINH: [1, 1], COSH: [1, 1],
        TANH: [1, 1], COT: [1, 1], ISNUMERIC: [1, 1], FORMAT_BYTES: [1, 1],
        LEN: [1, 1], LTRIM: [1, 2], RTRIM: [1, 2], SUBSTRING_INDEX: [3, 3], LOCATE: [2, 3],
        PATINDEX: [2, 2], STRPOS: [2, 2], REPLICATE: [2, 2], SOUNDEX: [1, 1], QUOTE: [1, 1],
        QUOTENAME: [1, 2], QUOTE_IDENT: [1, 1], QUOTE_LITERAL: [1, 1], STUFF: [4, 4],
        FORMAT: [1, 2], PARSENAME: [2, 2], BIT_LENGTH: [1, 1], CHR: [1, 1],
        DAYOFMONTH: [1, 1], WEEKDAY: [1, 1], WEEK: [1, 2], NEXT_DAY: [2, 2],
        TO_DAYS: [1, 1], FROM_DAYS: [1, 1], MAKEDATE: [2, 2], MAKETIME: [3, 3],
        MAKE_DATE: [3, 3], MAKE_TIMESTAMP: [6, 6], DATE_TRUNC: [2, 2], DATE_PART: [2, 2],
        DATE_ADD: [2, 2], DATE_SUB: [2, 2], ADDDATE: [2, 2], SUBDATE: [2, 2],
        STR_TO_DATE: [2, 2], TO_DATE: [1, 2], TO_TIMESTAMP: [1, 2], TO_CHAR: [1, 2],
        TO_NUMBER: [1, 2], SHA2: [1, 2], INET_ATON: [1, 1], INET_NTOA: [1, 1],
        TO_HEX: [1, 1], TYPEOF: [1, 1], JSON_VALUE: [2, 2], JSON_CONTAINS_PATH: [3, null],
        JSON_MERGE_PATCH: [2, null], JSON_ARRAY_APPEND: [3, null], JSON_ARRAY_INSERT: [3, null],
        // --- v1.33 追加 ---
        BTRIM: [1, 2], ENCODE: [2, 2], ORD: [1, 1], UNISTR: [1, 1], CONTAINS: [2, 2],
        TIMEDIFF: [2, 2], YEARWEEK: [1, 1], PERIOD_ADD: [2, 2], PERIOD_DIFF: [2, 2],
        JULIAN_DAY: [1, 1], JULIANDAY: [1, 1], CONVERT_TZ: [3, 3],
        JSON_SEARCH: [3, 3], JSON_MERGE_PRESERVE: [2, null],
        ARRAY_DISTINCT: [1, 1], ARRAY_CAT: [2, 2], ARRAY_REVERSE: [1, 1],
        JSON_INSERT: [3, null], JSON_REPLACE: [3, null],
        // REGEXP 系は MySQL 同様 pos / occurrence / return_option / match_type を後置できる
        REGEXP_LIKE: [2, 3], REGEXP_REPLACE: [3, 6], REGEXP_SUBSTR: [2, 6],
        REGEXP_INSTR: [2, 6], REGEXP_COUNT: [2, 4], IIF: [3, 3], NULLIF: [2, 2]
    };

    // 「AS を省いた後置別名」の判定に使う語彙（_trailingAlias）。
    // ここに載る語が SELECT 項目の末尾に来ても別名とは見なさない。
    // 例: `a IS NULL` の NULL / `INTERVAL 1 DAY` の DAY / `x COLLATE NOCASE` の NOCASE は
    // 直前語判定で弾かれるが、`... IGNORE NULLS` の NULLS のように語自体で弾く必要もある
    const LUMINA_NON_ALIAS_WORDS = new Set([
        'null', 'true', 'false', 'unknown', 'not', 'and', 'or', 'is', 'in', 'like', 'ilike', 'rlike',
        'regexp', 'similar', 'to', 'escape', 'collate', 'between', 'from', 'over', 'filter', 'within',
        'group', 'by', 'keep', 'respect', 'ignore', 'nulls', 'first', 'last', 'desc', 'asc', 'distinct',
        'all', 'any', 'some', 'end', 'then', 'else', 'when', 'case', 'zone', 'time', 'at', 'using',
        'prior', 'interval', 'exists', 'unbounded', 'preceding', 'following', 'current', 'row', 'rows',
        'range', 'groups', 'exclude', 'replace', 'ties', 'only', 'partition', 'separator', 'on', 'as',
        'into', 'where', 'having', 'qualify', 'order', 'limit', 'offset', 'fetch', 'join', 'inner',
        'left', 'right', 'full', 'cross', 'natural', 'outer', 'union', 'intersect', 'except', 'window',
        'day', 'days', 'month', 'months', 'year', 'years', 'hour', 'hours', 'minute', 'minutes',
        'second', 'seconds', 'week', 'weeks', 'quarter', 'quarters', 'microsecond', 'microseconds',
        'millisecond', 'milliseconds', 'decade', 'century', 'millennium', 'epoch', 'dow', 'doy',
        'timezone_hour', 'timezone_minute', 'isoyear', 'isodow', 'value', 'siblings', 'connect', 'start'
    ]);
    // 「語 + 空白 + 開き括弧」の空白を詰めてよいかの判定に使う語彙。
    // 関数名の写像は `\bNAME\(` の形で行うため、`ABS (x)` のように空白を挟むと
    // 名前が未変換のまま残ってしまう。ここに載る語は括弧を伴う SQL の構文なので詰めない
    const LUMINA_PAREN_KEYWORDS = new Set([
        'AND', 'OR', 'NOT', 'IN', 'EXISTS', 'ANY', 'SOME', 'ALL', 'LIKE', 'ILIKE', 'RLIKE', 'REGEXP',
        'SIMILAR', 'TO', 'IS', 'DISTINCT', 'FROM', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'BETWEEN',
        'ESCAPE', 'COLLATE', 'INTERVAL', 'ARRAY', 'OVER', 'PARTITION', 'BY', 'FILTER', 'WHERE',
        'SELECT', 'VALUES', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS', 'ORDER', 'GROUP', 'HAVING',
        'LIMIT', 'OFFSET', 'ASC', 'DESC', 'NULLS', 'FIRST', 'LAST', 'ROW', 'ROWS', 'RANGE', 'GROUPS',
        'PRECEDING', 'FOLLOWING', 'CURRENT', 'UNBOUNDED', 'USING', 'JOIN', 'ON', 'AS', 'AT',
        'ZONE', 'MATCH', 'AGAINST', 'RETURNING', 'INTO', 'SET', 'WITH', 'RECURSIVE', 'FOR', 'PLACING',
        'LEADING', 'TRAILING', 'BOTH', 'IGNORE', 'RESPECT', 'NULL', 'TRUE', 'FALSE', 'WITHIN', 'KEEP',
        'EXCLUDE', 'TABLE', 'LATERAL', 'APPLY', 'PIVOT', 'UNPIVOT', 'PRIOR', 'CONNECT', 'START',
        'PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'KEY', 'REFERENCES', 'CONSTRAINT', 'INDEX'
        // TIME / IF は関数名でもある（AT TIME ZONE の後ろに括弧は来ない）ので詰める側に置く
    ]);
    // 直後に被演算子が来る語。これが直前にあれば末尾の語は別名ではない
    const LUMINA_OPERAND_EXPECTING_WORDS = new Set([
        'not', 'and', 'or', 'is', 'in', 'like', 'ilike', 'rlike', 'regexp', 'similar', 'to', 'escape',
        'collate', 'between', 'when', 'then', 'else', 'case', 'by', 'separator', 'from', 'at', 'zone',
        'all', 'any', 'some', 'exists', 'prior', 'interval', 'distinct', 'over', 'filter', 'within',
        'using', 'on', 'as', 'partition', 'order', 'group', 'where', 'having', 'select', 'preceding',
        'following', 'unbounded', 'row', 'rows', 'range', 'groups', 'exclude', 'keep', 'respect', 'ignore'
    ]);

    // CAST / CONVERT / '::' が受け付ける型名 -> __cast の正準名。
    // 商用DBの型名は方言ごとに別名が多い（INT4/INT8/NUMBER/VARCHAR2/NVARCHAR ...）ため
    // ここへ寄せる。ここに無い型名は「変換せず素通し」になる
    const CAST_TYPE_ALIASES = {
        'INT': 'INTEGER', 'INTEGER': 'INTEGER', 'INT2': 'INTEGER', 'INT4': 'INTEGER', 'INT8': 'INTEGER',
        'SMALLINT': 'INTEGER', 'TINYINT': 'INTEGER', 'MEDIUMINT': 'INTEGER', 'BIGINT': 'INTEGER',
        'SERIAL': 'INTEGER', 'BIGSERIAL': 'INTEGER', 'SIGNED': 'INTEGER', 'UNSIGNED': 'INTEGER',
        'DECIMAL': 'DECIMAL', 'DEC': 'DECIMAL', 'NUMERIC': 'DECIMAL', 'NUMBER': 'DECIMAL',
        'MONEY': 'DECIMAL', 'SMALLMONEY': 'DECIMAL',
        'FLOAT': 'FLOAT', 'REAL': 'FLOAT', 'DOUBLE': 'FLOAT', 'DOUBLE PRECISION': 'FLOAT',
        'BINARY_FLOAT': 'FLOAT', 'BINARY_DOUBLE': 'FLOAT',
        'TEXT': 'TEXT', 'CHAR': 'TEXT', 'CHARACTER': 'TEXT', 'CHARACTER VARYING': 'TEXT',
        'VARCHAR': 'TEXT', 'VARCHAR2': 'TEXT', 'NVARCHAR': 'TEXT', 'NVARCHAR2': 'TEXT', 'NCHAR': 'TEXT',
        'STRING': 'TEXT', 'CLOB': 'TEXT', 'NCLOB': 'TEXT',
        'LONGTEXT': 'TEXT', 'MEDIUMTEXT': 'TEXT', 'TINYTEXT': 'TEXT',
        'BOOL': 'BOOLEAN', 'BOOLEAN': 'BOOLEAN',
        // DATE は「日付だけ」、DATETIME / TIMESTAMP は「日付＋時刻」。同じ正準名にすると
        // CAST(x AS DATE) が時刻を残してしまい、日次 GROUP BY が 1 日を時刻ごとに割ってしまう
        'DATE': 'DATEONLY',
        'DATETIME': 'DATE', 'DATETIME2': 'DATE', 'SMALLDATETIME': 'DATE', 'TIMESTAMP': 'DATE',
        'TIME': 'TIME'
    };

    // 0 で割ったときのふるまい。'error' なら例外、既定は NULL。
    //
    // **式ライブラリ（__EXPR_LIB）の中には置かない。** ライブラリが返す名前は
    // 生成コードの先頭の分割代入（__EXPR_PRELUDE）になるので、そこへ足すと
    // 生成コードの形が変わる。ここはファイルをまたいで共有されるスコープなので、
    // engine-core.js から直に触れる
    const LUMINA_DIV_CFG = { error: false };

    const __EXPR_LIB = (function () {

              // 列名タイプミスの提案（エラー経路のみで実行される）
              const __colSuggest = (cName, pts, dbs, als) => {
                  const dist = (a, b) => {
                      if (Math.abs(a.length - b.length) > 2) return 99;
                      const dp = [];
                      for (let j = 0; j <= b.length; j++) dp[j] = j;
                      for (let i = 1; i <= a.length; i++) {
                          let prev = dp[0]; dp[0] = i;
                          for (let j = 1; j <= b.length; j++) {
                              const t = dp[j];
                              dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
                              prev = t;
                          }
                      }
                      return dp[b.length];
                  };
                  let best = null, bestD = 3;
                  for (const alias in pts) {
                      const tbl = als[alias];
                      if (!tbl || !dbs[tbl] || !dbs[tbl].cols) continue;
                      for (const c in dbs[tbl].cols) {
                          const d = dist(cName, c);
                          if (d < bestD) { bestD = d; best = c; }
                      }
                  }
                  return best ? " Did you mean '" + best + "'?" : "";
              };
              const __resolve = (col, pts, dbs, als) => {
                  let tName, cName;
                  if (col.includes('.')) {
                      let parts = col.split('.');
                      tName = parts[0].toLowerCase(); cName = parts[1].toLowerCase();
                  } else {
                      cName = col.toLowerCase();
                      for (let alias in pts) {
                          let tbl = als[alias];
                          // HAVING等でダミーテーブルを使用する場合への対応
                          if (tbl && dbs[tbl] && dbs[tbl].cols && dbs[tbl].cols[cName]) {
                              tName = alias; break;
                          }
                      }
                  }
                  if (!tName) throw new Error("Column '" + col + "' not found." + __colSuggest(cName, pts, dbs, als));
                  let actualTbl = als[tName] || tName;
                  if (!dbs[actualTbl] || !dbs[actualTbl].cols[cName]) throw new Error("Column '" + col + "' not found." + __colSuggest(cName, pts, dbs, als));
                  let idx = pts[tName];
                  if (idx === undefined || idx === null || idx === -1) return null;
                  return dbs[actualTbl].getValue(cName, idx);
              };
              // 3値論理の NOT。UNKNOWN(null) の否定は UNKNOWN のまま。
              // `NOT LIKE` などで `!null === true` になると、値が NULL の行まで
              // 拾ってしまう（実DBは NULL 行を返さない）
              const __not3 = (v) => (v === null || v === undefined) ? null : !v;
              // SQL の 3 値論理。NULL は「不明」であって偽ではない
              //   偽が一つでもあれば AND は偽 / 真が一つでもあれば OR は真
              // 右辺は関数で受け取り、左辺だけで答が決まるときは評価しない
              // （相関サブクエリを右辺に置いた WHERE を無駄に実行しないため）
              const __b3 = (v) => (v === null || v === undefined) ? null : !!v;
              const __and3 = (a0, bf) => {
                  const a = __b3(a0);
                  if (a === false) return false;
                  const b = __b3(typeof bf === 'function' ? bf() : bf);
                  if (b === false) return false;
                  return (a === null || b === null) ? null : true;
              };
              const __or3 = (a0, bf) => {
                  const a = __b3(a0);
                  if (a === true) return true;
                  const b = __b3(typeof bf === 'function' ? bf() : bf);
                  if (b === true) return true;
                  return (a === null || b === null) ? null : false;
              };
              // 3値論理の比較。どちらかが NULL / undefined なら UNKNOWN(null)。
              // WHERE / ON / HAVING / CHECK はいずれも「真のときだけ通す」ので、
              // null が返れば自然に「その行は対象外」になる
              const __nul = (v) => v === null || v === undefined;
              // IN の 3 値論理: 左辺が NULL なら UNKNOWN。一致が無くてもリストに
              // NULL が含まれていれば UNKNOWN（NOT IN が真にならない＝実DBと同じ）
              // ある値と __eq が「等しい」と見なす候補値を並べる。
              // 生値をキーにした集合・索引を引くとき、寄せたぶんを取り落とさないために使う
              const __eq_probe_values = (v) => {
                  const out = [];
                  if (typeof v === 'number') {
                      out.push(String(v));
                      if (v === 0) out.push(false);
                      if (v === 1) out.push(true);
                  } else if (typeof v === 'boolean') {
                      out.push(v ? 1 : 0, v ? '1' : '0');
                  } else if (typeof v === 'string') {
                      const t = v.trim();
                      if (t !== '') {
                          const n = Number(t);
                          if (isFinite(n)) {
                              out.push(n);
                              if (n === 0) out.push(false);
                              if (n === 1) out.push(true);
                          }
                      }
                  }
                  return out;
              };
              const __in = (v, list) => {
                  if (v === null || v === undefined) return null;
                  // 長いリストは 1 度だけ集合へ起こして使い回す（副問い合わせの IN が効く）。
                  // 短いリストは線形のままにする — 集合を作る方が高くつく
                  if (Array.isArray(list) && list.length >= 32) {
                      let ix = LUMINA_IN_SETS.get(list);
                      if (ix === undefined) {
                          const set = new Set();
                          let hasNull = false;
                          for (const x of list) {
                              if (x === null || x === undefined) hasNull = true; else set.add(x);
                          }
                          const types = new Set();
                          for (const x of list) { if (x !== null && x !== undefined) types.add(typeof x); }
                          ix = { set, hasNull, types };
                          LUMINA_IN_SETS.set(list, ix);
                      }
                      // Set は NaN を「同じ」と見るが、元の実装は `x === v` なので
                      // NaN はどの要素にも一致しなかった。そこだけ合わせる
                      if (typeof v === 'number' && Number.isNaN(v)) return ix.hasNull ? null : false;
                      if (ix.set.has(v)) return true;
                      // 完全一致では外れたが、型が混ざっているなら = と同じ寄せ方で見る。
                      // 型が 1 種類しか無い（ほとんどのリスト）ならここは走らない
                      if (ix.types.size > 1 || !ix.types.has(typeof v)) {
                          for (const x of list) {
                              if (x === null || x === undefined) continue;
                              if (typeof x === typeof v) continue;   // 完全一致で見た
                              const p = __cpair(v, x);
                              if (p[0] === p[1]) return true;
                          }
                      }
                      return ix.hasNull ? null : false;
                  }
                  let sawNull = false;
                  for (const x of list) {
                      if (x === null || x === undefined) { sawNull = true; continue; }
                      // `=` と同じ規則で見る。
                      //
                      // 以前はここだけ `x === v` の完全一致だった。そのため
                      //     SELECT 1 = '1'            -> true
                      //     SELECT 1 IN ('1', '2')    -> false
                      // という、同じエンジンの中で答えの割れる比較になっていた。
                      // 混ざった型のデータ（CSV 由来の列は数字も文字列で入る）を
                      // 相手にすると、= で拾える行が IN では黙って落ちる
                      const p = __cpair(v, x);
                      if (p[0] === p[1]) return true;
                  }
                  return sawNull ? null : false;
              };
              // 算術の NULL 伝播。SQL では被演算子に NULL があれば結果は NULL
              const __num = (v) => (typeof v === 'number') ? v : Number(v);
              // 十進の値どうしの加減乗は、二進小数の誤差を持ち込まずに返す。
              //
              // SUM は桁をずらした整数で足すことで既に十進で合っていたが、式の中の
              // 演算は素の倍精度のままだった（`0.1 + 0.2` が 0.30000000000000004、
              // `price * 3` が 0.30000000000000004 のような値になる）。
              //
              // 十進で s1 桁と s2 桁の値なら、真の答えの桁数は加減で max(s1, s2)、
              // 乗で s1 + s2 に必ず収まる。倍精度の計算結果はその桁数へ丸めれば
              // 真の十進値へ戻る（誤差は最下位よりはるかに小さい）。
              // 桁が深い / 大きすぎて丸めが効かない場合は素の結果をそのまま返す
              const __dec_fix = (r, a, b, mul) => {
                  if (!isFinite(r)) return r;
                  const sa = LUMINA_DEC_PLACES(a), sb = LUMINA_DEC_PLACES(b);
                  if (sa < 0 || sb < 0) return r;
                  const sc = mul ? sa + sb : (sa > sb ? sa : sb);
                  if (sc === 0 || sc > 12) return r;             // 整数だけ / 深すぎる桁
                  // 桁をずらした値が正確な整数の範囲に収まらないと、丸めが逆に値を壊す。
                  // 例: 999999999999999.5 を 1 桁へ丸めようとすると 10 倍した
                  // 9999999999999995 が倍精度で表せず、999999999999999.6 になっていた
                  if (!(Math.abs(r) * Math.pow(10, sc) <= Number.MAX_SAFE_INTEGER)) return r;
                  return __round_scale(r, sc);
              };
              const __add = (a, b) => { if (__nul(a) || __nul(b)) return null; const x = __num(a), y = __num(b); return __dec_fix(x + y, x, y, false); };
              const __sub = (a, b) => { if (__nul(a) || __nul(b)) return null; const x = __num(a), y = __num(b); return __dec_fix(x - y, x, y, false); };
              const __mul = (a, b) => { if (__nul(a) || __nul(b)) return null; const x = __num(a), y = __num(b); return __dec_fix(x * y, x, y, true); };
              // 0 除算は既定では MySQL / SQLite と同じ NULL。
              //
              // 標準は「エラー」で、経理や請求のように「割れないものを黙って空欄に
              // されると困る」用途はそちらが要る。SET division_by_zero = error で
              // 切り替えられるようにした（既定は null のまま。既存のクエリは変わらない）。
              // 例外は __sqlError を立てないと行評価の catch に飲まれて NULL になるので、
              // 下の __divZero は必ず __raise を通す
              const __divZero = (op) => {
                  if (!LUMINA_DIV_CFG.error) return null;
                  const e = new Error(`Division by zero in ${op}. `
                      + `(SET division_by_zero = null to get NULL instead, which is the default.)`);
                  e.__sqlError = true;
                  throw e;
              };
              const __divf = (a, b) => (__nul(a) || __nul(b)) ? null
                  : (__num(b) === 0 ? __divZero('/') : __num(a) / __num(b));
              const __modf = (a, b) => (__nul(a) || __nul(b)) ? null
                  : (__num(b) === 0 ? __divZero('%') : __num(a) % __num(b));
              const __neg = (a) => __nul(a) ? null : -__num(a);
              const __isnull = (v) => v === null || v === undefined;
              const __notnull = (v) => !(v === null || v === undefined);
              // 日付・日時の比較は「文字列としての並び」ではなく時刻で行う。
              // '2026-01-02'（DATE 列 / CAST(x AS DATE)）と '2026-01-02 00:00:00'
              // （DATETIME 列 / TIMESTAMP リテラル）は同じ瞬間を指すが、素の文字列比較では
              // 長さの違いで不一致になってしまう
              const __DATEISH = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?$/;
              const __dnum = (v) => {
                  if (v instanceof Date) return v.getTime();
                  if (typeof v === 'string' && __DATEISH.test(v)) {
                      const d = __date_parse(v);
                      return (d && !isNaN(d.getTime())) ? d.getTime() : NaN;
                  }
                  return NaN;
              };
              // 両辺が日付らしければ時刻へ寄せた組を返す。そうでなければ型の混在を揃える。
              //
              // `=` / `<>` は `===` / `!==` を使うため型が違うと必ず不一致になる一方、
              // `<` `<=` `>` `>=` は JS の関係演算子が暗黙変換するので、同じ 2 値に対して
              // 6 つの比較演算子が食い違っていた（`ok = 1` が 0 件なのに `ok > 0` は真、
              // `'10' = 10` が偽なのに `'10' >= 10` は真）。MySQL に合わせて数値へ寄せる。
              // 空文字は数値化しない（`'' = 0` は偽のまま）
              const __cpair = (a, b) => {
                  // 同じ書き方の ISO 日時どうしは、**文字列のまま比べても順序が同じ**。
                  //
                  // 従来はここで必ず Date を組み立てていたので、DATE 列に対する
                  // `d >= '2026-05-01'` が 20 万行で 210ms かかっていた（走査の中で
                  // いちばん遅く、中間一致の LIKE の 2 倍）。20 万個の Date を作って
                  // 捨てているだけなので、作らずに済む形を先に見る。
                  //
                  // 安全なのは「長さが同じで、10 文字目の区切り（' ' か 'T'）も同じ」場合だけ。
                  // 長さが違えば 'YYYY-MM-DD' と 'YYYY-MM-DD 00:00:00' の比較になり、
                  // 区切りが違えば ' '(0x20) と 'T'(0x54) で順序が壊れる
                  if (typeof a === 'string' && typeof b === 'string'
                      && a.length === b.length && (a.length === 10 || a.charCodeAt(10) === b.charCodeAt(10))
                      && __DATEISH.test(a) && __DATEISH.test(b)) {
                      return [a, b];
                  }
                  const x = __dnum(a), y = __dnum(b);
                  if (!isNaN(x) && !isNaN(y)) return [x, y];
                  if (typeof a === typeof b) return [a, b];
                  const numOf = (v) => {
                      if (typeof v === 'number') return v;
                      if (typeof v === 'boolean') return v ? 1 : 0;
                      if (typeof v === 'string') {
                          const t = v.trim();
                          if (t === '') return NaN;
                          const n = Number(t);
                          return isFinite(n) ? n : NaN;
                      }
                      return NaN;
                  };
                  const na = numOf(a), nb = numOf(b);
                  return (isNaN(na) || isNaN(nb)) ? [a, b] : [na, nb];
              };
              const __eq = (a, b) => { if (__nul(a) || __nul(b)) return null; const p = __cpair(a, b); return p[0] === p[1]; };
              const __ne = (a, b) => { if (__nul(a) || __nul(b)) return null; const p = __cpair(a, b); return p[0] !== p[1]; };
              const __lt = (a, b) => { if (__nul(a) || __nul(b)) return null; const p = __cpair(a, b); return p[0] < p[1]; };
              const __le = (a, b) => { if (__nul(a) || __nul(b)) return null; const p = __cpair(a, b); return p[0] <= p[1]; };
              const __gt = (a, b) => { if (__nul(a) || __nul(b)) return null; const p = __cpair(a, b); return p[0] > p[1]; };
              const __ge = (a, b) => { if (__nul(a) || __nul(b)) return null; const p = __cpair(a, b); return p[0] >= p[1]; };
              // LIKE / ILIKE のパターンから作る正規表現の使い回し。
              //
              // WHERE 句のパターンは行が変わっても同じなのに、行ごとに RegExp を
              // 組み立て直していた。20 万行なら 20 万回。実測で中間一致の LIKE が
              // 112ms かかっていて、走査の中でいちばん高い項目だった。
              // パターンは数種類しか出てこないので、覚えておけば作るのは 1 回で済む
              const __LIKE_RE = new Map();
              const __likeRegExp = (p, e) => {
                  const key = (e === null ? '\u0000' : e) + '\u0001' + p;
                  let re = __LIKE_RE.get(key);
                  if (re !== undefined) return re;
                  const quote = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                  let src = '^';
                  for (let i = 0; i < p.length; i++) {
                      const c = p[i];
                      if (e !== null && c === e && i + 1 < p.length) { src += quote(p[++i]); continue; }
                      if (c === '%') src += '.*';
                      else if (c === '_') src += '.';
                      else src += quote(c);
                  }
                  re = new RegExp(src + '$', 'i');
                  // 覚えすぎない。動的に組んだパターンを流し続けても膨らまないように
                  if (__LIKE_RE.size >= 500) __LIKE_RE.clear();
                  __LIKE_RE.set(key, re);
                  return re;
              };
              const __like = (val, pattern, esc) => {
                 // LIKE パターン照合。esc 指定時（LIKE ... ESCAPE 'c'）はエスケープ文字の
                 // 直後の1文字（% _ エスケープ文字自身など）をリテラルとして扱う
                 // 値かパターンが NULL なら結果は UNKNOWN(null)。WHERE では偽として扱う
                 if (val === null || val === undefined || pattern == null) return null;
                 return __likeRegExp(String(pattern), esc != null ? String(esc) : null).test(String(val));
              };
              // ILIKE (PostgreSQL): LIKE の大文字小文字非依存版。__like は元々 'i' フラグで
              // 照合するため実装を共用できるが、将来 LIKE を照合順依存にしても壊れないよう分離する
              // PostgreSQL の照合演算子。NULL が絡む比較は NULL のまま返す（3値論理）
              const __op_like  = (a, b) => (a == null || b == null) ? null : __like(a, b);
              const __op_nlike = (a, b) => { const r = __op_like(a, b); return r === null ? null : !r; };
              const __op_ilike = (a, b) => (a == null || b == null) ? null : __ilike(a, b);
              const __op_nilike = (a, b) => { const r = __op_ilike(a, b); return r === null ? null : !r; };
              const __op_regex = (a, b) => (a == null || b == null) ? null : __regexp_like(a, b);
              const __op_iregex = (a, b) => {
                  if (a == null || b == null) return null;
                  __regexp_guard(b);
                  try { return new RegExp(String(b), 'i').test(String(a)) ? 1 : 0; } catch (e) { return 0; }
              };
              const __op_nregex = (a, b) => { const r = __op_regex(a, b); return r === null ? null : !r; };
              const __op_niregex = (a, b) => { const r = __op_iregex(a, b); return r === null ? null : !r; };
              const __ilike = (val, pattern, esc) => {
                 // NULL は UNKNOWN(null)。__like と揃える（NOT ILIKE が NULL 行を拾わないように）
                 // 正規表現の組み立ては __like と同じなので、覚えたものを共用する
                 if (val === null || val === undefined || pattern == null) return null;
                 return __likeRegExp(String(pattern), esc != null ? String(esc) : null).test(String(val));
              };
              // SIMILAR TO (SQL標準): LIKE のワイルドカード (% _) と正規表現のメタ文字
              // (| * + ? {} () []) を併用するパターン。全体一致で判定する。
              // '.' や '^' '$' はリテラル扱い（標準では正規表現メタ文字ではない）
              const __similar = (val, pattern) => {
                  if (val === null || val === undefined || pattern == null) return null;
                  const p = String(pattern);
                  if (p.length > 1000) throw new Error("SIMILAR TO pattern too long (max 1000 characters).");
                  let re = '', i = 0;
                  while (i < p.length) {
                      const c = p[i];
                      if (c === '\\' && i + 1 < p.length) { re += '\\' + p[++i]; i++; continue; }
                      if (c === '%') re += '[\\s\\S]*';
                      else if (c === '_') re += '[\\s\\S]';
                      else if ('|*+?{}()[]'.indexOf(c) !== -1) re += c;
                      else re += c.replace(/[.^$\\]/g, '\\$&');
                      i++;
                  }
                  try { return new RegExp('^(?:' + re + ')$').test(String(val)); }
                  catch (e) { throw new Error('Invalid SIMILAR TO pattern.'); }
              };
              // '||' 連結演算子（SQL標準 / PostgreSQL / Oracle）。標準どおり NULL は伝播する
              // （CONCAT() は NULL を空文字として扱うので挙動が異なる点に注意）
              const __concat_op = (...args) => {
                  for (const a of args) if (a === null || a === undefined) return null;
                  return args.map(String).join('');
              };
              const __upper = (val) => val != null ? String(val).toUpperCase() : null;
              const __lower = (val) => val != null ? String(val).toLowerCase() : null;
              // サロゲートペア（絵文字など BMP 外の文字）を含むか。
              // 含まない文字列（ASCII / 日本語などの BMP）は従来どおり符号単位の
              // 高速経路を通すので、性能は変わらない
              const __HAS_SURROGATE = /[\uD800-\uDBFF]/;
              // 「1 文字」の数え方を、文字を数える関数すべてで揃えるための土台。
              //
              // SUBSTR / LEFT / RIGHT / CHAR_LENGTH はコードポイント単位、
              // LENGTH / INSTR / LOCATE / CHARINDEX / POSITION は UTF-16 単位、
              // という不揃いだったため
              //     SUBSTR(s, INSTR(s, '野'))
              // が `𠮷野家` や絵文字を含む文字列で 1 文字ずれていた
              // （`SUBSTR('😀ab', INSTR('😀ab','a'))` が 'ab' ではなく 'b'）。
              // サロゲートペアが無い文字列では従来どおり素の処理を使う
              const __cpLen = (s) => __HAS_SURROGATE.test(s) ? Array.from(s).length : s.length;
              // 1 始まりのコードポイント位置。見つからなければ 0
              const __cpIndexOf = (str, sub, fromCp) => {
                  const s = String(str), b = String(sub);
                  if (!__HAS_SURROGATE.test(s)) return s.indexOf(b, fromCp || 0) + 1;
                  const cps = Array.from(s);
                  // 探し始めるコードポイント位置を符号単位の位置へ直す
                  const from = cps.slice(0, Math.max(0, fromCp || 0)).join('').length;
                  const at = s.indexOf(b, from);
                  if (at === -1) return 0;
                  return Array.from(s.slice(0, at)).length + 1;
              };
              const __length = (val) => val != null ? __cpLen(String(val)) : null;
              // CHAR_LENGTH / CHARACTER_LENGTH は「文字数」。符号単位で数えると
              // 絵文字 1 個が 2 と数えられていた（MySQL utf8mb4 は 1 と数える）
              const __char_length = (val) => {
                  if (val == null) return null;
                  const cs = String(val);
                  return __HAS_SURROGATE.test(cs) ? Array.from(cs).length : cs.length;
              };
              // ROUND(x [, d]): 精度指定付き・ゼロから遠い方向への丸め（MySQL互換。JSのMath.roundは負数で挙動が異なる）
              const __round = (val, d) => {
                  if (val == null) return null;
                  // 桁数が NULL なら結果も NULL。`Number(null) || 0` で 0 に潰していたため
                  // ROUND(2.567, NULL) が 3 を返していた（実DBはどれも NULL）
                  if (d === null) return null;
                  const f = Math.pow(10, Math.trunc(Number(d) || 0));
                  const n = Number(val);
                  return Math.sign(n) * Math.round(Math.abs(n) * f) / f;
              };
              const __coalesce = (...args) => {
                  for(let i=0; i<args.length; i++) {
                      if(args[i] !== null && args[i] !== undefined) return args[i];
                  }
                  return null;
              };
              const __substring = (val, start, len) => {
                  if (val == null) return null;
                  let str = String(val);
                  // 位置・長さはコードポイントで数える（符号単位で切るとサロゲートペアが
                  // 半分に割れ、絵文字が単独のサロゲート＝文字化けとして出ていた）
                  const cps = __HAS_SURROGATE.test(str) ? Array.from(str) : null;
                  const total = cps ? cps.length : str.length;
                  // 開始位置は 1 始まり。負値は末尾から数える（MySQL / Oracle / SQLite 互換）。
                  // 従来は負値を 0 に丸めていたため `SUBSTRING('abcdef', -3)` が全文を返していた
                  let n = Math.trunc(Number(start));
                  if (!isFinite(n)) n = 1;
                  let s;
                  if (n > 0) s = n - 1;
                  else if (n < 0) s = Math.max(0, total + n);
                  else s = 0;   // 0 は 1 と同じ扱い
                  if (len !== undefined && len !== null) {
                      const L = Math.trunc(Number(len));
                      if (!isFinite(L) || L <= 0) return '';
                      return cps ? cps.slice(s, s + L).join('') : str.substr(s, L);
                  }
                  return cps ? cps.slice(s).join('') : str.substr(s);
              };
              const __concat = (...args) => args.map(a => a != null ? String(a) : '').join('');
              const __concat_ws = (sep, ...args) => sep == null ? null : args.filter(a => a !== null && a !== undefined).map(String).join(String(sep));
              const __substring_index = (str, delim, cnt) => {
                  if (str == null || delim == null || cnt == null) return null;
                  const s0 = String(str), d = String(delim), n = Math.trunc(Number(cnt));
                  if (d === '' || n === 0 || isNaN(n)) return '';
                  const parts = s0.split(d);
                  return n > 0 ? parts.slice(0, n).join(d) : parts.slice(Math.max(0, parts.length + n)).join(d);
              };
              const __locate = (sub, str, pos) => {
                  if (sub == null || str == null) return null;
                  const start = pos != null ? Math.max(0, Math.trunc(Number(pos)) - 1) : 0;
                  return __cpIndexOf(str, sub, start);
              };
              const __truncate = (v, digits) => {
                  if (v == null) return null;
                  if (digits === null) return null;   // ROUND と同じ理由（NULL 桁数は NULL）
                  const f = Math.pow(10, Math.trunc(Number(digits) || 0));
                  return Math.trunc(Number(v) * f) / f;
              };
              const __regexp = (val, pattern) => {
                  if (val === null || val === undefined || pattern == null) return null;
                  // ここだけ guard を通していなかった。`x REGEXP '(a+)+$'` はいちばん
                  // 素直な書き方なのに、破滅的なバックトラックへの入口が開いていた
                  __regexp_guard(pattern);
                  try { return new RegExp(pattern).test(String(val)); } catch(e) { return false; }
              };
              const __replace = (val, search, replace) => val != null ? String(val).split(search).join(replace) : null;
              const __trim = (val) => val != null ? String(val).trim() : null;
              const __abs = (val) => val != null ? Math.abs(Number(val)) : null;
              const __ceil = (val) => val != null ? Math.ceil(Number(val)) : null;
              const __floor = (val) => val != null ? Math.floor(Number(val)) : null;
              const __now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
              // LPAD / RPAD は「目的の長さちょうど」にする関数なので、元が長ければ切り詰める
              // （MySQL / PostgreSQL / Oracle いずれも切り詰める。padStart/padEnd だけでは
              //   長い文字列がそのまま返り、桁揃えが崩れていた）
              // 1 つの値として組み立てる文字列の上限。
              //
              // 正規表現のパターンには長さの上限があったのに、文字列を **作る**側には
              // 何も無かった。`REPEAT('a', 10000000)` が 6ms で 10M 文字を返すので、
              // 行ごとに評価される式に置けば、それだけでメモリを使い切れる。
              // 16M 文字（UTF-16 で約 32MB）を超えたら、黙って作らずに断る
              const __MAX_STR = 16 * 1024 * 1024;
              const __strCap = (n, fn) => {
                  if (n > __MAX_STR) {
                      const e = new Error(`${fn}() would build a string of ${Math.round(n).toLocaleString()} characters (limit ${__MAX_STR.toLocaleString()}).`);
                      e.__fatal = true;
                      throw e;
                  }
                  return n;
              };
              const __lpad = (str, len, pad) => {
                  if (str == null || len == null) return null;   // 長さが NULL なら NULL（'' ではない）
                  const n = Math.trunc(Number(len));
                  if (!isFinite(n) || n < 0) return null;
                  __strCap(n, 'LPAD');
                  const s0 = String(str);
                  if (s0.length >= n) return s0.slice(0, n);
                  const p0 = pad != null ? String(pad) : ' ';
                  return p0 === '' ? s0 : s0.padStart(n, p0);
              };
              const __rpad = (str, len, pad) => {
                  if (str == null || len == null) return null;   // LPAD と同じ
                  const n = Math.trunc(Number(len));
                  if (!isFinite(n) || n < 0) return null;
                  __strCap(n, 'RPAD');
                  const s0 = String(str);
                  if (s0.length >= n) return s0.slice(0, n);
                  const p0 = pad != null ? String(pad) : ' ';
                  return p0 === '' ? s0 : s0.padEnd(n, p0);
              };
              // 定義域の外（SQRT(-1) / ASIN(2) / MOD(x,0)）や桁あふれ（EXP(1000)）は
              // JS では NaN / Infinity になる。これをそのまま返すと JSON 上は null に見えるのに
              // IS NULL では捕まらず、COUNT には数えられて SUM には無視されるという
              // 食い違いが起きる。実DBはどれも NULL にするのでここで揃える
              const __fin = (v) => (typeof v === 'number' && !isFinite(v)) ? null : v;
              const __power = (base, exp) => (base != null && exp != null) ? __fin(Math.pow(Number(base), Number(exp))) : null;
              const __sqrt = (val) => val != null ? __fin(Math.sqrt(Number(val))) : null;

              // 日付・時刻の文字列を Date へ。**必ず UTC の壁時計として組む**。
              //
              //   読み出し側（__year / __month / __day / __date …）は getUTC* を使う。
              //   なのに以前は `T` を含む形にだけ 'Z' を付けて UTC を強制し、
              //   それ以外は new Date(val) に丸投げしていた。JS の解析は書き方で変わる:
              //     '2026-03-01'  → UTC の真夜中（ISO 日付のみは UTC と決まっている）
              //     '2026/03/01'  → **ローカル**の真夜中（実装依存の経路）
              //     '2026-3-1'    → 同上
              //   後者を getUTCDate() で読むと、UTC より東でも西でも日付がずれる。
              //   実測: Asia/Tokyo / Europe/Berlin / America/New_York のいずれでも
              //   DATE('2026/03/01') が 2026-02-28 を返していた（UTC だけ正解）。
              //   エラーは出ず、もっともらしい前日が返る——CSV や Excel から来る
              //   `YYYY/MM/DD` は日本のデータでいちばん多い書き方なので、
              //   取り込んだ日付が全部 1 日ずれる、という形で表に出る。
              //
              //   直し方は「JS に日付文字列を解釈させない」こと。数字を自分で取り出し、
              //   Date.UTC() で組む。タイムゾーンの指定が明示されている文字列
              //   （末尾 Z / ±HH:MM）だけは、その意味を尊重して JS に任せる。
              const __TZ_SUFFIX = /(?:Z|[+-]\d{2}:?\d{2})$/i;
              // YYYY-M-D / YYYY/M/D に、任意で時刻（H:M[:S[.mmm]]）が続く形
              const __YMD = /^\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?\s*$/;
              const __date_parse = (val) => {
                  if (val == null) return null;
                  if (val instanceof Date) return val;
                  if (typeof val === 'string') {
                      // 時刻だけの値 'HH:MM[:SS[.mmm]]'（TIME 列 / SEC_TO_TIME の出力）。
                      // new Date('12:34:56') は Invalid Date なので、以前は
                      // HOUR/MINUTE/SECOND/EXTRACT がすべて NULL を返していた
                      // （TIME は列型として受理され TIME_TO_SEC も解釈できるのに、
                      //   自分が作った TIME 値を自分で読めない状態だった）。
                      // 1970-01-01 を土台に UTC で組む＝タイムゾーンに依らない
                      const tm = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,3}))?)?$/.exec(val.trim());
                      if (tm) {
                          const d0 = new Date(Date.UTC(1970, 0, 1, +tm[1], +tm[2], +(tm[3] || 0), +((tm[4] || '0') + '00').slice(0, 3)));
                          // YEAR/MONTH/DAY は時刻値に対して NULL を返すべきなので目印を付ける
                          d0.__timeOnly = true;
                          return d0;
                      }
                      // 日付（+時刻）。区切りが '-' でも '/' でも、桁が揃っていなくても同じ扱い
                      const ymd = __YMD.exec(val);
                      if (ymd) {
                          return new Date(Date.UTC(+ymd[1], +ymd[2] - 1, +ymd[3],
                              +(ymd[4] || 0), +(ymd[5] || 0), +(ymd[6] || 0),
                              +((ymd[7] || '0') + '00').slice(0, 3)));
                      }
                      // タイムゾーンが明示されている文字列は、その意味のまま解釈する
                      if (__TZ_SUFFIX.test(val.trim())) {
                          const dz = new Date(val);
                          if (!isNaN(dz.getTime())) return dz;
                      }
                      // それ以外（'01-03-2026' や 'March 1, 2026' のような書き方）は
                      // JS の解釈に任せるしかないが、**ローカル時刻として読まれた分を
                      // UTC の壁時計へ寄せる**。ここを揃えないと、上と同じ 1 日ずれが残る
                      // 時刻を含む形は UTC として読む
                      const withT = val.replace(' ', 'T');
                      if (withT.indexOf('T') !== -1) {
                          const dt = new Date(withT + 'Z');
                          if (!isNaN(dt.getTime())) return dt;
                      }
                      // 残り（'03/01/2026' や 'March 1, 2026' のような書き方）は
                      // JS の解釈に任せるしかないが、**ローカル時刻として読まれた分を
                      // UTC の壁時計へ寄せる**。ここを通さずに返していたころ、
                      // この経路だけ 1 日ずれが残っていた
                      const d = new Date(val);
                      if (!isNaN(d.getTime())) return new Date(d.getTime() - d.getTimezoneOffset() * 60000);
                      return d;
                  }
                  return new Date(val);
              };
              // 時刻のみの値に対する日付フィールドは NULL（MySQL と同じ）
              const __dateFieldOf = (val, get) => {
                  if (val == null) return null;
                  const d = __date_parse(val);
                  if (!d || isNaN(d.getTime()) || d.__timeOnly) return null;
                  return get(d);
              };
              const __year = (val) => __dateFieldOf(val, d => d.getUTCFullYear());
              const __month = (val) => __dateFieldOf(val, d => d.getUTCMonth() + 1);
              const __day = (val) => __dateFieldOf(val, d => d.getUTCDate());
              const __hour = (val) => val != null ? __date_parse(val).getUTCHours() : null;
              const __minute = (val) => val != null ? __date_parse(val).getUTCMinutes() : null;
              const __second = (val) => val != null ? __date_parse(val).getUTCSeconds() : null;
              const __datediff = (a, b, c) => {
                  // 3引数: SQL Server 形式 DATEDIFF(datepart, start, end) = end - start（単位差）
                  if (c !== undefined) return __timestampdiff(__normDatePart(a), b, c);
                  // 2引数: MySQL 形式 DATEDIFF(end, start) = 日数差
                  return (a != null && b != null) ? Math.round((__date_parse(a).getTime() - __date_parse(b).getTime()) / 86400000) : null;
              };
              // DATE_ADD / DATE_SUB: 数値（日数）と INTERVAL n unit の両方を受け付ける。
              // 月・年の加算は月末を丸める（1/31 + 1 MONTH = 2/28|29）
              const __interval = (n, unit) => ({ __interval: Math.trunc(Number(n)), unit });
              const __add_interval = (v, n, sign) => {
                  if (v == null || n == null) return null;
                  const d = __date_parse(v);
                  if (isNaN(d.getTime())) return null;
                  let r;
                  if (typeof n === 'object' && n.__interval !== undefined) {
                      const k = sign * n.__interval;
                      const u = n.unit;
                      if (u === 'YEAR' || u === 'QUARTER' || u === 'MONTH') {
                          const mo = u === 'YEAR' ? k * 12 : (u === 'QUARTER' ? k * 3 : k);
                          r = new Date(d.getTime());
                          const day = r.getUTCDate();
                          r.setUTCDate(1);
                          r.setUTCMonth(r.getUTCMonth() + mo);
                          const dim = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
                          r.setUTCDate(Math.min(day, dim));
                      } else {
                          const msPer = u === 'WEEK' ? 604800000 : u === 'DAY' ? 86400000 : u === 'HOUR' ? 3600000 : u === 'MINUTE' ? 60000 : 1000;
                          r = new Date(d.getTime() + k * msPer);
                      }
                  } else {
                      r = new Date(d.getTime() + sign * Math.trunc(Number(n)) * 86400000);
                  }
                  return isNaN(r.getTime()) ? null : r.toISOString().replace('T', ' ').slice(0, 19);
              };
              const __date_add = (v, n) => __add_interval(v, n, 1);
              // 日付型の列への参照に付く目印。値はそのまま返し、'+'/'-' の
              // 書き換え（_rewriteDateArith）がコンパイル時に日付だと判るようにするだけ
              const __datecol = (v) => v;
              const __date_sub = (v, n) => __add_interval(v, n, -1);
              // (s1, e1) OVERLAPS (s2, e2): 期間の重なり判定（SQL標準。端点は半開区間で扱う）
              const __overlaps = (a1, a2, b1, b2) => {
                  const t = (v) => { if (v == null) return null; const d = __date_parse(v); return isNaN(d.getTime()) ? null : d.getTime(); };
                  let s1 = t(a1), e1 = t(a2), s2 = t(b1), e2 = t(b2);
                  if (s1 === null || s2 === null) return null;
                  if (e1 === null) e1 = s1;
                  if (e2 === null) e2 = s2;
                  if (s1 > e1) { const x = s1; s1 = e1; e1 = x; }
                  if (s2 > e2) { const x = s2; s2 = e2; e2 = x; }
                  // 退化した期間（1 点）はその点を含むかどうかで判定する
                  if (s1 === e1 && s2 === e2) return s1 === s2;
                  if (s1 === e1) return s1 >= s2 && s1 < e2;
                  if (s2 === e2) return s2 >= s1 && s2 < e1;
                  return s1 < e2 && s2 < e1;
              };
              // DATE_BIN / TIME_BUCKET: 時刻を一定幅の区間へ丸める（時系列の集計単位づくり）
              const __date_bin = (iv, v, origin) => {
                  if (v == null || iv == null) return null;
                  const d = __date_parse(v);
                  if (!d || isNaN(d.getTime())) return null;
                  const unit = (typeof iv === 'object' && iv.unit) ? iv.unit : null;
                  const n = (typeof iv === 'object' && iv.__interval !== undefined) ? iv.__interval : Number(iv);
                  if (!n || !isFinite(n) || n <= 0) throw new Error('DATE_BIN requires a positive interval.');
                  // 月・年は日数が一定でないのでカレンダー単位で丸める
                  if (unit === 'MONTH' || unit === 'QUARTER' || unit === 'YEAR') {
                      const per = unit === 'YEAR' ? n * 12 : (unit === 'QUARTER' ? n * 3 : n);
                      const months = d.getUTCFullYear() * 12 + d.getUTCMonth();
                      const binned = Math.floor(months / per) * per;
                      const out = new Date(Date.UTC(Math.floor(binned / 12), binned % 12, 1));
                      return out.toISOString().replace('T', ' ').slice(0, 19);
                  }
                  const MS = { WEEK: 604800000, DAY: 86400000, HOUR: 3600000, MINUTE: 60000, SECOND: 1000 };
                  const w = (MS[unit] || MS.SECOND) * n;
                  const org = origin != null ? __date_parse(origin) : null;
                  const base = (org && !isNaN(org.getTime())) ? org.getTime() : 0;
                  const t0 = base + Math.floor((d.getTime() - base) / w) * w;
                  return new Date(t0).toISOString().replace('T', ' ').slice(0, 19);
              };
              // AGE(a, b): 2 つの日時の差を 'Y years M mons D days' 形式で返す（PostgreSQL）
              const __age = (a, b) => {
                  if (a == null) return null;
                  // 1 引数形 AGE(x) は PostgreSQL では current_date - x（過去日なら正）。
                  // 従来は x - now として計算していたため符号が逆になっていた
                  const d1 = b == null ? new Date() : __date_parse(a);
                  const d2 = b == null ? __date_parse(a) : __date_parse(b);
                  if (!d1 || !d2 || isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
                  let hi = d1, lo = d2, sign = '';
                  if (d1.getTime() < d2.getTime()) { hi = d2; lo = d1; sign = '-'; }
                  let y = hi.getUTCFullYear() - lo.getUTCFullYear();
                  let mo = hi.getUTCMonth() - lo.getUTCMonth();
                  let dd = hi.getUTCDate() - lo.getUTCDate();
                  if (dd < 0) { mo--; dd += new Date(Date.UTC(hi.getUTCFullYear(), hi.getUTCMonth(), 0)).getUTCDate(); }
                  if (mo < 0) { y--; mo += 12; }
                  const parts = [];
                  if (y) parts.push(y + ' year' + (y === 1 ? '' : 's'));
                  if (mo) parts.push(mo + ' mon' + (mo === 1 ? '' : 's'));
                  parts.push(dd + ' day' + (dd === 1 ? '' : 's'));
                  return sign + parts.join(' ');
              };
              // --- 配列（PostgreSQL 風）。式レベルの値として扱い、列へ格納するときは
              //     ARRAY_TO_STRING / JSON_ARRAY で文字列化する ---
              const __array = (...items) => items.map(v => v === undefined ? null : v);
              const __toArray = (v) => {
                  if (v === null || v === undefined) return null;
                  if (Array.isArray(v)) return v;
                  // JSON 配列の文字列も受け付ける（JSON 列との相互運用のため）
                  if (typeof v === 'string') {
                      const t = v.trim();
                      if (t[0] === '[') { try { const p = JSON.parse(t); if (Array.isArray(p)) return p; } catch (e) { /* 通常の文字列 */ } }
                  }
                  return [v];
              };
              const __array_length = (a) => { const x = __toArray(a); return x === null ? null : x.length; };
              const __array_position = (a, v) => {
                  const x = __toArray(a);
                  if (x === null) return null;
                  const i = x.findIndex(e => e === v);
                  return i === -1 ? null : i + 1;   // SQL の配列は 1 始まり
              };
              const __array_contains = (a, v) => { const x = __toArray(a); return x === null ? null : x.some(e => e === v); };
              // a[n]: 配列・JSON 配列は 1 始まりの要素、文字列は 1 始まりの 1 文字、
              // オブジェクト（JSON）は添字をキーとして引く。範囲外は NULL
              const __subscript = (a, i) => {
                  if (a === null || a === undefined || i === null || i === undefined) return null;
                  if (typeof a === 'object' && !Array.isArray(a)) return a[i] === undefined ? null : a[i];
                  if (typeof a === 'string') {
                      const t = a.trim();
                      if (t[0] === '{' ) { try { const p = JSON.parse(t); if (p && typeof p === 'object' && !Array.isArray(p)) return p[i] === undefined ? null : p[i]; } catch (e) { /* 通常の文字列 */ } }
                      if (t[0] !== '[') { const n = Number(i); return (n >= 1 && n <= a.length) ? a[n - 1] : null; }
                  }
                  const x = __toArray(a);
                  const n = Number(i);
                  if (x === null || !Number.isFinite(n)) return null;
                  return (n >= 1 && n <= x.length) ? x[n - 1] : null;
              };
              // a[lo:hi]: 1 始まり・両端を含む。境界の省略は先頭 / 末尾を意味する
              const __array_slice = (a, lo, hi) => {
                  if (a === null || a === undefined) return null;
                  const isStr = typeof a === 'string' && a.trim()[0] !== '[';
                  const x = isStr ? a : __toArray(a);
                  if (x === null) return null;
                  const from = (lo === null || lo === undefined) ? 1 : Number(lo);
                  const to = (hi === null || hi === undefined) ? x.length : Number(hi);
                  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
                  return x.slice(Math.max(0, from - 1), Math.max(0, to));
              };
              const __array_append = (a, v) => { const x = __toArray(a); return x === null ? [v] : x.concat([v]); };
              const __array_prepend = (v, a) => { const x = __toArray(a); return x === null ? [v] : [v].concat(x); };
              const __array_remove = (a, v) => { const x = __toArray(a); return x === null ? null : x.filter(e => e !== v); };
              const __array_to_string = (a, sep, nullStr) => {
                  const x = __toArray(a);
                  if (x === null || sep == null) return null;
                  return x.filter(e => e !== null && e !== undefined ? true : nullStr != null)
                          .map(e => (e === null || e === undefined) ? String(nullStr) : String(e))
                          .join(String(sep));
              };
              const __string_to_array = (s0, sep) => {
                  if (s0 == null || sep == null) return null;
                  return String(sep) === '' ? [...String(s0)] : String(s0).split(String(sep));
              };
              const __array_agg_sort = (a) => { const x = __toArray(a); return x === null ? null : x.slice().sort(); };

              // --- あいまい文字列照合（検索・名寄せ用） ---
              const __levenshtein = (a, b) => {
                  if (a == null || b == null) return null;
                  const s1 = String(a), s2 = String(b);
                  if (s1.length > 2000 || s2.length > 2000) throw new Error('LEVENSHTEIN inputs are limited to 2000 characters.');
                  const m = s1.length, n = s2.length;
                  if (m === 0) return n;
                  if (n === 0) return m;
                  let prev = new Array(n + 1);
                  for (let j = 0; j <= n; j++) prev[j] = j;
                  for (let i = 1; i <= m; i++) {
                      let cur = [i];
                      for (let j = 1; j <= n; j++) {
                          cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s1[i - 1] === s2[j - 1] ? 0 : 1));
                      }
                      prev = cur;
                  }
                  return prev[n];
              };
              // 0〜1 の類似度（編集距離を長さで正規化）
              const __similarity = (a, b) => {
                  if (a == null || b == null) return null;
                  const s1 = String(a), s2 = String(b);
                  const len = Math.max(s1.length, s2.length);
                  if (len === 0) return 1;
                  return Number((1 - __levenshtein(s1, s2) / len).toFixed(6));
              };
              // SOUNDEX 同士の一致文字数（0〜4）。SQL Server / PostgreSQL の DIFFERENCE
              const __difference = (a, b) => {
                  if (a == null || b == null) return null;
                  const x = __soundex(a), y = __soundex(b);
                  if (x == null || y == null) return null;
                  let n = 0;
                  for (let i = 0; i < 4; i++) if (x[i] === y[i]) n++;
                  return n;
              };

              // --- 正規表現の追加 ---
              const __regexp_matches = (s0, pat, flags) => {
                  if (s0 == null || pat == null) return null;
                  __regexp_guard(pat);
                  try {
                      const g = String(flags || '').indexOf('g') !== -1;
                      const re = new RegExp(String(pat), g ? 'g' : '');
                      if (!g) { const m = String(s0).match(re); return m ? m.slice(0) : null; }
                      return String(s0).match(re) || null;
                  } catch (e) { return null; }
              };
              const __regexp_split_to_array = (s0, pat) => {
                  if (s0 == null || pat == null) return null;
                  __regexp_guard(pat);
                  try { return String(s0).split(new RegExp(String(pat))); } catch (e) { return null; }
              };

              // --- 数値の追加 ---
              const __div = (a, b) => (a == null || b == null) ? null
                  : (Number(b) === 0 ? __divZero('DIV') : Math.trunc(Number(a) / Number(b)));
              // SAFE_DIVIDE は「0 で割ったら NULL」を明示的に頼む関数なので、設定に従わない
              const __safe_divide = (a, b) => (a == null || b == null || Number(b) === 0) ? null : Number(a) / Number(b);

              // --- AT TIME ZONE: UTC 基準の時刻をオフセット付きで読み替える ---
              // ブラウザは IANA タイムゾーン DB を持つが、ここでは 'UTC' / '+09:00' 形式と
              // 主要な別名だけを扱う（実行環境差で結果がぶれないようにするため）
              const __TZ_OFFSETS = { UTC: 0, GMT: 0, Z: 0, JST: 540, KST: 540, IST: 330, CET: 60, EET: 120, EST: -300, CST: -360, MST: -420, PST: -480 };
              // IANA 名（'Asia/Tokyo'）は Intl から引く。'JST' のような略称は上の固定表を
              // 使い続ける（略称は地域によって指す時刻が違うので、固定値のままにする）。
              //
              // 夏時間があるので、オフセットは「その瞬間」に対して求めなければならない。
              // 固定値を持つと 'America/New_York' が年間ずっと -5 時間になり、夏の
              // 時刻が 1 時間ずれる。DateTimeFormat は生成が重いので名前ごとに使い回す
              const __tzFmtCache = Object.create(null);
              const __tz_fmt = (name) => {
                  if (name in __tzFmtCache) return __tzFmtCache[name];
                  let f = null;
                  try {
                      f = new Intl.DateTimeFormat('en-US', {
                          timeZone: name, hour12: false,
                          year: 'numeric', month: '2-digit', day: '2-digit',
                          hour: '2-digit', minute: '2-digit', second: '2-digit'
                      });
                  } catch (e) { f = null; }        // 未知の地名は null を覚えて二度試さない
                  __tzFmtCache[name] = f;
                  return f;
              };
              const __tz_iana_minutes = (name, atMs) => {
                  const f = __tz_fmt(name);
                  if (!f) return null;
                  const p = Object.create(null);
                  for (const part of f.formatToParts(new Date(atMs))) p[part.type] = part.value;
                  if (!p.year || !p.hour) return null;
                  // その地域の壁時計を UTC として読み直し、実際の瞬間との差を取る
                  const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day),
                                        Number(p.hour) % 24, Number(p.minute), Number(p.second));
                  return Math.round((wall - atMs) / 60000);
              };
              // タイムゾーン名 → UTC からの分。AT TIME ZONE と CONVERT_TZ で共有する。
              // atMs はオフセットを求める瞬間（夏時間の判定に使う）
              const __tz_minutes = (tz, atMs) => {
                  const raw = String(tz).trim();
                  const name = raw.toUpperCase();
                  const om = name.match(/^([+-])(\d{1,2}):?(\d{2})?$/);
                  if (om) return (om[1] === '-' ? -1 : 1) * (Number(om[2]) * 60 + Number(om[3] || 0));
                  if (Object.prototype.hasOwnProperty.call(__TZ_OFFSETS, name)) return __TZ_OFFSETS[name];
                  const at = (atMs === undefined || atMs === null || isNaN(atMs)) ? Date.now() : atMs;
                  const ia = __tz_iana_minutes(raw, at);
                  if (ia !== null) return ia;
                  throw new Error(`Unknown time zone '${tz}'. Use an IANA name like 'Asia/Tokyo', 'UTC', '+09:00' or a common abbreviation.`);
              };
              const __at_time_zone = (v, tz) => {
                  if (v == null || tz == null) return null;
                  const d = __date_parse(v);
                  if (!d || isNaN(d.getTime())) return null;
                  return new Date(d.getTime() + __tz_minutes(tz, d.getTime()) * 60000).toISOString().replace('T', ' ').slice(0, 19);
              };
              // CONVERT_TZ(ts, from, to): MySQL。from の壁時計を to の壁時計へ読み替える
              const __convert_tz = (v, from, to) => {
                  if (v == null || from == null || to == null) return null;
                  const d = __date_parse(v);
                  if (!d || isNaN(d.getTime())) return null;
                  const diff = __tz_minutes(to, d.getTime()) - __tz_minutes(from, d.getTime());
                  return new Date(d.getTime() + diff * 60000).toISOString().replace('T', ' ').slice(0, 19);
              };

              // IS JSON 述語 / JSON_EXISTS / JSON_QUERY（SQL:2016 の JSON 述語群）
              const __is_json = (v, kind) => {
                  if (v == null) return null;
                  let parsed;
                  try { parsed = JSON.parse(String(v)); } catch (e) { return false; }
                  const k = String(kind || 'VALUE').toUpperCase();
                  if (k === 'OBJECT') return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
                  if (k === 'ARRAY') return Array.isArray(parsed);
                  if (k === 'SCALAR') return parsed === null || typeof parsed !== 'object';
                  return true;
              };
              const __json_exists = (v, path) => {
                  const r = __json_get(v, path);
                  return r !== undefined;
              };
              const __json_query = (v, path) => {
                  const r = __json_get(v, path);
                  if (r === undefined || r === null) return null;
                  // JSON_QUERY はオブジェクト/配列だけを返す（スカラーは NULL）
                  return typeof r === 'object' ? JSON.stringify(r) : null;
              };
              // 照合順の指定 (expr COLLATE name)。比較・並べ替え用に正規化した値を返す。
              //   NOCASE / CI      : 大文字小文字を無視
              //   BINARY / CS      : 既定（変換なし）
              //   NOACCENT / AI    : 濁点・アクセントを除去（NFD 分解して結合文字を落とす）
              //   NUMERIC / NATURAL: 数値部分を桁揃えして「自然順」で比較できるようにする
              const __collate = (v, name) => {
                  if (v === null || v === undefined) return null;
                  const c = String(name || '').toUpperCase();
                  let s = String(v);
                  if (c === 'BINARY' || c === 'CS') return s;
                  if (c === 'NOACCENT' || c === 'AI') return s.normalize('NFD').replace(/[\u0300-\u036f\u3099-\u309c]/g, '');
                  if (c === 'NUMERIC' || c === 'NATURAL') {
                      return s.replace(/\d+/g, (d) => d.padStart(20, '0'));
                  }
                  if (c === 'NOCASE' || c === 'CI' || c === '') return s.toLowerCase();
                  if (c === 'KANA') {
                      // 日本語の名簿でいちばん多い困りごとは「サクラ」「さくら」「ｻｸﾗ」が
                      // 別物として並ぶこと。NFKC で半角カナと全角英数を揃え、
                      // カタカナを平仮名へ寄せて、同じものとして扱う。
                      // 漢字の読み順（ICU の ja 照合）はここでは作れない——
                      // 読みは字の中に無いので、読み仮名の列を作って並べる
                      return s.normalize('NFKC').replace(/[\u30a1-\u30f6]/g,
                          (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60)).toLowerCase();
                  }
                  throw new Error(`Unknown collation '${name}'. `
                      + `Use NOCASE / BINARY / NOACCENT / NUMERIC / KANA. `
                      + `Locale-aware ordering (ICU) is not available; sort by a reading column instead.`);
              };
              // 全文検索 MATCH(cols) AGAINST(query [IN BOOLEAN MODE])。
              // 語単位（英数字と CJK は文字単位）に分解し、真偽値または簡易スコアを返す。
              // ブール記法: +必須 / -除外 / "句" / 語末 *（前方一致）
              const __ft_tokens = LUMINA_FT_TOKENS;
              const __match_against = (haystack, query, mode) => {
                  const text = ' ' + __ft_tokens(haystack).join(' ') + ' ';
                  const parsed = LUMINA_FT_PARSE(query, mode);
                  const boolean = parsed.boolean;
                  const terms = parsed.terms;
                  if (terms.length === 0) return 0;
                  let hits = 0;
                  for (const t of terms) {
                      const pat = t.phrase + (t.prefix ? '' : ' ');
                      const found = text.indexOf(pat) !== -1;
                      if (t.sign === '-') { if (found) return 0; continue; }
                      if (t.sign === '+') { if (!found) return 0; }
                      if (found) hits++;
                  }
                  const wanted = terms.filter(t => t.sign !== '-').length;
                  if (wanted === 0) return 1;
                  // ブールモードは +/- を満たせば一致、自然文モードは 1 語でも一致すればスコアを返す
                  return boolean ? (hits > 0 || terms.every(t => t.sign === '+') ? Math.max(hits, 1) : 0) : hits;
              };
              const __curdate = () => new Date().toISOString().slice(0, 10);
              const __dayofweek = (v) => v != null ? __date_parse(v).getUTCDay() + 1 : null;
              const __dayofyear = (v) => { if (v == null) return null; const d = __date_parse(v); return Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000); };
              const __quarter = (v) => v != null ? Math.floor(__date_parse(v).getUTCMonth() / 3) + 1 : null;
              const __last_day = (v) => { if (v == null) return null; const d = __date_parse(v); const e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)); return e.toISOString().slice(0, 10); };

              // LTRIM/RTRIM は第2引数で「取り除く文字の集合」を受け取る（Oracle / PostgreSQL）。
              // 従来は第2引数が黙って捨てられ、空白しか落とさずに誤った文字列を返していた
              const __trim_set = (s0, chars, left, right) => {
                  const set = new Set(String(chars));
                  let a = 0, b = s0.length;
                  if (left) while (a < b && set.has(s0[a])) a++;
                  if (right) while (b > a && set.has(s0[b - 1])) b--;
                  return s0.slice(a, b);
              };
              const __ltrim = (v, chars) => v == null ? null
                  : (chars == null ? String(v).replace(/^\s+/, '') : __trim_set(String(v), chars, true, false));
              const __rtrim = (v, chars) => v == null ? null
                  : (chars == null ? String(v).replace(/\s+$/, '') : __trim_set(String(v), chars, false, true));
              const __ascii = (v) => v != null ? (String(v).length > 0 ? String(v).charCodeAt(0) : 0) : null;
              const __char = (...vs) => (vs.length === 0 || vs.some(v => v == null)) ? null : vs.map(v => String.fromCharCode(Math.trunc(Number(v)))).join('');
              const __sin = (v) => v != null ? Math.sin(Number(v)) : null;
              const __cos = (v) => v != null ? Math.cos(Number(v)) : null;
              const __tan = (v) => v != null ? __fin(Math.tan(Number(v))) : null;
              const __sinh = (v) => v != null ? __fin(Math.sinh(Number(v))) : null;
              const __asin = (v) => v != null ? __fin(Math.asin(Number(v))) : null;
              const __acos = (v) => v != null ? __fin(Math.acos(Number(v))) : null;
              const __atan = (v) => v != null ? Math.atan(Number(v)) : null;
              const __atan2 = (y, x) => (y != null && x != null) ? Math.atan2(Number(y), Number(x)) : null;
              const __degrees = (v) => v != null ? Number(v) * 180 / Math.PI : null;
              const __radians = (v) => v != null ? Number(v) * Math.PI / 180 : null;
              const __ln = (v) => (v != null && Number(v) > 0) ? Math.log(Number(v)) : null;
              const __cbrt = (v) => v != null ? Math.cbrt(Number(v)) : null;

              const __ifnull = (a, b) => (a === null || a === undefined) ? b : a;
              const __nullif = (a, b) => (a === b) ? null : a;
              // IS DISTINCT FROM: NULL を値として扱う比較（両方 NULL は「差がない」）
              const __is_distinct = (a, b) => {
                  const an = (a === null || a === undefined), bn = (b === null || b === undefined);
                  if (an && bn) return false;
                  if (an !== bn) return true;
                  return a !== b;
              };
              const __if = (c, a, b) => c ? a : b;
              // LEFT / RIGHT もコードポイント単位で切る（符号単位で切ると
              // サロゲートペアが半分に割れて文字化けする）
              const __left = (s, n) => {
                  if (s == null || n == null) return null;   // 長さが NULL なら NULL（'' ではない）
                  const str = String(s), k = Math.max(0, Number(n));
                  return __HAS_SURROGATE.test(str) ? Array.from(str).slice(0, k).join('') : str.slice(0, k);
              };
              const __right = (s, n) => {
                  if (s == null || n == null) return null;   // LEFT と同じ
                  const str = String(s); const k = Math.max(0, Number(n));
                  if (k === 0) return '';
                  return __HAS_SURROGATE.test(str) ? Array.from(str).slice(-k).join('') : str.slice(-k);
              };
              const __instr = (s, sub) => (s != null && sub != null) ? __cpIndexOf(s, sub, 0) : null;
              // split('') は符号単位で割るのでサロゲートペアが壊れる（絵文字が文字化けする）。
              // Array.from はコードポイント単位
              const __reverse = (s) => s != null ? Array.from(String(s)).reverse().join('') : null;
              const __repeat = (s, n) => {
                  if (s == null || n == null || !(Number(n) >= 0)) return null;
                  const times = Math.floor(Number(n));
                  __strCap(String(s).length * times, 'REPEAT');
                  return String(s).repeat(times);
              };
              const __greatest = (...args) => args.some(v => v === null || v === undefined) ? null : args.reduce((x, y) => y > x ? y : x);
              const __least = (...args) => args.some(v => v === null || v === undefined) ? null : args.reduce((x, y) => y < x ? y : x);
              const __exp = (v) => v != null ? __fin(Math.exp(Number(v))) : null;
              const __log = (a, b) => {
                  // 1引数: 自然対数 LOG(x)（MySQL） / 2引数: 指定底の対数 LOG(base, x)（Oracle/MySQL/PG）
                  if (b === undefined) return (a != null && Number(a) > 0) ? Math.log(Number(a)) : null;
                  if (a == null || b == null || Number(a) <= 0 || Number(a) === 1 || Number(b) <= 0) return null;
                  return Math.log(Number(b)) / Math.log(Number(a));
              };
              const __log10 = (v) => (v != null && Number(v) > 0) ? Math.log10(Number(v)) : null;
              const __pi = () => Math.PI;

              // 指定位取りへゼロから遠い方向で丸める。10^sc の乗算は 1.005*100 が
              // 100.49999... になる（1.005 が二進で表せない）ため、指数表記の文字列を
              // 経由して小数点を移す — こうすると "1.005e2" が正確に 100.5 へパースされ、
              // MySQL の DECIMAL 丸めと一致する。指数表記の値だけ乗算へ退避する
              const __round_scale = (n, sc) => {
                  const str = String(n);
                  if (str.indexOf('e') !== -1 || str.indexOf('E') !== -1) {
                      const f = Math.pow(10, sc);
                      return Math.sign(n) * Math.round(Math.abs(n) * f) / f;
                  }
                  const shifted = Number(str + 'e' + sc);
                  if (!isFinite(shifted)) return n;
                  const rounded = Math.sign(shifted) * Math.round(Math.abs(shifted));
                  const back = Number(rounded + 'e' + (-sc));
                  return isFinite(back) ? back : n;
              };

              // 型名は正規化済みの正準名（INTEGER/FLOAT/DECIMAL/TEXT/BOOLEAN/DATE/TIME）で渡され、
              // p/s は DECIMAL(p,s) や VARCHAR(n) の桁指定（未指定なら null）。
              // 正規化と別名解決はコンパイル時（_normalizeCastType）に済んでいるため、
              // 行評価ごとの型名パースは発生しない
              const __cast = (v, t, p, s) => {
                  if (v === null || v === undefined) return null;
                  if (t === 'INTEGER') {
                      const n = Math.trunc(Number(v));
                      if (isNaN(n)) return null;
                      // 2^53 を超える整数は float64 で表しきれないので、丸めた値を返さず
                      // NULL にする。CAST('9223372036854775807' AS BIGINT) は
                      // 9223372036854776000 という「入力に無い数」を返していた。
                      // 変換不能を NULL で表すのは下の DECIMAL / BOOLEAN 分岐と同じ規約
                      // （式評価中の throw は行単位の catch に飲まれて結局 NULL になる）
                      if (!Number.isSafeInteger(n)) return null;
                      return n;
                  }
                  if (t === 'FLOAT') { const n = Number(v); return isNaN(n) ? null : n; }
                  if (t === 'DECIMAL') {
                      const n = Number(v);
                      if (isNaN(n)) return null;
                      // 位取り指定があればそこへ丸める（MySQL 同様ゼロから遠い方向）。
                      // 桁数のみなら位取り 0、どちらも無ければ値をそのまま通す
                      if (p == null) return n;
                      const sc = s == null ? 0 : s;
                      const r = __round_scale(n, sc);
                      // 整数部が精度に収まらない場合は NULL（式評価中の throw は行単位の
                      // catch に飲まれて結局 NULL になるため、最初から NULL で一貫させる。
                      // 変換不能を NULL で表すのは他の __cast 分岐と同じ規約）
                      if (Math.abs(r) >= Math.pow(10, p - sc)) return null;
                      return r;
                  }
                  if (t === 'TEXT') {
                      const sv = String(v);
                      // CHAR(n)/VARCHAR(n) は長さ超過分を切り捨てる（MySQL の CAST と同じ挙動）
                      return (p == null || sv.length <= p) ? sv : sv.slice(0, p);
                  }
                  if (t === 'BOOLEAN') {
                      if (typeof v === 'boolean') return v;
                      // 数値は「0 なら偽、それ以外は真」。以前は 0 と 1 だけを写して
                      // 2 や -1 を NULL にしていたため、`CAST(COUNT(*) AS BOOLEAN)` が
                      // 件数 2 以上で黙って NULL に化けていた（0 件と 1 件だけ答えが出る）。
                      // 非 0 を真と見るのは MySQL / SQLite / Oracle と同じ
                      if (typeof v === 'number') return isFinite(v) ? v !== 0 : null;
                      const sv = String(v).trim().toLowerCase();
                      if (sv === 'true' || sv === 't' || sv === 'yes' || sv === 'y' || sv === 'on') return true;
                      if (sv === 'false' || sv === 'f' || sv === 'no' || sv === 'n' || sv === 'off') return false;
                      // 数字の文字列も数値と同じ規則で読む（'2' は真）
                      if (sv !== '' && !isNaN(Number(sv))) return Number(sv) !== 0;
                      return null;
                  }
                  if (t === 'DATE') {
                      // __date_parse を使う（素の new Date は 'YYYY-MM-DD HH:MM:SS' をローカル時刻として
                      // 解釈するため、直後の toISOString でタイムゾーン分ずれる）
                      const d = v instanceof Date ? v : __date_parse(v);
                      return (!d || isNaN(d.getTime())) ? null : d.toISOString().replace('T', ' ').slice(0, 19);
                  }
                  if (t === 'DATEONLY') {
                      // CAST(x AS DATE) は時刻を切り捨てる（DATETIME / TIMESTAMP は残す）
                      const d = v instanceof Date ? v : __date_parse(v);
                      return (!d || isNaN(d.getTime())) ? null : d.toISOString().slice(0, 10);
                  }
                  if (t === 'TIME') {
                      const d = v instanceof Date ? v : __date_parse(v);
                      if (d && !isNaN(d.getTime())) return d.toISOString().slice(11, 19);
                      // 'HH:MM[:SS]' 単体の文字列も受ける
                      const tm = String(v).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
                      if (!tm) return null;
                      return `${tm[1].padStart(2, '0')}:${tm[2]}:${tm[3] || '00'}`;
                  }
                  return v;
              };
              const __mod = (a, b) => (a != null && b != null) ? __fin(Number(a) % Number(b)) : null;
              const __sign = (val) => val != null ? Math.sign(Number(val)) : null;
              // RAND()/RANDOM() は既定で Math.random。SETSEED(x) を呼ぶと決定的な
              // Lehmer 生成器（MINSTD）へ切り替わり、同じ種から同じ系列を再現できる
              // （テストデータ生成やスナップショット比較のため）。SETSEED(NULL) で解除。
              let __seedState = null;
              const __setseed = (v) => {
                  if (v === null || v === undefined) { __seedState = null; return 0; }
                  const n = Number(v);
                  if (!isFinite(n)) throw new Error('SETSEED requires a finite number.');
                  __seedState = (Math.abs(Math.trunc(n * 2147483646)) % 2147483646) + 1;
                  return __seedState;
              };
              const __rand = () => {
                  if (__seedState === null) return Math.random();
                  __seedState = (__seedState * 48271) % 2147483647;
                  return (__seedState - 1) / 2147483646;
              };
              // DATE(x) は「日付部分だけを取り出す」関数（MySQL）。
              // 以前は new Date(val) をそのまま返していたため、(1) 時刻が切り落とされず、
              // (2) 'YYYY-MM-DD HH:MM:SS' がローカル時刻として解釈されて JST では
              // 9 時間ずれ、`GROUP BY DATE(ts)` の日付境界が 1 日手前へ寄っていた。
              // __date_parse は 'Z' を補うのでタイムゾーンに依らない
              const __date = (val) => {
                  if (val == null) return null;
                  const d = __date_parse(val);
                  return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : null;
              };

              // --- v1.1 追加関数群: 数値 / 文字列 ---
              const __log2 = (v) => (v != null && Number(v) > 0) ? Math.log2(Number(v)) : null;
              const __cot = (v) => v != null ? __fin(1 / Math.tan(Number(v))) : null;
              const __format = (n, d) => {
                  if (n == null) return null;
                  const dd = Math.max(0, Math.trunc(Number(d) || 0));
                  return Number(n).toLocaleString('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd });
              };
              const __hex = (v) => {
                  if (v == null) return null;
                  if (typeof v === 'number') return (v < 0 ? BigInt.asUintN(64, BigInt(Math.trunc(v))).toString(16) : Math.trunc(v).toString(16)).toUpperCase();
                  // 文字列は UTF-8 バイト列を 16 進化する（MySQL 互換）。
                  // 従来は UTF-16 コードポイントを 2 桁で書いていたため、非 ASCII が
                  // 1 バイトに潰れて UNHEX(HEX(x)) が元へ戻らなかった
                  let out = '';
                  for (const b of __utf8_bytes(String(v))) out += b.toString(16).toUpperCase().padStart(2, '0');
                  return out;
              };
              const __bin = (v) => {
                  if (v == null) return null;
                  const n = Math.trunc(Number(v));
                  if (isNaN(n)) return null;
                  return n < 0 ? BigInt.asUintN(64, BigInt(n)).toString(2) : n.toString(2);
              };
              const __oct = (v) => {
                  if (v == null) return null;
                  const n = Math.trunc(Number(v));
                  if (isNaN(n)) return null;
                  return n < 0 ? BigInt.asUintN(64, BigInt(n)).toString(8) : n.toString(8);
              };
              const __conv = (n, from, to) => {
                  if (n == null || from == null || to == null) return null;
                  const v = parseInt(String(n), Math.trunc(Number(from)));
                  if (isNaN(v)) return null;
                  return v.toString(Math.trunc(Number(to))).toUpperCase();
              };
              const __space = (n) => {
                  if (n == null) return null;
                  const times = Math.max(0, Math.trunc(Number(n)));
                  __strCap(times, 'SPACE');
                  return ' '.repeat(times);
              };
              const __strcmp = (a, b) => (a == null || b == null) ? null : (String(a) < String(b) ? -1 : (String(a) > String(b) ? 1 : 0));
              const __elt = (n, ...args) => {
                  if (n == null) return null;
                  const i = Math.trunc(Number(n));
                  return (i >= 1 && i <= args.length) ? args[i - 1] : null;
              };
              const __field = (v, ...args) => {
                  if (v == null) return 0;
                  for (let i = 0; i < args.length; i++) {
                      if (args[i] != null && String(args[i]) === String(v)) return i + 1;
                  }
                  return 0;
              };
              // INITCAP: 語の先頭だけ大文字、残りは小文字。語の区切りは「英数字以外すべて」で、
              // 空白だけではない（PostgreSQL / Oracle いずれもそう定める）。
              // 従来は \S* が区切り記号を語に含めてしまい、'a,b,c' が 'A,b,c'、
              // 'foo-bar' が 'Foo-bar' になっていた（正しくは 'A,B,C' / 'Foo-Bar'）
              const __initcap = (v) => v != null
                  ? String(v).toLowerCase().replace(/[a-z0-9]+/g, w => w[0].toUpperCase() + w.slice(1))
                  : null;

              // --- v1.1 追加関数群: 日付 ---
              const __MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
              const __DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
              const __monthname = (v) => v != null ? __MONTH_NAMES[__date_parse(v).getUTCMonth()] : null;
              const __dayname = (v) => v != null ? __DAY_NAMES[__date_parse(v).getUTCDay()] : null;
              const __weekday = (v) => v != null ? (__date_parse(v).getUTCDay() + 6) % 7 : null;
              const __week = (v) => {
                  // MySQL WEEK(d) 既定モード0: 日曜始まり、年初〜最初の日曜までは第0週
                  if (v == null) return null;
                  const d = __date_parse(v);
                  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
                  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
                  const firstSunday = yearStart + ((7 - new Date(yearStart).getUTCDay()) % 7) * 86400000;
                  if (day < firstSunday) return 0;
                  return Math.floor((day - firstSunday) / 604800000) + 1;
              };
              const __weekofyear = (v) => {
                  // ISO 8601 週番号 (MySQL WEEKOFYEAR 互換)
                  if (v == null) return null;
                  const d0 = __date_parse(v);
                  const t = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate()));
                  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + 3);
                  const ft = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
                  ft.setUTCDate(ft.getUTCDate() - ((ft.getUTCDay() + 6) % 7) + 3);
                  return 1 + Math.round((t.getTime() - ft.getTime()) / 604800000);
              };
              const __unix_timestamp = (v) => {
                  if (v === undefined) return Math.floor(Date.now() / 1000);
                  if (v == null) return null;
                  const t = __date_parse(v).getTime();
                  return isNaN(t) ? null : Math.floor(t / 1000);
              };
              const __from_unixtime = (n) => {
                  if (n == null) return null;
                  const d = new Date(Math.trunc(Number(n)) * 1000);
                  return isNaN(d.getTime()) ? null : d.toISOString().replace('T', ' ').slice(0, 19);
              };
              const __date_format = (v, fmt) => {
                  if (v == null || fmt == null) return null;
                  const d = __date_parse(v);
                  if (isNaN(d.getTime())) return null;
                  const p2 = (x) => String(x).padStart(2, '0');
                  const H = d.getUTCHours(), h12 = H % 12 === 0 ? 12 : H % 12;
                  const ord = (x) => { const sfx = ['th','st','nd','rd'], m100 = x % 100; return x + (sfx[(m100 - 20) % 10] || sfx[m100] || sfx[0]); };
                  return String(fmt).replace(/%([a-zA-Z%])/g, (mm, c) => {
                      switch (c) {
                          case 'Y': return String(d.getUTCFullYear());
                          case 'y': return p2(d.getUTCFullYear() % 100);
                          case 'm': return p2(d.getUTCMonth() + 1);
                          case 'c': return String(d.getUTCMonth() + 1);
                          case 'd': return p2(d.getUTCDate());
                          case 'e': return String(d.getUTCDate());
                          case 'H': return p2(H);
                          case 'k': return String(H);
                          case 'h': case 'I': return p2(h12);
                          case 'l': return String(h12);
                          case 'i': return p2(d.getUTCMinutes());
                          case 's': case 'S': return p2(d.getUTCSeconds());
                          case 'p': return H < 12 ? 'AM' : 'PM';
                          case 'M': return __MONTH_NAMES[d.getUTCMonth()];
                          case 'b': return __MONTH_NAMES[d.getUTCMonth()].slice(0, 3);
                          case 'W': return __DAY_NAMES[d.getUTCDay()];
                          case 'a': return __DAY_NAMES[d.getUTCDay()].slice(0, 3);
                          case 'D': return ord(d.getUTCDate());
                          case 'w': return String(d.getUTCDay());
                          case 'j': return String(Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000)).padStart(3, '0');
                          case 'T': return p2(H) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds());
                          case 'r': return p2(h12) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds()) + ' ' + (H < 12 ? 'AM' : 'PM');
                          case '%': return '%';
                          default: return mm;
                      }
                  });
              };
              // 単位名の誤りを黙って NULL にせず知らせる。EXTRACT / DATE_PART / DATEPART は
              // 綴り違い（'dayofyear' を PostgreSQL 系へ渡す等）が起きやすく、
              // NULL を返すと「その日付には値が無い」との区別が付かない
              const __EXTRACT_UNITS = ['YEAR','QUARTER','MONTH','WEEK','DAY','HOUR','MINUTE','SECOND','EPOCH','DOW','DOY'];
              // 式の実行時エラーは既定では NULL に丸められる（型違いや不正な正規表現で
              // クエリ全体を落とさないための設計）。だが「単位名が違う」のように
              // 利用者へ必ず伝えるべき誤りまで NULL になると、値が無いのか綴りが違うのか
              // 区別できない。__sqlError を立てた例外だけは丸めずに外へ出す
              const __raise = (msg) => { const e = new Error(msg); e.__sqlError = true; throw e; };
              const __badUnit = (fn, unit, allowed) => {
                  __raise(`Unsupported date unit '${unit}' in ${fn}. Supported: ${allowed.join(', ')}.`);
              };
              const __extract = (unit, v) => {
                  if (__EXTRACT_UNITS.indexOf(unit) === -1) __badUnit('EXTRACT / DATE_PART', unit, __EXTRACT_UNITS);
                  if (v == null) return null;
                  switch (unit) {
                      case 'YEAR': return __year(v);
                      case 'QUARTER': return __quarter(v);
                      case 'MONTH': return __month(v);
                      case 'WEEK': return __weekofyear(v);
                      case 'DAY': return __day(v);
                      case 'HOUR': return __hour(v);
                      case 'MINUTE': return __minute(v);
                      case 'SECOND': return __second(v);
                      case 'EPOCH': { const d = __date_parse(v); return (!d || isNaN(d.getTime())) ? null : Math.floor(d.getTime() / 1000); }
                      case 'DOW': return __dayofweek(v) - 1;
                      case 'DOY': return __dayofyear(v);
                  }
                  return null;
              };
              const __timestampdiff = (unit, a, b) => {
                  // MySQL 互換: TIMESTAMPDIFF(unit, start, end) = end - start
                  if (a == null || b == null) return null;
                  const d1 = __date_parse(a), d2 = __date_parse(b);
                  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
                  const ms = d2.getTime() - d1.getTime();
                  if (unit === 'SECOND') return Math.trunc(ms / 1000);
                  if (unit === 'MINUTE') return Math.trunc(ms / 60000);
                  if (unit === 'HOUR') return Math.trunc(ms / 3600000);
                  if (unit === 'DAY') return Math.trunc(ms / 86400000);
                  if (unit === 'WEEK') return Math.trunc(ms / 604800000);
                  // 月単位系: 暦上の月差を求め、日・時刻の端数で満たない分を調整する
                  let months = (d2.getUTCFullYear() - d1.getUTCFullYear()) * 12 + (d2.getUTCMonth() - d1.getUTCMonth());
                  const anchor = new Date(d1.getTime());
                  anchor.setUTCMonth(anchor.getUTCMonth() + months);
                  if (ms >= 0 && anchor.getTime() > d2.getTime()) months--;
                  if (ms < 0 && anchor.getTime() < d2.getTime()) months++;
                  if (unit === 'MONTH') return months;
                  if (unit === 'QUARTER') return Math.trunc(months / 3);
                  if (unit === 'YEAR') return Math.trunc(months / 12);
                  return null;
              };

              // --- v1.1 追加関数群: JSON ---
              // 値は TEXT 列に格納された JSON 文字列を想定。パス構文は $.key / $[n] / $."quoted key"
              const __json_parse = (v) => {
                  if (v == null) return undefined;
                  if (typeof v !== 'string') return v;
                  try { return JSON.parse(v); } catch (e) { return undefined; }
              };
              const __json_path = (path) => {
                  if (path == null) return null;
                  const p = String(path).trim();
                  if (p[0] !== '$') return null;
                  const parts = [];
                  // JSON のキーは SQL の識別子ではなく **ただの文字列**なので、
                  // 英数字に限る理由が無い。`$.名前` が黙って NULL を返していた
                  // （日本語の JSON を扱う道具として、これは実質「使えない」に等しい）。
                  // 区切りに使う . [ ] " 以外なら 1 文字以上を鍵として受ける
                  const re = /\.([^.[\]"]+)|\[(\d+)\]|\."([^"]+)"/g;
                  re.lastIndex = 1;
                  let consumed = 1, mm;
                  while ((mm = re.exec(p))) {
                      if (mm.index !== consumed) return null;
                      consumed = re.lastIndex;
                      if (mm[1] !== undefined) parts.push(mm[1]);
                      else if (mm[2] !== undefined) parts.push(Number(mm[2]));
                      else parts.push(mm[3]);
                  }
                  return consumed === p.length ? parts : null;
              };
              // プロトタイプ汚染ガード: JSON のパス / キーはユーザー入力なので、
              // 書き込み先として '__proto__' 等が現れたら拒否する。
              // （JSON.parse 自体は __proto__ を通常のキーとして読むので安全だが、
              //   パース結果へ obj['__proto__'].x = v と書くと Object.prototype が汚れる）
              // 注: オブジェクトリテラルの '__proto__:' はプロトタイプ指定になり
              //     own key にならないため、集合は配列/Set で持つ
              const __UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
              const __json_safe_key = (k) => {
                  if (typeof k === 'string' && __UNSAFE_KEYS.has(k)) {
                      throw new Error(`JSON key '${k}' is not allowed (prototype pollution guard).`);
                  }
                  return k;
              };
              const __json_get = (v, path) => {
                  const obj = __json_parse(v);
                  const parts = __json_path(path);
                  if (obj === undefined || parts === null) return undefined;
                  let cur = obj;
                  for (const k of parts) {
                      if (cur === null || typeof cur !== 'object') return undefined;
                      cur = cur[k];
                      if (cur === undefined) return undefined;
                  }
                  return cur;
              };
              const __json_extract = (v, path) => {
                  const r = __json_get(v, path);
                  if (r === undefined || r === null) return null;
                  return typeof r === 'object' ? JSON.stringify(r) : r;
              };
              const __json_array = (...args) => JSON.stringify(args.map(a => a === undefined ? null : a));
              const __json_object = (...kv) => {
                  if (kv.length % 2 !== 0) return null;
                  const o = {};
                  for (let i = 0; i < kv.length; i += 2) {
                      if (kv[i] == null) return null;
                      // キーは呼び出し側の値なので '__proto__' 等はここでも拒否する
                      Object.defineProperty(o, __json_safe_key(String(kv[i])), {
                          value: kv[i + 1] === undefined ? null : kv[i + 1],
                          enumerable: true, writable: true, configurable: true
                      });
                  }
                  return JSON.stringify(o);
              };
              const __json_length = (v, path) => {
                  const t = path !== undefined ? __json_get(v, path) : __json_parse(v);
                  if (t === undefined) return null;
                  if (Array.isArray(t)) return t.length;
                  if (t !== null && typeof t === 'object') return Object.keys(t).length;
                  return 1;
              };
              const __json_keys = (v, path) => {
                  const t = path !== undefined ? __json_get(v, path) : __json_parse(v);
                  if (t === undefined || t === null || typeof t !== 'object' || Array.isArray(t)) return null;
                  return JSON.stringify(Object.keys(t));
              };
              const __json_valid = (v) => {
                  if (v == null) return null;
                  if (typeof v !== 'string') return 0;
                  try { JSON.parse(v); return 1; } catch (e) { return 0; }
              };
              const __json_type = (v, path) => {
                  const t = path !== undefined ? __json_get(v, path) : __json_parse(v);
                  if (t === undefined) return null;
                  if (t === null) return 'NULL';
                  if (Array.isArray(t)) return 'ARRAY';
                  if (typeof t === 'object') return 'OBJECT';
                  if (typeof t === 'string') return 'STRING';
                  if (typeof t === 'boolean') return 'BOOLEAN';
                  return Number.isInteger(t) ? 'INTEGER' : 'DOUBLE';
              };
              const __json_contains_deep = (target, cand) => {
                  if (Array.isArray(target)) {
                      if (Array.isArray(cand)) return cand.every(c => target.some(t => __json_contains_deep(t, c)));
                      return target.some(t => __json_contains_deep(t, cand));
                  }
                  if (target !== null && typeof target === 'object') {
                      if (cand === null || typeof cand !== 'object' || Array.isArray(cand)) return false;
                      return Object.keys(cand).every(k => k in target && __json_contains_deep(target[k], cand[k]));
                  }
                  return target === cand;
              };
              const __json_contains = (v, cand, path) => {
                  const t = path !== undefined ? __json_get(v, path) : __json_parse(v);
                  if (t === undefined || cand == null) return null;
                  let c = cand;
                  if (typeof c === 'string') { try { c = JSON.parse(c); } catch (e) { /* 素の文字列として比較 */ } }
                  return __json_contains_deep(t, c) ? 1 : 0;
              };
              const __json_set = (v, path, val) => {
                  const obj = __json_parse(v);
                  const parts = __json_path(path);
                  if (obj === undefined || parts === null || parts.length === 0) return null;
                  parts.forEach(__json_safe_key);
                  let cur = obj;
                  for (let i = 0; i < parts.length - 1; i++) {
                      const k = parts[i];
                      if (cur[k] === undefined || cur[k] === null || typeof cur[k] !== 'object') {
                          cur[k] = typeof parts[i + 1] === 'number' ? [] : {};
                      }
                      cur = cur[k];
                  }
                  const leaf = parts[parts.length - 1];
                  if (Array.isArray(cur) && typeof leaf === 'number' && leaf > cur.length) cur.push(val === undefined ? null : val);
                  else cur[leaf] = val === undefined ? null : val;
                  return JSON.stringify(obj);
              };
              const __json_remove = (v, path) => {
                  const obj = __json_parse(v);
                  const parts = __json_path(path);
                  if (obj === undefined || parts === null || parts.length === 0) return null;
                  let cur = obj;
                  for (let i = 0; i < parts.length - 1; i++) {
                      cur = (cur !== null && typeof cur === 'object') ? cur[parts[i]] : undefined;
                      if (cur === undefined || cur === null) return JSON.stringify(obj);
                  }
                  const leaf = parts[parts.length - 1];
                  if (Array.isArray(cur) && typeof leaf === 'number') cur.splice(leaf, 1);
                  else if (cur !== null && typeof cur === 'object') delete cur[leaf];
                  return JSON.stringify(obj);
              };

              // --- v1.18 追加: JSON の部分更新（MySQL 互換）と演算子形アクセス ---
              // JSON_INSERT は「存在しないパスだけ」書く。JSON_REPLACE は「存在するパスだけ」書く。
              // JSON_SET は両方。3者は書き込み条件だけが違うので判定を共有する
              const __json_write = (v, path, val, mode) => {
                  const obj = __json_parse(v);
                  const parts = __json_path(path);
                  if (obj === undefined || parts === null || parts.length === 0) return null;
                  parts.forEach(__json_safe_key);
                  let cur = obj;
                  for (let i = 0; i < parts.length - 1; i++) {
                      const k = parts[i];
                      if (cur === null || typeof cur !== 'object') return JSON.stringify(obj);
                      if (cur[k] === undefined || cur[k] === null || typeof cur[k] !== 'object') {
                          // 中間ノードが無い場合、REPLACE は何もしない（対象パスが存在しないため）
                          if (mode === 'replace') return JSON.stringify(obj);
                          cur[k] = typeof parts[i + 1] === 'number' ? [] : {};
                      }
                      cur = cur[k];
                  }
                  if (cur === null || typeof cur !== 'object') return JSON.stringify(obj);
                  const leaf = parts[parts.length - 1];
                  const exists = Array.isArray(cur) ? (typeof leaf === 'number' && leaf < cur.length) : (leaf in cur);
                  if (mode === 'insert' && exists) return JSON.stringify(obj);
                  if (mode === 'replace' && !exists) return JSON.stringify(obj);
                  if (Array.isArray(cur) && typeof leaf === 'number' && leaf >= cur.length) cur.push(val === undefined ? null : val);
                  else cur[leaf] = val === undefined ? null : val;
                  return JSON.stringify(obj);
              };
              const __json_insert = (v, path, val) => __json_write(v, path, val, 'insert');
              const __json_replace = (v, path, val) => __json_write(v, path, val, 'replace');
              // JSON_ARRAY_INSERT('[1,2]', '$[0]', 9) -> '[9,1,2]'（指定位置へ挿入。末尾超過は追記）
              const __json_array_insert = (v, path, val) => {
                  const obj = __json_parse(v);
                  const parts = __json_path(path);
                  if (obj === undefined || parts === null || parts.length === 0) return null;
                  if (typeof parts[parts.length - 1] !== 'number') return null;
                  parts.forEach(__json_safe_key);
                  let cur = obj;
                  for (let i = 0; i < parts.length - 1; i++) {
                      if (cur === null || typeof cur !== 'object') return JSON.stringify(obj);
                      cur = cur[parts[i]];
                      if (cur === undefined) return JSON.stringify(obj);
                  }
                  if (!Array.isArray(cur)) return JSON.stringify(obj);
                  const idx = parts[parts.length - 1];
                  cur.splice(Math.min(idx, cur.length), 0, val === undefined ? null : val);
                  return JSON.stringify(obj);
              };
              // '->' / '->>' のキー引数は '$.a' 形のパスでも 'a' / 配列添字の数値でも来る。
              // PostgreSQL/MySQL 双方の書き方を受けられるようここで正規化する
              const __json_key_path = (k) => {
                  if (k === null || k === undefined) return null;
                  if (typeof k === 'number') return '$[' + Math.trunc(k) + ']';
                  const sk = String(k);
                  if (sk[0] === '$') return sk;
                  if (/^-?\d+$/.test(sk)) return '$[' + sk + ']';
                  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(sk) ? '$.' + sk : '$."' + sk.replace(/"/g, '') + '"';
              };
              // '->' は JSON を JSON のまま返す（オブジェクト/配列は文字列化、スカラーは JSON 表記）
              const __json_arrow = (v, k) => {
                  const p = __json_key_path(k);
                  if (p === null) return null;
                  const r = __json_get(v, p);
                  if (r === undefined) return null;
                  return JSON.stringify(r);
              };
              // '->>' は取り出した値をテキストとして返す（文字列は引用符なし）
              const __json_arrow_text = (v, k) => {
                  const p = __json_key_path(k);
                  if (p === null) return null;
                  const r = __json_get(v, p);
                  if (r === undefined || r === null) return null;
                  return typeof r === 'object' ? JSON.stringify(r) : String(r);
              };
              // '#>' / '#>>' のパスは '{a,b}' 形（PostgreSQL）または JSON 配列 '["a","b"]'
              const __json_path_list = (spec) => {
                  if (spec == null) return null;
                  const t = String(spec).trim();
                  let keys;
                  if (t[0] === '{' && t[t.length - 1] === '}') {
                      const body = t.slice(1, -1).trim();
                      keys = body === '' ? [] : body.split(',').map(x => x.trim());
                  } else {
                      const parsed = __json_parse(t);
                      if (!Array.isArray(parsed)) return null;
                      keys = parsed.map(x => String(x));
                  }
                  return '$' + keys.map(k => /^-?\d+$/.test(k) ? '[' + k + ']' : (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(k) ? '.' + k : '."' + k.replace(/"/g, '') + '"')).join('');
              };
              const __json_hash_arrow = (v, spec) => {
                  const p = __json_path_list(spec);
                  return p === null ? null : __json_arrow(v, p);
              };
              const __json_hash_arrow_text = (v, spec) => {
                  const p = __json_path_list(spec);
                  return p === null ? null : __json_arrow_text(v, p);
              };
              // トップレベルにそのキー（配列なら要素）が存在するか
              const __json_has_key = (v, k) => {
                  const t = __json_parse(v);
                  if (t === undefined || t === null || k == null) return null;
                  if (Array.isArray(t)) return t.some(x => String(x) === String(k));
                  if (typeof t !== 'object') return false;
                  return Object.keys(t).indexOf(String(k)) !== -1;
              };
              // JSON_CONTAINS_PATH(json, 'one'|'all', path, ...) — MySQL 互換
              const __json_contains_path = (v, oneOrAll, ...paths) => {
                  if (v == null || oneOrAll == null || paths.length === 0) return null;
                  const all = String(oneOrAll).toLowerCase() === 'all';
                  const hits = paths.map(p => __json_get(v, p) !== undefined);
                  return (all ? hits.every(Boolean) : hits.some(Boolean)) ? 1 : 0;
              };
              // SQL 標準の真偽述語 IS [NOT] TRUE|FALSE。NULL(UNKNOWN) は TRUE でも FALSE でもない
              const __is_bool = (v, want, negate) => {
                  let b;
                  if (v === null || v === undefined) b = false;
                  else if (typeof v === 'boolean') b = (v === want);
                  else if (typeof v === 'number') b = ((v !== 0) === want);
                  else {
                      const sv = String(v).toLowerCase();
                      if (sv === 'true' || sv === '1') b = (want === true);
                      else if (sv === 'false' || sv === '0' || sv === '') b = (want === false);
                      else b = (want === true);
                  }
                  return negate ? !b : b;
              };

              // --- v1.2 追加関数群: 正規表現 / 文字列 / ビット / 時刻 ---
              // 入れ子の量指定子（`(a+)+` / `([a-z]*)*` の形）を断る。
              //
              // JS の正規表現は走り出すと途中で止められない。ブラウザで動く道具なので、
              // 破滅的なバックトラックはそのままタブの停止になる。
              // 実測: `'aaaa…a!' REGEXP '(a+)+$'` が 4.3 秒（`SET statement_timeout = 200`
              // を掛けても止まらない。上限は行の切れ目でしか見ないため）。
              // 長さの上限しか無かったので、短い凶悪パターンは素通しだった
              // 入れ子の量指定子（(a+)+）を見つける。
              //
              // 判定そのものは 1 文字ずつ進む走査で、正規表現は「閉じ括弧の直後が
              // 量指定子か」を見る 2 本だけ（どちらも先頭固定で上限あり）。
              // つまり**この検査自体が指数時間になることはない**。
              // 実測（1,000 文字の上限いっぱいで）: 括弧 499 組で 2.8ms、
              // 星印つきの量指定子 499 個で 0.8ms、(a+)+ を断るまで 7.7ms。
              const __regexp_nested_quant = (src) => {
                  const s = String(src);
                  let i = 0;
                  const stack = [];                    // 各グループの「中に量指定子があったか」
                  let escaped = false, inClass = false;
                  while (i < s.length) {
                      const ch = s[i];
                      if (escaped) { escaped = false; i++; continue; }
                      if (ch === '\\') { escaped = true; i++; continue; }
                      if (inClass) { if (ch === ']') inClass = false; i++; continue; }
                      if (ch === '[') { inClass = true; i++; continue; }
                      if (ch === '(') { stack.push(false); i++; continue; }
                      if (ch === ')') {
                          const hadQuant = stack.pop();
                          // 閉じたグループの直後が量指定子なら、入れ子の量指定
                          const next = s.slice(i + 1);
                          const outer = /^(?:[*+]|\{\s*\d+\s*,\s*\}?)/.test(next);
                          if (hadQuant && outer) return true;
                          if (stack.length && (outer || hadQuant)) stack[stack.length - 1] = true;
                          i++;
                          continue;
                      }
                      // 上限の無い量指定子（* + {n,}）
                      if (ch === '*' || ch === '+' || (ch === '{' && /^\{\s*\d+\s*,\s*\}/.test(s.slice(i)))) {
                          if (stack.length) stack[stack.length - 1] = true;
                      }
                      i++;
                  }
                  return false;
              };
              const __regexp_guard = (p) => {
                  if (p == null) return p;
                  const src = String(p);
                  // 行評価の catch に飲まれて NULL に化けると、断ったことが伝わらない。
                  // __fatal を立てて文のエラーとして上げる（__corr_scalar と同じ扱い）
                  const fatal = (msg) => { const e = new Error(msg); e.__fatal = true; throw e; };
                  if (src.length > 1000) fatal("REGEXP pattern too long (max 1000 characters).");
                  if (__regexp_nested_quant(src)) {
                      fatal(`REGEXP pattern '${src.slice(0, 60)}' nests one unbounded quantifier inside another (like '(a+)+').`
                          + ` Such a pattern can take exponential time on a subject that does not match, and a running match cannot be interrupted`
                          + ` (SET statement_timeout does not stop it), so it is refused.`
                          + ` Rewrite it without the inner quantifier — '(a)+' or 'a+' usually means the same thing.`);
                  }
                  return p;
              };
              // match_type（'i' 大小無視 / 'c' 区別 / 'm' 複数行 / 'n' ドットが改行に一致）を
              // JS の正規表現フラグへ写す。MySQL / Oracle の第5引数に相当する
              const __regexp_flags = (mt, base) => {
                  let f = base || '';
                  if (mt == null) return f;
                  const t = String(mt);
                  if (t.includes('i') && !f.includes('i')) f += 'i';
                  if (t.includes('m') && !f.includes('m')) f += 'm';
                  if (t.includes('n') && !f.includes('s')) f += 's';
                  if (t.includes('c')) f = f.replace('i', '');
                  return f;
              };
              // 第4引数 position（1 始まりの開始位置）と第5引数 occurrence（何個目）は
              // 従来まったく解釈されず、指定しても常に「最初の一致」を返していた
              const __regexp_nth = (str, re, occ) => {
                  let m2, n = 0;
                  const rg = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
                  while ((m2 = rg.exec(str)) !== null) {
                      n++;
                      if (n === occ) return m2;
                      if (m2.index === rg.lastIndex) rg.lastIndex++;
                  }
                  return null;
              };
              const __regexp_replace = (s0, pat, rep, pos, occ, mt) => {
                  if (s0 == null || pat == null || rep == null) return null;
                  __regexp_guard(pat);
                  try {
                      const str = String(s0);
                      const p = pos == null ? 1 : Math.trunc(Number(pos));
                      if (!isFinite(p) || p < 1) return null;
                      const head = str.slice(0, p - 1), tail = str.slice(p - 1);
                      const o = occ == null ? 0 : Math.trunc(Number(occ));
                      if (o === 0) return head + tail.replace(new RegExp(String(pat), __regexp_flags(mt, 'g')), String(rep));
                      const re = new RegExp(String(pat), __regexp_flags(mt, ''));
                      const m2 = __regexp_nth(tail, re, o);
                      if (!m2) return str;
                      return head + tail.slice(0, m2.index) + String(rep) + tail.slice(m2.index + m2[0].length);
                  } catch (e) { return null; }
              };
              const __regexp_substr = (s0, pat, pos, occ, mt) => {
                  if (s0 == null || pat == null) return null;
                  __regexp_guard(pat);
                  try {
                      const str = String(s0);
                      const p = pos == null ? 1 : Math.trunc(Number(pos));
                      if (!isFinite(p) || p < 1) return null;
                      const tail = str.slice(p - 1);
                      const re = new RegExp(String(pat), __regexp_flags(mt, ''));
                      const o = occ == null ? 1 : Math.trunc(Number(occ));
                      if (o < 1) return null;
                      const m2 = __regexp_nth(tail, re, o);
                      return m2 ? m2[0] : null;
                  } catch (e) { return null; }
              };
              const __regexp_like = (s0, pat, mt) => {
                  if (s0 == null || pat == null) return null;
                  __regexp_guard(pat);
                  try { return new RegExp(String(pat), __regexp_flags(mt, '')).test(String(s0)) ? 1 : 0; } catch (e) { return 0; }
              };
              const __split_part = (s0, d, n) => {
                  if (s0 == null || d == null || n == null) return null;
                  const parts = String(s0).split(String(d));
                  const i2 = Math.trunc(Number(n));
                  if (i2 === 0 || isNaN(i2)) return null;
                  const idx = i2 > 0 ? i2 - 1 : parts.length + i2;
                  return (idx >= 0 && idx < parts.length) ? parts[idx] : '';
              };
              const __quote = (v) => {
                  if (v == null) return 'NULL';
                  const BS = String.fromCharCode(92);
                  return "'" + String(v).split(BS).join(BS + BS).split("'").join(BS + "'") + "'";
              };
              const __bit_count = (v) => {
                  if (v == null) return null;
                  let n = BigInt.asUintN(64, BigInt(Math.trunc(Number(v))));
                  let c = 0;
                  while (n > 0n) { c += Number(n & 1n); n >>= 1n; }
                  return c;
              };
              const __sec_to_time = (v) => {
                  if (v == null) return null;
                  let n = Math.trunc(Number(v));
                  const sign = n < 0 ? '-' : '';
                  n = Math.abs(n);
                  const p2 = (x) => String(x).padStart(2, '0');
                  return sign + p2(Math.floor(n / 3600)) + ':' + p2(Math.floor((n % 3600) / 60)) + ':' + p2(n % 60);
              };
              const __time_to_sec = (v) => {
                  if (v == null) return null;
                  const m2 = String(v).trim().match(/^(-)?(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
                  if (!m2) {
                      const d = __date_parse(v);
                      return isNaN(d.getTime()) ? null : d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
                  }
                  const t = Number(m2[2]) * 3600 + Number(m2[3]) * 60 + Number(m2[4] || 0);
                  return m2[1] ? -t : t;
              };
              const __makedate = (y, doy) => {
                  if (y == null || doy == null) return null;
                  const n = Math.trunc(Number(doy));
                  if (n < 1) return null;
                  const d = new Date(Date.UTC(Math.trunc(Number(y)), 0, n));
                  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
              };
              const __str_to_date = (s0, fmt) => {
                  // DATE_FORMAT の逆変換（%Y %y %m %c %d %e %H %h %i %s %M %b %% に対応）
                  if (s0 == null || fmt == null) return null;
                  const src = String(s0), f = String(fmt);
                  let i2 = 0, j2 = 0;
                  const parts = { Y: null, m: null, d: null, H: 0, i: 0, s: 0, hasTime: false };
                  const readNum = (maxLen) => {
                      const st = j2;
                      while (j2 < src.length && j2 - st < maxLen && src[j2] >= '0' && src[j2] <= '9') j2++;
                      return j2 > st ? Number(src.slice(st, j2)) : null;
                  };
                  while (i2 < f.length) {
                      if (f[i2] === '%' && i2 + 1 < f.length) {
                          const c = f[i2 + 1];
                          i2 += 2;
                          let v;
                          if (c === 'Y') { v = readNum(4); if (v === null) return null; parts.Y = v; }
                          else if (c === 'y') { v = readNum(2); if (v === null) return null; parts.Y = v + (v < 70 ? 2000 : 1900); }
                          else if (c === 'm' || c === 'c') { v = readNum(2); if (v === null) return null; parts.m = v; }
                          else if (c === 'd' || c === 'e') { v = readNum(2); if (v === null) return null; parts.d = v; }
                          else if (c === 'H' || c === 'h' || c === 'k') { v = readNum(2); if (v === null) return null; parts.H = v; parts.hasTime = true; }
                          else if (c === 'i') { v = readNum(2); if (v === null) return null; parts.i = v; parts.hasTime = true; }
                          else if (c === 's' || c === 'S') { v = readNum(2); if (v === null) return null; parts.s = v; parts.hasTime = true; }
                          else if (c === 'M' || c === 'b') {
                              const rest = src.slice(j2).toLowerCase();
                              const mi = __MONTH_NAMES.findIndex(nm => rest.startsWith(nm.toLowerCase()));
                              if (mi !== -1) { j2 += __MONTH_NAMES[mi].length; parts.m = mi + 1; }
                              else {
                                  const ai = __MONTH_NAMES.findIndex(nm => rest.startsWith(nm.slice(0, 3).toLowerCase()));
                                  if (ai === -1) return null;
                                  j2 += 3; parts.m = ai + 1;
                              }
                          }
                          else if (c === '%') { if (src[j2] !== '%') return null; j2++; }
                          else return null;
                      } else {
                          if (src[j2] !== f[i2]) return null;
                          i2++; j2++;
                      }
                  }
                  if (parts.Y === null || parts.m === null || parts.d === null) return null;
                  const dt = new Date(Date.UTC(parts.Y, parts.m - 1, parts.d, parts.H, parts.i, parts.s));
                  if (isNaN(dt.getTime())) return null;
                  return parts.hasTime ? dt.toISOString().replace('T', ' ').slice(0, 19) : dt.toISOString().slice(0, 10);
              };
              const __time = (v) => {
                  if (v == null) return null;
                  const d = __date_parse(v);
                  return isNaN(d.getTime()) ? null : d.toISOString().slice(11, 19);
              };
              const __trim_dir = (dir, chars, s0) => {
                  if (s0 == null) return null;
                  const ch = (chars === null || chars === undefined) ? ' ' : String(chars);
                  let out = String(s0);
                  if (ch.length === 0) return out;
                  if (dir === 'L' || dir === 'B') { while (out.startsWith(ch)) out = out.slice(ch.length); }
                  if (dir === 'R' || dir === 'B') { while (out.endsWith(ch)) out = out.slice(0, -ch.length); }
                  return out;
              };

              // --- v1.5 追加関数群: ハッシュ / エンコード / ネットワーク / 文字列 / 日付 / JSON ---
              const __utf8_bytes = (str) => {
                  const bytes = [];
                  for (let i = 0; i < str.length; i++) {
                      let c = str.codePointAt(i);
                      if (c > 0xFFFF) i++;
                      if (c < 0x80) bytes.push(c);
                      else if (c < 0x800) bytes.push(0xC0 | (c >> 6), 0x80 | (c & 63));
                      else if (c < 0x10000) bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
                      else bytes.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
                  }
                  return bytes;
              };
              const __md5 = (input) => {
                  if (input == null) return null;
                  const bytes = __utf8_bytes(String(input));
                  const origLen = bytes.length;
                  bytes.push(0x80);
                  while (bytes.length % 64 !== 56) bytes.push(0);
                  const bitLen = origLen * 8;
                  for (let i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xFF);
                  const K = new Array(64);
                  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
                  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
                  const rotl = (x, c) => (x << c) | (x >>> (32 - c));
                  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
                  for (let ch = 0; ch < bytes.length; ch += 64) {
                      const M = new Array(16);
                      for (let i = 0; i < 16; i++) M[i] = bytes[ch + 4 * i] | (bytes[ch + 4 * i + 1] << 8) | (bytes[ch + 4 * i + 2] << 16) | (bytes[ch + 4 * i + 3] << 24);
                      let A = a0, B = b0, C = c0, D = d0;
                      for (let i = 0; i < 64; i++) {
                          let F, g;
                          if (i < 16) { F = (B & C) | (~B & D); g = i; }
                          else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
                          else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
                          else { F = C ^ (B | ~D); g = (7 * i) % 16; }
                          F = (F + A + K[i] + M[g]) | 0;
                          A = D; D = C; C = B;
                          B = (B + rotl(F, S[Math.floor(i / 16) * 4 + i % 4])) | 0;
                      }
                      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
                  }
                  const hx = (n) => { let o = ''; for (let i = 0; i < 4; i++) o += ((n >>> (8 * i)) & 0xFF).toString(16).padStart(2, '0'); return o; };
                  return hx(a0) + hx(b0) + hx(c0) + hx(d0);
              };
              const __crc32 = (v) => {
                  if (v == null) return null;
                  const bytes = __utf8_bytes(String(v));
                  let crc = -1;
                  for (let i = 0; i < bytes.length; i++) {
                      crc ^= bytes[i];
                      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
                  }
                  return (crc ^ -1) >>> 0;
              };
              const __B64_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
              const __to_base64 = (v) => {
                  if (v == null) return null;
                  const bytes = __utf8_bytes(String(v));
                  let out = '';
                  for (let i = 0; i < bytes.length; i += 3) {
                      const b1 = bytes[i], b2 = bytes[i + 1], b3 = bytes[i + 2];
                      out += __B64_ALPHA[b1 >> 2];
                      out += __B64_ALPHA[((b1 & 3) << 4) | ((b2 === undefined ? 0 : b2) >> 4)];
                      out += b2 === undefined ? '=' : __B64_ALPHA[((b2 & 15) << 2) | ((b3 === undefined ? 0 : b3) >> 6)];
                      out += b3 === undefined ? '=' : __B64_ALPHA[b3 & 63];
                  }
                  return out;
              };
              const __from_base64 = (v) => {
                  if (v == null) return null;
                  const s0 = String(v).replace(/\s+/g, '');
                  if (s0.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s0)) return null;
                  const bytes = [];
                  for (let i = 0; i < s0.length; i += 4) {
                      const n = [0, 1, 2, 3].map(k => { const c = s0[i + k]; return (c === '=' || c === undefined) ? 0 : __B64_ALPHA.indexOf(c); });
                      bytes.push((n[0] << 2) | (n[1] >> 4));
                      if (s0[i + 2] !== '=' && s0[i + 2] !== undefined) bytes.push(((n[1] & 15) << 4) | (n[2] >> 2));
                      if (s0[i + 3] !== '=' && s0[i + 3] !== undefined) bytes.push(((n[2] & 3) << 6) | n[3]);
                  }
                  let out = '';
                  for (let i = 0; i < bytes.length;) {
                      const b = bytes[i];
                      if (b < 0x80) { out += String.fromCharCode(b); i++; }
                      else if (b < 0xE0) { out += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1] & 63)); i += 2; }
                      else if (b < 0xF0) { out += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63)); i += 3; }
                      else { out += String.fromCodePoint(((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63)); i += 4; }
                  }
                  return out;
              };
              const __inet_aton = (v) => {
                  if (v == null) return null;
                  const m0 = String(v).trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
                  if (!m0) return null;
                  const p4 = [m0[1], m0[2], m0[3], m0[4]].map(Number);
                  if (p4.some(x => x > 255)) return null;
                  return p4[0] * 16777216 + p4[1] * 65536 + p4[2] * 256 + p4[3];
              };
              const __inet_ntoa = (v) => {
                  if (v == null) return null;
                  const n = Math.trunc(Number(v));
                  if (isNaN(n) || n < 0 || n > 4294967295) return null;
                  return [(n >>> 24), (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
              };
              const __soundex = (v) => {
                  if (v == null) return null;
                  const s0 = String(v).toUpperCase().replace(/[^A-Z]/g, '');
                  if (!s0) return '';
                  const code = (c) => 'BFPV'.includes(c) ? '1' : 'CGJKQSXZ'.includes(c) ? '2' : 'DT'.includes(c) ? '3' : c === 'L' ? '4' : 'MN'.includes(c) ? '5' : c === 'R' ? '6' : '';
                  let out = s0[0];
                  let prev = code(s0[0]);
                  for (let i = 1; i < s0.length && out.length < 4; i++) {
                      const c = code(s0[i]);
                      if (c && c !== prev) out += c;
                      if (s0[i] !== 'H' && s0[i] !== 'W') prev = c;
                  }
                  return out.padEnd(4, '0');
              };
              const __translate = (s0, from, to) => {
                  if (s0 == null || from == null || to == null) return null;
                  const f = String(from), t = String(to);
                  let out = '';
                  for (const ch of String(s0)) {
                      const i = f.indexOf(ch);
                      if (i === -1) out += ch;
                      else if (i < t.length) out += t[i];
                      // from の方が長い分は削除（PostgreSQL 互換）
                  }
                  return out;
              };
              const __str_insert = (s0, pos, len, ns) => {
                  // MySQL INSERT(str, pos, len, newstr): pos は 1 始まり。範囲外の pos は元の文字列を返す
                  if (s0 == null || pos == null || len == null || ns == null) return null;
                  const str = String(s0);
                  const p = Math.trunc(Number(pos));
                  let l = Math.trunc(Number(len));
                  if (isNaN(p) || p < 1 || p > str.length) return str;
                  if (isNaN(l) || l < 0 || l > str.length - p + 1) l = str.length - p + 1;
                  return str.slice(0, p - 1) + String(ns) + str.slice(p - 1 + l);
              };
              const __cosh = (v) => v != null ? __fin(Math.cosh(Number(v))) : null;
              const __tanh = (v) => v != null ? Math.tanh(Number(v)) : null;
              const __to_days = (v) => {
                  if (v == null) return null;
                  const d = __date_parse(v);
                  if (isNaN(d.getTime())) return null;
                  // 年0からの日数（MySQL互換: TO_DAYS('1970-01-01') = 719528）
                  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000) + 719528;
              };
              const __from_days = (n) => {
                  if (n == null) return null;
                  const d = new Date((Math.trunc(Number(n)) - 719528) * 86400000);
                  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
              };
              const __maketime = (h, mi, se) => {
                  if (h == null || mi == null || se == null) return null;
                  const hh = Math.trunc(Number(h)), mm = Math.trunc(Number(mi)), ss = Math.trunc(Number(se));
                  if (isNaN(hh) || isNaN(mm) || isNaN(ss) || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
                  const sign = hh < 0 ? '-' : '';
                  const p2 = (x) => String(x).padStart(2, '0');
                  return sign + p2(Math.abs(hh)) + ':' + p2(mm) + ':' + p2(ss);
              };
              const __curtime = () => new Date().toISOString().slice(11, 19);
              const __format_bytes = (v) => {
                  if (v == null) return null;
                  const x = Number(v);
                  if (isNaN(x)) return null;
                  const a = Math.abs(x);
                  if (a < 1024) return Math.trunc(x) + ' bytes';
                  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
                  let u = -1, val = a;
                  while (val >= 1024 && u < units.length - 1) { val /= 1024; u++; }
                  return (x < 0 ? '-' : '') + val.toFixed(2) + ' ' + units[u];
              };
              const __timestampadd = (unit, n, v) => (n == null) ? null : __add_interval(v, __interval(n, unit), 1);
              const __json_pretty = (v) => {
                  const o = __json_parse(v);
                  return o === undefined ? null : JSON.stringify(o, null, 2);
              };
              const __json_quote = (v) => v == null ? null : JSON.stringify(String(v));
              const __json_unquote = (v) => {
                  if (v == null) return null;
                  const s0 = String(v);
                  if (s0.length >= 2 && s0[0] === '"' && s0[s0.length - 1] === '"') {
                      try { const r = JSON.parse(s0); if (typeof r === 'string') return r; } catch (e) { /* 引用符付きでなければそのまま */ }
                  }
                  return s0;
              };
              const __json_depth = (v) => {
                  const o = __json_parse(v);
                  if (o === undefined) return null;
                  const depth = (x) => {
                      if (x === null || typeof x !== 'object') return 1;
                      const vals = Array.isArray(x) ? x : Object.values(x);
                      if (vals.length === 0) return 1;
                      let mx = 0;
                      vals.forEach(y => { const d = depth(y); if (d > mx) mx = d; });
                      return 1 + mx;
                  };
                  return depth(o);
              };
              const __json_array_append = (v, path, val) => {
                  const obj = __json_parse(v);
                  const parts = path == null ? null : __json_path(path);
                  if (obj === undefined || parts === null) return null;
                  parts.forEach(__json_safe_key);
                  let cur = obj, parent = null, leafKey = null;
                  for (const k of parts) {
                      if (cur === null || typeof cur !== 'object') return null;
                      parent = cur; leafKey = k; cur = cur[k];
                      if (cur === undefined) return null;
                  }
                  const w = val === undefined ? null : val;
                  if (Array.isArray(cur)) { cur.push(w); return JSON.stringify(obj); }
                  // 対象が配列でない場合は [対象, 追加値] の配列で置き換える（MySQL互換）
                  if (parent === null) return JSON.stringify([cur, w]);
                  parent[leafKey] = [cur, w];
                  return JSON.stringify(obj);
              };
              const __json_merge_patch = (a, b) => {
                  // RFC 7396: パッチ側の null はキー削除、オブジェクト同士は再帰マージ、それ以外は置換
                  const pa = __json_parse(a), pb = __json_parse(b);
                  if (pa === undefined || pb === undefined) return null;
                  const merge = (t, p) => {
                      if (p === null || typeof p !== 'object' || Array.isArray(p)) return p;
                      const r = (t !== null && typeof t === 'object' && !Array.isArray(t)) ? t : {};
                      for (const k of Object.keys(p)) {
                          __json_safe_key(k);   // パッチ側のキーで Object.prototype を汚させない
                          if (p[k] === null) delete r[k];
                          else r[k] = merge(r[k] === undefined ? null : r[k], p[k]);
                      }
                      return r;
                  };
                  return JSON.stringify(merge(pa, pb));
              };

              // --- v1.6 追加関数群: ハッシュ / バイト長 / 日付切り捨て / 型 / シーケンス ---
              const __sha1 = (input) => {
                  if (input == null) return null;
                  const bytes = __utf8_bytes(String(input));
                  const ml = bytes.length;
                  bytes.push(0x80);
                  while (bytes.length % 64 !== 56) bytes.push(0);
                  const bitLen = ml * 8;
                  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xFF);
                  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
                  const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
                  for (let ch = 0; ch < bytes.length; ch += 64) {
                      const w = new Array(80);
                      for (let i = 0; i < 16; i++) w[i] = (bytes[ch + 4 * i] << 24) | (bytes[ch + 4 * i + 1] << 16) | (bytes[ch + 4 * i + 2] << 8) | bytes[ch + 4 * i + 3];
                      for (let i = 16; i < 80; i++) w[i] = rotl((w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]) >>> 0, 1);
                      let a = h0, b = h1, c = h2, d = h3, e = h4;
                      for (let i = 0; i < 80; i++) {
                          let f, k;
                          if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; }
                          else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
                          else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
                          else { f = b ^ c ^ d; k = 0xCA62C1D6; }
                          const t = (rotl(a, 5) + (f >>> 0) + e + k + (w[i] >>> 0)) >>> 0;
                          e = d; d = c; c = rotl(b, 30); b = a; a = t;
                      }
                      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
                  }
                  return [h0, h1, h2, h3, h4].map(x => x.toString(16).padStart(8, '0')).join('');
              };
              // SHA-2 系（SHA-256 / SHA-224）。crypto.subtle は非同期なので式評価では使えず、
              // 同期実装を持つ。MySQL の SHA2(str, 224|256|0) と PostgreSQL/一般の SHA256() 相当。
              // 384/512 は 64bit 演算が必要なため対応せず、明示的に NULL を返す
              const __SHA256_K = [
                  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
                  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
                  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
                  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
                  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
                  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
                  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
                  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
              ];
              const __sha2_core = (input, h) => {
                  const bytes = __utf8_bytes(String(input));
                  const ml = bytes.length;
                  bytes.push(0x80);
                  while (bytes.length % 64 !== 56) bytes.push(0);
                  const bitLen = ml * 8;
                  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xFF);
                  const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
                  const H = h.slice();
                  const w = new Array(64);
                  for (let ch = 0; ch < bytes.length; ch += 64) {
                      for (let i = 0; i < 16; i++) {
                          w[i] = ((bytes[ch + 4 * i] << 24) | (bytes[ch + 4 * i + 1] << 16) | (bytes[ch + 4 * i + 2] << 8) | bytes[ch + 4 * i + 3]) >>> 0;
                      }
                      for (let i = 16; i < 64; i++) {
                          const s0 = (rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
                          const s1 = (rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
                          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
                      }
                      let [a, b, c, d, e, f, g, hh] = H;
                      for (let i = 0; i < 64; i++) {
                          const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
                          const chx = ((e & f) ^ (~e & g)) >>> 0;
                          const t1 = (hh + S1 + chx + __SHA256_K[i] + w[i]) >>> 0;
                          const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
                          const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
                          const t2 = (S0 + maj) >>> 0;
                          hh = g; g = f; f = e; e = (d + t1) >>> 0;
                          d = c; c = b; b = a; a = (t1 + t2) >>> 0;
                      }
                      const upd = [a, b, c, d, e, f, g, hh];
                      for (let i = 0; i < 8; i++) H[i] = (H[i] + upd[i]) >>> 0;
                  }
                  return H;
              };
              const __sha256 = (input) => {
                  if (input == null) return null;
                  const H = __sha2_core(input, [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
                  return H.map(x => x.toString(16).padStart(8, '0')).join('');
              };
              const __sha224 = (input) => {
                  if (input == null) return null;
                  const H = __sha2_core(input, [0xc1059ed8, 0x367cd507, 0x3070dd17, 0xf70e5939, 0xffc00b31, 0x68581511, 0x64f98fa7, 0xbefa4fa4]);
                  return H.slice(0, 7).map(x => x.toString(16).padStart(8, '0')).join('');
              };
              const __sha2 = (input, bits) => {
                  if (input == null) return null;
                  const n = bits == null ? 256 : Math.trunc(Number(bits));
                  if (n === 224) return __sha224(input);
                  if (n === 0 || n === 256) return __sha256(input);
                  return null;   // 384 / 512 は未対応（MySQL も未サポート幅は NULL を返す）
              };
              const __octet_length = (v) => v != null ? __utf8_bytes(String(v)).length : null;
              const __bit_length = (v) => v != null ? __utf8_bytes(String(v)).length * 8 : null;
              const __unhex = (v) => {
                  if (v == null) return null;
                  const s0 = String(v);
                  if (s0.length % 2 !== 0 || /[^0-9a-fA-F]/.test(s0)) return null;
                  const bytes = [];
                  for (let i = 0; i < s0.length; i += 2) bytes.push(parseInt(s0.slice(i, i + 2), 16));
                  // HEX と対になるよう UTF-8 として復号する（不正なバイト列は
                  // Latin-1 相当の 1 バイト 1 文字へ落として往復を壊さない）
                  try {
                      if (typeof TextDecoder !== 'undefined') {
                          return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
                      }
                  } catch (e) { /* 不正な UTF-8 は下のフォールバックへ */ }
                  return bytes.map(b => String.fromCharCode(b)).join('');
              };
              const __date_trunc = (unit, v) => {
                  // PostgreSQL 互換の DATE_TRUNC('unit', date)。WEEK は月曜始まり（ISO）
                  if (unit == null || v == null) return null;
                  const d = __date_parse(v);
                  if (isNaN(d.getTime())) return null;
                  const u = String(unit).toUpperCase();
                  let y = d.getUTCFullYear(), mo = d.getUTCMonth(), day = d.getUTCDate();
                  let h = d.getUTCHours(), mi = d.getUTCMinutes(), se = d.getUTCSeconds();
                  if (u === 'YEAR') { mo = 0; day = 1; h = mi = se = 0; }
                  else if (u === 'QUARTER') { mo = Math.floor(mo / 3) * 3; day = 1; h = mi = se = 0; }
                  else if (u === 'MONTH') { day = 1; h = mi = se = 0; }
                  else if (u === 'WEEK') {
                      const t = new Date(Date.UTC(y, mo, day));
                      t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
                      y = t.getUTCFullYear(); mo = t.getUTCMonth(); day = t.getUTCDate();
                      h = mi = se = 0;
                  }
                  else if (u === 'DAY') { h = mi = se = 0; }
                  else if (u === 'HOUR') { mi = se = 0; }
                  else if (u === 'MINUTE') { se = 0; }
                  else if (u !== 'SECOND') {
                      // 単位名が誤りなら NULL を返さず知らせる（PostgreSQL も同様に拒否する）
                      __raise(`Unsupported date unit '${unit}' in DATE_TRUNC. `
                          + `Supported: year, quarter, month, week, day, hour, minute, second.`);
                  }
                  return new Date(Date.UTC(y, mo, day, h, mi, se)).toISOString().replace('T', ' ').slice(0, 19);
              };
              const __typeof = (v) => {
                  if (v === null || v === undefined) return 'null';
                  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'real';
                  if (typeof v === 'boolean') return 'boolean';
                  return 'text';
              };
              const __regexp_count = (s0, pat) => {
                  if (s0 == null || pat == null) return null;
                  if (String(pat).length > 1000) throw new Error("REGEXP pattern too long (max 1000 characters).");
                  try {
                      const re = new RegExp(String(pat), 'g');
                      let cnt = 0, m0;
                      const str = String(s0);
                      while ((m0 = re.exec(str)) !== null) {
                          cnt++;
                          if (m0[0] === '') re.lastIndex++; // 空マッチの無限ループ防止
                      }
                      return cnt;
                  } catch (e) { return null; }
              };
              // シーケンス関数: dbTables.__engine__ 経由でエンジンの採番状態へ到達する
              const __nextval = (dbTables, name) => {
                  const eng = dbTables.__engine__;
                  if (!eng || name == null) return null;
                  return eng._seqNext(String(name));
              };
              const __currval = (dbTables, name) => {
                  const eng = dbTables.__engine__;
                  if (!eng || name == null) return null;
                  return eng._seqCurr(String(name));
              };
              const __setval = (dbTables, name, v) => {
                  const eng = dbTables.__engine__;
                  if (!eng || name == null) return null;
                  return eng._seqSet(String(name), v);
              };

              // --- v1.2: 相関サブクエリ（外側の行の値でサブクエリを実行。値の組み合わせでメモ化） ---
              const __corr_run = (k, ptrs, dbTables, aliases) => {
                  const eng = dbTables.__engine__;
                  const spec = (eng && eng._corrSubs) ? eng._corrSubs[k] : null;
                  if (!spec) throw new Error("Correlated subqueries are not supported in this context.");
                  const vals = spec.refs.map(r => __resolve(r, ptrs, dbTables, aliases));
                  const key = JSON.stringify(vals);
                  let res = spec.cache.get(key);
                  if (res === undefined) {
                      let sql = spec.sql;
                      vals.forEach((v, i2) => {
                          let lit;
                          if (v === null || v === undefined) lit = 'NULL';
                          else if (typeof v === 'number') lit = String(v);
                          else if (typeof v === 'boolean') lit = v ? 'TRUE' : 'FALSE';
                          else {
                              const sv = String(v);
                              let tok = spec.litCache.get(sv);
                              if (tok === undefined) {
                                  spec.strMap.push(eng._quoteLiteral(sv));
                                  tok = '__STR_' + (spec.strMap.length - 1) + '__';
                                  spec.litCache.set(sv, tok);
                              }
                              lit = tok;
                          }
                          sql = sql.split('__OREF_' + i2 + '__').join(lit);
                      });
                      const r = eng.executeQuery(sql, true, spec.strMap);
                      if (r.error) throw new Error('Correlated subquery failed: ' + r.error);
                      const firstKey = r.data.length > 0 ? Object.keys(r.data[0])[0] : null;
                      res = { n: r.data.length, first: firstKey !== null ? r.data.map(row => row[firstKey]) : [] };
                      spec.cache.set(key, res);
                  }
                  return res;
              };
              // 相関 EXISTS を、値ごとの問い合わせではなく「集合への所属」で答える。
              //
              // __corr_run は相異なる相関値ごとに結果を覚えるが、覚えるだけで
              // 1 回目は内側を実行する。内側の列に索引が無いとそれが毎回の全表走査になり、
              // 相異なり 400 通り × 20 万行で 4.8 秒かかっていた（索引があれば 21ms）。
              //
              // 以前はここが「内側の WHERE が等価ちょうど 1 本」の形にしか当たらず、
              //     EXISTS (SELECT 1 FROM t y WHERE y.g = x.g AND y.v > 900)
              // のように条件が 1 つ増えただけで丸ごと外れていた（20 万行で 15.4 秒）。
              // 実際の相関 EXISTS は「関連する行のうち、こういうものがあるか」と
              // 書くほうが普通なので、外れる側が多数派だった。
              //
              // 等価 1 本と、それ以外の連言（内側だけを見る条件）に分けて、
              // 残りを内側の問い合わせ 1 回で解いてから集合を作る。
              // 集合は「その条件を満たす行に現れる相関列の値」なので、
              // EXISTS の答えと一致する
              const __corr_exists_set = (spec, eng, dbTables) => {
                  if (spec.existsSet !== undefined) return spec.existsSet;
                  spec.existsSet = null;                       // 既定は「使えない」
                  if (!spec.refs || spec.refs.length !== 1) return null;
                  // SELECT ... FROM <表> [AS <別名>] WHERE <条件>
                  const m = String(spec.sql).match(
                      /^\s*select\s+[\s\S]+?\s+from\s+([a-zA-Z0-9_]+)(?:\s+(?:as\s+)?([a-zA-Z0-9_]+))?\s+where\s+([\s\S]+)$/i);
                  if (!m) return null;
                  const tbl = m[1].toLowerCase(), alias = (m[2] || m[1]).toLowerCase();
                  const whereAll = m[3];
                  // WHERE の後ろに別の句が続く形は、この単純化では扱えない
                  if (/\b(group\s+by|having|order\s+by|limit|offset|union|intersect|except|window)\b/i.test(whereAll)) return null;
                  const conj = eng._splitTopLevelAnd ? eng._splitTopLevelAnd(whereAll) : [];
                  if (conj.length === 0) return null;          // 深さ 0 に OR があると分けられない

                  // 相関の等価をちょうど 1 本だけ取り出す
                  let col = null, rest = [];
                  for (const c of conj) {
                      const em = c.match(/^\s*(?:([a-zA-Z0-9_]+)\.)?([a-zA-Z0-9_]+)\s*=\s*__OREF_0__\s*$/i);
                      if (em) {
                          if (col !== null) return null;       // 2 本以上は対象外
                          const qual = em[1] ? em[1].toLowerCase() : null;
                          if (qual && qual !== alias && qual !== tbl) return null;
                          col = em[2].toLowerCase();
                          continue;
                      }
                      // 残りは内側だけで判定できること。外側の値や別の相関が
                      // 混ざっていたら、集合を 1 つに決められない
                      if (/__OREF_\d+__/.test(c) || /__CORR(?:EX|SC|IN)_\d+__/.test(c)) return null;
                      rest.push(c);
                  }
                  if (col === null) return null;

                  const t = dbTables[tbl];
                  if (!t || !t.cols || !t.cols[col]) return null;
                  // 照合順序付きの列は生値の集合では判定できない
                  if (t.collations && t.collations[col]) return null;

                  const set = new Set();
                  if (rest.length === 0) {
                      // 条件が相関の等価だけ。列に現れる値がそのまま答えになる
                      if (t.indices && t.indices[col]) {
                          for (const key of t.indices[col].keys()) { if (key !== null && key !== undefined) set.add(key); }
                      } else {
                          for (let i = 0; i < t.rowCount; i++) {
                              const v = t.getValue(col, i);
                              if (v !== null && v !== undefined) set.add(v);
                          }
                      }
                  } else {
                      // 残りの条件で内側を 1 回だけ引き、通った行の相関列を集める。
                      // 文字列は __STR_n__ のまま入っているので、同じ strMap を渡す
                      const probe = `SELECT ${alias}.${col} FROM ${tbl}`
                          + (alias !== tbl ? ` AS ${alias}` : '')
                          + ` WHERE ${rest.join(' AND ')}`;
                      let r;
                      try { r = eng.executeQuery(probe, true, spec.strMap); }
                      catch (e) { return null; }               // 解けなければ従来の経路へ落とす
                      if (!r || r.error || !Array.isArray(r.data)) return null;
                      const firstKey = r.data.length > 0 ? Object.keys(r.data[0])[0] : null;
                      if (firstKey !== null) {
                          for (const row of r.data) {
                              const v = row[firstKey];
                              if (v !== null && v !== undefined) set.add(v);
                          }
                      }
                  }
                  spec.existsSet = set;
                  return set;
              };
              const __corr_exists = (k, ptrs, dbTables, aliases) => {
                  const eng = dbTables.__engine__;
                  const spec = (eng && eng._corrSubs) ? eng._corrSubs[k] : null;
                  if (spec) {
                      const set = __corr_exists_set(spec, eng, dbTables);
                      if (set) {
                          const v = __resolve(spec.refs[0], ptrs, dbTables, aliases);
                          if (v === null || v === undefined) return false;   // NULL = NULL は真にならない
                          if (set.has(v)) return true;
                          // 比較側は型を寄せるので、寄せた候補も引く（__in と同じ考え方）
                          for (const cand of __eq_probe_values(v)) { if (set.has(cand)) return true; }
                          return false;
                      }
                  }
                  return __corr_run(k, ptrs, dbTables, aliases).n > 0;
              };
              // 相関スカラーサブクエリを 1 回の走査へ畳む。
              //
              // EXISTS は前に脱相関したが、`(SELECT name FROM u WHERE u.id = t.id)` の形は
              // 外側 1 行ごとに副問い合わせを実行したままだった（2 万行で 349ms。
              // 同義の NOT EXISTS は 5.2ms）。相関が「内側の列 = 外側の値」1 本だけなら、
              // 内側を 1 度読んで キー -> 値 の対応表にできる。
              // 同じキーに 2 行以上あるとスカラーとして成立しないので、その時は従来の経路へ戻す
              const __corr_scalar_map = (spec, eng, dbTables) => {
                  if (spec.scalarMap !== undefined) return spec.scalarMap;
                  spec.scalarMap = null;
                  if (!spec.refs || spec.refs.length !== 1) return null;
                  // SELECT <1 列> FROM <表> [AS <別名>] WHERE <相関の等価>
                  const m = String(spec.sql).match(
                      /^\s*select\s+([\s\S]+?)\s+from\s+([a-zA-Z0-9_]+)(?:\s+(?:as\s+)?([a-zA-Z0-9_]+))?\s+where\s+([\s\S]+)$/i);
                  if (!m) return null;
                  const selExpr = m[1].trim();
                  const tbl = m[2].toLowerCase(), alias = (m[3] || m[2]).toLowerCase();
                  const whereAll = m[4];
                  if (/\b(group\s+by|having|order\s+by|limit|offset|union|intersect|except|window)\b/i.test(whereAll)) return null;
                  // 選ぶのは素の列 1 本だけ（式・集計・DISTINCT は対象外）
                  const sm = /^(?:([a-zA-Z0-9_]+)\.)?([a-zA-Z_][a-zA-Z0-9_]*)$/.exec(selExpr);
                  if (!sm) return null;
                  if (sm[1] && sm[1].toLowerCase() !== alias && sm[1].toLowerCase() !== tbl) return null;
                  const valCol = sm[2].toLowerCase();
                  const conj = eng._splitTopLevelAnd ? eng._splitTopLevelAnd(whereAll) : [];
                  if (conj.length !== 1) return null;          // 相関の等価 1 本だけを扱う
                  const em = conj[0].match(/^\s*(?:([a-zA-Z0-9_]+)\.)?([a-zA-Z0-9_]+)\s*=\s*__OREF_0__\s*$/i);
                  if (!em) return null;
                  if (em[1] && em[1].toLowerCase() !== alias && em[1].toLowerCase() !== tbl) return null;
                  const keyCol = em[2].toLowerCase();
                  const t = dbTables[tbl];
                  if (!t || !t.cols || !t.cols[keyCol] || !t.cols[valCol]) return null;
                  if (t.collations && (t.collations[keyCol] || t.collations[valCol])) return null;
                  const map = new Map();
                  for (let i = 0; i < t.rowCount; i++) {
                      const key = t.getValue(keyCol, i);
                      if (key === null || key === undefined) continue;
                      if (map.has(key)) { spec.scalarMap = null; return null; }   // 1 キー 2 行 = スカラーでない
                      map.set(key, t.getValue(valCol, i));
                  }
                  spec.scalarMap = map;
                  return map;
              };

              // 相関スカラーサブクエリ。2 行以上返したらエラー（非相関側と同じ規則）。
              // 行評価の catch に飲まれて NULL に化けないよう __fatal を立てて上位へ伝播させる
              const __corr_scalar = (k, ptrs, dbTables, aliases) => {
                  const eng0 = dbTables.__engine__;
                  const spec0 = (eng0 && eng0._corrSubs) ? eng0._corrSubs[k] : null;
                  if (spec0) {
                      const map = __corr_scalar_map(spec0, eng0, dbTables);
                      if (map) {
                          const v = __resolve(spec0.refs[0], ptrs, dbTables, aliases);
                          if (v === null || v === undefined) return null;
                          if (map.has(v)) return map.get(v);
                          // 比較側は型を寄せるので、寄せた候補も引く（__corr_exists と同じ）
                          for (const cand of __eq_probe_values(v)) { if (map.has(cand)) return map.get(cand); }
                          return null;
                      }
                  }
                  const r = __corr_run(k, ptrs, dbTables, aliases);
                  if (r.n > 1) {
                      const e = new Error(`Subquery returned more than 1 row (${r.n} rows). A scalar subquery must return at most one row — add a WHERE, LIMIT 1, or an aggregate.`);
                      e.__fatal = true;
                      throw e;
                  }
                  return r.n > 0 ? r.first[0] : null;
              };
              // 相関 IN も 3 値論理（v1.24 で素の IN を直したときに、こちらが取り残されていた）。
              // includes は SameValueZero なので NULL 同士が一致し、左辺 NULL で false を返すと
              // `NOT IN` が NULL 行を拾ってしまう
              const __corr_in = (k, lhs, ptrs, dbTables, aliases) => __in(lhs, __corr_run(k, ptrs, dbTables, aliases).first);
              // 副問い合わせから畳んだ長い IN のリストを、番号で引く。
              // 配列そのものは _inLists にあるので、__in の Set キャッシュ
              // （配列の同一性で引く）もそのまま効く
              const __inreg = (k, lhs, dbTables) => {
                  const eng = dbTables && dbTables.__engine__;
                  const list = (eng && eng._inLists) ? eng._inLists[k] : null;
                  if (!list) throw new Error("Internal: IN list registry entry is missing.");
                  return __in(lhs, list);
              };

              // --- v1.1 追加関数群: メタ情報 ---
              const __uuid = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
                  ? crypto.randomUUID()
                  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
              const __version = () => 'LuminaDB ' + (typeof LUMINA_VERSION !== 'undefined' ? LUMINA_VERSION : '1.1.0');
              const __database = () => 'lumina';

              // --- v1.8 追加関数群: 商用DB(Oracle / SQL Server / PostgreSQL)で頻用のスカラー関数 ---
              // 条件・NULL処理
              const __decode = (...args) => {
                  // Oracle DECODE(expr, s1, r1, [s2, r2, ...], [default])。NULL 同士も一致とみなす
                  if (args.length < 3) return null;
                  const expr = args[0];
                  let i = 1;
                  for (; i + 1 < args.length; i += 2) {
                      if (expr === args[i] || ((expr === null || expr === undefined) && (args[i] === null || args[i] === undefined))) return args[i + 1];
                  }
                  return i < args.length ? args[i] : null; // 余った末尾1個が既定値
              };
              const __nvl2 = (a, b, c) => (a !== null && a !== undefined) ? b : c;
              const __zeroifnull = (x) => (x === null || x === undefined) ? 0 : x;
              const __nullifzero = (x) => (x !== null && x !== undefined && Number(x) === 0) ? null : x;
              const __choose = (idx, ...vals) => { const i = Math.trunc(Number(idx)); return (i >= 1 && i <= vals.length) ? vals[i - 1] : null; };
              // 文字列
              const __starts_with = (s, p) => (s == null || p == null) ? null : String(s).startsWith(String(p));
              const __ends_with = (s, p) => (s == null || p == null) ? null : String(s).endsWith(String(p));
              const __charindex = (sub, s, start) => {
                  // SQL Server CHARINDEX(substr, str [, start])。1始まり、無ければ0
                  if (sub == null || s == null) return null;
                  const from = start != null ? Math.max(0, Math.trunc(Number(start)) - 1) : 0;
                  return __cpIndexOf(s, sub, from);
              };
              const __len = (s) => s != null ? __cpLen(String(s).replace(/ +$/, '')) : null; // SQL Server: 末尾空白は数えない
              const __stuff = (s, start, len, ins) => {
                  // SQL Server STUFF: start(1始まり)からlen文字を削除しinsを挿入
                  if (s == null || start == null || len == null) return null;
                  const str = String(s), st = Math.trunc(Number(start)), l = Math.trunc(Number(len));
                  if (st < 1 || st > str.length || l < 0) return null;
                  return str.slice(0, st - 1) + (ins != null ? String(ins) : '') + str.slice(st - 1 + l);
              };
              const __regexp_instr = (s, pat, pos, occ, retOpt, mt) => {
                  if (s == null || pat == null) return null;
                  __regexp_guard(pat);
                  try {
                      const str = String(s);
                      const p = pos == null ? 1 : Math.trunc(Number(pos));
                      if (!isFinite(p) || p < 1) return null;
                      const tail = str.slice(p - 1);
                      const o = occ == null ? 1 : Math.trunc(Number(occ));
                      if (o < 1) return null;
                      const m = __regexp_nth(tail, new RegExp(String(pat), __regexp_flags(mt, '')), o);
                      if (!m) return 0;
                      // return_option 1 は「一致の直後の位置」（MySQL / Oracle）
                      const base = p - 1 + m.index + 1;
                      return (retOpt != null && Math.trunc(Number(retOpt)) === 1) ? base + m[0].length : base;
                  } catch (e) { return null; }
              };
              // 数値
              const __square = (x) => x != null ? __fin(Number(x) * Number(x)) : null;
              const __gcd = (a, b) => {
                  if (a == null || b == null) return null;
                  let x = Math.abs(Math.trunc(Number(a))), y = Math.abs(Math.trunc(Number(b)));
                  while (y) { const t = y; y = x % y; x = t; }
                  return x;
              };
              const __lcm = (a, b) => {
                  if (a == null || b == null) return null;
                  const x = Math.abs(Math.trunc(Number(a))), y = Math.abs(Math.trunc(Number(b)));
                  if (x === 0 || y === 0) return 0;
                  return x / __gcd(x, y) * y;
              };
              const __factorial = (n) => {
                  if (n == null) return null;
                  n = Math.trunc(Number(n));
                  if (n < 0) return null;
                  let r = 1; for (let i = 2; i <= n; i++) r *= i;
                  return r;
              };
              const __width_bucket = (v, lo, hi, cnt) => {
                  // Oracle / PostgreSQL WIDTH_BUCKET。範囲外は 0 または cnt+1
                  if (v == null || lo == null || hi == null || cnt == null) return null;
                  v = Number(v); lo = Number(lo); hi = Number(hi); cnt = Math.trunc(Number(cnt));
                  if (cnt <= 0 || lo === hi) return null;
                  if (lo < hi) {
                      if (v < lo) return 0;
                      if (v >= hi) return cnt + 1;
                      return Math.floor((v - lo) / (hi - lo) * cnt) + 1;
                  }
                  if (v > lo) return 0;
                  if (v <= hi) return cnt + 1;
                  return Math.floor((lo - v) / (lo - hi) * cnt) + 1;
              };
              // 日付（Oracle系）
              const __add_months = (v, n) => {
                  if (v == null || n == null) return null;
                  const d = __date_parse(v);
                  if (isNaN(d.getTime())) return null;
                  const day = d.getUTCDate();
                  const r = new Date(d.getTime());
                  r.setUTCDate(1);
                  r.setUTCMonth(r.getUTCMonth() + Math.trunc(Number(n)));
                  const dim = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
                  r.setUTCDate(Math.min(day, dim)); // 月末を超える日付は月末へ丸める
                  return r.toISOString().replace('T', ' ').slice(0, 19);
              };
              const __months_between = (a, b) => {
                  if (a == null || b == null) return null;
                  const d1 = __date_parse(a), d2 = __date_parse(b);
                  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
                  const months = (d1.getUTCFullYear() - d2.getUTCFullYear()) * 12 + (d1.getUTCMonth() - d2.getUTCMonth());
                  return months + (d1.getUTCDate() - d2.getUTCDate()) / 31; // Oracle は端数を /31
              };
              const __date_part = (unit, v) => {
                  // PostgreSQL DATE_PART('unit', ts)
                  if (unit == null || v == null) return null;
                  const u = String(unit).toUpperCase();
                  if (u === 'DOW') return __dayofweek(v) - 1; // 0=日曜
                  if (u === 'DOY') return __dayofyear(v);
                  if (u === 'EPOCH') return Math.trunc(__date_parse(v).getTime() / 1000);
                  return __extract(u, v);
              };

              // --- v1.9 追加関数群: さらに商用DB(Oracle / SQL Server / PostgreSQL / Snowflake)頻用 ---
              const __quotename = (s, q) => {
                  // SQL Server QUOTENAME。既定は角括弧で囲む。第2引数で区切り文字を指定可
                  if (s == null) return null;
                  const str = String(s);
                  const d = q != null ? String(q) : '[';
                  if (d === '[' || d === ']') return '[' + str.replace(/]/g, ']]') + ']';
                  if (d === '"') return '"' + str.replace(/"/g, '""') + '"';
                  if (d === "'") return "'" + str.replace(/'/g, "''") + "'";
                  if (d === '(' || d === ')') return '(' + str + ')';
                  return d + str + d;
              };
              const __patindex = (pat, s) => {
                  // SQL Server PATINDEX: LIKE パターン(% _ [])の最初の一致位置(1始まり、無ければ0)。
                  // 先頭 % は「任意位置検索」、末尾 % は「末尾以降は任意」を意味するため位置計算から除外する。
                  // 先頭 % が無い場合は文字列先頭にアンカーする。
                  if (pat == null || s == null) return null;
                  let p = String(pat);
                  let anchored = true;
                  if (p.startsWith('%')) { anchored = false; p = p.slice(1); }
                  if (p.endsWith('%')) p = p.slice(0, -1);
                  let re = anchored ? '^' : '';
                  for (let i = 0; i < p.length; i++) {
                      const c = p[i];
                      if (c === '%') re += '[\\s\\S]*';
                      else if (c === '_') re += '[\\s\\S]';
                      else if (c === '[') { let cls = '['; i++; while (i < p.length && p[i] !== ']') { cls += p[i]; i++; } cls += ']'; re += cls; }
                      else re += c.replace(/[.*+?^${}()|\\]/g, '\\$&');
                  }
                  try { const m = String(s).match(new RegExp(re)); return m ? m.index + 1 : 0; } catch (e) { return null; }
              };
              const __bitand = (a, b) => (a == null || b == null) ? null : (Math.trunc(Number(a)) & Math.trunc(Number(b)));
              const __bitor = (a, b) => (a == null || b == null) ? null : (Math.trunc(Number(a)) | Math.trunc(Number(b)));
              const __bitxor = (a, b) => (a == null || b == null) ? null : (Math.trunc(Number(a)) ^ Math.trunc(Number(b)));
              const __bitnot = (a) => (a == null) ? null : (~Math.trunc(Number(a)));
              const __isnumeric = (x) => {
                  // SQL Server ISNUMERIC: 数値変換可能なら1、不可なら0
                  if (x == null) return 0;
                  if (typeof x === 'number') return isFinite(x) ? 1 : 0;
                  if (typeof x === 'boolean') return 1;
                  const s = String(x).trim();
                  return (s !== '' && !isNaN(Number(s))) ? 1 : 0;
              };
              const __eomonth = (v, n) => {
                  // SQL Server EOMONTH(date [, month_offset]): 当月(±offset月)の月末日
                  if (v == null) return null;
                  const base = (n != null) ? __add_months(v, n) : v;
                  if (base == null) return null;
                  return __last_day(base);
              };
              const __make_date = (y, mo, d) => {
                  // PostgreSQL MAKE_DATE(year, month, day)
                  if (y == null || mo == null || d == null) return null;
                  const dt = new Date(Date.UTC(Math.trunc(Number(y)), Math.trunc(Number(mo)) - 1, Math.trunc(Number(d))));
                  return isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
              };
              const __make_timestamp = (y, mo, d, h, mi, se) => {
                  if (y == null || mo == null || d == null || h == null || mi == null || se == null) return null;
                  const dt = new Date(Date.UTC(Math.trunc(Number(y)), Math.trunc(Number(mo)) - 1, Math.trunc(Number(d)), Math.trunc(Number(h)), Math.trunc(Number(mi)), Math.trunc(Number(se))));
                  return isNaN(dt.getTime()) ? null : dt.toISOString().replace('T', ' ').slice(0, 19);
              };
              const __to_number = (s) => {
                  // Oracle/PostgreSQL TO_NUMBER: 数値へ変換（カンマ区切りは除去）。不可なら null
                  if (s == null) return null;
                  if (typeof s === 'number') return s;
                  const n = Number(String(s).replace(/,/g, '').trim());
                  return isNaN(n) ? null : n;
              };
              const __to_date = (s) => {
                  if (s == null) return null;
                  const d = __date_parse(s);
                  return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : null;
              };
              const __to_timestamp = (s) => {
                  if (s == null) return null;
                  // PostgreSQL / Oracle の TO_TIMESTAMP(数値) は **エポック秒**。
                  // 従来は __date_parse がミリ秒として解釈し、2023年が 1970年台になっていた
                  if (typeof s === 'number' && isFinite(s)) {
                      const dn = new Date(Math.round(s * 1000));
                      return isNaN(dn.getTime()) ? null : dn.toISOString().replace('T', ' ').slice(0, 19);
                  }
                  const d = __date_parse(s);
                  return (d && !isNaN(d.getTime())) ? d.toISOString().replace('T', ' ').slice(0, 19) : null;
              };

              // ================================================================
              // v1.11 追加: 商用DB(Oracle / SQL Server / PostgreSQL / DB2)頻用関数
              // ================================================================
              // SQL Server / Oracle の datepart キーワードを内部単位へ正規化する
              const __DATEPART_UNITS = {
                  year: 'YEAR', yyyy: 'YEAR', yy: 'YEAR', ybyy: 'YEAR',
                  quarter: 'QUARTER', qq: 'QUARTER', q: 'QUARTER',
                  month: 'MONTH', mm: 'MONTH', m: 'MONTH',
                  dayofyear: 'DOY', dy: 'DOY', doy: 'DOY',
                  day: 'DAY', dd: 'DAY', d: 'DAY',
                  week: 'WEEK', wk: 'WEEK', ww: 'WEEK', woy: 'WEEK',
                  weekday: 'WEEKDAY', dw: 'WEEKDAY', w: 'WEEKDAY',
                  hour: 'HOUR', hh: 'HOUR',
                  minute: 'MINUTE', mi: 'MINUTE', n: 'MINUTE',
                  second: 'SECOND', ss: 'SECOND', s: 'SECOND'
              };
              const __normDatePart = (u) => {
                  if (u == null) return null;
                  const k = String(u).toLowerCase().trim();
                  return __DATEPART_UNITS[k] || String(u).toUpperCase().trim();
              };
              // DATEADD(datepart, n, date): 指定単位で日付を加算（SQL Server 互換）
              const __dateadd = (unit, n, v) => {
                  if (v == null || n == null) return null;
                  const k = Math.trunc(Number(n));
                  if (isNaN(k)) return null;
                  let u = __normDatePart(unit);
                  if (u === 'DOY' || u === 'WEEKDAY') u = 'DAY';
                  return __add_interval(v, __interval(k, u), 1);
              };
              // DATEPART(datepart, date): 日付の指定部分を数値で返す（SQL Server 互換）
              const __datepart = (unit, v) => {
                  const nu = __normDatePart(unit);
                  if (__EXTRACT_UNITS.indexOf(nu) === -1 && nu !== 'WEEKDAY')
                      __badUnit('DATEPART / DATENAME', unit, Object.keys(__DATEPART_UNITS));
                  if (v == null) return null;
                  switch (nu) {
                      case 'YEAR': return __year(v);
                      case 'QUARTER': return __quarter(v);
                      case 'MONTH': return __month(v);
                      case 'DAY': return __day(v);
                      case 'DOY': return __dayofyear(v);
                      case 'WEEK': return __weekofyear(v);
                      case 'WEEKDAY': return __dayofweek(v);
                      case 'HOUR': return __hour(v);
                      case 'MINUTE': return __minute(v);
                      case 'SECOND': return __second(v);
                      case 'EPOCH': { const d = __date_parse(v); return (!d || isNaN(d.getTime())) ? null : Math.floor(d.getTime() / 1000); }
                      case 'DOW': return __dayofweek(v) - 1;
                      case 'DOY': return __dayofyear(v);
                  }
                  return null;
              };
              // DATENAME(datepart, date): 日付の指定部分を文字列で返す（月名・曜日名は名称）
              const __datename = (unit, v) => {
                  if (v == null) return null;
                  const u = __normDatePart(unit);
                  if (u === 'MONTH') return __monthname(v);
                  if (u === 'WEEKDAY') return __dayname(v);
                  const p = __datepart(unit, v);
                  return p == null ? null : String(p);
              };
              // NEXT_DAY(date, weekday): 指定日より後で最初にその曜日となる日付（Oracle）
              const __next_day = (v, dname) => {
                  if (v == null || dname == null) return null;
                  const d = __date_parse(v);
                  if (isNaN(d.getTime())) return null;
                  const key = String(dname).toLowerCase().trim().slice(0, 3);
                  let target = -1;
                  for (let i = 0; i < __DAY_NAMES.length; i++) {
                      if (__DAY_NAMES[i].toLowerCase().slice(0, 3) === key) target = i;
                  }
                  if (target < 0) return null;
                  let add = (target - d.getUTCDay() + 7) % 7;
                  if (add === 0) add = 7; // 厳密に「より後」
                  return new Date(d.getTime() + add * 86400000).toISOString().slice(0, 10);
              };
              // NANVL(n, alt): n が非数(NaN)なら alt を返す（Oracle）
              const __nanvl = (n, alt) => (typeof n === 'number' && isNaN(n)) ? alt : n;
              // REMAINDER(a, b): IEEE 剰余 a - b*ROUND_HALF_EVEN(a/b)（Oracle）。MOD とは丸め方向が異なる
              const __remainder = (a, b) => {
                  if (a == null || b == null) return null;
                  const x = Number(a), y = Number(b);
                  if (isNaN(x) || isNaN(y) || y === 0) return null;
                  const q = x / y;
                  const fl = Math.floor(q), diff = q - fl;
                  let nq;
                  if (diff < 0.5) nq = fl;
                  else if (diff > 0.5) nq = fl + 1;
                  else nq = (fl % 2 === 0) ? fl : fl + 1;
                  return x - y * nq;
              };
              // SHIFTLEFT / SHIFTRIGHT: 整数のビットシフト
              const __shiftleft = (n, k) => (n == null || k == null) ? null : (Math.trunc(Number(n)) << Math.trunc(Number(k)));
              const __shiftright = (n, k) => (n == null || k == null) ? null : (Math.trunc(Number(n)) >> Math.trunc(Number(k)));
              // TO_HEX(n): 整数を16進文字列へ（PostgreSQL、小文字）
              const __to_hex = (v) => {
                  if (v == null) return null;
                  const n = Math.trunc(Number(v));
                  if (isNaN(n)) return null;
                  return n < 0 ? BigInt.asUintN(64, BigInt(n)).toString(16) : n.toString(16);
              };
              // PARSENAME('a.b.c.d', part): ドット区切り名を右から part 番目(1..4)で取り出す（SQL Server）
              const __parsename = (s, part) => {
                  if (s == null || part == null) return null;
                  const p = Math.trunc(Number(part));
                  if (p < 1 || p > 4) return null;
                  const segs = String(s).split('.');
                  const idx = segs.length - p;
                  return (idx >= 0 && idx < segs.length) ? segs[idx] : null;
              };
              // QUOTE_IDENT / QUOTE_LITERAL: PostgreSQL の識別子・リテラル引用
              const __quote_ident = (s) => s == null ? null : '"' + String(s).replace(/"/g, '""') + '"';
              const __quote_literal = (s) => s == null ? null : "'" + String(s).replace(/'/g, "''") + "'";
              // OVERLAY(str, replacement, start [, length]): start(1始まり)から length 文字を置換（SQL標準）
              const __overlay = (str, repl, start, length) => {
                  if (str == null || repl == null || start == null) return null;
                  const s = String(str), r = String(repl);
                  const st = Math.trunc(Number(start));
                  if (isNaN(st) || st < 1) return null;
                  const len = (length == null) ? r.length : Math.trunc(Number(length));
                  return s.slice(0, st - 1) + r + s.slice(st - 1 + Math.max(0, len));
              };
              // USER / CURRENT_USER / SESSION_USER / SYSTEM_USER: 固定セッションユーザー
              const __sys_user = () => 'lumina';
              // CURRENT_SCHEMA / SCHEMA_NAME: 固定スキーマ名
              const __current_schema = () => 'main';
              // NEWID(): SQL Server 形式の GUID（大文字、ハイフン付き）
              const __newid = () => String(__uuid()).toUpperCase();
              // SYS_GUID(): Oracle 形式の GUID（大文字、ハイフン無しの32桁）
              const __sys_guid = () => String(__uuid()).replace(/-/g, '').toUpperCase();
              // TO_CHAR: 数値/日付を書式文字列で整形（Oracle / PostgreSQL）
              const __to_char_number = (v, fmt) => {
                  let n = Number(v);
                  if (isNaN(n)) return null;
                  let f = String(fmt);
                  const fill = /^FM/i.test(f);
                  if (fill) f = f.slice(2);
                  const hasDollar = f.indexOf('$') !== -1;
                  f = f.replace(/\$/g, '');
                  let intPart = f, fracPart = '';
                  const di = f.search(/[.D]/i);
                  if (di !== -1) { intPart = f.slice(0, di); fracPart = f.slice(di + 1); }
                  const fracDigits = (fracPart.match(/[09]/g) || []).length;
                  const zeroPad = (intPart.match(/0/g) || []).length;
                  const grouping = /[,G]/i.test(intPart);
                  const neg = n < 0;
                  let numStr = Math.abs(n).toFixed(fracDigits);
                  let parts = numStr.split('.');
                  let ip = parts[0], fp = parts[1] || '';
                  if (ip.length < zeroPad) ip = ip.padStart(zeroPad, '0');
                  if (grouping) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
                  let out = ip + (fracDigits > 0 ? '.' + fp.padEnd(fracDigits, '0') : '');
                  if (hasDollar) out = '$' + out;
                  if (neg) out = '-' + out;
                  return out;
              };
              const __to_char_date = (v, fmt) => {
                  const d = __date_parse(v);
                  if (!d || isNaN(d.getTime())) return null;
                  const p2 = (x) => String(x).padStart(2, '0');
                  const Y = d.getUTCFullYear(), Mo = d.getUTCMonth() + 1, D = d.getUTCDate();
                  const H = d.getUTCHours(), Mi = d.getUTCMinutes(), S = d.getUTCSeconds();
                  const h12 = (H % 12) || 12;
                  const map = {
                      'YYYY': String(Y), 'YY': String(Y).slice(-2),
                      'MONTH': __MONTH_NAMES[Mo - 1].toUpperCase(),
                      'MON': __MONTH_NAMES[Mo - 1].slice(0, 3).toUpperCase(),
                      'MM': p2(Mo),
                      'DAY': __DAY_NAMES[d.getUTCDay()].toUpperCase(),
                      'DY': __DAY_NAMES[d.getUTCDay()].slice(0, 3).toUpperCase(),
                      'DDD': String(__dayofyear(v)).padStart(3, '0'),
                      'DD': p2(D),
                      'HH24': p2(H), 'HH12': p2(h12), 'HH': p2(h12),
                      'MI': p2(Mi), 'SS': p2(S),
                      'AM': H < 12 ? 'AM' : 'PM', 'PM': H < 12 ? 'AM' : 'PM'
                  };
                  return String(fmt).replace(/YYYY|YY|MONTH|MON|MM|DAY|DY|DDD|DD|HH24|HH12|HH|MI|SS|AM|PM/gi, (t) => {
                      const key = t.toUpperCase();
                      return map[key] !== undefined ? map[key] : t;
                  });
              };
              const __to_char = (v, fmt) => {
                  if (v == null) return null;
                  if (fmt == null) {
                      if (v instanceof Date) return v.toISOString().replace('T', ' ').slice(0, 19);
                      return String(v);
                  }
                  const f = String(fmt);
                  // 数値書式に見える書式（9 0 . , $ G D）でも、値が数値でなければ日付として整形する。
                  // D は小数点、G は桁区切りも表すため 'DD' が丸ごと数値書式と判定され、
                  // TO_CHAR(ts, 'DD') だけが NULL になっていた（'DD-MM' は英字混じりなので通っていた）
                  const numericFmt = /^(FM)?[90.,$GD]+$/i.test(f);
                  const isNum = typeof v === 'number'
                      || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)));
                  if (numericFmt && isNum) return __to_char_number(v, f);
                  if (/[A-Za-z]/.test(f)) return __to_char_date(v, f);
                  return __to_char_number(v, f);
              };

              // ----------------------------------------------------------------
              // v1.33 追加: 他DBで一般的なのに未実装だったスカラー関数
              // ----------------------------------------------------------------
              // BTRIM(s [, chars]): PostgreSQL。両端から chars に含まれる文字を全て落とす
              // 第2引数を省いたとき（undefined）は空白類を落とす。
              // 明示的に NULL を渡したときは PostgreSQL と同じく結果も NULL
              const __btrim = (s, chars) => {
                  if (s == null || chars === null) return null;
                  const str = String(s);
                  const set = chars === undefined ? ' \t\n\r\f\v' : String(chars);
                  if (set === '') return str;
                  let i = 0, j = str.length;
                  while (i < j && set.indexOf(str[i]) !== -1) i++;
                  while (j > i && set.indexOf(str[j - 1]) !== -1) j--;
                  return str.slice(i, j);
              };
              // ENCODE(s, fmt): PostgreSQL。base64 / hex / escape
              const __encode = (s, fmt) => {
                  if (s == null || fmt == null) return null;
                  const f = String(fmt).trim().toLowerCase();
                  if (f === 'base64') return __to_base64(s);
                  if (f === 'hex') return String(__hex(String(s))).toLowerCase();
                  if (f === 'escape') return String(s);
                  throw new Error(`ENCODE: unsupported format '${fmt}'. Use 'base64', 'hex' or 'escape'.`);
              };
              // ORD(s): MySQL。先頭文字が多バイトなら UTF-8 バイト列を 256 進で畳んだ値
              const __ord = (s) => {
                  if (s == null) return null;
                  const str = String(s);
                  if (str === '') return 0;
                  const bytes = __utf8_bytes(Array.from(str)[0]);
                  let v = 0;
                  for (let i = 0; i < bytes.length; i++) v = v * 256 + bytes[i];
                  return v;
              };
              // UNISTR(s): Oracle/DuckDB。\XXXX と \+XXXXXX のエスケープを文字へ戻す
              const __unistr = (s) => {
                  if (s == null) return null;
                  return String(s).replace(/\\(\\|\+[0-9a-fA-F]{6}|[0-9a-fA-F]{4})/g, (m, g) => {
                      if (g === '\\') return '\\';
                      return g[0] === '+'
                          ? String.fromCodePoint(parseInt(g.slice(1), 16))
                          : String.fromCharCode(parseInt(g, 16));
                  });
              };
              // CONTAINS(s, sub): 部分文字列を含むか（SQL Server / Snowflake 系）
              const __contains = (s, sub) => (s == null || sub == null) ? null : String(s).indexOf(String(sub)) !== -1;
              // TIMEDIFF(a, b): MySQL。差を 'HH:MM:SS'（負なら先頭に -、時は 2 桁を超えてよい）
              const __timediff = (a, b) => {
                  if (a == null || b == null) return null;
                  const da = __date_parse(a), db = __date_parse(b);
                  if (!da || !db || isNaN(da.getTime()) || isNaN(db.getTime())) return null;
                  let ms = da.getTime() - db.getTime();
                  const sign = ms < 0 ? '-' : '';
                  ms = Math.abs(ms);
                  const total = Math.floor(ms / 1000);
                  const p2 = (n) => String(n).padStart(2, '0');
                  return sign + p2(Math.floor(total / 3600)) + ':' + p2(Math.floor((total % 3600) / 60)) + ':' + p2(total % 60);
              };
              // YEARWEEK(d): MySQL の既定モード 0。第 0 週は前年の最終週として返す
              const __yearweek = (v) => {
                  if (v == null) return null;
                  const d = __date_parse(v);
                  if (!d || isNaN(d.getTime())) return null;
                  const w = __week(v);
                  if (w === null) return null;
                  if (w !== 0) return d.getUTCFullYear() * 100 + w;
                  const y = d.getUTCFullYear() - 1;
                  return y * 100 + __week(y + '-12-31');
              };
              // PERIOD_ADD / PERIOD_DIFF: MySQL。期間は YYMM か YYYYMM の整数
              const __period_norm = (p) => {
                  const n = Math.trunc(Number(p));
                  if (!isFinite(n) || n <= 0) return null;
                  let y = Math.floor(n / 100);
                  const m = n % 100;
                  if (m < 1 || m > 12) return null;
                  if (y < 70) y += 2000; else if (y < 100) y += 1900;
                  return y * 12 + (m - 1);
              };
              const __period_add = (p, n) => {
                  if (p == null || n == null) return null;
                  const base = __period_norm(p);
                  if (base === null) return null;
                  const t = base + Math.trunc(Number(n));
                  const m = ((t % 12) + 12) % 12;
                  return Math.floor(t / 12) * 100 + (m + 1);
              };
              const __period_diff = (a, b) => {
                  if (a == null || b == null) return null;
                  const x = __period_norm(a), y = __period_norm(b);
                  if (x === null || y === null) return null;
                  return x - y;
              };
              // JULIAN_DAY(d): SQLite julianday 相当（1970-01-01 00:00 = 2440587.5）
              const __julian_day = (v) => {
                  if (v == null) return null;
                  const d = __date_parse(v);
                  if (!d || isNaN(d.getTime())) return null;
                  return d.getTime() / 86400000 + 2440587.5;
              };
              // JSON_SEARCH(doc, 'one'|'all', pat): 値が LIKE で一致するパスを返す
              const __json_search = (v, mode, needle) => {
                  if (v == null || needle == null) return null;
                  let doc;
                  try { doc = (typeof v === 'object') ? v : JSON.parse(String(v)); } catch (e) { return null; }
                  const m = String(mode == null ? 'one' : mode).trim().toLowerCase();
                  if (m !== 'one' && m !== 'all') throw new Error("JSON_SEARCH: the second argument must be 'one' or 'all'.");
                  const all = m === 'all';
                  const pat = String(needle);
                  const hits = [];
                  const walk = (node, path) => {
                      if (hits.length && !all) return;
                      if (Array.isArray(node)) node.forEach((x, i) => walk(x, path + '[' + i + ']'));
                      else if (node !== null && typeof node === 'object') Object.keys(node).forEach(k => walk(node[k], path + '.' + k));
                      else if (typeof node === 'string' && __like(node, pat) === true) hits.push(path);
                  };
                  walk(doc, '$');
                  if (!hits.length) return null;
                  return all ? JSON.stringify(hits) : JSON.stringify(hits[0]);
              };
              // JSON_MERGE_PRESERVE(a, b, ...): 配列は連結、オブジェクトは同キーを配列へまとめる
              const __json_merge_preserve = (...args) => {
                  if (!args.length) return null;
                  if (args.some(a => a == null)) return null;
                  const parse = (x) => {
                      if (typeof x === 'object') return x;
                      try { return JSON.parse(String(x)); } catch (e) { return String(x); }
                  };
                  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
                  const merge = (a, b) => {
                      if (isObj(a) && isObj(b)) {
                          const out = {};
                          Object.keys(a).forEach(k => { out[k] = a[k]; });
                          Object.keys(b).forEach(k => {
                              out[k] = Object.prototype.hasOwnProperty.call(out, k) ? merge(out[k], b[k]) : b[k];
                          });
                          return out;
                      }
                      const toArr = (x) => Array.isArray(x) ? x.slice() : [x];
                      return toArr(a).concat(toArr(b));
                  };
                  let acc = parse(args[0]);
                  for (let i = 1; i < args.length; i++) acc = merge(acc, parse(args[i]));
                  return JSON.stringify(acc);
              };
              // 配列: 重複除去 / 連結 / 反転
              const __array_key = (x) => (x === null || x === undefined) ? '\0n' : (typeof x) + ':' + String(x);
              const __array_distinct = (a) => {
                  const arr = __toArray(a);
                  if (arr == null) return null;
                  const out = [], seen = {};
                  for (let i = 0; i < arr.length; i++) {
                      const k = __array_key(arr[i]);
                      if (!Object.prototype.hasOwnProperty.call(seen, k)) { seen[k] = 1; out.push(arr[i]); }
                  }
                  return out;
              };
              const __array_cat = (a, b) => {
                  const x = __toArray(a), y = __toArray(b);
                  if (x == null) return y;
                  if (y == null) return x;
                  return x.concat(y);
              };
              const __array_reverse = (a) => {
                  const arr = __toArray(a);
                  return arr == null ? null : arr.slice().reverse();
              };

        return { __btrim, __encode, __ord, __unistr, __contains, __timediff, __yearweek,
                 __period_norm, __period_add, __period_diff, __julian_day, __convert_tz, __tz_minutes,
                 __json_search, __json_merge_preserve, __array_key, __array_distinct, __array_cat, __array_reverse,
                 __op_like, __op_nlike, __op_ilike, __op_nilike,
                 __op_regex, __op_iregex, __op_nregex, __op_niregex,
                 __ilike, __similar, __concat_op, __setseed, __collate, __ft_tokens, __match_against,
                 __overlaps, __date_bin, __age, __is_json, __json_exists, __json_query,
                 __json_insert, __json_replace, __json_array_insert, __json_arrow, __json_arrow_text,
                 __json_hash_arrow, __json_hash_arrow_text, __json_has_key, __json_contains_path, __is_bool, __not3, __and3, __or3, __b3, __nul, __in, __DATEISH, __dnum, __cpair, __num, __add, __sub, __mul, __divf, __modf, __neg, __isnull, __notnull, __eq, __ne, __lt, __le, __gt, __ge,
                 __datecol,
                 __array, __toArray, __array_length, __array_position, __array_contains, __array_append,
                 __subscript, __array_slice,
                 __array_prepend, __array_remove, __array_to_string, __string_to_array, __array_agg_sort,
                 __levenshtein, __similarity, __difference, __regexp_matches, __regexp_split_to_array,
                 __div, __safe_divide, __at_time_zone,
                 __dateadd, __datepart, __datename, __next_day, __nanvl, __remainder, __shiftleft, __shiftright, __to_hex, __parsename, __quote_ident, __quote_literal, __overlay, __sys_user, __current_schema, __newid, __sys_guid, __to_char, __to_char_number, __to_char_date, __normDatePart, __DATEPART_UNITS,
                 __quotename, __patindex, __bitand, __bitor, __bitxor, __bitnot, __isnumeric, __eomonth, __make_date, __make_timestamp, __to_number, __to_date, __to_timestamp,
                 __decode, __nvl2, __zeroifnull, __nullifzero, __choose, __starts_with, __ends_with, __charindex, __len, __stuff, __regexp_instr, __square, __gcd, __lcm, __factorial, __width_bucket, __add_months, __months_between, __date_part, __sha1, __sha2, __sha256, __sha224, __octet_length, __bit_length, __char_length, __unhex, __date_trunc, __typeof, __regexp_count, __nextval, __currval, __setval, __colSuggest, __resolve, __like, __upper, __lower, __length, __round, __coalesce, __substring, __concat, __concat_ws, __substring_index, __locate, __truncate, __regexp, __replace, __trim, __abs, __ceil, __floor, __now, __lpad, __rpad, __power, __sqrt, __date_parse, __year, __month, __day, __hour, __minute, __second, __datediff, __interval, __add_interval, __date_add, __date_sub, __curdate, __dayofweek, __dayofyear, __quarter, __last_day, __ltrim, __rtrim, __ascii, __char, __sin, __cos, __tan, __sinh, __asin, __acos, __atan, __atan2, __degrees, __radians, __ln, __cbrt, __ifnull, __nullif, __is_distinct, __if, __left, __right, __instr, __reverse, __repeat, __greatest, __least, __exp, __log, __log10, __pi, __cast, __mod, __sign, __rand, __date, __log2, __cot, __format, __hex, __bin, __oct, __conv, __space, __strcmp, __elt, __field, __initcap, __MONTH_NAMES, __DAY_NAMES, __monthname, __dayname, __weekday, __week, __weekofyear, __unix_timestamp, __from_unixtime, __date_format, __extract, __timestampdiff, __json_parse, __json_path, __json_get, __json_extract, __json_array, __json_object, __json_length, __json_keys, __json_valid, __json_type, __json_contains_deep, __json_contains, __json_set, __json_remove, __regexp_guard, __regexp_replace, __regexp_substr, __regexp_like, __split_part, __quote, __bit_count, __sec_to_time, __time_to_sec, __makedate, __str_to_date, __time, __trim_dir, __utf8_bytes, __md5, __crc32, __B64_ALPHA, __to_base64, __from_base64, __inet_aton, __inet_ntoa, __soundex, __translate, __str_insert, __cosh, __tanh, __to_days, __from_days, __maketime, __curtime, __format_bytes, __timestampadd, __json_pretty, __json_quote, __json_unquote, __json_depth, __json_array_append, __json_merge_patch, __corr_run, __corr_exists, __corr_scalar, __corr_in, __inreg, __uuid, __version, __database };
    })();
    // コンパイル済み関数の先頭でヘルパーを一括束縛する分割代入文
    const __EXPR_PRELUDE = 'const { ' + Object.keys(__EXPR_LIB).join(', ') + ' } = __L;';
