    // ============================================================================
    // [DatabaseEngine Core] - コンストラクタ / 初期データ / クエリディスパッチ
    // 各機能メソッドは engine-*.js で prototype 拡張として定義される
    // ============================================================================
    // エンジンバージョン（VERSION() 関数 / SHOW STATUS / 外部APIが参照する）
    var LUMINA_VERSION = '2.0.0';

    // 失敗の**種類**を表す短い印。呼ぶ側が文言を読まずに分岐できるようにする。
    //
    // エラーの文言は 500 か所以上に直書きされていて、そこへコードを埋めて回るのは
    // 全部の文言を書き換えることになる。代わりに、`{error}` を返す境目で
    // 文言から種類を引く。**文言は今までどおり**（他DBと見比べられるように英語で、
    // 何を直せばよいかを名指しする形を保つ）で、印だけが増える。
    //
    // 使う側:
    //     const r = db.query(sql, params);
    //     if (r.errorCode === 'CONSTRAINT_UNIQUE') { ... }
    //
    // 印の付かない失敗は 'OTHER'。**印が無いことに意味を持たせない**こと
    // （分類が増えれば OTHER だったものが別の印になる）
    const LUMINA_ERROR_CODES = [
            [/^Empty query$/i,                                'EMPTY'],
        [/^Cannot bind|^Cannot convert|^Missing value for parameter|^Nested arrays/i, 'BIND'],
        [/^Statement timeout:/i,                          'TIMEOUT'],
            [/read-only mode/i,                               'READ_ONLY'],
            [/^Syntax Error|^Malformed expression|Unexpected token|^Not unique table\/alias|^DISTINCT ON expression/i, 'SYNTAX'],
            [/Table '.*' not found|Table '.*' does not exist/i, 'TABLE_NOT_FOUND'],
            [/Table '.*' already exists/i,                    'TABLE_EXISTS'],
            [/Column '.*' not found/i,                        'COLUMN_NOT_FOUND'],
            [/Column '.*' already exists/i,                   'COLUMN_EXISTS'],
            [/View '.*' not found/i,                          'VIEW_NOT_FOUND'],
            [/Index '.*' not found/i,                         'INDEX_NOT_FOUND'],
            [/(Procedure|Function|Trigger|Sequence) '.*' (?:not found|does not exist)/i, 'ROUTINE_NOT_FOUND'],
            [/PRIMARY KEY constraint failed/i,                'CONSTRAINT_PRIMARY_KEY'],
            [/UNIQUE constraint failed/i,                     'CONSTRAINT_UNIQUE'],
            [/NOT NULL constraint failed/i,                   'CONSTRAINT_NOT_NULL'],
            [/CHECK constraint failed/i,                      'CONSTRAINT_CHECK'],
            [/Foreign key constraint failed/i,                'CONSTRAINT_FOREIGN_KEY'],
            [/CHECK OPTION failed/i,                          'VIEW_CHECK_OPTION'],
            [/Type mismatch|cannot be used as|Integer out of exact range|Unknown type|Operand should contain \d+ column/i, 'TYPE'],
            [/Aggregate functions cannot be nested|Invalid use of aggregate function|aggregate .* in (WHERE|GROUP BY)/i, 'AGGREGATE'],
            [/Division by zero/i,                             'DIVISION_BY_ZERO'],
            [/Unknown collation/i,                            'COLLATION'],
            [/Transaction already active|No active transaction|Savepoint/i, 'TRANSACTION'],
            [/Query too long|too long|exceeded .* iterations|ran for .* without finishing/i, 'LIMIT'],
            [/(LIMIT|OFFSET) must not be negative|LIMIT takes a plain number|ORDER BY position .* out of range/i, 'LIMIT'],
            [/REGEXP pattern/i,                               'REGEXP_REFUSED'],
            [/is reserved/i,                                  'RESERVED'],
            [/^Backup rejected/i,                             'INVALID_BACKUP'],
            [/not supported|is not available|takes no parameter object/i, 'UNSUPPORTED'],
    ];

    class DatabaseEngine {
      constructor() {
        // テーブル/ビュー/プロシージャ名（SQL由来の文字列）をキーにするため null プロトタイプで
        // 生成する（'__proto__' や 'constructor' という名前による汚染・誤ヒットを防ぐ）
        this.tables = Object.create(null);
        this.views = Object.create(null);
        this.procedures = Object.create(null);
        // 0 で割ったときの答え。'null'（MySQL / SQLite 方式・既定）か 'error'（標準）。
        // SET division_by_zero = error で切り替える
        this.divisionByZero = 'null';
        // 表名も小文字へ畳んで持つが、書かれた綴りは覚えておく（列と同じ理由）。
        // 小文字名 -> 元の綴り。参照は tableLabel(name) を通す
        this.tableLabels = Object.create(null);
        // トリガー定義: name -> { name, timing, event, table, statements }
        this.triggers = Object.create(null);
        // ビューの付随情報: name -> { checkOption: 'LOCAL'|'CASCADED' }。
        // 本体（SELECT文）は views 側に持つ。IDB保存対象
        this.viewMeta = Object.create(null);
        // ユーザー定義ドメイン / 列挙型: name -> { base, check, values }。
        // 列の型として使うと基底型へ展開し、CHECK / 値集合を列制約として付ける。IDB保存対象
        this.domains = Object.create(null);
        // ロール・ユーザー（LuminaDB に認証機構は無い。移行スクリプトを通すための名簿）。
        // IDB保存対象外（セッション限り）
        this.roles = Object.create(null);
        // 外部キー検査の有効/無効（SET FOREIGN_KEY_CHECKS = 0|1）。セッション限りで
        // IDB 保存対象外。相互参照する表への初回投入や一括取り込みのための逃げ道で、
        // 1 に戻すときに全表を検査し直すので不整合が残ったままにはならない
        this.fkChecksEnabled = true;
        // ユーザー変数 (SET @name = ...)。セッション限り（IDB保存対象外）
        this.userVars = Object.create(null);
        // プリペアドステートメント (PREPARE name FROM '...')。セッション限り・非トランザクション
        this.prepared = Object.create(null);
        // シーケンス (CREATE SEQUENCE): name -> { start, increment, value }。IDB保存対象。
        // 値の採番 (NEXTVAL) は実DB同様に非トランザクション（ROLLBACKで巻き戻らない）
        this.sequences = Object.create(null);
        // COMMENT ON で付与した注釈: 'table:t' / 'column:t.c' -> 文字列。IDB保存対象。
        this.comments = Object.create(null);
        // マテリアライズドビュー: name -> { sql }。実体は tables[name] に持ち、
        // REFRESH MATERIALIZED VIEW で再計算する（通常ビューと違い自動更新されない）
        this.matViews = Object.create(null);
        // スキーマ版数 (PRAGMA user_version)。マイグレーション管理用・IDB保存対象
        this.userVersion = 0;
        // ストアドプロシージャの仮引数: name -> [p1, p2, ...]（本体は procedures 側）
        this.procParams = Object.create(null);
        // ユーザー定義スカラー関数 (CREATE FUNCTION): name -> { params: [...], body, returns }
        // 呼び出し箇所へ式として展開される（IDB保存対象）
        this.functions = Object.create(null);
        // 名前付きスナップショット (CREATE SNAPSHOT): name -> { at, tables, ... }。
        // メモリ内タイムトラベル用。IDB保存対象外（セッション限り）
        this.snapshots = Object.create(null);
        // セッション設定（SET TRANSACTION ISOLATION LEVEL 等）。表示・互換用でセッション限り
        this.sessionSettings = Object.create(null);
        // 文単位の実行時間上限 (ms)。0/未設定なら無制限。
        // ブラウザではクエリがUIスレッドを占有するため、暴走クエリの保険として使う
        this.statementTimeoutMs = 0;
        // 直近クエリのプロファイル（SHOW PROFILE）と遅いクエリのリングバッファ
        this.lastProfile = null;
        // 直近のクエリの実測値（`SHOW PROFILE n` 用。最大 100 本）
        this.profileLog = [];
        this.slowLog = [];
        this.slowLogThresholdMs = 50;
        // 読み取り専用モード。ON の間は DML/DDL を拒否する（外部APIの安全な公開用）。
        // readOnlyLocked が真だと SQL 側（SET read_only = OFF）からは解除できず、
        // ホストアプリの LuminaDB.readOnly(false) だけが解除できる
        this.readOnly = false;
        this.readOnlyLocked = false;
        this.inTransaction = false;
        this.undoLog = [];
        // 直近の INSERT で AUTO_INCREMENT 列へ採番された最終値（LAST_INSERT_ID() が返す）
        this.lastInsertId = 0;
        // 相関サブクエリの文単位レジストリ（executeQuery のトップレベルでリセット）
        this._corrSubs = [];
        // 副問い合わせから畳んだ IN の値リスト（文単位。下の _registerInList が積む）
        this._inLists = [];
        // 文単位の警告。SHOW WARNINGS がこれを読む（その文自身ではリセットしない）
        this._warnings = [];
        this._isShowWarnings = false;
        this._attachEngineRef();
        this._initDefaultData();
      }

      // バッククォート識別子 `x` を素の x へ戻す（MySQL 形式の区切り識別子）。
      // 主用途は「予約語を列名・表名に使う」こと（`order` / `select` など）。
      // LuminaDB の識別子は英数字とアンダースコアなので、それ以外の文字を含む名前は
      // 受理せず明示エラーにする（黙って別名を作るより判るほうがよい）。
      // 二重バッククォート ``` `` ``` は名前中の 1 文字として扱う（MySQL と同じ）
      // エラーメッセージに内部トークンが残っていたら、人が読める形へ直す。
      //
      // 文字列を退避した後の SQL でエラーを組み立てる箇所が多数あるため、
      // `SELECT * FROM "some table"` が `Table '__str_0__' not found.` になっていた
      // （ダブルクォートは MySQL 既定どおり文字列リテラルなので表名にはならない）。
      // 個々の throw を全部直すのは漏れるので、最後の出口で一括して言い換える
      _humanizeError(msg, strMap) {
          if (!msg || msg.indexOf('__str_') === -1 && msg.indexOf('__STR_') === -1) return msg;
          let out = msg.replace(/__STR_(\d+)__/gi, (m, i) => {
              const lit = strMap && strMap[Number(i)];
              return lit === undefined ? m : this._unquoteLiteral(lit);
          });
          // ダブルクォートの意味を説明する。バックティックは「予約語を識別子として
          // 使う」ためのもので、空白入りの名前を許すわけではない（識別子は
          // [a-zA-Z_][a-zA-Z0-9_]* のみ）ので、そこまで含めて正確に案内する
          if (/not found/i.test(msg)) {
              out += ' (Note: "..." is a string literal in LuminaDB, as in MySQL — it is not an identifier.'
                  + ' Use a bare name, or backticks if the name is a reserved word (`order`).'
                  + ' Identifiers may contain only letters, digits and underscores.)';
          }
          return out;
      }

      _unquoteBacktickIdents(sql) {
          let out = '', i = 0;
          while (i < sql.length) {
              if (sql[i] !== '`') { out += sql[i]; i++; continue; }
              let j = i + 1, name = '';
              for (; j < sql.length; j++) {
                  if (sql[j] !== '`') { name += sql[j]; continue; }
                  if (sql[j + 1] === '`') { name += '`'; j++; continue; }
                  break;
              }
              if (j >= sql.length) throw new Error("Unterminated quoted identifier: a '`' is not closed.");
              if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
                  throw new Error(`Quoted identifier '${name}' is not usable: LuminaDB identifiers may contain only letters, digits and underscores, and cannot start with a digit.`);
              }
              out += name;
              i = j + 1;
          }
          return out;
      }

      // `ALTER TABLE t <action>, <action>` を個別の ALTER 文の配列へ分解する。
      // 分解できない（単一アクション／すべての断片がアクション動詞で始まらない）ときは
      // null を返し、従来どおり 1 文として処理させる。
      // カンマは括弧の外側だけを数える（`ADD PRIMARY KEY (a, b)` を割らないため）
      _splitAlterActions(sql) {
          const head = sql.match(/^alter\s+table\s+(?:if\s+exists\s+)?[a-zA-Z0-9_]+\s+/i);
          if (!head) return null;
          const body = sql.slice(head[0].length);
          const parts = [];
          let cur = '', depth = 0;
          for (const ch of body) {
              if (ch === '(' || ch === '[') depth++;
              else if (ch === ')' || ch === ']') depth--;
              if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; }
              else cur += ch;
          }
          parts.push(cur.trim());
          if (parts.length < 2) return null;
          const ACTION = /^(add|drop|modify|change|alter|rename|set|reset|enable|disable|validate|owner|inherit|no)\b/i;
          if (!parts.every(p => p !== '' && ACTION.test(p))) return null;
          return parts.map(p => head[0] + p);
      }

      // 致命的でない問題を「警告」として記録する。エラーと違い実行は続行し、
      // 直後の SHOW WARNINGS と結果オブジェクトの warnings で確認できる
      // （黙って成功したように見える操作を可視化するのが狙い）
      _warn(code, message) {
          if (!this._warnings) this._warnings = [];
          // 同一文中の重複は 1 件にまとめ、総数は上限で打ち切る（暴走防止）
          if (this._warnings.length >= 64) return;
          if (this._warnings.some(w => w.Code === code && w.Message === message)) return;
          this._warnings.push({ Level: 'Warning', Code: code, Message: message });
      }

      // 倍精度で表せない整数リテラルを見つけて警告する。
      //
      // 値は Float64Array に入るので、18 桁の受注番号や Twitter のような
      // 64 ビット ID を書くと、黙って隣の数へ丸まる:
      //
      //     INSERT INTO t VALUES (9007199254740993)   -- 9007199254740992 になる
      //
      // 実害は「入れた値と取り出した値が違う」なので、書いた時点で言う。
      // 文字列リテラルは退避済みなので、'9007199254740993' は対象外
      // （ID は TEXT 列に入れるのが正しい、という案内もそこに乗せる）
      _warnUnsafeIntegers(sql) {
          // 15 桁以上の数字の並びだけを見る（2^53 は 16 桁）。
          // 識別子の一部（col123456789012345）や小数部は拾わない
          const re = /(?<![\w.])\d{15,}(?![\w.])/g;
          let m;
          while ((m = re.exec(sql)) !== null) {
              const n = Number(m[0]);
              if (!Number.isSafeInteger(n)) {
                  this._warn('NUMERIC_PRECISION_LOSS',
                      `The integer ${m[0]} cannot be represented exactly (values are IEEE-754 doubles); `
                      + `it becomes ${n}. Store identifiers of this size in a TEXT column.`);
              }
          }
      }

      // `{error}` を返す入口。文言から種類の印を引いて添える
      _errResult(msg) {
          return { error: msg, errorCode: this._errorCodeOf(msg) };
      }

      _errorCodeOf(msg) {
          const s = String(msg || '');
          for (const [re, code] of LUMINA_ERROR_CODES) {
              if (re.test(s)) return code;
          }
          return 'OTHER';
      }

      // タイプミス提案用の簡易編集距離（挿入/削除/置換）。長さ差2超は早期棄却
      _editDistance(a, b) {
          if (Math.abs(a.length - b.length) > 2) return 99;
          const dp = new Array(b.length + 1);
          for (let j = 0; j <= b.length; j++) dp[j] = j;
          for (let i = 1; i <= a.length; i++) {
              let prev = dp[0];
              dp[0] = i;
              for (let j = 1; j <= b.length; j++) {
                  const tmp = dp[j];
                  dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
                  prev = tmp;
              }
          }
          return dp[b.length];
      }

      // 候補から編集距離2以内で最も近い名前を返す（無ければ null）
      _suggestName(name, candidates) {
          let best = null, bestD = 3;
          const lower = String(name).toLowerCase();
          for (const c of candidates) {
              if (c.startsWith('__')) continue;
              const d = this._editDistance(lower, c.toLowerCase());
              if (d < bestD) { bestD = d; best = c; }
          }
          return best;
      }

      // 文の頭のキーワードを綴り違いとして拾う。
      //
      //   SELCT * FROM users  →  Syntax Error or Unsupported Command.
      //
      // 表名・列名には 'Did you mean ...' が出るのに、キーワードだけは
      // 何も言わずに落ちていた。ここがいちばん打ち間違えやすい
      _syntaxErrorMessage(sql) {
          const base = 'Syntax Error or Unsupported Command.';
          const head = String(sql || '').trim().match(/^([a-zA-Z_]+)/);
          if (!head) return base;
          const word = head[1];
          const KEYWORDS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'DROP', 'ALTER',
              'TRUNCATE', 'WITH', 'EXPLAIN', 'SHOW', 'DESCRIBE', 'MERGE', 'REPLACE', 'VALUES',
              'BEGIN', 'COMMIT', 'ROLLBACK', 'SET', 'RESET', 'GRANT', 'REVOKE', 'CALL',
              'PREPARE', 'EXECUTE', 'DEALLOCATE', 'ANALYZE', 'VACUUM', 'PRAGMA', 'TABLE', 'USE'];
          if (KEYWORDS.includes(word.toUpperCase())) return base;
          const s = this._suggestName(word, KEYWORDS);
          return s ? `${base} Did you mean '${s}'?` : base;
      }

      // 文の**途中**のキーワードを綴り違いとして拾う。
      //
      // 上の _syntaxErrorMessage は文の頭しか見ないので、
      //
      //   SELECT * FORM users            → Malformed expression: * FORM
      //   SELECT * FROM t WEHRE id = 1   → Syntax error in FROM clause near 'id = 1'
      //   SELECT id FROM t GROPU BY id   → Syntax error in FROM clause near 'BY id'
      //
      // のように**打ち間違えた語そのものは残っているのに、何も言わない**状態だった。
      // 打ち間違いがいちばん多いのはここ（頭の SELECT はまず間違えない）。
      // 解釈できずに残った断片の先頭語を、句のキーワードと突き合わせる
      _clauseTypoHint(rest) {
          const m = String(rest || '').trim().match(/^([a-zA-Z_]+)/);
          if (!m) return '';
          const word = m[1];
          const CLAUSE_KEYWORDS = ['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET',
              'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'OUTER', 'ON', 'USING',
              'UNION', 'INTERSECT', 'EXCEPT', 'AS', 'AND', 'OR', 'NOT', 'NATURAL',
              'QUALIFY', 'WINDOW', 'FETCH', 'DISTINCT', 'BY'];
          if (CLAUSE_KEYWORDS.includes(word.toUpperCase())) return '';
          const s = this._suggestName(word, CLAUSE_KEYWORDS);
          return s ? ` Did you mean '${s}'?` : '';
      }

      // 値を埋めてから 1 文を実行する。
      //
      //   db.query('SELECT * FROM t WHERE id = ?', [1])
      //   db.query('SELECT * FROM t WHERE id = :id', { id: 1 })
      //
      // これまで画面用の API（window.LuminaDB）にしか無かったので、
      // npm から使う人は文字列連結で SQL を組むしかなかった——
      // README が「SQL 文そのものを組み立てさせないこと」と書いている形そのもの。
      // エスケープの実装は js/engine/engine-params.js の 1 本だけにする
      query(sql, params) {
          if (typeof sql !== 'string' || sql.trim() === '') return this._errResult('Empty query' );
          let bound;
          try { bound = luminaBindParams(sql, params); }
          catch (e) { return this._errResult(e.message); }
          return this.executeQuery(bound);
      }

      // 失敗を戻り値ではなく例外で受け取りたいとき。
      //
      // これまでは `{ error }` を返すだけだったので、`res.error` を見忘れても
      // 何も起きず、`res.data` が undefined のまま次へ渡っていた。
      // 「見忘れたら止まる」ほうが安全な場面のために、投げる版を用意する
      queryOrThrow(sql, params) {
          const res = this.query(sql, params);
          if (res.error) throw new Error(res.error);
          return res;
      }

      executeQueryOrThrow(sql) {
          const res = this.executeQuery(sql);
          if (res.error) throw new Error(res.error);
          return res;
      }

      // 表名・列名を SQL へ入れる（値のバインドでは渡せないもの）
      quoteIdent(name) { return luminaQuoteIdent(name); }

      // 画面・SHOW・DDL の再構成に使う「書かれたとおりの表名」。
      // 内部の照合はすべて小文字名で行うので、表の取り出しには使わないこと
      tableLabel(name) {
          const lc = String(name).toLowerCase();
          return (this.tableLabels && this.tableLabels[lc]) || lc;
      }

      // 「テーブルが見つからない」エラーをタイプミス提案付きで生成する
      _tableNotFound(name, label = 'Table') {
          const s = this._suggestName(name, Object.keys(this.tables).concat(Object.keys(this.views)));
          return new Error(`${label} '${name}' not found.${s ? ` Did you mean '${s}'?` : ''}`);
      }

      // コンパイル済み式（new Function）から相関サブクエリを実行できるよう、
      // tables 辞書へエンジン自身への非列挙参照を張る。非列挙のため for..in /
      // Object.keys のテーブル走査（FK検査・SHOW TABLES・ダンプ）には現れない。
      _attachEngineRef() {
        Object.defineProperty(this.tables, '__engine__', {
          value: this, enumerable: false, configurable: true, writable: true
        });
      }

      // 起動時のサンプル 3 表。
      //
      // 以前はここで列を足すだけだったので、型も PRIMARY KEY も FOREIGN KEY も
      // 無い表ができていた。その結果、初回に触れる範囲で
      //   ・結果セルの直接編集（行を特定する鍵が無いので全表で不可）
      //   ・+ Row / − Row（同上で常に無効）
      //   ・ER 図（「3 表 / 外部キー 0」で線が 1 本も出ない。全列 ANY）
      //   ・SHOW CREATE TABLE（`CREATE TABLE users (id, name, age)` としか出ない）
      // が揃って「機能が壊れている」ように見えていた。画面のヒントは
      // 「セルをダブルクリックで編集」と案内しているのに、案内された操作が
      // どの表でも効かない状態だった。
      //
      // 型・主キー・外部キーを宣言して、最初の 1 分でその 4 つが動くようにする。
      // DDL 文を流さず Table を直接組むのは、ここがコンストラクタの中で
      // executeQuery の前提（トランザクション状態・警告・採番）がまだ整わないため
      _initDefaultData() {
        // spec: { cols: {名前: 型}, pk: 主キー列, fks: [{col, refTable, refCol}] }
        const createTableFromData = (name, spec, dataObj) => {
            const t = new Table();
            const cols = Object.keys(dataObj);
            if(cols.length === 0) return t;
            cols.forEach(c => t.addColumn(c, (spec.cols && spec.cols[c]) || 'ANY'));
            const rows = dataObj[cols[0]].length;
            while(t.capacity < rows) t.grow();
            for(let i=0; i<rows; i++) {
                cols.forEach(c => t.setValue(c, i, dataObj[c][i]));
            }
            t.rowCount = rows;
            // 主キーは行の同一性の根拠なので NOT NULL も併せて立てる（宣言と実態を揃える）
            if (spec.pk) {
                t.primaryKey = spec.pk;
                if (!t.notNullCols.includes(spec.pk)) t.notNullCols.push(spec.pk);
            }
            // 参照動作は ON DELETE CASCADE にする。
            // 既定の RESTRICT だと、サンプルの users から 1 行消すだけで
            // 「orders から参照されている」と拒否され、初めて触る人がいきなり
            // 制約エラーに当たる。注文は利用者に属するので、親を消したら
            // 一緒に消えるのが素直な模型でもある（SHOW CREATE TABLE にも出る）
            if (spec.fks) t.foreignKeys = spec.fks.map(fk => ({
                col: fk.col, refTable: fk.refTable, refCol: fk.refCol,
                onDelete: 'CASCADE', onUpdate: 'CASCADE', name: null
            }));
            this.tables[name.toLowerCase()] = t;
        };

        createTableFromData('users',
          { cols: { id: 'INTEGER', name: 'TEXT', age: 'INTEGER' }, pk: 'id' },
          {
            id: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
            name: ["Alice", "Bob", "Charlie", "Dave", "Eve", "Frank", "Grace", "Heidi", "Ivan", "Judy"],
            age: [25, 30, 22, 35, 28, 40, 29, 31, 24, 27]
        });

        createTableFromData('products',
          { cols: { id: 'INTEGER', name: 'TEXT', price: 'INTEGER', stock: 'INTEGER' }, pk: 'id' },
          {
            id: [101, 102, 103, 104, 105],
            name: ["Laptop", "Monitor", "Mouse", "Keyboard", "Router"],
            price: [1500, 800, 120, 250, 400],
            stock: [45, 12, 100, 80, 0]
        });

        createTableFromData('orders',
          {
            cols: { order_id: 'INTEGER', user_id: 'INTEGER', product_id: 'INTEGER', amount: 'INTEGER' },
            pk: 'order_id',
            fks: [
              { col: 'user_id', refTable: 'users', refCol: 'id' },
              { col: 'product_id', refTable: 'products', refCol: 'id' }
            ]
          },
          {
            order_id: [1001, 1002, 1003, 1004, 1005],
            user_id: [1, 2, 1, 3, 4],
            product_id: [101, 103, 105, 102, 104],
            amount: [1, 2, 1, 5, 1]
        });
      }

      cleanupTempTables() {
          Object.keys(this.tables).forEach(tbl => {
              if (tbl.startsWith('__tmp_')) delete this.tables[tbl];
          });
      }

      executeQuery(rawSql, isSubquery = false, externalStrMap = null) {
        const startTime = performance.now();
        if (!rawSql || typeof rawSql !== 'string' || rawSql.trim() === '') {
            return this._errResult("Empty query" );
        }
        // DoSガード: 異常に長いクエリ（外部API経由を含む）を拒否する
        if (rawSql.length > 1000000) {
            return this._errResult("Query too long (max 1,000,000 characters)." );
        }
        // 第 2 引数は「サブクエリとして呼ばれたか」の真偽値であって、
        // パラメータではない。README が LuminaDB.query(sql, params) を勧めているので、
        // ESM から createDatabase() を使う人が同じ書き方をすると
        //   null is not an object (evaluating 'strMap.forEach')
        // という内部の例外がそのまま漏れていた。何を呼ぶべきかを名指しする
        if (isSubquery !== false && isSubquery !== true && isSubquery !== undefined && isSubquery !== null) {
            return this._errResult("executeQuery(sql) takes no parameter object — its second argument is an internal flag."
                + " Use the bound API instead: LuminaDB.query(sql, params) in the browser,"
                + " or build the statement with literal values.");
        }
        // 相関サブクエリとシーケンス関数は tables.__engine__ 経由でここへ戻ってくる。
        // その参照は tables 辞書そのものに張ってあるので、`db.tables = {}` のように
        // 辞書を差し替えられると外れる。外れても文法は通り、式の評価が投げ、
        // それが NULL に畳まれるので、**EXISTS が黙って 0 行を返す**形にしかならない。
        // （createDatabase() で見本の 3 表を落とすときに実際に踏んだ。）
        // 参照が 1 つずれているだけなので、毎文の頭で張り直す
        if (!isSubquery && this.tables && this.tables.__engine__ !== this) this._attachEngineRef();
        let sql = rawSql;
        // SQLコメントを除去（-- 行コメント / C形式ブロックコメント）。
        // 文字列リテラルは代替パターンで先にマッチさせて保護する。
        // 行コメントは MySQL 同様 '--' の直後が空白または行末の場合のみ（'5--3' 等の演算は対象外）
        if (!isSubquery && !externalStrMap) {
            sql = sql.replace(/('(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")|--(?=\s|$)[^\n]*|\/\*[\s\S]*?\*\//g,
                (m, str) => str !== undefined ? m : ' ');
        }
        sql = sql.trim().replace(/;$/, '');
        if (sql === '') return this._errResult("Empty query" );

        let strMap = externalStrMap;
        const isTopLevel = !isSubquery && !externalStrMap;
        if (isTopLevel) {
            strMap = [];
            // 相関サブクエリのレジストリは文単位（コンパイル済み式が実行中に参照する）
            this._corrSubs = [];
            this._inLists = [];
            // 警告も文単位。ただし SHOW WARNINGS / SHOW COUNT(*) WARNINGS は
            // 「直前の文」の警告を読む文なので、この 2 つだけはリセットしない（MySQL と同じ）
            this._isShowWarnings = /^\s*show\s+(?:count\s*\(\s*\*\s*\)\s+)?warnings\b/i.test(sql);
            if (!this._isShowWarnings) this._warnings = [];
            // ここはまだ try の外なので、投げると呼び出し側へ生の JS 例外が漏れる。
            // _maskStrings は 16 進リテラルの桁数不正で throw し得るため包む
            try { sql = this._maskStrings(sql, strMap); }
            catch (e) { return this._errResult(e.message); }
            // バッククォートで囲んだ識別子（MySQL 形式）を素の識別子へ戻す。
            // 文字列を退避した後に行うので、データ中のバッククォートには触らない。
            // 従来は素通しで、`` `order` `` という列名がそのまま作られたり
            // `` `col name` `` が `` `col `` に切れたりしていた（黙って壊れる）
            // 不正な区切り識別子はエラー結果として返す（この時点はまだ try の外なので、
            // 例外のまま投げると呼び出し側へ生の JS 例外として漏れる）
            if (sql.indexOf('`') !== -1) {
                try { sql = this._unquoteBacktickIdents(sql); }
                catch (e) { return this._errResult(e.message); }
            }
            // 文単位の実行時間上限。ネストした executeQuery は最上位の期限を引き継ぐ
            this._deadline = this.statementTimeoutMs > 0 ? (startTime + this.statementTimeoutMs) : 0;
            // 手続きのループの時間番人が基準にする、文の開始時刻
            this._procLoopStart = Date.now();
            // 倍精度で表せない整数リテラルの警告（SHOW WARNINGS の邪魔をしないよう、その文では見ない）
            if (!this._isShowWarnings) this._warnUnsafeIntegers(sql);
            this._lastIndexUsed = null;   // 文ごとに消す（前の文の答えを持ち越さない）
            // 0 除算のふるまいは共有の旗で持つ。文の実行は同期なので、
            // 文の頭で自分の設定へ合わせておけば混ざらない。
            // **式ライブラリの返す物には入れないこと**（js/engine/engine-expr-lib.js に理由）
            if (typeof LUMINA_DIV_CFG !== 'undefined') {
                LUMINA_DIV_CFG.error = (this.divisionByZero === 'error');
            }
        }
        // エンジン参照は tables 辞書の非列挙プロパティなので、SQL の識別子として
        // 書かれると「テーブルとして見つかってしまう」。予約語として明示的に弾く
        // （文字列リテラルは退避済みなので、データ中の同名文字列には反応しない）
        if (/\b__engine__\b/.test(sql)) {
            return this._errResult("Identifier '__engine__' is reserved." );
        }
        // 読み取り専用モード: 参照系以外を実行前に拒否する（外部公開時の保護）。
        // 解除は SET read_only = OFF か LuminaDB.readOnly(false)。ただし
        // LuminaDB.readOnly(true, { lock: true }) でロックした場合は SQL からは解除できない
        if (this.readOnly && !this._isReadOnlyStatement(sql)) {
            const unlock = !this.readOnlyLocked && /^set\s+(?:session\s+|local\s+|global\s+)?read_only\b/i.test(sql);
            if (!unlock) return this._errResult("Database is in read-only mode: this statement is not allowed." );
        }

        let isExplain = false;
        let isAnalyze = false;
        // EXPLAIN (FORMAT JSON|TEXT) ... : オプション括弧を受理する（PostgreSQL 形式）
        let explainJson = false;
        const exOpt = sql.match(/^explain\s*\(\s*([\s\S]*?)\s*\)\s+/i);
        if (exOpt) {
            const opts = exOpt[1].split(',').map(o => o.trim().toUpperCase());
            const fmt = opts.find(o => /^FORMAT\s+/.test(o));
            if (fmt) {
                const f = fmt.replace(/^FORMAT\s+/, '');
                if (f !== 'JSON' && f !== 'TEXT') {
                    return this._errResult(`Unsupported EXPLAIN format '${f}'. Use FORMAT JSON or FORMAT TEXT.` );
                }
                explainJson = f === 'JSON';
            }
            sql = 'EXPLAIN ' + sql.slice(exOpt[0].length);
        }
        // SQLite の EXPLAIN QUERY PLAN は通常の EXPLAIN と同義に扱う
        sql = sql.replace(/^explain\s+query\s+plan\s+/i, 'EXPLAIN ');
        // PostgreSQL の EXPLAIN VERBOSE / EXPLAIN ANALYZE VERBOSE。LuminaDB の計画は
        // 常に全ステップを出すので VERBOSE は取り除いて同じ経路へ流す
        sql = sql.replace(/^explain\s+(analyze\s+)?verbose\s+/i, (m, an) => 'EXPLAIN ' + (an ? 'ANALYZE ' : ''));
        if (/^explain\s+analyze\s+/i.test(sql)) {
            // EXPLAIN ANALYZE: 実行計画に加えてクエリを実際に実行し、実測値を付記する
            isAnalyze = true;
            sql = sql.replace(/^explain\s+analyze\s+/i, '').trim();
        } else if (/^explain\s+/i.test(sql)) {
            isExplain = true;
            sql = sql.replace(/^explain\s+/i, '').trim();
        }

        let resultSet = [];
        let outColumns = null;      // 0 件のときの出力列名（派生表の実体化に使う）
        let affectedRows = 0;

        try {
          // WITH 句 (CTE): 各CTEを一時テーブルへ実体化し、本体クエリに書き換える
          if (!isSubquery && /^with\s/i.test(sql)) {
              sql = this._expandCTEs(sql, strMap);
          } else if (!isSubquery) {
              // CREATE TABLE ... AS WITH ... SELECT（CTE 付き CTAS）。
              // 先頭が WITH でないと展開されず、CTE の括弧がスカラーサブクエリとして
              // 畳まれて「1 行より多い」と誤ったエラーになっていた
              const ctasWith = sql.match(
                  /^(create\s+(?:(?:global|local)\s+)?(?:temp(?:orary)?\s+)?table\s+(?:if\s+not\s+exists\s+)?[a-zA-Z0-9_]+\s+(?:as\s+)?)(with\s[\s\S]+)$/i);
              if (ctasWith) sql = ctasWith[1] + this._expandCTEs(ctasWith[2], strMap);
              // INSERT INTO t [(cols)] WITH ... SELECT ...（CTE を INSERT の後ろに書く形）。
              // 展開しないと CTE の括弧がスカラーサブクエリとして畳まれ、
              // 「1 行より多い」という的外れなエラーになっていた。
              // 先頭に WITH を置く書き方は上の分岐で既に処理される
              const insWith = sql.match(
                  /^((?:insert|replace)\s+(?:or\s+\w+\s+)?into\s+[a-zA-Z0-9_]+\s*(?:\([^()]*\)\s*)?)(with\s[\s\S]+)$/i);
              if (insWith) sql = insWith[1] + this._expandCTEs(insWith[2], strMap);
          }

          // CREATE VIEW / PROCEDURE / TRIGGER の本体は定義として保存するため事前展開しない。
          // MERGE は USING (サブクエリ) を自前で解釈するため、ここでの一括展開対象から除外する
          // （下位の SELECT / UPDATE / INSERT 再実行時に個別展開される）。
          // ロック句 FOR UPDATE / FOR SHARE / FOR NO KEY UPDATE は受理して無視する
          // （LuminaDB は文を直列実行するので行ロックは意味を持たない）
          if (/^select/i.test(sql)) {
              sql = sql.replace(/\s+FOR\s+(?:UPDATE|SHARE|KEY\s+SHARE|NO\s+KEY\s+UPDATE)(?:\s+OF\s+[a-zA-Z0-9_,\s]+?)?(?:\s+(?:NOWAIT|SKIP\s+LOCKED))?\s*$/i, '');
          }
          // 集合演算の枝を括弧で包む書き方 `(SELECT ...) UNION (SELECT ...)` や、
          // 文全体を括弧で包んだ `(SELECT ...)` を括弧無しの等価な形へ正規化する。
          // サブクエリ展開より前に行うこと（後だと枝が派生表として実体化されてしまう）
          // 派生表の中身（isSubquery）でも同じ正規化が要る。除いていたため
          // `FROM ((SELECT ...) UNION (SELECT ...)) t` が構文エラーになっていた
          if (/^\(\s*(?:select|with)\b/i.test(sql)) {
              const segs0 = this._splitUnion(sql);
              sql = segs0.map((s2, i) => (i === 0 ? '' : s2.op + ' ') + s2.sql).join(' ').trim();
          }

          // 単一スキーマ (main / public) の修飾は取り除いて素の表名にする
          if (/\b(?:main|public)\s*\.\s*[a-zA-Z_]/i.test(sql)) {
              sql = sql.replace(/\b(?:main|public)\s*\.\s*(?=[a-zA-Z_])/gi, '');
          }

          // 複数表 UPDATE/DELETE（... FROM src / ... USING src / ... JOIN src）は
          // サブクエリ展開の前に単一表＋相関サブクエリの形へ書き換える
          if (!isSubquery && /^(update|delete)\b/i.test(sql)) {
              // 派生表のソース（FROM (VALUES ...) / FROM (SELECT ...)）を先に実体化してから
              // 単一表＋相関サブクエリの形へ書き換える
              sql = this._materializeDmlSources(sql, strMap);
              sql = this._rewriteMultiTableDml(sql);
          }

          // SHOW 文の FROM はメタデータの対象指定（`SHOW COLUMNS FROM v` / `SHOW TRIGGERS FROM v`）
          // であってクエリのデータ源ではない。ビュー展開に通すと名前が SELECT へ
          // 書き換わって対象が特定できなくなるため除外する
          // CHECK 制約・DEFAULT 式の中のサブクエリは、この後の _expandSubqueries が
          // 「定義した瞬間の結果」へ畳み込んでしまう。畳み込まれた式はそのまま
          // スキーマへ保存されるので、後から親表が変わっても追従せず、
          // 正しい行を拒否し・不正な行を通す（両方向に誤る）。実DBはどれも
          // 定義時に拒否するので、こちらも拒否する。CTAS の AS SELECT / AS WITH は対象外
          if (!isSubquery
              && /^create\s+(?:global\s+|local\s+)?(?:temp(?:orary)?\s+)?table\b/i.test(sql)
              && !/\bas\s+select\b/i.test(sql)
              && !/\bas\s+with\b/i.test(sql)
              && /\(\s*select\b/i.test(sql)) {
              throw new Error("A CHECK constraint or DEFAULT expression cannot contain a subquery. Use a FOREIGN KEY constraint or a trigger instead.");
          }
          if (!isSubquery
              && /^alter\s+table\b/i.test(sql)
              && /\bcheck\s*\([\s\S]*\(\s*select\b/i.test(sql)) {
              throw new Error("A CHECK constraint cannot contain a subquery. Use a FOREIGN KEY constraint or a trigger instead.");
          }
          if (!isSubquery
              && !/^create\s+(or\s+replace\s+)?(view|procedure|trigger|function)\b/i.test(sql)
              && !/^show\b/i.test(sql)
              && !/^merge\s+into\b/i.test(sql)) {
              sql = this._expandInfoSchema(sql);
              sql = this._expandViews(sql, strMap);
              sql = this._expandTableFunctions(sql, strMap);
              sql = this._expandRelationalOps(sql, strMap);
              sql = this._expandSubqueries(sql, strMap);
          }

          if (isAnalyze && !/^select/i.test(sql)) {
              throw new Error("EXPLAIN ANALYZE supports SELECT statements only.");
          }
          // 素の EXPLAIN も SELECT 以外は拒否する。isExplain は SELECT の分岐でしか
          // 見ていなかったため、`EXPLAIN DELETE FROM t` や `EXPLAIN DROP TABLE t` が
          // **計画ではなく本体を実行**していた（実DBはどれも実行しない）。
          // ここは各ディスパッチ分岐より前なので、まだ何も書き換わっていない
          if (isExplain && !/^select/i.test(sql) && !/^\(\s*(?:select|with)\b/i.test(sql)) {
              throw new Error("EXPLAIN supports SELECT statements only.");
          }

          if (/^(begin|start|commit|rollback|savepoint|release)/i.test(sql)) {
             const res = this._executeTransaction(sql);
             resultSet = res.data;
          }
          else if (/^select/i.test(sql) || /^\(\s*(?:select|with)\b/i.test(sql)) {
             // SQL Server の SELECT ... INTO <newtable> FROM ...: 結果から新テーブルを作る
             // （CREATE TABLE ... AS SELECT と同義）。INTO を外して本体を実行し実体化する。
             const intoM = sql.match(/^([\s\S]*?)\s+INTO\s+([a-zA-Z0-9_]+)\s+(FROM\b[\s\S]*)$/i);
             if (intoM && /^select/i.test(intoM[1])) {
                 const res = this._executeSelectInto(intoM[2].toLowerCase(), `${intoM[1]} ${intoM[3]}`, strMap);
                 if (!isSubquery) this.cleanupTempTables();
                 return { data: res.data, executionTime: Math.max(0.01, performance.now() - startTime).toFixed(2), scannedRows: res.affectedRows };
             }
             const unionSegments = this._splitUnion(sql);
             let res;
             if (isAnalyze) {
                 // EXPLAIN ANALYZE: 計画ステップ + 実行の実測値（行数・時間）を返す
                 if (unionSegments.length > 1) throw new Error("EXPLAIN ANALYZE supports a single SELECT statement (no UNION).");
                 const parsed = this._parseSelect(sql);
                 const planX = this._optimizeSelect(parsed, true, strMap);
                 const t0 = performance.now();
                 const planR = this._optimizeSelect(parsed, false, strMap);
                 const resR = this._executeSelectPlan(planR, strMap);
                 const ms = performance.now() - t0;
                 const rows = planX.explainPlan.slice();
                 rows.push({ Step: rows.length + 1, Operation: 'ACTUAL', Details: `${resR.data.length} row(s) returned in ${ms.toFixed(2)} ms` });
                 if (!isSubquery) this.cleanupTempTables();
                 return { data: rows, executionTime: (performance.now() - startTime).toFixed(2), scannedRows: resR.data.length };
             }
             if (unionSegments.length > 1) {
                 res = this._executeUnion(unionSegments, isExplain, strMap);
             } else {
                 const parsed = this._parseSelect(sql);
                 const plan = this._optimizeSelect(parsed, isExplain, strMap);
                 res = this._executeSelectPlan(plan, strMap);
             }
             if (isExplain) {
                 // FORMAT JSON: 計画を 1 行の JSON 文字列で返す（ツール連携向け）
                 const out = explainJson ? [{ QUERY_PLAN: JSON.stringify(res.data) }] : res.data;
                 return { data: out, executionTime: (performance.now() - startTime).toFixed(2), scannedRows: res.affectedRows };
             }
             resultSet = res.data;
             affectedRows = res.affectedRows;
             // 0 件でも出力列名を伝える（派生表として実体化するときに要る）
             if (res.columns) outColumns = res.columns;
          }
          else if (/^(insert|replace)\b/i.test(sql)) {
             // 対象がビューなら基底表への書き換え経路（更新可能ビュー）へ回す
             const res = this._viewDmlTarget('insert', sql)
                 ? this._executeViewDml('insert', sql, strMap)
                 : this._executeInsert(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^update/i.test(sql)) {
             const res = this._viewDmlTarget('update', sql)
                 ? this._executeViewDml('update', sql, strMap)
                 : this._executeUpdate(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^delete/i.test(sql)) {
             const res = this._viewDmlTarget('delete', sql)
                 ? this._executeViewDml('delete', sql, strMap)
                 : this._executeDelete(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^merge\s+into\b/i.test(sql)) {
             // MERGE INTO ... USING ... ON ... WHEN MATCHED/NOT MATCHED（Oracle/SQL Server/標準 UPSERT）
             const res = this._executeMerge(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^call\b/i.test(sql)) {
             const res = this._executeCall(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^show\b/i.test(sql)) {
             const res = this._executeShow(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(describe|desc)\b/i.test(sql)) {
             const res = this._executeDescribe(sql);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^set\s+@(?!@)/i.test(sql)) {
             const res = this._executeSetVar(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(create|drop)\s+(?:schema|database)\b/i.test(sql)) {
             // 単一スキーマ (main) のみのため、CREATE/DROP SCHEMA|DATABASE は受理して
             // 記録するに留める。実DB向けスクリプトをそのまま流せるようにするための互換措置
             // （MySQL の DATABASE と標準の SCHEMA は同義。同じ名前空間へ記録する）
             const sm = sql.match(/^(create|drop)\s+(schema|database)\s+(if\s+not\s+exists\s+|if\s+exists\s+)?([a-zA-Z0-9_]+)/i);
             if (!sm) throw new Error("Syntax Error. Use CREATE|DROP {SCHEMA|DATABASE} [IF [NOT] EXISTS] <name>.");
             const kw = sm[2].toUpperCase();
             const nm = sm[4].toLowerCase();
             const isCreate = sm[1].toLowerCase() === 'create';
             this.schemas = this.schemas || Object.create(null);
             if (!isCreate && nm === 'main') throw new Error(`Cannot drop '${nm}': it is the schema every LuminaDB object lives in.`);
             const existed = nm === 'main' || !!this.schemas[nm];
             if (isCreate) this.schemas[nm] = true;
             else {
                 delete this.schemas[nm];
                 if (this.currentSchema === nm) this.currentSchema = 'main';
             }
             const what = isCreate ? (existed ? 'already exists' : 'created') : (existed ? 'dropped' : 'did not exist');
             resultSet = [{ Result: "Success", Message: `${kw} '${nm}' ${what} (LuminaDB uses a single schema; objects live in 'main').` }];
          }
          else if (/^use\b/i.test(sql)) {
             // USE <db>: 単一スキーマなので「現在位置」を記録するだけ。存在しない名前は
             // 黙って受けると以後の表参照が食い違うため拒否する
             const um = sql.match(/^use\s+`?([a-zA-Z0-9_]+)`?$/i);
             if (!um) throw new Error("Syntax Error. Use USE <database>.");
             const nm = um[1].toLowerCase();
             this.schemas = this.schemas || Object.create(null);
             if (nm !== 'main' && !this.schemas[nm]) {
                 throw new Error(`Database '${nm}' not found. LuminaDB keeps every object in 'main'; CREATE DATABASE ${nm} first if a script needs the name.`);
             }
             this.currentSchema = nm;
             resultSet = [{ Result: "Success", Message: `Database changed to '${nm}' (LuminaDB uses a single schema; objects live in 'main').` }];
          }
          else if (/^reset\b/i.test(sql)) {
             // RESET ALL / RESET <name>（PostgreSQL）: セッション変数を既定へ戻す
             const res = this._executeReset(sql);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^do\s/i.test(sql)) {
             // DO <expr>[, <expr>...]（MySQL）: 式を評価して結果を捨てる
             const res = this._executeDoStatement(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^pragma\b/i.test(sql)) {
             // SQLite 互換の PRAGMA（table_info / index_list / user_version 等）
             const res = this._executePragma(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^declare\s+@/i.test(sql)) {
             // T-SQL の DECLARE @x [type] [= 値]: ユーザー変数の宣言（初期値なしは NULL）
             const dm = sql.match(/^declare\s+@([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+[a-zA-Z][a-zA-Z0-9_]*(?:\s*\(\s*\d+\s*(?:,\s*\d+\s*)?\))?)?(?:\s*=\s*([\s\S]+))?$/i);
             if (!dm) throw new Error("Syntax Error in DECLARE. Use DECLARE @name [type] [= <expression>].");
             const res = this._executeSetVar(`SET @${dm[1]} = ${dm[2] !== undefined ? dm[2] : 'NULL'}`, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(create|drop|restore)\s+snapshot\b/i.test(sql)) {
             // メモリ内スナップショット（タイムトラベル）: CREATE / RESTORE / DROP SNAPSHOT
             const res = this._executeSnapshot(sql);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          // 否定先読みは修飾語の前に置く（後ろに置くと SET SESSION TRANSACTION ... のとき
          // 「修飾語なし」へバックトラックして一致してしまう）
          else if (/^set\s+(?!(?:session\s+|local\s+|global\s+)?transaction\b)(?:session\s+|local\s+|global\s+)?[a-zA-Z_@]/i.test(sql)) {
             // セッション変数: SET [SESSION] statement_timeout = 500 / read_only = ON など
             const res = this._executeSetSessionVar(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(reindex|checkpoint|flush|cluster|deallocate\s+all)\b/i.test(sql)) {
             // 保守系コマンド。LuminaDB はインメモリなので実効を持たないが、
             // 実DB向けスクリプトをそのまま流せるよう受理する（VACUUM だけは実処理あり）
             const verb = sql.match(/^[a-zA-Z_]+/)[0].toUpperCase();
             resultSet = [{ Result: "Success", Message: `${verb} accepted (no-op: LuminaDB keeps everything in memory; use VACUUM to compact).` }];
          }
          else if (/^(set\s+(session\s+|local\s+)?transaction\b|lock\s+tables?\b|unlock\s+tables?\b|grant\b|revoke\b|comment\s+on\b|analyze\b(?!\s+table)|discard\b)/i.test(sql)) {
             // セッション制御・権限系: 単一ユーザーのブラウザ内DBでは意味を持たないが、
             // 実DB向けスクリプトをそのまま流せるよう受理して記録のみ行う（COMMENT ON は保存する）
             const res = this._executeSessionStatement(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^values\s*\(/i.test(sql)) {
             // 表値コンストラクタ (VALUES (1, 'a'), (2, 'b')): 列名は column1..N
             const res = this._executeValuesStatement(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(prepare|execute|deallocate)\b/i.test(sql)) {
             // プリペアドステートメント: PREPARE name FROM '...' / EXECUTE name [USING ...] / DEALLOCATE
             const res = this._executePrepared(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(check|analyze|checksum|repair)\s+table\b/i.test(sql)) {
             // CHECK TABLE: 制約の整合性検査 / ANALYZE TABLE: 列統計レポート
             // CHECKSUM TABLE: 内容のチェックサム / REPAIR TABLE: 受理のみ（破損しない構造）
             const res = this._executeTableMaintenance(sql);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^table\s+/i.test(sql)) {
             // MySQL 8 の TABLE 文: SELECT * FROM の短縮形（ORDER BY / LIMIT / OFFSET 可）
             const tm = sql.match(/^table\s+([a-zA-Z0-9_]+)([\s\S]*)$/i);
             const tail = tm ? tm[2] : null;
             if (!tm || !/^(\s+order\s+by\s+[a-zA-Z0-9_\s,]+?)?(\s+limit\s+\d+(?:\s*,\s*\d+)?)?(\s+offset\s+\d+)?\s*$/i.test(tail)) {
                 throw new Error("Syntax Error in TABLE. Use TABLE <name> [ORDER BY col [ASC|DESC]] [LIMIT n] [OFFSET n].");
             }
             let tsql = this._expandViews(`SELECT * FROM ${tm[1]}${tail}`, strMap);
             tsql = this._expandSubqueries(tsql, strMap);
             const parsed = this._parseSelect(tsql);
             const plan = this._optimizeSelect(parsed, false, strMap);
             const res = this._executeSelectPlan(plan, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^refresh\s+materialized\s+view\b/i.test(sql)) {
             // REFRESH MATERIALIZED VIEW <name>: 定義クエリを再実行して実体を差し替える
             const res = this._refreshMatView(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows;
          }
          else if (/^(create|truncate|drop|alter|rename|optimize|vacuum)/i.test(sql)) {
             // ALTER TABLE t <action>, <action>, ... （カンマ区切りの複数アクション）は
             // 標準・MySQL・PostgreSQL いずれも認める形。個別アクションへ分解して順に適用する。
             // 従来は 1 つ目しか見ないか構文エラーになっていた
             const multi = this._splitAlterActions(sql);
             if (multi) {
                 const msgs = [];
                 for (const one of multi) {
                     const r = this._executeDDL(one, strMap);
                     (r.data || []).forEach(d => { if (d && d.Message) msgs.push(d.Message); });
                 }
                 resultSet = [{ Result: "Success", Message: msgs.join(' ') }];
                 affectedRows = 0;
             } else {
             const res = this._executeDDL(sql, strMap);
             resultSet = res.data;
             affectedRows = res.affectedRows || 0;
             // IF EXISTS / IF NOT EXISTS で何もしなかった DDL は「成功」を返すが、
             // 移行スクリプトでは取りこぼしに気づけない。警告として残す
             if (resultSet && resultSet.length === 1 && typeof resultSet[0].Message === 'string'
                 && /\bSkipped\.$/.test(resultSet[0].Message)) {
                 this._warn('DDL_NOOP', resultSet[0].Message);
             }
             }
          }
          else {
             // 先頭の語を見て、綴り違いなら候補を添える。
             // 表名・列名には 'Did you mean ...' が出るのに、
             // 文の頭のキーワードだけは何も言わずに落ちていた
             throw new Error(this._syntaxErrorMessage(sql));
          }

        } catch (e) {
          if (!isSubquery) this.cleanupTempTables();
          const msg = this._humanizeError(e.message, strMap);
          if (isTopLevel) { this._deadline = 0; this._recordProfile(rawSql, startTime, -1, msg); }
          const out = { error: msg, errorCode: this._errorCodeOf(msg) };
          if (this._warnings && this._warnings.length > 0) out.warnings = this._warnings.slice();
          return out;
        }

        if (!isSubquery) this.cleanupTempTables();

        const executionTime = performance.now() - startTime;
        if (isTopLevel) { this._deadline = 0; this._recordProfile(rawSql, startTime, resultSet ? resultSet.length : 0, null); }
        // 文字列プールの自動回収。UPDATE を繰り返すと参照されない文字列が溜まり続けるので、
        // 膨らみに印が付いた表をここで詰める。文が成功した後・トランザクションの外だけ:
        // 巻き戻しはプールの長さを控えて splice で戻すため、控えが生きている間に詰めると
        // 復元が壊れる（Table.compactStringPools の注意書きと同じ理由）
        if (isTopLevel && !this.inTransaction) {
            for (const tn in this.tables) {
                const tb = this.tables[tn];
                if (tb && tb._poolBloat) tb.compactStringPools();
            }
        }
        const out = {
          data: resultSet,
          executionTime: Math.max(0.01, executionTime).toFixed(2),
          // 名前に反して「走査した行数」ではなく **結果の行数（DML なら変更した行数）** です。
          // 走査した行数はどこでも数えていません（数えると走査そのものが遅くなるため）。
          // 索引が効いたかどうかは下の indexUsed で判ります
          scannedRows: affectedRows
        };
        // 索引が使えた場合だけ 'table(column)' が入る。全表走査なら付かない
        if (this._lastIndexUsed) out.indexUsed = this._lastIndexUsed;
        if (outColumns && (!resultSet || resultSet.length === 0)) out.columns = outColumns;
        // SHOW WARNINGS 自身の結果には（読み取った）警告を重ねて付けない
        if (!this._isShowWarnings && this._warnings && this._warnings.length > 0) out.warnings = this._warnings.slice();
        return out;
      }

      // 実行時間の上限チェック。行ループの内側から一定間隔で呼ばれる。
      // ブラウザではクエリが UI スレッドを止めるため、暴走を確実に切る手段が要る
      _checkDeadline() {
          if (this._deadline && performance.now() > this._deadline) {
              const ms = this.statementTimeoutMs;
              this._deadline = 0;
              const e = new Error(`Statement timeout: query exceeded ${ms} ms (SET statement_timeout = 0 to disable).`);
              e.__fatal = true;   // DECLARE HANDLER で捕まえられない（時間上限の保証を守るため）
              throw e;
          }
      }

      // 行ループ用の軽量な期限チェッカを作る。statement_timeout 未設定なら
      // 何もしないクロージャを返すので、既定経路のコストは実質ゼロ。
      // 1024 行ごとにだけ時刻を読む（performance.now() を毎行呼ぶと逆に遅くなる）
      _mkTick() {
          const dl = this._deadline;
          if (!dl) return function () {};
          const ms = this.statementTimeoutMs;
          let n = 0;
          return function () {
              if ((++n & 1023) !== 0) return;
              if (performance.now() > dl) {
                  const e = new Error(`Statement timeout: query exceeded ${ms} ms (SET statement_timeout = 0 to disable).`);
                  e.__fatal = true;
                  throw e;
              }
          };
      }

      // 読み取り専用モードで許可する文かどうか（WITH 句は本体の文種で判定する）
      _isReadOnlyStatement(sql) {
          let s = String(sql).trim();
          if (/^with\s/i.test(s)) {
              const bodyIdx = s.toLowerCase().lastIndexOf(')');
              if (bodyIdx !== -1) s = s.slice(bodyIdx + 1).trim();
          }
          // PRAGMA は参照形（'=' を含まない）だけ許可する（PRAGMA user_version = n は書き込み）
          if (/^pragma\b/i.test(s)) return !/=/.test(s);
          // SELECT ... INTO <table> は新しい表を作るので参照系ではない
          if (/^select\b[\s\S]*?\s+into\s+[a-zA-Z0-9_]+\s+from\b/i.test(s)) return false;
          // CHECKSUM TABLE は内容を読むだけ（REPAIR / DO は副作用を持ち得るので対象外）
          return /^(select|explain|show|describe|desc|table|values|check|checksum\s+table|analyze\s+table|use\b)/i.test(s);
      }

      // 直近クエリのプロファイルを記録し、閾値を超えたものは slowLog へ積む
      _recordProfile(sql, startTime, rows, error) {
          const ms = performance.now() - startTime;
          const text = String(sql).replace(/\s+/g, ' ').trim().slice(0, 200);
          // 「直前のクエリ」を読むための文が、自分自身をその「直前」にしていた。
          // 実行時間パネルは開くたびに SHOW PROFILE と SHOW SLOW QUERIES を流すので、
          // 2 回目に開くと直前のクエリが **SHOW SLOW QUERIES** になり、
          // 見たかった問い合わせが消えていた。読むだけの文は記録しない
          if (/^\s*show\s+(?:profile|slow\s+queries|warnings|count\s*\(\s*\*\s*\)\s+warnings)\b/i.test(text)) return;
          this.lastProfile = { sql: text, ms: Number(ms.toFixed(3)), rows, error: error || null };
          // 直近の何本かを持っておく（`SHOW PROFILE 10` が読む）。
          // 1 本しか無いと「さっき遅かったのはどれか」を追えない
          if (!this.profileLog) this.profileLog = [];
          this.profileLog.push(this.lastProfile);
          if (this.profileLog.length > 100) this.profileLog.shift();
          if (ms >= this.slowLogThresholdMs || error) {
              this.slowLog.push(this.lastProfile);
              if (this.slowLog.length > 100) this.slowLog.shift();
          }
      }
    }
