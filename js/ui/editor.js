    // ============================================================================
    // [Editor] - シンタックスハイライト / オートコンプリート / Undo・Redo
    // ============================================================================
    const keywords = ['SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'DROP', 'ALTER', 'ADD', 'COLUMN', 'RENAME', 'TO', 'FOREIGN', 'KEY', 'REFERENCES', 'TRUNCATE', 'OPTIMIZE', 'VACUUM', 'COUNT', 'SUM', 'AVG', 'MAX', 'MIN', 'BEGIN', 'COMMIT', 'ROLLBACK', 'JOIN', 'ON', 'INNER', 'LEFT', 'ORDER', 'BY', 'DESC', 'ASC', 'HAVING', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'AS', 'AND', 'OR', 'IN', 'GROUP', 'LIMIT', 'OFFSET', 'LIKE', 'NOT', 'IS', 'NULL', 'BETWEEN', 'DISTINCT', 'UPPER', 'LOWER', 'LENGTH', 'ROUND', 'COALESCE', 'SUBSTRING', 'CONCAT', 'REPLACE', 'TRIM', 'ABS', 'CEIL', 'FLOOR', 'NOW', 'LPAD', 'RPAD', 'POWER', 'SQRT', 'YEAR', 'MONTH', 'DAY', 'MOD', 'SIGN', 'RAND', 'INDEX', 'EXPLAIN', 'TRUE', 'FALSE', 'BOOLEAN', 'DATE', 'OVER', 'PARTITION', 'ROW_NUMBER', 'RANK', 'VIEW', 'UNION', 'ALL', 'EXISTS', 'PROCEDURE', 'CALL', 'UNIQUE', 'PRIMARY', 'RIGHT', 'SHOW', 'TABLES', 'VIEWS', 'PROCEDURES', 'DESCRIBE', 'CROSS', 'INTERSECT', 'EXCEPT', 'CAST', 'INTEGER', 'FLOAT', 'TEXT', 'SAVEPOINT', 'RELEASE', 'MODIFY', 'GROUP_CONCAT', 'SEPARATOR', 'DENSE_RANK', 'LAG', 'LEAD', 'AUTO_INCREMENT', 'DEFAULT', 'WITH', 'IF', 'IFNULL', 'NULLIF', 'INSTR', 'REVERSE', 'REPEAT', 'GREATEST', 'LEAST', 'EXP', 'LOG', 'LOG10', 'PI', 'HOUR', 'MINUTE', 'SECOND', 'DATEDIFF', 'NTILE', 'FIRST_VALUE', 'LAST_VALUE', 'INDEXES',
    // v1.1〜1.3 で追加された構文・関数
    'RETURNING', 'TEMPORARY', 'RECURSIVE', 'TRIGGER', 'TRIGGERS', 'BEFORE', 'AFTER', 'FOR', 'EACH', 'ROW',
    'USING', 'NATURAL', 'ROWS', 'PRECEDING', 'FOLLOWING', 'UNBOUNDED', 'CURRENT', 'NULLS', 'FIRST', 'LAST',
    'FETCH', 'NEXT', 'ONLY', 'CHECK', 'CONSTRAINT', 'CASCADE', 'CHANGE', 'VARIABLES', 'STATUS', 'CHECKS',
    'INTERVAL', 'EXTRACT', 'TIMESTAMPDIFF', 'CURRENT_TIMESTAMP', 'CONVERT', 'CHAR_LENGTH', 'TIME',
    'DATE_FORMAT', 'STR_TO_DATE', 'DATE_ADD', 'DATE_SUB', 'MONTHNAME', 'DAYNAME', 'WEEK', 'UNIX_TIMESTAMP', 'FROM_UNIXTIME',
    'JSON_EXTRACT', 'JSON_VALUE', 'JSON_ARRAY', 'JSON_OBJECT', 'JSON_SET', 'JSON_REMOVE', 'JSON_KEYS', 'JSON_LENGTH', 'JSON_VALID', 'JSON_CONTAINS', 'JSON_TYPE',
    'JSON_ARRAYAGG', 'JSON_OBJECTAGG', 'REGEXP_REPLACE', 'REGEXP_SUBSTR', 'REGEXP_LIKE', 'SPLIT_PART', 'QUOTE',
    'STDDEV', 'VARIANCE', 'MEDIAN', 'STDDEV_SAMP', 'VAR_SAMP', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'ANY_VALUE',
    'PERCENT_RANK', 'CUME_DIST', 'NTH_VALUE', 'FORMAT', 'UUID', 'VERSION', 'DATABASE', 'LAST_INSERT_ID',
    'REGEXP', 'IGNORE', 'DUPLICATE', 'POSITION', 'LEADING', 'TRAILING', 'BOTH',
    // v1.5 で追加された構文・関数
    'MD5', 'CRC32', 'TO_BASE64', 'FROM_BASE64', 'INET_ATON', 'INET_NTOA', 'SOUNDEX', 'TRANSLATE',
    'COSH', 'TANH', 'TO_DAYS', 'FROM_DAYS', 'TIMESTAMPADD', 'MAKETIME', 'CURTIME', 'CURRENT_TIME', 'UTC_DATE',
    'DAYOFMONTH', 'TRUNC', 'RANDOM', 'NVL', 'FORMAT_BYTES',
    'JSON_PRETTY', 'JSON_QUOTE', 'JSON_UNQUOTE', 'JSON_ARRAY_APPEND', 'JSON_MERGE_PATCH', 'JSON_DEPTH',
    'MIN_BY', 'MAX_BY', 'COUNT_IF', 'PERCENTILE_CONT', 'PERCENTILE_DISC',
    'ROLLUP', 'FUNCTIONS', 'ANALYZE', 'DUAL',
    // v1.6 で追加された構文・関数
    'QUALIFY', 'ESCAPE', 'GROUPING', 'PREPARE', 'EXECUTE', 'DEALLOCATE', 'PREPARED',
    'SEQUENCE', 'SEQUENCES', 'NEXTVAL', 'CURRVAL', 'SETVAL', 'START', 'INCREMENT',
    'SHA1', 'SHA2', 'SHA256', 'SHA224', 'SUBSTR', 'OCTET_LENGTH', 'BIT_LENGTH', 'UNHEX', 'DATE_TRUNC', 'TYPEOF', 'IIF', 'REGEXP_COUNT',
    'STRING_AGG', 'ARRAY_AGG', 'BOOL_AND', 'BOOL_OR', 'CORR', 'COVAR_POP', 'COVAR_SAMP',
    // v1.8 で追加された商用DB頻用の関数（Oracle / SQL Server / PostgreSQL）
    'DECODE', 'NVL2', 'ISNULL', 'ZEROIFNULL', 'NULLIFZERO', 'CHOOSE', 'STARTS_WITH', 'ENDS_WITH',
    'CHARINDEX', 'LEN', 'STUFF', 'REGEXP_INSTR', 'SQUARE', 'POW', 'GCD', 'LCM', 'FACTORIAL',
    'WIDTH_BUCKET', 'ADD_MONTHS', 'MONTHS_BETWEEN', 'DATE_PART', 'GETDATE', 'SYSTIMESTAMP',
    // v1.9 で追加された商用DB頻用の関数
    'QUOTENAME', 'PATINDEX', 'BITAND', 'BITOR', 'BITXOR', 'BITNOT', 'ISNUMERIC', 'EOMONTH',
    'MAKE_DATE', 'MAKE_TIMESTAMP', 'TO_NUMBER', 'TO_DATE', 'TO_TIMESTAMP', 'CHR', 'STRPOS',
    'REPLICATE', 'LISTAGG',
    // v1.11 で追加された商用DB頻用の関数・コマンド
    'TO_CHAR', 'TO_HEX', 'TRY_CAST', 'TRY_CONVERT', 'DATEADD', 'DATEPART', 'DATENAME', 'NEXT_DAY',
    'NANVL', 'REMAINDER', 'SHIFTLEFT', 'SHIFTRIGHT', 'PARSENAME', 'QUOTE_IDENT', 'QUOTE_LITERAL',
    'OVERLAY', 'PLACING', 'NEWID', 'SYS_GUID', 'CURRENT_SCHEMA', 'CURRENT_USER', 'SESSION_USER',
    'SYSTEM_USER', 'SYSDATETIME', 'MERGE', 'MATCHED', 'USING', 'TOP', 'PERCENT', 'CONFLICT', 'EXCLUDED',
    // v1.14 で追加された構文・関数
    'ILIKE', 'SIMILAR', 'UNKNOWN', 'MINUS', 'EXCLUDE', 'TIES', 'SNAPSHOT', 'SNAPSHOTS', 'RESTORE',
    'FUNCTION', 'FUNCTIONS', 'RETURNS', 'RETURN', 'INFORMATION_SCHEMA', 'STRING_SPLIT', 'UNNEST',
    'SETSEED', 'PROFILE', 'SLOW', 'QUERIES', 'STATEMENT_TIMEOUT', 'READ_ONLY', 'SESSION', 'GLOBAL', 'ROW',
    // v1.15 で追加された構文
    'COLLATE', 'NOCASE', 'NOACCENT', 'MATCH', 'AGAINST', 'BOOLEAN', 'MODE', 'NATURAL', 'LANGUAGE',
    'IGNORE', 'RESPECT', 'NULLS', 'JSON_TABLE', 'TABLESAMPLE', 'BERNOULLI', 'SYSTEM', 'REPEATABLE',
    'DECLARE', 'ELSEIF', 'ENDIF', 'WHILE', 'DO', 'LOOP', 'REPEAT', 'UNTIL', 'LEAVE', 'ITERATE',
    'PRAGMA', 'USER_VERSION', 'TABLE_INFO', 'FORMAT', 'CASCADE', 'RESTRICT', 'PATH', 'COLUMNS',
    // v1.16 で追加された構文
    'CURSOR', 'OPEN', 'CLOSE', 'FETCH', 'HANDLER', 'CONTINUE', 'EXIT', 'SQLEXCEPTION', 'SQLWARNING',
    'SQLSTATE', 'SIGNAL', 'RESIGNAL', 'MESSAGE_TEXT', 'FOUND', 'OVERLAPS', 'SYMMETRIC',
    'JSON_EXISTS', 'JSON_QUERY', 'DATE_BIN', 'TIME_BUCKET', 'AGE', 'EPOCH', 'SCHEMA',
    'MATERIALIZED', 'PLAN', 'QUERY', 'SHARE', 'NOWAIT', 'LOCKED', 'SKIP',
    // v1.17 で追加された構文・関数
    'ARRAY', 'ARRAY_LENGTH', 'ARRAY_POSITION', 'ARRAY_CONTAINS', 'ARRAY_APPEND', 'ARRAY_PREPEND',
    'ARRAY_REMOVE', 'ARRAY_TO_STRING', 'STRING_TO_ARRAY', 'ARRAY_SORT', 'ORDINALITY', 'EXCLUDE',
    'OTHERS', 'TIES', 'REGR_SLOPE', 'REGR_INTERCEPT', 'REGR_R2', 'REGR_COUNT', 'REGR_AVGX', 'REGR_AVGY',
    'REGR_SXX', 'REGR_SYY', 'REGR_SXY', 'MODE', 'LEVENSHTEIN', 'SIMILARITY', 'EDIT_DISTANCE',
    'REGEXP_MATCHES', 'REGEXP_SPLIT_TO_ARRAY', 'SAFE_DIVIDE', 'DIV', 'ZONE', 'REINDEX', 'CHECKPOINT',
    // v1.18 で追加された構文・関数
    'INSTEAD', 'OPTION', 'CASCADED', 'LOCAL', 'DEFERRABLE', 'DEFERRED', 'IMMEDIATE', 'INITIALLY',
    'CONSTRAINT', 'DECIMAL', 'NUMERIC', 'VARCHAR', 'BIGINT', 'SMALLINT', 'PRECISION', 'STATISTICS',
    'JSON_INSERT', 'JSON_REPLACE', 'JSON_ARRAY_INSERT', 'JSON_CONTAINS_PATH', 'KEYS',
    // v1.19 で追加された構文
    'MINVALUE', 'MAXVALUE', 'CACHE', 'CYCLE', 'RESTART', 'SOURCE', 'TARGET', 'STATUS',
    // v1.20 で追加された構文
    'DOMAIN', 'DOMAINS', 'TYPE', 'TYPES', 'ENUM', 'USER', 'USERS', 'ROLE', 'ROLES', 'GRANTS',
    'SEARCH', 'DEPTH', 'BREADTH', 'FIRST', 'CONTINUE', 'IDENTITY', 'DIV', 'VALUE',
    // v1.21 で追加された構文
    'GROUPING_ID', 'OVERRIDING', 'LATERAL', 'WARNINGS', 'BINARY', 'NUMERIC', 'DATA',
    // v1.22 で追加された構文
    'CONNECT', 'PRIOR', 'LEVEL', 'SIBLINGS', 'NOCYCLE', 'ROWNUM', 'SYS_CONNECT_BY_PATH',
    'CONNECT_BY_ROOT', 'CONNECT_BY_ISLEAF', 'RATIO_TO_REPORT', 'KEEP', 'INCLUDE',
    'CONCURRENTLY', 'CONSTRAINTS', 'DEFERRED', 'IMMEDIATE', 'SCHEMAS', 'ISOLATION',
    'CURRENT_CATALOG', 'CURRENT_DATABASE',
    // v1.33 で追加された構文・関数
    'BTRIM', 'ENCODE', 'ORD', 'UNISTR', 'CONTAINS', 'TIMEDIFF', 'YEARWEEK',
    'PERIOD_ADD', 'PERIOD_DIFF', 'JULIAN_DAY', 'JULIANDAY', 'CONVERT_TZ',
    'LOCALTIME', 'LOCALTIMESTAMP', 'JSON_SEARCH', 'JSON_MERGE_PRESERVE',
    'ARRAY_DISTINCT', 'ARRAY_CAT', 'ARRAY_REVERSE',
    'EVERY', 'PRODUCT', 'APPROX_COUNT_DISTINCT',
    'DATABASE', 'DATABASES', 'UNLOGGED', 'VERBOSE', 'CHECKSUM', 'REPAIR', 'RESET'];

    // --- SQL 整形（純粋関数。文字列リテラル/コメントを保護して主要句を改行する） ---
    // 完全なパーサではなく単文の可読性向上を狙う軽量フォーマッタ。括弧内（サブクエリ）は
    // トップレベル改行の対象外とし、SELECT/SET のカラムはカンマ後で改行してインデントする。
    function formatSql(sql) {
        if (typeof sql !== 'string' || sql.trim() === '') return '';
        // 文字列リテラルとコメントを退避（\x00N\x00 プレースホルダ）
        const lits = [];
        let s = sql.replace(/'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*"|--[^\n]*|\/\*[\s\S]*?\*\//g, m => {
            lits.push(m); return `\x00${lits.length - 1}\x00`;
        });
        s = s.replace(/\s+/g, ' ').trim();
        const NL_BEFORE = ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'QUALIFY', 'WINDOW', 'ORDER BY', 'LIMIT', 'OFFSET',
            'UNION ALL', 'UNION', 'INTERSECT ALL', 'INTERSECT', 'EXCEPT ALL', 'EXCEPT',
            'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'CROSS JOIN', 'NATURAL JOIN', 'JOIN', 'ON',
            'VALUES', 'SET'];
        let out = '';
        let depth = 0;
        const upper = s.toUpperCase();
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            if (ch === '(') depth++;
            else if (ch === ')') depth = Math.max(0, depth - 1);
            if (depth === 0 && (i === 0 || s[i - 1] === ' ')) {
                let matched = null;
                for (const kw of NL_BEFORE) {
                    if (upper.startsWith(kw, i) && (i + kw.length >= s.length || s[i + kw.length] === ' ')) { matched = kw; break; }
                }
                if (matched && i > 0) out += '\n';
            }
            out += ch;
        }
        let lines = out.split('\n').map(line => {
            let l = line.trim();
            if (/^(SELECT|SET)\b/i.test(l)) {
                let d = 0, res = '';
                for (let i = 0; i < l.length; i++) {
                    const c = l[i];
                    if (c === '(') d++;
                    else if (c === ')') d = Math.max(0, d - 1);
                    res += c;
                    if (c === ',' && d === 0) res += '\n  ';
                }
                l = res;
            }
            return l;
        });
        let result = lines.join('\n').replace(/\x00(\d+)\x00/g, (m, i) => lits[Number(i)]);
        return result;
    }

    // 直近のエラーが指している範囲（{start, end}。無ければ null）。
    // 打ち始めたら消す ＝ 直したはずの場所に赤い線が残り続けないようにする
    let sqlErrorRange = null;

    function highlightChunk(src) {
      let text = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      text = text.replace(/('[^']*')|("[^"]*")/g, '<span class="hl-string">$1$2</span>');
      text = text.replace(/\b(\d+(\.\d+)?)\b/g, '<span class="hl-number">$1</span>');
      text = text.replace(new RegExp(`\\b(${keywords.join('|')})\\b`, 'gi'), '<span class="hl-keyword">$&</span>');
      return text;
    }

    // 色分けの上に重ねる装飾（エラーの波線・検索の一致・括弧の対応）。
    // それぞれの持ち主が「いまどこを光らせたいか」を返す関数を登録し、
    // ここで 1 本にまとめる。装飾ごとに更新経路を持つと、片方の描き直しで
    // もう片方が消える（実際、検索と波線は同じ層を奪い合う）
    const hlMarkSources = [];
    function registerHighlightMarks(fn) { hlMarkSources.push(fn); }

    function collectHighlightMarks(v) {
      const out = [];
      if (sqlErrorRange) out.push({ start: sqlErrorRange.start, end: sqlErrorRange.end, cls: 'hl-error' });
      hlMarkSources.forEach(fn => {
        try { (fn(v) || []).forEach(m => { if (m && m.end > m.start) out.push(m); }); }
        catch (e) { /* 装飾が転んでも本文は描く */ }
      });
      // 範囲内に収め、重なりは先に来たほうを残す（入れ子の span を作らない）
      const clean = out
        .map(m => ({ start: Math.max(0, m.start | 0), end: Math.min(v.length, m.end | 0), cls: m.cls }))
        .filter(m => m.end > m.start)
        .sort((a, b) => a.start - b.start || b.end - a.end);
      const kept = [];
      let last = -1;
      for (const m of clean) {
        if (m.start < last) continue;
        kept.push(m);
        last = m.end;
      }
      return kept;
    }

    function updateHighlight() {
      const v = els.query.value;
      const marks = collectHighlightMarks(v);
      let text = '';
      let at = 0;
      for (const m of marks) {
        text += highlightChunk(v.slice(at, m.start));
        text += `<span class="${m.cls}">${highlightChunk(v.slice(m.start, m.end))}</span>`;
        at = m.end;
      }
      text += highlightChunk(v.slice(at));
      if(text[text.length-1] === '\n') text += ' ';
      els.hl.innerHTML = text;
      if (typeof renderLineNumbers === 'function') renderLineNumbers();
    }

    // ------------------------------------------------------------------
    // エラーが起きた場所を突き止める
    //
    // これまでエラーは結果領域に赤い文字で出るだけで、**エディタのどこが悪いのか**は
    // 自分で探すしかなかった。10 行の SQL でも、';' 区切りの 20 文なら尚更。
    //
    // エンジンの例外は文字位置を持っていない。持たせるのはパーサ全体に手を入れる
    // 話になるので、ここでは伝わっている情報だけで当てにいく:
    //   1. メッセージが引用している名前（Table 'usrs' not found の 'usrs'）を本文から探す
    //   2. 見つからなければ、失敗した文そのものの範囲を指す
    // 当てられなければ何も出さない（見当違いの場所に赤い線を引くほうが有害）
    // ------------------------------------------------------------------
    function locateSqlError(text, message, statement) {
      const src = String(text || '');
      if (!src) return null;
      // 文の範囲。複数文スクリプトでは、まずここまで絞る
      let from = 0, to = src.length;
      if (statement) {
        const at = src.indexOf(statement);
        if (at !== -1) { from = at; to = at + statement.length; }
      }
      const msg = String(message || '');
      // 引用された名前を長い順に試す。'a' のような 1 文字は本文のどこにでも
      // 当たってしまうので、2 文字以上に限る
      const names = [...msg.matchAll(/[`'"]([^`'"]{2,})[`'"]/g)].map(m => m[1])
          .sort((a, b) => b.length - a.length);
      const hay = src.slice(from, to);
      for (const name of names) {
        // 語として現れる位置を探す（部分一致だと 'id' が 'width' に当たる）
        const re = new RegExp(`(^|[^A-Za-z0-9_])(${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![A-Za-z0-9_])`, 'i');
        const m = re.exec(hay);
        if (m) {
          const at = from + m.index + m[1].length;
          return { start: at, end: at + m[2].length };
        }
      }
      // 名前で当てられなくても、文が特定できているならその範囲を指す。
      // 全文が 1 文しかないときは「全部が赤い」だけで情報が無いので出さない
      if (statement && (from > 0 || to < src.trimEnd().length)) return { start: from, end: to };
      return null;
    }

    // 範囲を立てる / 消す。呼ぶ側（query-runner）は成否にかかわらず必ず通す
    function setSqlErrorRange(range) {
      sqlErrorRange = (range && range.end > range.start) ? range : null;
      updateHighlight();
      return sqlErrorRange;
    }
    function clearSqlErrorRange() { return setSqlErrorRange(null); }

    // エラー箇所へカーソルを送って選択する（結果領域のリンクから呼ぶ）
    function focusSqlError() {
      if (!sqlErrorRange) return false;
      const el = els.query;
      el.focus();
      try { el.setSelectionRange(sqlErrorRange.start, sqlErrorRange.end); } catch (e) { /* 範囲外なら何もしない */ }
      // 折り返しの下の方だと画面外にいることがあるので、行の高さから見当を付けて送る
      const before = el.value.slice(0, sqlErrorRange.start).split('\n').length - 1;
      el.scrollTop = Math.max(0, before * 21 - el.clientHeight / 2);
      return true;
    }

    // --- Autocomplete Logic ---
    let suggestIndex = -1;
    let currentSuggestions = [];

    function getDynamicKeywords() {
        let all = [...keywords];
        Object.keys(db.tables).forEach(t => {
            if(!t.startsWith('__')) {
                all.push(t);
                db.tables[t].getColumnNames().forEach(c => all.push(c));
            }
        });
        return [...new Set(all)];
    }

    // カーソル直前の語。`u.` のように修飾子が付いている場合は qualifier も返す。
    // 以前は /[a-zA-Z0-9_]+$/ だけを見ていたため、'.' の直後は match が null になり
    // `u.` と打っても候補が一切出なかった（列名補完が効かない最大の原因）
    function getCurrentWord() {
        const val = els.query.value;
        const cursor = els.query.selectionStart;
        const textBefore = val.slice(0, cursor);
        const qm = textBefore.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\.\s*([a-zA-Z0-9_]*)$/);
        if (qm) {
            return { qualifier: qm[1], word: qm[2], start: cursor - qm[2].length, end: cursor };
        }
        const match = textBefore.match(/[a-zA-Z0-9_]+$/);
        return match ? { qualifier: null, word: match[0], start: match.index, end: cursor } : null;
    }

    // いま編集している文に出てくる表と別名を集める（alias -> 実表名）。
    // FROM / JOIN / UPDATE / INTO の直後の名前を拾う
    function statementTableMap() {
        const map = Object.create(null);
        let stmt = els.query.value;
        try {
            if (typeof statementAtCursor === 'function') {
                stmt = statementAtCursor(els.query.value, els.query.selectionStart) || els.query.value;
            }
        } catch (e) { /* 解析できなければ全文で代用する */ }
        const re = /\b(?:from|join|update|into)\s+([a-zA-Z_]\w*)(?:\s+(?:as\s+)?([a-zA-Z_]\w*))?/gi;
        const NOT_ALIAS = new Set(['where', 'on', 'using', 'set', 'group', 'order', 'having', 'limit',
            'join', 'inner', 'left', 'right', 'full', 'cross', 'natural', 'values', 'select', 'as', 'qualify', 'window']);
        let m;
        while ((m = re.exec(stmt))) {
            const tbl = m[1].toLowerCase();
            if (!db.tables[tbl]) continue;
            map[tbl] = tbl;
            if (m[2] && !NOT_ALIAS.has(m[2].toLowerCase())) map[m[2].toLowerCase()] = tbl;
        }
        return map;
    }

    // 補完中の語が「表名しか置けない位置」か。
    // 直前が FROM / JOIN / INTO / UPDATE / TABLE のときだけ真。
    // 修飾子（`u.`）付きの語や、既に別名を書き始めた位置（`FROM users u`）は
    // 対象外になるよう、直前の 1 語だけを見る
    const TABLE_SLOT = /\b(from|join|into|update|table)\s+$/i;
    function expectsTableName(wordStart) {
        return TABLE_SLOT.test(els.query.value.slice(0, wordStart));
    }

    function hideSuggestions() {
        els.suggestBox.classList.add('hidden');
        // 中身も捨てる。以前は currentSuggestions が前回の並びを持ったままで、
        // 「いま何が候補なのか」を外から見ると嘘の答えが返っていた
        currentSuggestions = [];
        suggestIndex = -1;
        // 支援技術へ「候補は閉じた」と伝える。付けっぱなしだと開いていると読まれ続ける
        els.query.setAttribute('aria-expanded', 'false');
        els.query.removeAttribute('aria-activedescendant');
    }

    // 候補一覧は listbox / option として組む。role が無いと支援技術には
    // ただの div の山にしか見えず、「何件出ていて、いま何番目を選んでいるか」が届かない
    // 候補の意味付けに使う文脈（この文で使っている表と列）。
    // showSuggestions が組み立て、renderSuggestBox が読む
    let suggestCtx = { tables: new Set(), columns: new Set(), columnType: Object.create(null) };

    function renderSuggestBox() {
        // 種別（表 / 列 / 関数 / 語）と、関数なら引数の並びを添える。
        // 以前は素の文字列が並ぶだけで、`FORMAT` が関数なのか列なのかも、
        // 引数が何個要るのかも判らなかった
        const describe = (w) => (typeof luminaDescribeSuggestion === 'function')
            ? luminaDescribeSuggestion(w, suggestCtx) : { kind: '', hint: '' };
        els.suggestBox.innerHTML = currentSuggestions.map((s, i) => {
            const d = describe(s);
            const on = i === suggestIndex;
            return `<div id="suggestOpt${i}" role="option" aria-selected="${on}"`
                + ` class="px-3 py-1.5 cursor-pointer flex items-baseline gap-2 ${on ? 'bg-blue-100 text-blue-800 font-semibold' : 'hover:bg-gray-50 text-gray-600'}" data-index="${i}">`
                + `<span class="shrink-0">${escapeHtml(s)}</span>`
                + (d.kind ? `<span class="text-[10px] uppercase tracking-wide opacity-80 shrink-0">${escapeHtml(d.kind)}</span>` : '')
                + (d.hint ? `<span class="text-[11px] opacity-70 truncate ml-auto">${escapeHtml(d.hint)}</span>` : '')
                + `</div>`;
        }).join('');
        // 確定のしかたは**画面のどこにも書いていなかった**。
        // Tab で入る・↑↓ で選ぶ・Esc で閉じる、を候補の足元に置く。
        // 箱は縦に流れるので、下端へ貼り付けて常に見えるようにする
        els.suggestBox.insertAdjacentHTML('beforeend',
            `<div class="sticky bottom-0 bg-gray-50 border-t border-gray-200 px-3 py-1 text-[11px] text-gray-500 flex gap-3">`
            + `<span>${escapeHtml(i18nT('Tab で入れる'))}</span>`
            + `<span>${escapeHtml(i18nT('↑↓ で選ぶ'))}</span>`
            + `<span>${escapeHtml(i18nT('Esc で閉じる'))}</span>`
            + `</div>`);
        if (suggestIndex >= 0) els.query.setAttribute('aria-activedescendant', `suggestOpt${suggestIndex}`);
        else els.query.removeAttribute('aria-activedescendant');
    }

    // force=true は「利用者が明示的に候補を求めた」とき（Ctrl+Space）。
    // 打ちながらの自動表示は 1 文字以上を要るままにする（毎キーで全件は邪魔）
    // カーソルの直前が「名前を置く場所」か。
    // FROM / JOIN / INTO / UPDATE / TABLE の直後は表、
    // WHERE / AND / OR / ON / SELECT / BY / SET の直後は列が来る
    const NAME_SLOT_RE = /\b(from|join|into|update|table|where|and|or|on|select|by|set|having|using)\s+$/i;
    function atNameSlot() {
        try {
            const caret = els.query.selectionStart;
            if (caret !== els.query.selectionEnd) return false;
            return NAME_SLOT_RE.test(els.query.value.slice(0, caret));
        } catch (e) { return false; }
    }

    function showSuggestions(force) {
        let wordInfo = getCurrentWord();
        // 語の切れ目（空白の直後）では getCurrentWord() が null を返す。
        // 明示的に求められたときは、カーソル位置の「空の語」として扱う
        if (!wordInfo && force) {
            const caret = els.query.selectionStart;
            wordInfo = { qualifier: null, word: '', start: caret, end: caret };
        }
        // 修飾子付き（`u.`）は語が空でも候補を出す。素の語は 1 文字以上必要。
        //
        // ただし **求められたときは空でも出す**。以前はここで必ず隠していたので、
        // `SELECT ` の直後に「この文でどんな列が使えるのか」を尋ねる手段が無く、
        // 当たりを付けて 1 文字打つしかなかった（列名を知らないと引けない補完）
        if (!wordInfo || (!wordInfo.qualifier && wordInfo.word.length < 1 && !force)) {
            hideSuggestions();
            return;
        }
        const lowerWord = wordInfo.word.toLowerCase();
        const tblMap = statementTableMap();
        let pool;
        if (wordInfo.qualifier) {
            // `alias.` / `table.` の後ろは、その表の列だけを出す
            const t = tblMap[wordInfo.qualifier.toLowerCase()] || wordInfo.qualifier.toLowerCase();
            pool = db.tables[t] ? db.tables[t].getColumnNames() : [];
        } else {
            // 修飾子なし: この文で使っている表の列 → 表名 → キーワードの順に並べる。
            // 以前はキーワードと全表の全列をまとめて並べていたため、無関係な表の列が
            // 先に来て本当に欲しい名前が 10 件の枠から押し出されていた
            const ctxCols = [];
            Object.keys(tblMap).forEach(a => {
                const t = tblMap[a];
                if (db.tables[t]) db.tables[t].getColumnNames().forEach(c => ctxCols.push(c));
            });
            const tableNames = Object.keys(db.tables).filter(t => !t.startsWith('__'));
            // 直前の節を見て候補の種類を絞る。
            // FROM / JOIN / INTO / UPDATE の直後に来られるのは表名だけなので、
            // そこへキーワードを混ぜない。`FROM us` に USING / USER / USER_VERSION が
            // 並んで、本命の users が埋もれていた
            pool = expectsTableName(wordInfo.start)
                ? tableNames
                : [...ctxCols, ...tableNames, ...keywords];
        }
        // 種別を出すための文脈を控える（renderSuggestBox が読む）
        suggestCtx = { tables: new Set(), columns: new Set(), columnType: Object.create(null) };
        Object.keys(db.tables).forEach(t => { if (!t.startsWith('__')) suggestCtx.tables.add(t); });
        Object.keys(tblMap).forEach(a => {
            const t = db.tables[tblMap[a]];
            if (!t) return;
            t.getColumnNames().forEach(c => {
                suggestCtx.columns.add(c);
                if (!suggestCtx.columnType[c]) suggestCtx.columnType[c] = (t.colTypes && t.colTypes[c]) || '';
            });
        });
        currentSuggestions = [...new Set(pool)]
            .filter(s => s.toLowerCase().startsWith(lowerWord) && s.toLowerCase() !== lowerWord)
            .slice(0, 20);

        if (currentSuggestions.length === 0) {
            hideSuggestions();
            return;
        }

        // 既定は「未選択」。0 にしておくと素の Enter が改行ではなく確定になり、
        // 語の途中で改行が打てなくなる。↑↓ で選んだときだけ Enter が効く
        suggestIndex = -1;
        els.query.setAttribute('aria-expanded', 'true');

        // Calculate coordinate using dummy span
        const textBefore = els.query.value.slice(0, wordInfo.start);
        els.hl.innerHTML = textBefore.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '<span id="caret-pos" class="inline-block w-px"></span>';
        const caretSpan = document.getElementById('caret-pos');
        if (caretSpan) {
            let top = caretSpan.offsetTop + 20 - els.query.scrollTop;
            let left = caretSpan.offsetLeft - els.query.scrollLeft;
            if (top > els.query.clientHeight - 80) top -= 100; // prevent overflow

            els.suggestBox.style.top = `${top}px`;
            els.suggestBox.style.left = `${left}px`;
            els.suggestBox.classList.remove('hidden');
            renderSuggestBox();
        }
        updateHighlight(); // restore syntax highlighting
    }

    function insertSuggestion(word) {
        const wordInfo = getCurrentWord();
        if (wordInfo) {
            const val = els.query.value;
            const newVal = val.slice(0, wordInfo.start) + word + val.slice(wordInfo.end);
            setQueryValue(newVal);
            els.query.selectionStart = els.query.selectionEnd = wordInfo.start + word.length;
        }
        hideSuggestions();
    }

    els.suggestBox.addEventListener('click', (e) => {
        // 候補 1 件は span を数個持つようになったので、data-index を持つ祖先まで遡る
        // （e.target.closest('div') だと中の span で止まって何も起きない）
        const div = e.target.closest('[data-index]');
        if (div && div.dataset.index !== undefined) {
            insertSuggestion(currentSuggestions[div.dataset.index]);
            els.query.focus();
        }
    });

    els.query.addEventListener('blur', () => setTimeout(hideSuggestions, 200));

    // --- クエリ履歴 (localStorage 永続化 / Ctrl+↑↓ で巡回) ---
    // 履歴には SQL がそのまま残る＝値もそのまま残るので、表と同じ扱い
    // （暗号化した IndexedDB）にする。'luminadb_query_history' は旧版の平文の置き場で、
    // 起動時に引き取って消す
    const HISTORY_STORE = 'query_history';
    const HISTORY_LEGACY_KEY = 'luminadb_query_history';
    const HISTORY_MAX = 50;
    let historyIndex = -1; // -1 = 履歴外（現在の入力）
    let historyDraft = '';

    // 記録そのもの（{ sql, at }）。旧版が残した文字列の配列も受け取る
    function loadQueryHistoryEntries() {
        const v = luminaSecretPeek(HISTORY_STORE);
        if (!Array.isArray(v)) return [];
        return v.map(x => (typeof x === 'string' ? { sql: x, at: null } : x))
                .filter(x => x && typeof x.sql === 'string');
    }
    // SQL だけの配列。パレットや Ctrl+↑↓ はこちらを使う
    function loadQueryHistory() {
        return loadQueryHistoryEntries().map(x => x.sql);
    }
    // 読めた時点で履歴パネルを描き直す（開いていなければ何もしない）
    luminaSecretLoad(HISTORY_STORE, HISTORY_LEGACY_KEY, []).then(() => {
        try { if (typeof renderHistoryList === 'function') renderHistoryList(); } catch (e) { /* まだ描けない */ }
    });

    // 実行したクエリを履歴へ積む（重複は最新位置へ移動、最大50件）
    function pushQueryHistory(sql) {
        historyIndex = -1;
        if (isTesting) return;
        try {
            // 「いつ実行したか」も残す。
            // 文字列だけを積んでいたので、一覧は SQL が並ぶだけで、
            // どれがさっきのものかを時刻から辿れなかった。
            // 古い置き場（文字列の配列）はそのまま読めるようにしてある
            const h = loadQueryHistoryEntries().filter(x => x.sql !== sql);
            h.push({ sql, at: Date.now() });
            while (h.length > HISTORY_MAX) h.shift();
            luminaSecretSave(HISTORY_STORE, h);
        } catch (e) { /* 置き場が使えない環境では履歴なしで続行 */ }
    }

    // 開くたびに描き直す（起動時の中身が固まって出ていた）
    (function bindHistoryOpen() {
        const m = document.getElementById('historyModal');
        if (m) m.addEventListener('lumina:modalopen', () => {
            try { renderHistoryList(); } catch (e) { /* まだ描けなければ次回に任せる */ }
        });
    })();

    // dir: -1 = 過去へ / +1 = 新しい方へ（履歴の先を越えると編集中の下書きに戻る）
    // ============================================================================
    // クエリ履歴パネル: Ctrl+↑↓ の巡回だけでは「少し前に書いたあの1文」に戻れないので、
    // 検索して読み込み・実行できる一覧を用意する
    // ============================================================================
    function renderHistoryList() {
        const list = document.getElementById('historyList');
        // 全角で打っても当たるようにする。
        // 大文字小文字だけ畳んでいたので、`ＳＥＬＥＣＴ` では何も出なかった
        const fold = (s) => String(s).normalize('NFKC').toLowerCase();
        const q = fold((document.getElementById('historySearch').value || '').trim());
        // 新しいものを上に出す
        const all = loadQueryHistoryEntries().slice().reverse();
        const items = q === '' ? all : all.filter(x => fold(x.sql).includes(q));
        document.getElementById('historyCount').textContent = q === ''
            ? `(${all.length})`
            : `(${items.length} / ${all.length})`;
        list.innerHTML = '';
        if (items.length === 0) {
            list.innerHTML = `<div class="text-sm text-gray-500 text-center py-10">${all.length === 0 ? i18nT('履歴はまだありません。') : i18nT('一致する履歴がありません。')}</div>`;
            return;
        }
        items.forEach(rec => {
            const sql = rec.sql;
            const row = document.createElement('div');
            row.className = 'flex items-start gap-2 py-2 group';
            const btn = document.createElement('button');
            // 高さ 16px の帯だったので、行そのものを掴めるようにする
            btn.className = 'flex-1 text-left font-mono text-xs text-gray-700 hover:text-blue-700 whitespace-pre-wrap break-all py-1 rounded hover:bg-gray-50';
            btn.textContent = sql;   // textContent 経由なのでエスケープ不要
            // いつ実行したか。記録の無い旧版のぶんは出さない
            if (rec.at) {
                const when = document.createElement('span');
                when.className = 'shrink-0 text-[11px] text-gray-500 font-sans tabular-nums pt-1';
                const d = new Date(rec.at);
                when.textContent = d.toLocaleTimeString();
                when.title = d.toLocaleString();
                row.appendChild(when);
            }
            btn.addEventListener('click', () => {
                setQueryValue(sql);
                closeModal('historyModal');
                els.query.focus();
            });
            const run = document.createElement('button');
            run.className = 'shrink-0 text-xs border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-700 px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity';
            run.textContent = i18nT('実行');
            run.addEventListener('click', () => {
                setQueryValue(sql);
                closeModal('historyModal');
                runQuery();
            });
            row.appendChild(btn);
            row.appendChild(run);
            list.appendChild(row);
        });
    }

    document.getElementById('openHistoryBtn').addEventListener('click', () => {
        document.getElementById('historySearch').value = '';
        renderHistoryList();
        document.getElementById('historySearch').focus();
    });
    document.getElementById('historySearch').addEventListener('input', renderHistoryList);
    document.getElementById('historyClearBtn').addEventListener('click', () => {
        try { luminaSecretSave(HISTORY_STORE, []); } catch (e) { /* 置き場が無効な環境 */ }
        historyIndex = -1;
        renderHistoryList();
    });

    function navigateHistory(dir) {
        const h = loadQueryHistory();
        if (h.length === 0) return;
        if (historyIndex === -1) {
            if (dir > 0) return;
            historyDraft = els.query.value;
            historyIndex = h.length - 1;
        } else {
            historyIndex += dir;
            if (historyIndex >= h.length) {
                historyIndex = -1;
                setQueryValue(historyDraft);
                return;
            }
            if (historyIndex < 0) historyIndex = 0;
        }
        setQueryValue(h[historyIndex]);
    }

    // --- Undo / Redo ---
    let undoStack = [];
    let redoStack = [];
    let saveTimeout;

    // 取り消し履歴の上限。1 段ごとに本文まるごとの写しを持つので、
    // 上限が無いと長く書き続けたぶんだけ際限なく増える（20KB の SQL を 1 時間
    // 触り続けると 100MB 規模。タブは 12 枚まで持てるのでそのぶん掛かる）。
    // 200 段あれば手で戻す範囲は十分に覆う
    const UNDO_MAX = 200;

    function saveQueryState() {
        if (isTesting) return;
        const val = els.query.value;
        if (undoStack.length === 0 || undoStack[undoStack.length - 1] !== val) {
            undoStack.push(val);
            if (undoStack.length > UNDO_MAX) undoStack.splice(0, undoStack.length - UNDO_MAX);
            redoStack = [];
        }
    }

    // ============================================================================
    // エディタタブ: 複数のクエリを並行して書き溜める（商用クライアントと同じ操作体系）。
    //   ・タブごとに本文と undo/redo 履歴を持つ
    //   ・localStorage へ保存し、リロードしても書きかけが残る
    //   ・ラベルは SQL から自動生成（ダブルクリックで手動命名も可）
    // ============================================================================
    // 初回だけエディタへ置くお手本。サンプルの 3 表が全部登場し、
    // 結合・別名・並べ替え・件数制限がひと目で判る短さにしてある。
    // 別名は英語のままにする（英語表示の利用者にも同じ例が読めるように）。
    // 言語に合わせるのは先頭の案内だけ
    // 初回に入っている 1 文。
    //
    // ここは長らく 3 表の JOIN だった。動く見本としては良いが、**初めて開いた人が
    // 最初に読む 6 行**としては重い（別名・ON・2 つの JOIN を一度に読ませる）。
    // 簡単な 1 文にして、JOIN の見本は初回の帯の「見本で試す」へ移した。
    // そちらは押せば実行まで進むので、読む前に動くものが見られる
    function firstRunSql() {
        return [
            i18nT('-- 実行（Ctrl + Enter）で、下に結果が出ます。'),
            i18nT('-- 左の一覧から表をクリックすると、その表がここに入ります。'),
            'SELECT * FROM orders;'
        ].join('\n');
    }

    // タブの中身は「いま書いている SQL」そのもの。履歴と同じ理由で暗号化する
    const TABS_STORE = 'editor_tabs';
    const TABS_LEGACY_KEY = 'luminadb_editor_tabs';
    const TABS_MAX = 12;
    let tabs = [];
    let activeTabId = null;
    let tabSeq = 0;

    // SQL から短いタブ名を作る（'SELECT users' 等）。空なら 'Untitled'
    function deriveTabName(sql) {
        // 先頭のコメント行は名前にしない（初回のお手本が
        // 「-- 実行（Ctrl + Enter」というタブ名になっていた）
        const body = String(sql || '')
            .split('\n')
            .filter(l => !/^\s*--/.test(l))
            .join('\n');
        const t = body.trim().replace(/\s+/g, ' ');
        if (t === '') return 'Untitled';
        const vm = t.match(/^([a-zA-Z_]+)/);
        if (!vm) return t.slice(0, 18);
        const verb = vm[1].toUpperCase();
        // UPDATE / MERGE は動詞の直後が対象表。その他は FROM / INTO / TABLE 等の後ろを見る
        const direct = t.match(/^(?:update|merge\s+into|merge)\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
        const kw = direct ? null : t.match(/\b(?:from|into|table|view|index)\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
        const target = direct ? direct[1] : (kw ? kw[1] : null);
        if (target) return `${verb} ${target}`.slice(0, 22);
        // 対象の表が無い文（`SELECT 1 + 1`、`PRAGMA ...` など）は動詞だけになり、
        // 3 枚並ぶと全部「SELECT」になっていた。動詞の後ろを少し添える
        const rest = t.slice(verb.length).trim();
        return (rest ? `${verb} ${rest}` : verb).slice(0, 22);
    }

    const activeTab = () => tabs.find(t => t.id === activeTabId) || null;

    // 同じ名前になった札に連番を振る。
    // 名前は「動詞＋表名」で作るので、同じ表を 8 枚開くと
    // 全部「SELECT users」になり、札としての用を成していなかった。
    // 自分で名前を付けた札（custom）はそのまま
    function disambiguateTabNames() {
        const seen = new Map();
        tabs.forEach(t => {
            if (t.custom) return;
            const base = t.name.replace(/\s\(\d+\)$/, '');
            const n = (seen.get(base) || 0) + 1;
            seen.set(base, n);
            t.name = n === 1 ? base : `${base} (${n})`;
        });
        // 1 枚しか無い名前からは連番を外す（後ろの札を閉じたとき）
        const count = new Map();
        tabs.forEach(t => { if (!t.custom) { const b = t.name.replace(/\s\(\d+\)$/, ''); count.set(b, (count.get(b) || 0) + 1); } });
        tabs.forEach(t => { if (!t.custom && count.get(t.name.replace(/\s\(\d+\)$/, '')) === 1) t.name = t.name.replace(/\s\(\d+\)$/, ''); });
    }

    // 現在の入力をタブへ反映して保存する（input イベントが飛ばない
    // プログラム由来の書き換え — 履歴読込・整形・Clear などから呼ぶ）
    function touchActiveTab() {
        if (tabs.length === 0) return;
        syncActiveTab();
        renderTabs();
        persistTabs();
    }

    function persistTabs() {
        if (isTesting) return;
        try {
            luminaSecretSave(TABS_STORE, {
                activeTabId,
                tabs: tabs.map(t => ({ id: t.id, name: t.name, custom: !!t.custom, sql: t.sql }))
            });
        } catch (e) { /* 置き場が使えない環境ではセッション限りで続行 */ }
    }

    // 現在の入力内容と undo/redo を、いま開いているタブへ書き戻す
    // rename を偽にすると本文だけ書き戻して名前は据え置く。
    //
    // 打鍵のたび（400ms ごと）に deriveTabName を当て直していたので、
    // `SELECT * FROM users` と打つあいだタブ名は
    // 'S' → 'SE' → … → 'SELECT' → 'SELECT users' と目の前で変わり続けていた。
    // 名前が動くと、いま何枚目のどれを書いているのかを目で追えなくなる。
    // 名前を決め直すのは「区切りがついたとき」— 実行・タブ切替・離脱・
    // プログラムからの流し込み — に限る
    function syncActiveTab(rename = true) {
        // 札ごとに行数が違う。切り替えたら編集欄の高さも合わせ直す
        if (typeof luminaAutoFitEditor === 'function') setTimeout(luminaAutoFitEditor, 0);
        const t = activeTab();
        if (!t) return;
        t.sql = els.query.value;
        t.undoStack = undoStack;
        t.redoStack = redoStack;
        if (rename && !t.custom) t.name = deriveTabName(t.sql);
    }

    // 区切りのついたところで名前を確定する（実行時に query-runner が呼ぶ）
    function commitTabName() {
        const t = activeTab();
        if (!t || t.custom) return;
        t.sql = els.query.value;
        const next = deriveTabName(t.sql);
        if (next === t.name) return;
        t.name = next;
        renderTabs();
        persistTabs();
        if (typeof refreshDocumentTitle === 'function') refreshDocumentTitle();
    }
    window.luminaCommitTabName = commitTabName;
    // ブラウザのタブ名に添える見出し（js/ui/state.js が読む）
    window.luminaActiveTabName = () => { const t = activeTab(); return t ? t.name : ''; };

    function renderTabs() {
        const wrap = document.getElementById('editorTabs');
        if (!wrap) return;
        disambiguateTabNames();
        wrap.setAttribute('role', 'tablist');
        wrap.setAttribute('aria-label', i18nT('エディタタブ'));
        wrap.innerHTML = '';
        // 仮引数は tab（i18nT と紛れないよう t を避ける）
        tabs.forEach((tab, i) => {
            const on = tab.id === activeTabId;
            const el = document.createElement('div');
            el.className = 'shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-t border-b-2 text-xs cursor-pointer select-none transition-colors '
                + (on ? 'bg-white border-blue-500 text-gray-800 font-medium shadow-sm'
                      : 'bg-gray-50 border-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-700');
            el.dataset.tabId = tab.id;
            // タブは div のままだが、tablist / tab として宣言してキーボードから
            // 選べるようにする。以前は閉じる × だけが button で focusable という
            // 非対称で、「閉じられるのに選べない」状態だった（Alt+1..9 のみ）。
            // 選択中のタブだけを Tab 順に入れる（一般的な tablist の作法）
            el.setAttribute('role', 'tab');
            el.setAttribute('aria-selected', on ? 'true' : 'false');
            el.tabIndex = on ? 0 : -1;
            el.title = i18nT('{0}{1} — ダブルクリック（または F2）で名前を変更', tab.name, i < 9 ? ` (Alt+${i + 1})` : '');
            const label = document.createElement('span');
            label.className = 'truncate max-w-[10rem]';
            label.textContent = tab.name;
            el.appendChild(label);
            if (tabs.length > 1) {
                const x = document.createElement('button');
                x.className = 'text-gray-500 hover:text-red-600 leading-none w-6 h-6 grid place-items-center rounded hover:bg-gray-200/70 shrink-0';
                x.textContent = '×';
                x.title = i18nT('「{0}」を閉じる', tab.name);
                x.setAttribute('aria-label', x.title);
                x.dataset.closeId = tab.id;
                el.appendChild(x);
            }
            wrap.appendChild(el);
        });
    }

    // タブを切り替える（現在の内容を保存してから、対象タブの内容を復元する）
    function selectTab(id) {
        if (id === activeTabId) return;
        const target = tabs.find(t => t.id === id);
        if (!target) return;
        clearTimeout(saveTimeout);
        syncActiveTab();
        activeTabId = id;
        undoStack = target.undoStack && target.undoStack.length > 0 ? target.undoStack : [target.sql];
        redoStack = target.redoStack || [];
        els.query.value = target.sql;
        updateHighlight();
        renderTabs();
        persistTabs();
        if (typeof refreshDocumentTitle === 'function') refreshDocumentTitle();
        scrollActiveTabIntoView();
        els.query.focus();
    }

    // 選んだ札を見える位置へ送る。
    // 12 枚まで開けるのに横スクロールは手で送るしかなく、
    // Alt+3 で切り替えても画面外のままだった（どれが選ばれているか見えない）
    function scrollActiveTabIntoView() {
        const wrap = document.getElementById('editorTabsWrap');
        const el = wrap && wrap.querySelector(`[data-tab-id="${activeTabId}"]`);
        if (!wrap || !el) return;
        const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
        if (r.left < w.left) wrap.scrollLeft -= (w.left - r.left) + 8;
        else if (r.right > w.right) wrap.scrollLeft += (r.right - w.right) + 8;
    }

    function addTab(sql) {
        if (tabs.length >= TABS_MAX) { showToast(i18nT('タブは最大 {0} 枚までです。', TABS_MAX), true); return; }
        clearTimeout(saveTimeout);
        syncActiveTab();
        const t = { id: ++tabSeq, name: deriveTabName(sql), custom: false, sql: sql || '', undoStack: [sql || ''], redoStack: [] };
        tabs.push(t);
        activeTabId = t.id;
        undoStack = t.undoStack;
        redoStack = [];
        els.query.value = t.sql;
        updateHighlight();
        renderTabs();
        persistTabs();
        els.query.focus();
    }

    function closeTab(id) {
        if (tabs.length <= 1) return;
        const i = tabs.findIndex(t => t.id === id);
        if (i === -1) return;
        const wasActive = tabs[i].id === activeTabId;
        tabs.splice(i, 1);
        if (wasActive) {
            const next = tabs[Math.min(i, tabs.length - 1)];
            activeTabId = next.id;
            undoStack = next.undoStack && next.undoStack.length > 0 ? next.undoStack : [next.sql];
            redoStack = next.redoStack || [];
            els.query.value = next.sql;
            updateHighlight();
        }
        renderTabs();
        persistTabs();
    }

    function renameTab(id) {
        const tab = tabs.find(x => x.id === id);
        if (!tab) return;
        // 検査は同期で呼ぶので、そのときだけ従来どおり prompt を通す
        const ask = (typeof isTesting !== 'undefined' && isTesting)
            ? Promise.resolve(window.prompt(i18nT('タブ名'), tab.name))
            : luminaAskName(i18nT('タブ名'), tab.name);
        ask.then((name) => applyTabName(tab, name));
    }

    function applyTabName(tab, name) {
        if (name === null) return;
        const trimmed = name.trim();
        if (trimmed === '') { tab.custom = false; tab.name = deriveTabName(tab.sql); }
        else { tab.custom = true; tab.name = trimmed.slice(0, 40); }
        renderTabs();
        persistTabs();
    }

    // 置き場が非同期になったので、読めるまでは「初回起動と同じ」画面を出し、
    // 読めた時点で書きかけへ差し替える。差し替えは、利用者がまだ何も打っていない
    // ときだけ行う（打ち始めていたらそれを消さない）
    function initTabs(saved) {
        if (saved && Array.isArray(saved.tabs) && saved.tabs.length > 0) {
            tabs = saved.tabs.slice(0, TABS_MAX).map(t => ({
                id: ++tabSeq,
                name: typeof t.name === 'string' && t.name !== '' ? t.name : deriveTabName(t.sql),
                custom: !!t.custom,
                sql: typeof t.sql === 'string' ? t.sql : '',
                undoStack: [typeof t.sql === 'string' ? t.sql : ''],
                redoStack: []
            }));
            // 保存時の activeTabId は採番し直した id と対応しないため、位置で復元する
            const idx = Math.max(0, (saved.tabs || []).findIndex(t => t.id === saved.activeTabId));
            activeTabId = tabs[Math.min(idx, tabs.length - 1)].id;
        } else {
            // 初回起動。
            //
            // 何も無い状態で開くと、空のエディタと 40 個ほどのボタンだけが出て、
            // いちばん大きい「実行」を押しても（空文なので）無反応だった。
            // 500 以上の構文・ER 図・列プロファイル・ワーカー実行があるのに、
            // 入口がどこにも示されない。
            //
            // サンプル 3 表を結合する 1 文を置いておく。押すだけで結果グリッド・
            // 編集可バッジ・件数・実行時間の意味が同時に伝わる。
            // 保存済みのタブがあるときは触らない（2 回目以降は出ない）
            const cur = els.query.value || firstRunSql();
            tabs = [{ id: ++tabSeq, name: deriveTabName(cur), custom: false, sql: cur, undoStack: [cur], redoStack: [] }];
            activeTabId = tabs[0].id;
        }
        const act = activeTab();
        els.query.value = act.sql;
        undoStack = act.undoStack;
        redoStack = [];
        updateHighlight();
        renderTabs();
    }

    document.getElementById('editorTabs').addEventListener('click', (e) => {
        const closeBtn = e.target.closest('[data-close-id]');
        if (closeBtn) { e.stopPropagation(); closeTab(Number(closeBtn.dataset.closeId)); return; }
        const tab = e.target.closest('[data-tab-id]');
        if (tab) selectTab(Number(tab.dataset.tabId));
    });
    document.getElementById('editorTabs').addEventListener('dblclick', (e) => {
        const tab = e.target.closest('[data-tab-id]');
        if (tab) renameTab(Number(tab.dataset.tabId));
    });
    // キーボードでのタブ操作: ← → で移動、Enter/Space で選択、
    // F2 で名前の変更、Delete で閉じる。
    // 名前の変更はダブルクリック専用だったので F2 を足した
    document.getElementById('editorTabs').addEventListener('keydown', (e) => {
        const tab = e.target.closest && e.target.closest('[data-tab-id]');
        if (!tab) return;
        const id = Number(tab.dataset.tabId);
        const idx = tabs.findIndex(t => t.id === id);
        const focusTab = (i) => {
            const t = tabs[(i + tabs.length) % tabs.length];
            if (!t) return;
            selectTab(t.id);
            const el = document.querySelector(`#editorTabs [data-tab-id="${t.id}"]`);
            if (el) el.focus();
        };
        if (e.key === 'ArrowRight') { e.preventDefault(); focusTab(idx + 1); return; }
        if (e.key === 'ArrowLeft')  { e.preventDefault(); focusTab(idx - 1); return; }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectTab(id); els.query.focus(); return; }
        if (e.key === 'F2') { e.preventDefault(); renameTab(id); return; }
        if (e.key === 'Delete') { e.preventDefault(); closeTab(id); }
    });
    document.getElementById('tabAddBtn').addEventListener('click', () => addTab(''));

    function setQueryValue(val) {
        els.query.value = val;
        updateHighlight();
        saveQueryState();
        touchActiveTab();
        // input イベントは飛ばないので、それを待っている表示はここから起こす。
        // 忘れるとパラメータの帯が前のクエリのまま残る（消えない入力欄が出る）
        if (typeof renderParamBar === 'function') renderParamBar();
    }

    // ------------------------------------------------------------------
    // 画面の別の場所（Help の Use / サイドバーの表 / ER 図 / 列プロファイル）から
    // SQL をエディタへ流し込む共通の入口。
    //
    // 以前はどれも setQueryValue で**書きかけを黙って上書き**していた。
    // Ctrl+Z で戻せはするが、そう案内する場所がどこにも無く、
    // 「消えた」としか見えなかった。
    //
    // 人が打った内容が残っているときは、潰さずに新しいタブで開く。
    // 表を続けて選ぶような操作でタブが増え続けないよう、
    // 「この仕組みが入れた内容のまま触られていない」場合は同じタブを使い回す
    // ------------------------------------------------------------------
    let editorContentIsGenerated = true;   // 起動直後の空/復元内容は守る対象ではない
    // opts.quiet: 呼んだ側が自前で説明を出すときは、こちらの汎用の知らせを止める
    // （「新しいタブで開きました。」が先に出て、肝心の説明が後ろへ回っていた）
    function loadIntoEditor(sql, opts) {
        const quiet = !!(opts && opts.quiet);
        const cur = els.query.value.trim();
        const mine = editorContentIsGenerated || cur === '';
        if (mine || tabs.length >= TABS_MAX) {
            setQueryValue(sql);
            editorContentIsGenerated = true;
            if (!mine && !quiet) showToast(i18nT('エディタの内容を置き換えました（Ctrl+Z で戻せます）。'));
            return;
        }
        addTab(sql);
        editorContentIsGenerated = true;
        if (!quiet) showToast(i18nT('新しいタブで開きました。'));
    }
    // 人が打った瞬間から「守る対象」に変わる
    els.query.addEventListener('input', () => {
        editorContentIsGenerated = false;
        // 直したそばから赤い波線が残っていると、直っていないように見える。
        // 位置は文字数で持っているので、1 文字打っただけでもうずれている
        if (sqlErrorRange) sqlErrorRange = null;
    });

    // カーソル位置へテキストを挿入する（サイドバーのカラム名クリック等から使う）。
    // 直前が識別子文字なら区切りの空白を足し、挿入後はカーソルを末尾へ送る
    function insertAtCursor(text) {
        const el = els.query;
        const pos = el.selectionStart === null ? el.value.length : el.selectionStart;
        const end = el.selectionEnd === null ? pos : el.selectionEnd;
        const before = el.value.slice(0, pos);
        const sep = (before !== '' && /[a-zA-Z0-9_.]$/.test(before)) ? ' ' : '';
        const ins = sep + text;
        el.value = before + ins + el.value.slice(end);
        el.selectionStart = el.selectionEnd = pos + ins.length;
        updateHighlight();
        saveQueryState();
        touchActiveTab();
        el.focus();
    }

    // カーソル位置を含む 1 文だけを切り出す（商用クライアントの
    // 「カーソル位置の文を実行」相当）。';' 区切りで、文字列リテラル内は無視する。
    // 見つからなければ null を返す（呼び出し側は全文実行へ落とす）
    function statementAtCursor(text, caret) {
        if (!text || text.trim() === '') return null;
        const bounds = [];
        let start = 0, inStr = false, quote = '';
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (inStr) {
                if (c === '\\') { i++; continue; }
                if (c === quote) {
                    // '' / "" は引用符のエスケープなので閉じたと見なさない
                    if (text[i + 1] === quote) { i++; continue; }
                    inStr = false;
                }
                continue;
            }
            if (c === "'" || c === '"') { inStr = true; quote = c; continue; }
            if (c === ';') { bounds.push([start, i]); start = i + 1; }
        }
        bounds.push([start, text.length]);
        const pos = Math.max(0, Math.min(caret === null || caret === undefined ? text.length : caret, text.length));
        // カーソルがちょうど ';' の直後にある場合は「直前の文」を選ぶのが自然
        for (const [s, e] of bounds) {
            if (pos >= s && pos <= e) {
                const seg = text.slice(s, e).trim();
                if (seg !== '') return seg;
            }
        }
        // 空セグメント上にいるときは前方の直近の非空文を返す
        for (let i = bounds.length - 1; i >= 0; i--) {
            const seg = text.slice(bounds[i][0], bounds[i][1]).trim();
            if (seg !== '' && bounds[i][0] <= pos) return seg;
        }
        return null;
    }

    // まずは書きかけ無しで立ち上げ（初回起動と同じ画面）、
    // 暗号化した置き場が読めた時点で前回の続きへ差し替える。
    // 読み込みは数 ms だが、そのあいだに打ち始めていたらそれを優先する
    initTabs(null);
    luminaSecretLoad(TABS_STORE, TABS_LEGACY_KEY, null).then(saved => {
        if (!saved || !Array.isArray(saved.tabs) || saved.tabs.length === 0) return;
        const typed = els.query.value;
        const untouched = tabs.length === 1 && (typed === '' || typed === firstRunSql());
        if (!untouched) return;
        initTabs(saved);
    }).catch(() => { /* 読めなければ初回起動のままで困らない */ });
    saveQueryState();
    updateHighlight();

    els.query.addEventListener('input', () => {
        updateHighlight();
        // 名前が来ると決まっている位置では、1 文字打つのを待たずに出す。
        // `SELECT * FROM ` と打った時点で表の一覧が欲しいのに、
        // 候補は「語の頭が 1 文字以上」でしか出ていなかった
        showSuggestions(atNameSlot());
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
            saveQueryState();
            // 入力が落ち着いたところでタブ本文を書き戻して保存する。
            // 名前はここでは変えない（打つそばからラベルが動くのを止めた）
            syncActiveTab(false);
            persistTabs();
        }, 400);
    });

    // 編集欄から離れたら名前を決め直す。区切りがついたと見なせる合図
    els.query.addEventListener('blur', () => { commitTabName(); });

    els.query.addEventListener('scroll', () => {
        els.hl.scrollTop = els.query.scrollTop;
        els.hl.scrollLeft = els.query.scrollLeft;
        hideSuggestions();
    });

    els.query.addEventListener('keydown', (e) => {
        // Ctrl+Space / Alt+Space: いま打っている位置で使える名前を出す。
        //
        // 自動表示は 1 文字打たないと出ないので、`SELECT ` の直後に
        // 「この文でどんな列が使えるのか」を尋ねる手段が無かった。
        // 編集器なら Ctrl+Space が当たり前にある操作なので、そこへ割り当てる
        if ((e.ctrlKey || e.altKey) && !e.shiftKey && (e.key === ' ' || e.code === 'Space')) {
            e.preventDefault();
            showSuggestions(true);
            return;
        }
        // 補完ポップアップが開いている間のキー処理。
        //
        // **修飾キー付きは補完へ渡さない**こと。以前は Enter を無条件に奪っていたため、
        // 語の途中で Ctrl+Enter を押すと実行されず、代わりに候補が挿入されて
        // SQL が黙って書き換わっていた（最頻出のショートカットが最頻出の状況で効かない）。
        // Escape だけは修飾キーの有無にかかわらず閉じる意味しか無いので通す
        const plainKey = !e.ctrlKey && !e.metaKey && !e.altKey;
        if (!els.suggestBox.classList.contains('hidden') && currentSuggestions.length > 0) {
            if (e.key === 'Escape') {
                hideSuggestions();
                return;
            }
            if (plainKey && e.key === 'ArrowDown') {
                e.preventDefault();
                // 未選択（-1）からは先頭へ。以降は巡回する
                suggestIndex = (suggestIndex + 1) % currentSuggestions.length;
                renderSuggestBox();
                return;
            }
            if (plainKey && e.key === 'ArrowUp') {
                e.preventDefault();
                suggestIndex = (suggestIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
                renderSuggestBox();
                return;
            }
            // Tab は候補が出ていれば常に確定（未選択なら先頭）。
            // Enter は **↑↓ で明示的に選んだときだけ** 確定する。
            // 既定で先頭を選択済みにしていたため、素の改行が打てなくなっていた
            if (plainKey && (e.key === 'Tab' || (e.key === 'Enter' && suggestIndex >= 0))) {
                e.preventDefault();
                insertSuggestion(currentSuggestions[suggestIndex < 0 ? 0 : suggestIndex]);
                return;
            }
            // ここへ来た Enter は候補未選択の素の改行。補完を畳んでから通す
            if (e.key === 'Enter') hideSuggestions();
        }

        const cmdKey = e.metaKey || e.ctrlKey;
        // エディタタブ: Ctrl+Alt+T 新規 / Ctrl+Alt+W 閉じる / Alt+1..9 で切替。
        // Ctrl+T / Ctrl+W はブラウザ自身が奪うので Alt を足している
        if (cmdKey && e.altKey && e.key.toLowerCase() === 't') {
            e.preventDefault(); addTab(''); return;
        }
        if (cmdKey && e.altKey && e.key.toLowerCase() === 'w') {
            e.preventDefault(); closeTab(activeTabId); return;
        }
        if (e.altKey && !cmdKey && /^[1-9]$/.test(e.key)) {
            const t = tabs[Number(e.key) - 1];
            if (t) { e.preventDefault(); selectTab(t.id); }
            return;
        }
        if (e.key === 'Enter' && cmdKey) {
            e.preventDefault();
            clearTimeout(saveTimeout); saveQueryState();
            // Ctrl+Alt+Enter はワーカーで実行する（画面が固まらず、途中で止められる）。
            // Ctrl+Shift+Enter は既に「全文を実行」なので取らない
            if (e.altKey) { if (typeof runQueryInWorker === 'function') runQueryInWorker(); return; }
            // Ctrl+Enter はカーソル位置の 1 文だけ、Ctrl+Shift+Enter は全文を実行する。
            // 複数文を書き溜めたスクラッチパッドから 1 文ずつ試せるようにするため
            if (e.shiftKey) runQueryFromUi();
            else runQueryFromUi(undefined, true);
            return;
        }
        // Ctrl+↑ / Ctrl+↓: クエリ履歴の巡回
        if (cmdKey && e.key === 'ArrowUp') {
            e.preventDefault();
            navigateHistory(-1);
            return;
        }
        if (cmdKey && e.key === 'ArrowDown') {
            e.preventDefault();
            navigateHistory(1);
            return;
        }
        if (cmdKey && e.key.toLowerCase() === 'z' && !e.shiftKey) {
            e.preventDefault();
            clearTimeout(saveTimeout);
            if (els.query.value !== undoStack[undoStack.length - 1]) redoStack.push(els.query.value);
            else if (undoStack.length > 1) redoStack.push(undoStack.pop());
            if (undoStack.length > 0) { els.query.value = undoStack[undoStack.length - 1]; updateHighlight(); }
        }
        if ((cmdKey && e.key.toLowerCase() === 'y') || (cmdKey && e.key.toLowerCase() === 'z' && e.shiftKey)) {
            e.preventDefault();
            clearTimeout(saveTimeout);
            if (redoStack.length > 0) {
                const val = redoStack.pop();
                undoStack.push(val);
                els.query.value = val;
                updateHighlight();
            }
        }
    });

    document.getElementById('clearBtn').addEventListener('click', () => { setQueryValue(''); els.query.focus(); });

    // Format ボタン / Ctrl+Shift+F: 現在のクエリを整形して置き換える
    function applyFormat() {
        const cur = els.query.value;
        if (!cur.trim()) return;
        clearTimeout(saveTimeout); saveQueryState();
        setQueryValue(formatSql(cur));
        els.query.focus();
    }
    document.getElementById('formatBtn').addEventListener('click', applyFormat);
    els.query.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
            e.preventDefault();
            applyFormat();
        }
        // Ctrl+Shift+E: 実行せずに実行計画だけ見る
        if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
            e.preventDefault();
            const btn = document.getElementById('explainBtn');
            if (btn) btn.click();
        }
    });

    // ============================================================================
    // エディタと結果ペインの境界（スプリッタ）
    // 従来はエディタの高さが 128px 固定で、長い SQL が数行しか見えなかった。
    // 高さは localStorage に残し、次回起動でも保つ
    // ============================================================================
    (function initSplitter() {
        const splitter = document.getElementById('editorSplitter');
        const box = document.getElementById('editorBox');
        if (!splitter || !box) return;
        const KEY = 'luminadb_editor_height';
        const MIN = 64, MAX_RATIO = 0.7;
        const clamp = (h) => Math.max(MIN, Math.min(Math.round(window.innerHeight * MAX_RATIO), Math.round(h)));
        // つまみの名前と値。
        // role="separator" と tabindex=0 だけが付いていたので、
        // 読み上げは「セパレーター」とだけ言い、何を動かすものか・
        // いまどこにあるのかが伝わらなかった（矢印キーは効いていた）
        const MAXH = () => Math.round(window.innerHeight * MAX_RATIO);
        const describe = (h) => {
            splitter.setAttribute('aria-valuemin', String(MIN));
            splitter.setAttribute('aria-valuemax', String(MAXH()));
            splitter.setAttribute('aria-valuenow', String(Math.round(h)));
            splitter.setAttribute('aria-valuetext', i18nT('入力欄の高さ {0} ピクセル', Math.round(h)));
        };
        const apply = (h) => { box.style.height = clamp(h) + 'px'; describe(clamp(h)); };
        splitter.setAttribute('aria-label', i18nT('入力欄と結果の境界。上下キーで高さを変えられます'));
        splitter.setAttribute('title', i18nT('ドラッグ、または上下キーで入力欄の高さを変える（ダブルクリックで既定へ戻す）'));
        splitter.setAttribute('aria-controls', 'editorBox');
        describe(box.getBoundingClientRect().height);
        // 起動時に前回の高さを戻す（localStorage が使えない環境でも落ちないように）
        try {
            const saved = parseInt(localStorage.getItem(KEY) || '', 10);
            if (!isNaN(saved)) apply(saved);
        } catch (err) { /* プライベートモード等では既定の高さのまま */ }

        let dragging = false;
        const onMove = (ev) => {
            if (!dragging) return;
            const y = ev.touches ? ev.touches[0].clientY : ev.clientY;
            apply(y - box.getBoundingClientRect().top);
            ev.preventDefault();
        };
        const onUp = () => {
            if (!dragging) return;
            dragging = false;
            document.body.style.userSelect = '';
            try { localStorage.setItem(KEY, String(parseInt(box.style.height, 10) || MIN)); } catch (err) { /* 保存できなくても動作は続く */ }
        };
        const onDown = (ev) => {
            dragging = true;
            document.body.style.userSelect = 'none';
            ev.preventDefault();
        };
        splitter.addEventListener('mousedown', onDown);
        splitter.addEventListener('touchstart', onDown, { passive: false });
        window.addEventListener('mousemove', onMove);
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('mouseup', onUp);
        window.addEventListener('touchend', onUp);
        // ダブルクリックで既定（8rem）へ戻す
        splitter.addEventListener('dblclick', () => {
            box.style.height = '';
            try { localStorage.removeItem(KEY); } catch (err) { /* 何もしない */ }
            // 覚えていた高さを捨てたので、中身に合わせるほうへ戻る
            if (typeof luminaAutoFitEditor === 'function') luminaAutoFitEditor();
            describe(box.getBoundingClientRect().height);
        });
        // キーボードでも操作できるようにする（矢印で 16px ずつ）
        splitter.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
            ev.preventDefault();
            const cur = box.getBoundingClientRect().height;
            apply(cur + (ev.key === 'ArrowDown' ? 16 : -16));
            try { localStorage.setItem(KEY, String(parseInt(box.style.height, 10) || MIN)); } catch (err) { /* 保存できなくても動作は続く */ }
        });
    })();

    // ============================================================================
    // 編集欄の高さを中身に合わせる / 畳んで結果を広げる
    //
    // 1280x800 の実測で、結果が見えていたのは 308px（画面の 39%）だけだった。
    // 上に積まれているもののうち、いちばん大きいのが編集欄の 208px で、
    // **中身が 3 行でも 208px** だった（clamp(11rem, 26vh, 20rem) の固定）。
    //
    // 自分で高さを決めた人（つまみを動かした人）はそのまま。
    // 決めていない人だけ、行数に合わせる。本文は white-space: pre で
    // 折り返さないので、行数は改行の数そのもの——見積もりが要らない
    // ============================================================================
    (function initEditorAutoFit() {
        const box = document.getElementById('editorBox');
        const ta = document.getElementById('queryInput');
        if (!box || !ta) return;
        const KEY = 'luminadb_editor_height';
        const MIN_LINES = 5;           // これ以下には縮めない（書き始める場所が要る）
        // CSS が与えている既定の高さ。**inline style を入れる前に**測る
        const cssDefault = Math.round(box.getBoundingClientRect().height) || 208;

        const manual = () => {
            try { return !isNaN(parseInt(localStorage.getItem(KEY) || '', 10)); } catch (e) { return false; }
        };
        function contentHeight() {
            const cs = getComputedStyle(ta);
            let lh = parseFloat(cs.lineHeight);
            if (!lh || isNaN(lh)) lh = parseFloat(cs.fontSize) * 1.5;
            const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
            const lines = Math.max(MIN_LINES, String(ta.value || '').split('\n').length);
            // 横に長い行があると横スクロールバーが 1 本出る。そのぶんを足しておく
            const bar = ta.scrollWidth > ta.clientWidth ? 16 : 0;
            return Math.ceil(lines * lh + pad + 2 + bar);
        }
        let collapsed = false;
        function autoFit() {
            if (collapsed || manual()) return;
            const h = Math.min(cssDefault, contentHeight());
            box.style.height = h + 'px';
        }
        window.luminaAutoFitEditor = autoFit;
        window.luminaEditorAutoFitOn = () => !collapsed && !manual();

        // 打つたびに当て直す。行数が変わったときだけ書き込む（毎打鍵の reflow を避ける）
        let lastLines = -1;
        ta.addEventListener('input', () => {
            const n = String(ta.value || '').split('\n').length;
            if (n === lastLines) return;
            lastLines = n;
            autoFit();
        });
        // 札を切り替えたときや、外から読み込んだときにも当てる
        window.addEventListener('resize', autoFit);

        // --- 畳んで結果を広げる ------------------------------------------
        //
        // 長い結果を読んでいるあいだ、書いた SQL は読み返す必要がない。
        // 畳む前の高さは覚えておいて、もう一度押したら戻す
        const btn = document.getElementById('collapseEditorBtn');
        let before = null;
        function setCollapsed(on) {
            collapsed = !!on;
            if (collapsed) {
                before = Math.round(box.getBoundingClientRect().height);
                box.style.height = '2.25rem';
                box.dataset.collapsed = '1';
            } else {
                delete box.dataset.collapsed;
                if (before) box.style.height = before + 'px';
                else box.style.height = '';
                autoFit();
            }
            if (btn) {
                btn.setAttribute('aria-pressed', collapsed ? 'true' : 'false');
                // 名前は「いま押すと何が起きるか」。動くのは入力欄なので、
                // 動くもののほうを言う（前は「⤢ 結果を広く」で、
                // 結果の表示件数が増えるとも読めた）
                btn.textContent = collapsed ? i18nT('⤢ 入力欄を開く') : i18nT('⤢ 入力欄を畳む');
                btn.title = collapsed ? i18nT('入力欄を元の高さへ戻す') : i18nT('入力欄を畳んで、結果の表を広く見る');
            }
        }
        if (btn) btn.addEventListener('click', () => setCollapsed(!collapsed));
        window.luminaCollapseEditor = setCollapsed;
        window.luminaEditorCollapsed = () => collapsed;

        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoFit);
        else autoFit();
    })();

    // 検査（test-suite-v72）と query-runner から触るための入口。
    // 範囲そのものは編集で消えるので、読むときは必ずこの関数越しに取る
    window.luminaSqlErrorRange = () => (sqlErrorRange ? { start: sqlErrorRange.start, end: sqlErrorRange.end } : null);
    window.luminaLocateSqlError = locateSqlError;
    window.luminaFocusSqlError = focusSqlError;
    window.luminaDeriveTabName = deriveTabName;
