    // ============================================================================
    // [DatabaseEngine Expression] - SQL 式を JavaScript の関数へ組み立てる
    // ============================================================================
    // 式評価ヘルパー（__EXPR_LIB / LUMINA_FN_ARITY など）は
    // js/engine/engine-expr-lib.js にある。読み込み順もその順。
    // ============================================================================
    // コンパイル済み式の LRU キャッシュ（全エンジンインスタンスで共有。
    // 生成コードはテーブル辞書を引数で受け取るだけなので、インスタンスに依存しない）
    DatabaseEngine._exprCache = new Map();
    DatabaseEngine._exprCacheMax = 500;
    DatabaseEngine._exprCacheStats = { hit: 0, miss: 0 };

    Object.assign(DatabaseEngine.prototype, {

      // 文字列リテラルを __STR_N__ トークンへ退避（strMapへ追記）
      // SQL標準の引用符二重化 ('' / "") も受理し、内部表現はバックスラッシュ
      // エスケープへ正規化する（JSソースへの再挿入時に安全な形式で統一するため）
      _maskStrings(sql, strMap) {
          // 16 進リテラル `X'4869'` / `0x4869` を先に処理する。
          // 従来はこの綴りを知らず、`X'DEADBEEF'` が「X」＋文字列リテラルに割れて
          // **ソーステキストがそのまま列へ入り**（HEX() がその文字列を再符号化して
          // 別の値を返す＝黙って壊れる）、裸の `SELECT X'41'` は
          // "Column 'x__str_0__' not found." になっていた。
          // MySQL と同じく `X'h'` は `UNHEX('h')` と同義に落とす（HEX との往復も成立する）
          sql = sql.replace(/(^|[^a-zA-Z0-9_.$'"])(?:[xX]'([0-9a-fA-F]*)'|0[xX]([0-9a-fA-F]+))(?![0-9a-zA-Z_])/g,
              (m, pre, q1, q2) => {
                  const digits = (q1 !== undefined ? q1 : q2);
                  if (digits.length % 2 !== 0) {
                      throw new Error(`Invalid hex literal: '${digits}' has an odd number of digits.`);
                  }
                  strMap.push(`'${digits}'`);
                  return `${pre}__unhex(__STR_${strMap.length - 1}__)`;
              });
          return sql.replace(/('(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")/g, match => {
              const q = match[0];
              const inner = match.slice(1, -1).replace(q === "'" ? /''/g : /""/g, '\\' + q);
              strMap.push(q + inner + q);
              return `__STR_${strMap.length - 1}__`;
          });
      },

      // 退避済みリテラル（引用符付き・バックスラッシュエスケープ）から生の文字列値を取り出す
      _unquoteLiteral(lit) {
          return lit.slice(1, -1).replace(/\\(['"\\])/g, '$1');
      },

      // 生の文字列値を、パーサが安全に受理できる引用符付きリテラルへ変換する
      _quoteLiteral(v) {
          return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
      },

      // __STR_N__ トークンを元の文字列リテラルへ復元
      // ------------------------------------------------------------------
      // `__in(x, [ ...リテラル... ])` のリストを、行ごとの関数の**外**へ出す。
      //
      // __in は 32 要素以上のリストを Set に起こして使い回す仕組みを持っている
      // （LUMINA_IN_SETS は配列そのものを鍵にした WeakMap）。ところが
      // コンパイル結果の中では `[1, 2, ..., 999]` という**配列リテラル**なので、
      // 1 行評価するたびに新しい配列が出来る。鍵が毎回変わるので WeakMap は
      // 一度も当たらず、行ごとに Set を作り直していた。
      //
      // 20 万行 × 1,000 要素で 4.2 秒。IN のリストが副問い合わせから展開された
      // ものでも同じ形になるので、`WHERE g IN (SELECT ...)` も丸ごと巻き込まれる。
      //
      // リテラルだけで出来ているリストは行に依存しないので、関数の外で 1 度だけ
      // 作れば済む。外に出しさえすれば、既にある Set の仕組みがそのまま効く。
      //
      // 動かすのは「中身が数値・文字列・真偽・NULL のリテラルだけ」のときに限る。
      // 列参照や関数呼び出しが混じるリストは行ごとに値が変わりうるので触らない
      // （そこは元から線形のままでよい。長さも普通は短い）。
      // ------------------------------------------------------------------
      _hoistInListLiterals(s) {
          if (s.indexOf('__in(') === -1) return { src: s, decls: '' };
          // リテラルだけか。文字列は復元済みなので引用符ごと数える。
          // 引用符の中は素通しし、外に識別子らしきものがあれば諦める
          const isLiteralList = (body) => {
              let i = 0, count = 0;
              while (i < body.length) {
                  const ch = body[i];
                  if (ch === "'" || ch === '"') {
                      const q = ch; i++;
                      while (i < body.length) {
                          if (body[i] === '\\') { i += 2; continue; }
                          if (body[i] === q) { i++; break; }
                          i++;
                      }
                      continue;
                  }
                  if (/[A-Za-z_$]/.test(ch)) {
                      // null / true / false 以外の語が出たら行に依存しうる
                      const w = body.slice(i).match(/^[A-Za-z_$][\w$]*/)[0];
                      if (!/^(null|true|false|undefined|NaN|Infinity|e|E)$/.test(w)) return false;
                      i += w.length;
                      continue;
                  }
                  if (ch === '[' || ch === '(' || ch === '{') return false;   // 入れ子は対象外
                  if (ch === ',') count++;
                  i++;
              }
              return count >= 24;   // 短いリストは外に出すほどでもない（__in も線形のまま）
          };

          const decls = [];
          let out = '', at = 0;
          for (;;) {
              const start = s.indexOf('__in(', at);
              if (start === -1) { out += s.slice(at); break; }
              // 第 2 引数の '[' を、深さを数えながら探す
              let i = start + '__in('.length, depth = 0, listAt = -1;
              while (i < s.length) {
                  const ch = s[i];
                  if (ch === "'" || ch === '"') {
                      const q = ch; i++;
                      while (i < s.length) {
                          if (s[i] === '\\') { i += 2; continue; }
                          if (s[i] === q) { i++; break; }
                          i++;
                      }
                      continue;
                  }
                  if (ch === '(' || ch === '[') { if (depth === 0 && ch === '[') { listAt = i; break; } depth++; }
                  else if (ch === ')' || ch === ']') { if (depth === 0) break; depth--; }
                  i++;
              }
              if (listAt === -1) { out += s.slice(at, start + 5); at = start + 5; continue; }
              // '[' に対応する ']' を探す
              let j = listAt + 1, d = 1;
              while (j < s.length && d > 0) {
                  const ch = s[j];
                  if (ch === "'" || ch === '"') {
                      const q = ch; j++;
                      while (j < s.length) {
                          if (s[j] === '\\') { j += 2; continue; }
                          if (s[j] === q) { j++; break; }
                          j++;
                      }
                      continue;
                  }
                  if (ch === '[') d++;
                  else if (ch === ']') d--;
                  j++;
              }
              if (d !== 0) { out += s.slice(at, start + 5); at = start + 5; continue; }
              const body = s.slice(listAt + 1, j - 1);
              if (!isLiteralList(body)) { out += s.slice(at, start + 5); at = start + 5; continue; }
              const name = `__INLIST_${decls.length}`;
              decls.push(`var ${name} = [${body}];`);
              out += s.slice(at, listAt) + name;
              at = j;
          }
          return { src: out, decls: decls.length ? '\n' + decls.join('\n') : '' };
      },

      // ------------------------------------------------------------------
      // SQL 標準の「キーワード引数」を、ふつうの関数呼び出しへ正規化する。
      //
      //   EXTRACT(YEAR FROM d)      -> __extract('YEAR', d)
      //   TRIM(LEADING 'x' FROM s)  -> __trim_dir('L', 'x', s)
      //   SUBSTRING(s FROM 2 FOR 3) -> SUBSTRING(s, 2, 3)
      //   DATE '2026-01-01'         -> __cast(..., 'DATEONLY')
      //
      // 後段（比較・論理・関数名の解決）は「関数呼び出しの形」だけを相手にすれば
      // よくなる。_compileConditionUncached から切り出したのは、
      // あの 1 メソッドが 858 行あって、どこからどこまでが 1 つの工程なのかを
      // 読み取るのにファイル全体を追う必要があったため。
      // 入出力は文字列 1 本（strMap は INTERVAL のリテラルを足すために渡す）
      // ------------------------------------------------------------------
      _rewriteStandardSyntax(s, strMap) {
          // 特殊構文の前処理（キーワード引数を文字列リテラル化して通常の関数呼び出しへ正規化する）
          // POSITION(sub IN str) は IN リスト置換より先に処理する必要がある
          s = s.replace(/\bPOSITION\s*\(([^()]+?)\s+IN\s+/gi, (m, sub) => `__locate(${sub}, `);
          s = s.replace(/\bEXTRACT\s*\(\s*(YEAR|QUARTER|MONTH|WEEK|DAY|HOUR|MINUTE|SECOND|EPOCH|DOW|DOY)\s*(?:FROM\b|,)/gi, (m, unit) => `__extract('${unit.toUpperCase()}', `);
          s = s.replace(/\bTIMESTAMPDIFF\s*\(\s*(YEAR|QUARTER|MONTH|WEEK|DAY|HOUR|MINUTE|SECOND)\s*,/gi, (m, unit) => `__timestampdiff('${unit.toUpperCase()}',`);
          s = s.replace(/\bTIMESTAMPADD\s*\(\s*(YEAR|QUARTER|MONTH|WEEK|DAY|HOUR|MINUTE|SECOND)\s*,/gi, (m, unit) => `__timestampadd('${unit.toUpperCase()}',`);
          // INTERVAL '1 day' / INTERVAL '2 hours'（PostgreSQL の文字列形式）を数値形式へ正規化する
          s = s.replace(/\bINTERVAL\s+__STR_(\d+)__/gi, (m, idx) => {
              const lit = this._unquoteLiteral(strMap[Number(idx)]).trim();
              const im = lit.match(/^(-?\d+)\s*(year|quarter|month|week|day|hour|minute|second)s?$/i);
              if (!im) throw new Error(`Invalid interval literal '${lit}'. Use INTERVAL '<n> <unit>' (year/quarter/month/week/day/hour/minute/second).`);
              return `INTERVAL ${im[1]} ${im[2].toUpperCase()}`;
          });
          s = s.replace(/\bINTERVAL\s+(.+?)\s+(YEAR|QUARTER|MONTH|WEEK|DAY|HOUR|MINUTE|SECOND)S?\b/gi, (m, n, unit) => `__interval((${n}), '${unit.toUpperCase()}')`);
          // SQL Server 系 DATEADD / DATEPART / DATENAME / 3引数 DATEDIFF: 先頭の datepart
          // キーワード（バREワード）を文字列リテラル化し、__resolve による列誤認を防ぐ。
          // 長い綴りを先に並べ、末尾を \s*, で固定して関数呼び出し先頭のみ一致させる。
          const __DP = 'DAYOFYEAR|WEEKDAY|QUARTER|MINUTE|SECOND|MONTH|YEAR|WEEK|HOUR|DAY|YYYY|DOY|WOY|QQ|MM|WK|WW|HH|MI|SS|DW|DY|DD|YY|Q|M|W|D|N|Y|S';
          s = s.replace(new RegExp('\\bDATEADD\\s*\\(\\s*(' + __DP + ')\\s*,', 'gi'), (m, u) => `__dateadd('${u.toUpperCase()}',`);
          s = s.replace(new RegExp('\\bDATEPART\\s*\\(\\s*(' + __DP + ')\\s*,', 'gi'), (m, u) => `__datepart('${u.toUpperCase()}',`);
          s = s.replace(new RegExp('\\bDATENAME\\s*\\(\\s*(' + __DP + ')\\s*,', 'gi'), (m, u) => `__datename('${u.toUpperCase()}',`);
          s = s.replace(new RegExp('\\bDATEDIFF\\s*\\(\\s*(' + __DP + ')\\s*,', 'gi'), (m, u) => `__datediff('${u.toUpperCase()}',`);
          // 単位キーワードが綴り違いだと上の置換が働かず、素の関数呼び出しとして残る。
          // すると「関数 DATEPART は存在しません。DATEPART の間違いでは？」という
          // 自分自身を候補に挙げる意味不明なエラーになっていた。ここで単位名を名指しして知らせる
          {
              const leftover = s.match(/\b(DATEADD|DATEPART|DATENAME|TIMESTAMPADD|TIMESTAMPDIFF)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,/i);
              if (leftover) {
                  throw new Error(`Unsupported date unit '${leftover[2]}' in ${leftover[1].toUpperCase()}. `
                      + `Supported: year, quarter, month, week, day, dayofyear, weekday, hour, minute, second `
                      + `(and the usual abbreviations yy, qq, mm, dd, wk, hh, mi, ss).`);
              }
          }
          // TRIM([LEADING|TRAILING|BOTH] [chars] FROM str) — SQL標準構文（_parseSelect 側でも
          // FROM 句誤認防止のためカンマ形式へ正規化されるので、FROM とカンマの両形式を受理する）
          // 方向コード: LEADING→L / TRAILING→R / BOTH→B
          const _trimDir = (dir) => /^t/i.test(dir) ? 'R' : dir[0].toUpperCase();
          s = s.replace(/\bTRIM\s*\(\s*(LEADING|TRAILING|BOTH)\s*(?:FROM\b|,)\s*/gi, (m, dir) => `__trim_dir('${_trimDir(dir)}', null, `);
          s = s.replace(/\bTRIM\s*\(\s*(LEADING|TRAILING|BOTH)\s+((?:[^()]|\([^()]*\))+?)\s*(?:FROM\b|,)\s*/gi, (m, dir, ch) => `__trim_dir('${_trimDir(dir)}', ${ch}, `);
          s = s.replace(/\bTRIM\s*\(\s*(__STR_\d+__)\s*(?:\s+FROM\s+|,\s*)/gi, (m, ch) => `__trim_dir('B', ${ch}, `);
          // SUBSTRING(str FROM pos [FOR len]) — SQL標準構文をカンマ形式へ
          s = s.replace(/\bSUBSTRING\s*\(((?:[^()]|\([^()]*\))+?)\s+FROM\s+/gi, (m, pre) => `SUBSTRING(${pre}, `);
          s = s.replace(/\bSUBSTRING\s*\(((?:[^()]|\([^()]*\))+?)\s+FOR\s+/gi, (m, pre) => `SUBSTRING(${pre}, `);
          // DATE '2026-01-01' / TIMESTAMP '...' 日付リテラル（格納形式の文字列へ正規化して比較可能に）
          // 型付きリテラル: DATE '...' は日付だけ、TIMESTAMP '...' は日付＋時刻
          // TIME '10:00:00' も同じ綴りの型付きリテラル。DATE / TIMESTAMP だけを
          // 受けていたため、`TIME '10:00:00'` は "Malformed expression" で落ちていた
          // （3 つ揃って初めて「標準の型付きリテラルが書ける」と言える）
          s = s.replace(/\b(DATE|TIMESTAMP|TIME)\s+(__STR_\d+__)/gi,
              (m, kw, tok) => {
                  if (/^time$/i.test(kw)) return `__time(${tok})`;
                  return `__cast(${tok}, '${/^date$/i.test(kw) ? 'DATEONLY' : 'DATE'}')`;
              });
          // LAST_INSERT_ID() はクエリ実行時点の値へ定数畳み込みする
          // （コンパイル済み関数からはエンジンインスタンスへ到達できないため）
          s = s.replace(/\bLAST_INSERT_ID\s*\(\s*\)/gi, () => `(${Number(this.lastInsertId) || 0})`);
          return s;
      },

      // ------------------------------------------------------------------
      // 変数をコンパイル時の値へ畳み込む。
      //
      //   @@version / @@rowcount …  システム変数
      //   @name                     ユーザー変数（未定義は NULL）
      //
      // 実行時ではなくコンパイル時に潰すのは、出来上がった関数から
      // エンジンのインスタンスへ到達できないため。
      // '@@x' が '@' + '@x' に割れないよう、システム変数を先に消費する
      // ------------------------------------------------------------------
      _foldVariables(s, strMap) {
          // システム変数 @@name（MySQL / SQL Server 形式）をコンパイル時に畳み込む。
          // ユーザー変数 @name の処理より前に消費する必要がある（'@@x' が '@' + '@x' に割れるため）
          s = s.replace(/@@([a-zA-Z_][a-zA-Z0-9_]*)/g, (m, nm) => {
              const key = nm.toLowerCase();
              if (key === 'version' || key === 'lumina_version') {
                  strMap.push(this._quoteLiteral(typeof LUMINA_VERSION !== 'undefined' ? LUMINA_VERSION : '0'));
                  return `__STR_${strMap.length - 1}__`;
              }
              if (key === 'identity' || key === 'last_insert_id') return `(${Number(this.lastInsertId) || 0})`;
              if (key === 'rowcount') return `(${Number(this._lastRowCount) || 0})`;
              const sv = this.sessionSettings ? this.sessionSettings[key] : undefined;
              if (sv === undefined) throw new Error(`Unknown system variable '@@${nm}'.`);
              if (!isNaN(sv) && String(sv).trim() !== '') return `(${Number(sv)})`;
              strMap.push(this._quoteLiteral(String(sv)));
              return `__STR_${strMap.length - 1}__`;
          });

          // ユーザー変数 @name をコンパイル時に現在値のリテラルへ畳み込む（未定義は NULL）。
          // 文字列リテラル内の '@' はマスク済みのため影響しない
          s = s.replace(/@([a-zA-Z_][a-zA-Z0-9_]*)/g, (m, nm) => {
              const v = this.userVars ? this.userVars[nm.toLowerCase()] : undefined;
              if (v === undefined || v === null) return 'null';
              if (typeof v === 'number') return isFinite(v) ? `(${v})` : 'null';
              if (typeof v === 'boolean') return v ? 'true' : 'false';
              strMap.push(this._quoteLiteral(String(v)));
              return `__STR_${strMap.length - 1}__`;
          });
          return s;
      },
      _restoreStrings(sql, strMap) {
          if (!strMap) return sql;
          return sql.replace(/__STR_(\d+)__/g, (m, i) => strMap[Number(i)] !== undefined ? strMap[Number(i)] : m);
      },

      // ユーザー定義スカラー関数 (CREATE FUNCTION) をコンパイル前に本体へ展開する。
      // 実行時ディスパッチではなく「呼び出し箇所への式の埋め込み」なので、
      // 行評価コストは組み込み関数と変わらない。再帰は深度制限で遮断する。
      _inlineUserFunctions(s, strMap, depth) {
          const fns = this.functions;
          if (!fns) return s;
          const names = Object.keys(fns);
          if (names.length === 0 || !/[a-zA-Z_]/.test(s)) return s;
          if ((depth || 0) > 8) throw new Error('User-defined function nesting depth limit (8) exceeded.');
          // 自分を呼ぶ関数は、展開では畳めない。
          //
          // 深度で打ち切ると `f(x)` が名前解決の前に残り、
          //   Function 'f' does not exist. Did you mean 'IF'?
          // という「在るのに無い」と言うエラーになっていた。作った時点で判ることなので、
          // ここで名指しして断る（本当に無い名前と区別できるように）
          for (const n of names) {
              const body = fns[n] && fns[n].body;
              if (body && new RegExp('\\b' + n + '\\s*\\(', 'i').test(String(body))) {
                  const used = new RegExp('\\b' + n + '\\s*\\(', 'i').test(s);
                  if (used) {
                      throw new Error(`Function '${n}' calls itself. LuminaDB expands user-defined functions into the expression, so recursion is not supported — rewrite it so it does not call itself (a recursive CTE can do the looping).`);
                  }
              }
          }
          const re = new RegExp('\\b(' + names.map(n => n.replace(/[^a-zA-Z0-9_]/g, '')).join('|') + ')\\s*\\(', 'gi');
          let out = '', last = 0, m, found = false;
          re.lastIndex = 0;
          while ((m = re.exec(s))) {
              const name = m[1].toLowerCase();
              const fn = fns[name];
              if (!fn) continue;
              // 直前が識別子文字なら別名の一部（my_add2( 等）なので触らない
              const prev = m.index > 0 ? s[m.index - 1] : '';
              if (/[a-zA-Z0-9_.]/.test(prev)) continue;
              const open = m.index + m[0].length - 1;
              const close = this._scanBalanced(s, open);
              if (close === -1) throw new Error(`Syntax Error in call to function '${name}'.`);
              const argStr = s.slice(open + 1, close).trim();
              const args = argStr === '' ? [] : this._splitSelectClause(argStr);
              if (args.length !== fn.params.length) {
                  throw new Error(`Function '${name}' expects ${fn.params.length} argument(s), got ${args.length}.`);
              }
              // 本体の文字列リテラルを退避してから仮引数を実引数へ置換する
              let body = this._maskStrings(fn.body, strMap);
              fn.params.forEach((p, i) => {
                  body = body.replace(new RegExp('\\b' + p + '\\b', 'gi'), () => `(${args[i]})`);
              });
              out += s.slice(last, m.index) + '(' + body + ')';
              last = close + 1;
              re.lastIndex = last;
              found = true;
          }
          if (!found) return s;
          out += s.slice(last);
          return this._inlineUserFunctions(out, strMap, (depth || 0) + 1);
      },

      // '::' / COLLATE のように「直前の 1 単位」を被演算子に取る後置演算子の共通処理。
      // 位置 at の直前を後方走査して被演算子の開始位置を返す（括弧・関数呼び出しも 1 単位）
      _operandStartBefore(s, at, what) {
          let i = at - 1;
          while (i >= 0 && /\s/.test(s[i])) i--;
          if (i < 0) throw new Error(`Syntax Error near '${what}'.`);
          if (s[i] === ')') {
              let d = 0, j = i;
              for (; j >= 0; j--) {
                  if (s[j] === ')') d++;
                  else if (s[j] === '(') { d--; if (d === 0) break; }
              }
              if (j < 0) throw new Error(`Syntax Error near '${what}': unbalanced parentheses.`);
              let k = j - 1;
              while (k >= 0 && /[a-zA-Z0-9_.]/.test(s[k])) k--;
              return { start: k + 1, end: i };
          }
          let k = i;
          while (k >= 0 && /[a-zA-Z0-9_.]/.test(s[k])) k--;
          if (k === i) throw new Error(`Syntax Error near '${what}'.`);
          if (k >= 0 && s[k] === '-' && (k === 0 || !/[a-zA-Z0-9_.)]/.test(s[k - 1]))) k--;
          return { start: k + 1, end: i };
      },

      // JSON アクセス演算子を関数呼び出しへ畳む（PostgreSQL / MySQL 共通の書き方）。
      //   j -> 'a'    要素を JSON のまま      j ->> 'a'   要素をテキストで
      //   j #> '{a,b}' パス配列で JSON       j #>> '{a,b}' パス配列でテキスト
      //   a @> b      a が b を含む          a <@ b      a が b に含まれる
      // 左辺は _operandStartBefore で後方走査、右辺は前方の1プライマリだけを取る。
      // これにより比較演算子より強く結合し（`j->>'a' = 'x'` が正しく割れる）、
      // `j->'a'->>'b'` の連鎖も左から順に畳める
      _JSON_OPS: [
          ['#>>', '__json_hash_arrow_text'],
          ['#>', '__json_hash_arrow'],
          ['->>', '__json_arrow_text'],
          ['->', '__json_arrow'],
          ['@>', '__json_contains_op'],
          ['<@', '__json_contained_op']
      ],

      // PostgreSQL の照合演算子。~ 系は正規表現、~~ 系は LIKE の別綴り。
      // 長い綴りを先に並べる（'!~~*' が '!~' で切れないように）
      _MATCH_OPS: [
          ['!~~*', '__op_nilike'],
          ['!~~', '__op_nlike'],
          ['~~*', '__op_ilike'],
          ['~~', '__op_like'],
          ['!~*', '__op_niregex'],
          ['!~', '__op_nregex'],
          ['~*', '__op_iregex'],
          ['~', '__op_regex']
      ],

      // <left> <op> <right> を関数呼び出しへ畳む（左は後方走査、右は 1 プライマリ）
      _rewriteMatchOps(s) {
          if (s.indexOf('~') === -1) return s;
          for (let guard = 0; guard < 128; guard++) {
              let best = -1, op = null, fn = null;
              for (const [sym, f] of this._MATCH_OPS) {
                  const at = s.indexOf(sym);
                  if (at === -1) continue;
                  if (best === -1 || at < best || (at === best && sym.length > op.length)) { best = at; op = sym; fn = f; }
              }
              if (best === -1) return s;
              const { start, end } = this._operandStartBefore(s, best, op);
              const right = this._primaryAfter(s, best + op.length, op);
              s = s.slice(0, start) + `${fn}(${s.slice(start, end + 1)}, ${s.slice(right.start, right.end + 1)})` + s.slice(right.end + 1);
          }
          return s;
      },

      _rewriteJsonOps(s) {
          if (!/->|#>|@>|<@/.test(s)) return s;
          for (let guard = 0; guard < 128; guard++) {
              // 最も左に現れる演算子を選ぶ（同位置なら長い綴りを優先）
              let best = -1, op = null, fn = null;
              for (const [sym, f] of this._JSON_OPS) {
                  const at = s.indexOf(sym);
                  if (at === -1) continue;
                  if (best === -1 || at < best || (at === best && sym.length > op.length)) { best = at; op = sym; fn = f; }
              }
              if (best === -1) return s;
              const { start, end } = this._operandStartBefore(s, best, op);
              const right = this._primaryAfter(s, best + op.length, op);
              const args = `${s.slice(start, end + 1)}, ${s.slice(right.start, right.end + 1)}`;
              // @> / <@ は __json_contains の引数順（対象, 候補）に合わせる
              let rep;
              if (fn === '__json_contains_op') rep = `(__json_contains(${args}) === 1)`;
              else if (fn === '__json_contained_op') rep = `(__json_contains(${s.slice(right.start, right.end + 1)}, ${s.slice(start, end + 1)}) === 1)`;
              else rep = `${fn}(${args})`;
              s = s.slice(0, start) + rep + s.slice(right.end + 1);
          }
          return s;
      },

      // 位置 at 以降の「1プライマリ」（括弧グループ / 関数呼び出し / 識別子 / トークン / 数値）
      // の範囲を返す。_operandStartBefore の前方版
      _primaryAfter(s, at, what) {
          let i = at;
          while (i < s.length && /\s/.test(s[i])) i++;
          if (i >= s.length) throw new Error(`Syntax Error near '${what}': missing right operand.`);
          const start = i;
          if (s[i] === '-' || s[i] === '+') i++;
          if (s[i] === '(') {
              let d = 0;
              for (; i < s.length; i++) {
                  if (s[i] === '(') d++;
                  else if (s[i] === ')') { d--; if (d === 0) return { start, end: i }; }
              }
              throw new Error(`Syntax Error near '${what}': unbalanced parentheses.`);
          }
          let j = i;
          while (j < s.length && /[a-zA-Z0-9_.$]/.test(s[j])) j++;
          if (j === i) throw new Error(`Syntax Error near '${what}': missing right operand.`);
          // 関数呼び出しなら引数の括弧まで取り込む
          let k = j;
          while (k < s.length && /\s/.test(s[k])) k++;
          if (s[k] === '(') {
              let d = 0;
              for (let m = k; m < s.length; m++) {
                  if (s[m] === '(') d++;
                  else if (s[m] === ')') { d--; if (d === 0) return { start, end: m }; }
              }
              throw new Error(`Syntax Error near '${what}': unbalanced parentheses.`);
          }
          return { start, end: j - 1 };
      },

      // MySQL の中置整数除算 `a DIV b` を __div(a, b) へ畳む。
      // 左辺は後方走査、右辺は前方の1プライマリ（`7 DIV 2 DIV 2` の連鎖も左から畳める）
      _rewriteDivOp(s) {
          if (!/\bDIV\b/i.test(s)) return s;
          let from = 0;
          for (let guard = 0; guard < 64; guard++) {
              const rel = s.slice(from).match(/\bDIV\b/i);
              if (!rel) return s;
              const at = from + rel.index;
              // 直前が識別子文字なら関数名の一部（既に __div( へ畳まれた形）なので飛ばす
              if (at > 0 && /[a-zA-Z0-9_]/.test(s[at - 1])) { from = at + 3; continue; }
              if (/^\s*\(/.test(s.slice(at + 3))) { from = at + 3; continue; }
              const { start, end } = this._operandStartBefore(s, at, 'DIV');
              const right = this._primaryAfter(s, at + 3, 'DIV');
              const rep = `__div(${s.slice(start, end + 1)}, ${s.slice(right.start, right.end + 1)})`;
              s = s.slice(0, start) + rep + s.slice(right.end + 1);
              from = start + rep.length;
          }
          return s;
      },

      // <expr> IS [NOT] TRUE|FALSE を __is_bool(expr, want, negate) へ書き換える。
      // 左辺は `(sal > 150)` のような括弧式が主なので、正規表現で切るのではなく
      // _operandStartBefore で対応括弧まで後方走査する（入れ子の深さに依存しない）
      _rewriteIsBool(s) {
          if (!/\bIS\s+(?:NOT\s+)?(?:TRUE|FALSE)\b/i.test(s)) return s;
          let from = 0;
          for (let guard = 0; guard < 128; guard++) {
              const rel = s.slice(from).match(/\bIS\s+(NOT\s+)?(TRUE|FALSE)\b/i);
              if (!rel) return s;
              const at = from + rel.index;
              const { start, end } = this._operandStartBefore(s, at, 'IS TRUE/FALSE');
              const want = rel[2].toUpperCase() === 'TRUE' ? 'true' : 'false';
              const neg = rel[1] ? 'true' : 'false';
              const rep = `__is_bool(${s.slice(start, end + 1)}, ${want}, ${neg})`;
              s = s.slice(0, start) + rep + s.slice(at + rel[0].length);
              from = start + rep.length;
          }
          return s;
      },

      _COLLATIONS: new Set(['NOCASE', 'CI', 'BINARY', 'CS', 'NOACCENT', 'AI', 'NUMERIC', 'NATURAL', 'KANA']),

      // 照合順序を適用した比較用の値を返す（コンパイル済み式の外——並べ替え・
      // グループ化・DISTINCT・一意性検査——から使う。中身は __collate と同じ規則）
      _collateValue(v, name) {
          if (v === null || v === undefined) return v;
          const c = String(name || '').toUpperCase();
          const s = String(v);
          if (!c || c === 'BINARY' || c === 'CS') return s;
          if (c === 'NOACCENT' || c === 'AI') return s.normalize('NFD').replace(/[̀-゙ͯ-゜]/g, '');
          if (c === 'NUMERIC' || c === 'NATURAL') return s.replace(/\d+/g, (d) => d.padStart(20, '0'));
          if (c === 'NOCASE' || c === 'CI') return s.toLowerCase();
          if (c === 'KANA') {
              return s.normalize('NFKC').replace(/[\u30a1-\u30f6]/g,
                  (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60)).toLowerCase();
          }
          throw new Error(`Unknown collation '${name}'. `
              + `Use NOCASE / BINARY / NOACCENT / NUMERIC / KANA. `
              + `Locale-aware ordering (ICU) is not available; sort by a reading column instead.`);
      },

      // 式テキストが「照合順序付きの実列そのもの」を指していれば照合名を返す。
      // 関数呼び出しや演算を含む式は対象外（値が列そのものではないため）
      _collationOfExpr(text, aliases) {
          if (!text) return null;
          const m = String(text).trim().match(/^(?:([a-zA-Z_][a-zA-Z0-9_]*)\s*\.\s*)?([a-zA-Z_][a-zA-Z0-9_]*)$/);
          if (!m) return null;
          const qual = m[1] ? m[1].toLowerCase() : null;
          const col = m[2].toLowerCase();
          let found = null;
          for (const a in aliases) {
              if (qual && a.toLowerCase() !== qual) continue;
              const t = this.tables[aliases[a]];
              if (!t || !t.collations || !t.collations[col]) continue;
              if (found && found !== t.collations[col]) return null; // 曖昧
              found = t.collations[col];
          }
          return found;
      },

      // 列に照合順序が指定されている場合、その列への参照へ暗黙の COLLATE を挿す。
      // 既存の `_rewriteCollate` が比較の右辺にも同じ照合を伝播させるので、
      // `WHERE nm = 'APPLE'` が NOCASE 列で正しく一致するようになる。
      // aliases: { 別名 -> 実表名 }。SELECT 句ではなく条件・並べ替え・グループ化に使う
      // 修飾なしの列名が、いま見えている 2 つ以上の表に存在していたら拒否する。
      //
      // __resolve は `for (let alias in pts)` の**最初に見つかった表**を採って break する。
      // つまり `SELECT SUM(amount) FROM orders o JOIN payments p ON ...` は、どちらの
      // amount を足したのか書き手に判らないまま o.amount の合計を返していた。実DB
      // （MySQL 1052 / PostgreSQL / SQLite）はいずれも「曖昧」として拒否する。
      //
      // __resolve は行ごとに走るホットパスなので、そこでは検査しない。別名 -> 実表の
      // 対応が判っているコンパイル時に 1 度だけ見る。表が 1 つだけの問い合わせは
      // そもそも曖昧になり得ないので即 return する（既存の大多数のクエリは無コスト）
      // ignoreNames: SELECT の出力名（別名）。HAVING / ORDER BY / QUALIFY はこれらでも
      // 解決できるので、同名の基底列が複数あっても曖昧ではない
      _assertNoAmbiguousColumns(text, aliases, ignoreNames) {
          if (!text || !aliases) return text;
          // 別名と実表名の両方がキーとして入っているので、実表名の集合で数える
          const tableSet = new Set();
          for (const a in aliases) if (aliases[a]) tableSet.add(String(aliases[a]).toLowerCase());
          if (tableSet.size < 2) return text;

          // 列名 -> それを持つ表名の一覧
          const owners = Object.create(null);
          for (const tn of tableSet) {
              const t = this.tables[tn];
              if (!t || !t.cols) continue;
              for (const c in t.cols) {
                  if (!owners[c]) owners[c] = [];
                  if (!owners[c].includes(tn)) owners[c].push(tn);
              }
          }

          const sm = [];
          const s = this._maskStrings(text, sm);
          // 修飾子つき (`a.col`)、関数呼び出し (`f(`)、内部トークンは対象外
          const re = /\b([a-zA-Z_][a-zA-Z0-9_]*\s*\.\s*)?([a-zA-Z_][a-zA-Z0-9_]*)\b(\s*\()?/g;
          let m;
          while ((m = re.exec(s))) {
              if (m[1] || m[3]) continue;                       // 修飾済み / 関数呼び出し
              const name = m[2];
              if (name.startsWith('__')) continue;              // 内部トークン
              const lc = name.toLowerCase();
              if (ignoreNames && ignoreNames.has(lc)) continue; // SELECT の出力名
              const own = owners[lc];
              if (!own || own.length < 2) continue;
              throw new Error(`Column '${name}' is ambiguous: it exists in ${own.join(' and ')}. Qualify it with a table name or alias.`);
          }
          return text;
      },

      // 条件式を「深さ 0 の AND」で分割する（述語の押し下げ用）。
      // OR が深さ 0 に 1 つでもあれば分割しない（`a AND b OR c` は
      // `a` だけを先に適用すると結果が変わるため）。文字列は退避してから見る
      _splitTopLevelAnd(text) {
          if (!text) return [];
          const sm = [];
          const s = this._maskStrings(text, sm);
          const parts = [];
          let depth = 0, last = 0;
          const isWordBoundary = (i, len) => {
              const before = i === 0 ? ' ' : s[i - 1];
              const after = i + len >= s.length ? ' ' : s[i + len];
              return !/[a-zA-Z0-9_]/.test(before) && !/[a-zA-Z0-9_]/.test(after);
          };
          // BETWEEN a AND b の AND は「述語の区切り」ではない。数えずに割ると
          // `d BETWEEN '2021-01-01'` と `'2022-12-31'` という壊れた断片になり、
          // 押し下げ先が分かれた瞬間に「Malformed expression」で落ちていた
          let pendingBetween = 0;
          for (let i = 0; i < s.length; i++) {
              const ch = s[i];
              if (ch === '(' || ch === '[') depth++;
              else if (ch === ')' || ch === ']') depth--;
              else if (depth === 0) {
                  const rest = s.slice(i, i + 3).toLowerCase();
                  if (rest === 'or ' && isWordBoundary(i, 2)) return [];   // 深さ0の OR があれば分割しない
                  if (s.slice(i, i + 7).toLowerCase() === 'between' && isWordBoundary(i, 7)) {
                      pendingBetween++;
                      i += 6;
                      continue;
                  }
                  if (s.slice(i, i + 3).toLowerCase() === 'and' && isWordBoundary(i, 3)) {
                      if (pendingBetween > 0) { pendingBetween--; i += 2; continue; }
                      parts.push(s.slice(last, i));
                      last = i + 3;
                      i += 2;
                  }
              }
          }
          parts.push(s.slice(last));
          return parts.map(p => this._restoreStrings(p, sm).trim()).filter(p => p !== '');
      },

      _applyColumnCollations(text, aliases) {
          if (!text) return text;
          // 対象になる列名 -> 照合名（複数表で衝突する列名は曖昧なので対象外にする）
          const map = Object.create(null);
          const ambiguous = new Set();
          for (const a in aliases) {
              const t = this.tables[aliases[a]];
              if (!t || !t.collations) continue;
              for (const c in t.collations) {
                  if (map[c] !== undefined && map[c] !== t.collations[c]) ambiguous.add(c);
                  map[c] = t.collations[c];
              }
          }
          if (Object.keys(map).length === 0) return text;
          const sm = [];
          let s = this._maskStrings(text, sm);
          // 既に COLLATE が書かれている参照は触らない（明示指定を優先する）
          s = s.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*\s*\.\s*)?([a-zA-Z_][a-zA-Z0-9_]*)\b(\s*\()?(\s+collate\b)?/gi,
              (m, qual, name, call, already) => {
                  if (call || already) return m;
                  const lc = name.toLowerCase();
                  if (!map[lc] || ambiguous.has(lc)) return m;
                  return `${m} COLLATE ${map[lc]}`;
              });
          return this._restoreStrings(s, sm);
      },

      // 配列・JSON 配列・文字列の添字とスライス（PostgreSQL 互換の 1 始まり）。
      //   a[2]     2 番目の要素        a[2:3]  2〜3 番目（両端を含む）
      //   a[:2]    先頭から 2 番目まで  a[2:]   2 番目から末尾まで
      // 生の JS 添字（0 始まり）が漏れないよう、必ず関数呼び出しへ畳む
      _rewriteSubscripts(s) {
          if (s.indexOf('[') === -1) return s;
          for (let guard = 0; guard < 128; guard++) {
              const at = s.indexOf('[');
              if (at === -1) break;
              // 直前が被演算子でない '[' は書き換えようがないので構文エラーにする
              const prev = s.slice(0, at).replace(/\s+$/, '').slice(-1);
              if (!/[a-zA-Z0-9_.)\]]/.test(prev)) {
                  throw new Error("Syntax Error near '[': a subscript must follow an array, JSON or string value.");
              }
              let depth = 0, close = -1;
              for (let i = at; i < s.length; i++) {
                  if (s[i] === '[') depth++;
                  else if (s[i] === ']') { depth--; if (depth === 0) { close = i; break; } }
              }
              if (close === -1) throw new Error("Syntax Error in subscript: missing ']'.");
              const inner = s.slice(at + 1, close);
              const { start, end } = this._operandStartBefore(s, at, '[');
              const operand = s.slice(start, end + 1);
              // ':' で分けるとスライス。括弧の外側にあるものだけを区切りとみなす
              let cut = -1, d = 0;
              for (let i = 0; i < inner.length; i++) {
                  const ch = inner[i];
                  if (ch === '(' || ch === '[') d++;
                  else if (ch === ')' || ch === ']') d--;
                  else if (ch === ':' && d === 0) { cut = i; break; }
              }
              let call;
              if (cut === -1) {
                  if (inner.trim() === '') throw new Error("Syntax Error: empty subscript '[]'.");
                  call = `__subscript(${operand}, ${inner})`;
              } else {
                  const lo = inner.slice(0, cut).trim() || 'null';
                  const hi = inner.slice(cut + 1).trim() || 'null';
                  call = `__array_slice(${operand}, ${lo}, ${hi})`;
              }
              s = s.slice(0, start) + call + s.slice(close + 1);
          }
          return s;
      },

      // <expr> COLLATE <name> を __collate(expr, 'NAME') へ（比較・ORDER BY 用の正規化）。
      // 比較演算子が続く場合は右辺にも同じ照合を適用する（SQL の COLLATE は比較全体に効くため。
      // これがないと `col COLLATE NOCASE = 'ABC'` が左辺だけ小文字化されて必ず偽になる）
      _rewriteCollate(s) {
          if (!/\bCOLLATE\b/i.test(s)) return s;
          let from = 0;
          for (let guard = 0; guard < 64; guard++) {
              const rel = s.slice(from).match(/\bCOLLATE\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
              if (!rel) return s;
              const at = from + rel.index;
              const coll = rel[1].toUpperCase();
              if (!this._COLLATIONS.has(coll)) {
                  throw new Error(`Unknown collation '${rel[1]}'. `
                      + `Use NOCASE / BINARY / NOACCENT / NUMERIC / KANA. `
                      + `Locale-aware ordering (ICU) is not available; sort by a reading column instead.`);
              }
              const { start, end } = this._operandStartBefore(s, at, 'COLLATE');
              const left = `__collate(${s.slice(start, end + 1)}, '${coll}')`;
              let tail = s.slice(at + rel[0].length);
              // 直後が比較演算子なら、その右辺にも同じ照合を掛ける（右辺が自前の COLLATE を
              // 持つ場合はそちらを優先してここでは触らない）
              const opM = tail.match(/^(\s*(?:<=|>=|<>|!=|=|<|>)\s*)/);
              if (opM) {
                  const rest = tail.slice(opM[0].length);
                  const om = rest.match(/^(\([^()]*\)|[a-zA-Z_][a-zA-Z0-9_.]*\s*\((?:[^()]|\([^()]*\))*\)|__STR_\d+__|-?[a-zA-Z0-9_.]+)/);
                  if (om && !/^\s*COLLATE\b/i.test(rest.slice(om[0].length))) {
                      tail = opM[0] + `__collate(${om[1]}, '${coll}')` + rest.slice(om[0].length);
                  }
              } else {
                  // IN (...) / BETWEEN a AND b も比較なので、右辺の各項にも同じ照合を掛ける
                  const inM = tail.match(/^(\s*(?:not\s+)?in\s*)\(([^()]*)\)/i);
                  const btM = inM ? null : tail.match(/^(\s*(?:not\s+)?between\s+)(__STR_\d+__|-?[a-zA-Z0-9_.]+)(\s+and\s+)(__STR_\d+__|-?[a-zA-Z0-9_.]+)/i);
                  if (inM) {
                      const items = this._splitSelectClause(inM[2]).map(x => `__collate(${x.trim()}, '${coll}')`);
                      tail = inM[1] + '(' + items.join(', ') + ')' + tail.slice(inM[0].length);
                  } else if (btM) {
                      tail = btM[1] + `__collate(${btM[2]}, '${coll}')` + btM[3]
                           + `__collate(${btM[4]}, '${coll}')` + tail.slice(btM[0].length);
                  }
              }
              s = s.slice(0, start) + left + tail;
              from = start + left.length;
          }
          return s;
      },

      // 日付 ± INTERVAL の算術。INTERVAL は既に __interval(n, 'UNIT') へ畳まれているので、
      // その直前/直後の '+' '-' を見て __date_add / __date_sub の呼び出しへ組み替える。
      // （素の '+' だとオブジェクトが文字列連結され '...[object Object]' になっていた）
      _rewriteIntervalMath(s) {
          if (s.indexOf('__interval(') === -1) return s;
          // 演算子と結び付かない裸の INTERVAL（DATE_ADD の第2引数など）は飛ばして次を探す
          let from = 0;
          for (let guard = 0; guard < 64; guard++) {
              const at = s.indexOf('__interval(', from);
              if (at === -1) return s;
              const close = this._scanBalanced(s, s.indexOf('(', at));
              if (close === -1) throw new Error("Syntax Error in INTERVAL.");
              const iv = s.slice(at, close + 1);
              // 左側に演算子があるか（date + INTERVAL ... / date - INTERVAL ...）
              let p = at - 1;
              while (p >= 0 && /\s/.test(s[p])) p--;
              if (p >= 0 && (s[p] === '+' || s[p] === '-')) {
                  const sign = s[p];
                  const { start, end } = this._operandStartBefore(s, p, 'INTERVAL');
                  const left = s.slice(start, end + 1);
                  const fn = sign === '+' ? '__date_add' : '__date_sub';
                  s = s.slice(0, start) + `${fn}(${left}, ${iv})` + s.slice(close + 1);
                  from = start;
                  continue;
              }
              // 右側の場合 (INTERVAL ... + date)。加算のみ意味を持つ
              const tail = s.slice(close + 1);
              const rm = tail.match(/^\s*\+\s*/);
              if (rm) {
                  const rest = tail.slice(rm[0].length);
                  const om = rest.match(/^(\([^()]*\)|[a-zA-Z_][a-zA-Z0-9_.]*\s*\((?:[^()]|\([^()]*\))*\)|__STR_\d+__|[a-zA-Z0-9_.]+)/);
                  if (om) {
                      s = s.slice(0, at) + `__date_add(${om[1]}, ${iv})` + rest.slice(om[0].length);
                      from = at;
                      continue;
                  }
              }
              from = close + 1;
          }
          return s;
      },

      // 「結果が日付になる」ことがコンパイル時に判る呼び出し。この直後・直前の
      // '+' / '-' は文字列連結ではなく日付演算として畳む（_rewriteDateArith が使う）
      _DATE_PRODUCERS: ['__datecol', '__curdate', '__now', '__sysdate', '__to_date', '__to_timestamp',
          '__date_add', '__date_sub', '__date_trunc', '__date_bin', '__make_date', '__make_timestamp',
          '__last_day', '__eomonth', '__add_months', '__next_day', '__dateadd', '__from_unixtime', '__from_days',
          // DATE(x) / STR_TO_DATE / MAKEDATE も日付を返す。ここに無いと DATE(x) + 1 が
          // 文字列と数値の加算になり、v1.25 の NULL 伝播で黙って NULL に落ちていた
          '__date', '__str_to_date', '__makedate'],

      // 日付が絡む '+' / '-' を日付演算へ畳む。
      //   date + n / n + date -> __date_add(date, n)     n 日後
      //   date - n           -> __date_sub(date, n)      n 日前
      //   date - date        -> __datediff(date, date)   日数差（SQL標準 / PostgreSQL）
      // これが無いと JS の '+' に落ちて `DATE '2026-01-01' + 1` が
      // '2026-01-01 00:00:001' という文字列連結になり、日付差は NULL になっていた。
      // INTERVAL 版（_rewriteIntervalMath）の後に走らせること
      _rewriteDateArith(s) {
          // CAST(x AS DATE) 由来のものも日付として扱う
          const isDateAt = (txt, i) => {
              for (const p of this._DATE_PRODUCERS) {
                  if (txt.startsWith(p + '(', i)) return p.length;
              }
              if (txt.startsWith('__cast(', i)) {
                  const close = this._scanBalanced(txt, i + 6);
                  // __cast(x, 'DATE') と __cast(x, 'DATE', null, null) の両形
                  if (close !== -1 && /,\s*'(?:DATEONLY|DATE|DATETIME|TIMESTAMP)'\s*(?:,[^()]*)?\)$/i.test(txt.slice(i, close + 1))) return 6;
              }
              return 0;
          };
          const producerEnd = (txt, i) => {
              const nameLen = isDateAt(txt, i);
              if (!nameLen) return -1;
              const close = this._scanBalanced(txt, i + nameLen);
              return close;
          };
          for (let guard = 0; guard < 128; guard++) {
              let done = true;
              for (let i = 0; i < s.length; i++) {
                  if (s[i] !== '_') continue;
                  // 識別子の途中（__date_add の中の文字など）を拾わない
                  if (i > 0 && /[a-zA-Z0-9_.$]/.test(s[i - 1])) continue;
                  const end = producerEnd(s, i);
                  if (end === -1) continue;
                  let p = end + 1;
                  while (p < s.length && /\s/.test(s[p])) p++;
                  if (s[p] === '+' || s[p] === '-') {
                      // '+=' のような複合や '->' は対象外（この段階では既に畳まれているが念のため）
                      if (s[p + 1] === '=' || s[p + 1] === '>' || s[p + 1] === s[p]) continue;
                      const sign = s[p];
                      const right = this._primaryAfter(s, p + 1, sign);
                      const rhs = s.slice(right.start, right.end + 1);
                      const lhs = s.slice(i, end + 1);
                      const rhsIsDate = producerEnd(rhs, 0) === rhs.length - 1;
                      const call = (sign === '-' && rhsIsDate)
                          ? `__datediff(${lhs}, ${rhs})`
                          : `${sign === '+' ? '__date_add' : '__date_sub'}(${lhs}, ${rhs})`;
                      s = s.slice(0, i) + call + s.slice(right.end + 1);
                      done = false;
                      break;
                  }
                  // n + date（加算のみ意味を持つ。減算は「数値 - 日付」で無意味）
                  let q = i - 1;
                  while (q >= 0 && /\s/.test(s[q])) q--;
                  if (q >= 0 && s[q] === '+' && s[q - 1] !== '+') {
                      const { start } = this._operandStartBefore(s, q, '+');
                      const left = s.slice(start, q).trim();
                      // 左が日付ならそちら側の走査で畳まれるのでここでは触らない
                      if (left !== '' && producerEnd(left, 0) !== left.length - 1) {
                          s = s.slice(0, start) + `__date_add(${s.slice(i, end + 1)}, ${left})` + s.slice(end + 1);
                          done = false;
                          break;
                      }
                  }
              }
              if (done) break;
          }
          return s;
      },

      // 日付型の列への参照を __datecol(...) で包み、'+' / '-' を日付演算として
      // 畳めるようにする（__datecol 自体は値をそのまま返す目印）。
      // aliases が判る呼び出し元（_executeSelectPlan）から句ごとに適用する
      _applyDateColumns(text, aliases) {
          if (!text) return text;
          if (text.indexOf('+') === -1 && text.indexOf('-') === -1) return text;
          const dateCols = new Set();
          for (const a in aliases) {
              const t = this.tables[aliases[a]];
              if (!t || !t.colTypes) continue;
              for (const c in t.colTypes) if (t.colTypes[c] === 'DATE') dateCols.add(c);
          }
          if (dateCols.size === 0) return text;
          const sm = [];
          let s = this._maskStrings(text, sm);
          // 別名の位置に来た名前は包まない。
          //
          // `SELECT i + 1 AS d FROM t`（d は DATE 列）が
          // `i + 1 AS __datecol(d)` に書き換わって "Malformed expression" で
          // 落ちていた。`SELECT DATE_TRUNC('month', date) AS date` のように
          // 元の名前へ戻す書き方は普通なので、実害のある取り違えだった。
          //
          // 別名かどうかは「直前のトークン」で見る。式の途中（演算子・開き括弧・
          // THEN のような語のあと）なら列参照、値やカッ閉じの直後なら別名。
          // 直後に来ても列参照であり得る語はここに並べて除く
          const OPERAND_KEYWORDS = /^(?:then|else|when|case|and|or|not|by|select|where|on|using|in|like|ilike|between|distinct|all|interval|returning|set|values|having|from|join|as|is|null|asc|desc|over|partition|order|group|limit|offset|cast|end)$/i;
          s = s.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*\s*\.\s*)?([a-zA-Z_][a-zA-Z0-9_]*)\b(\s*\()?/g,
              (m, qual, name, call, offset) => {
                  if (call || !dateCols.has(name.toLowerCase())) return m;
                  if (qual) return `__datecol(${m})`;          // t.d は必ず列参照
                  const before = s.slice(0, offset).replace(/\s+$/, '');
                  if (before === '') return `__datecol(${m})`;  // 先頭なら列参照
                  if (/\bas$/i.test(before)) return m;          // `AS d` は別名
                  const prev = /([a-zA-Z_][a-zA-Z0-9_]*|[)\]]|[0-9.]+)$/.exec(before);
                  // 直前が値・閉じ括弧・（キーワードでない）名前なら、ここは別名の位置
                  if (prev && !OPERAND_KEYWORDS.test(prev[1])) return m;
                  return `__datecol(${m})`;
              });
          // MAX/MIN は引数の型をそのまま返すので、日付列に対する結果も日付として扱う
          s = s.replace(/\b(?:MAX|MIN)\s*\(\s*__datecol\(\s*[a-zA-Z0-9_.]+\s*\)\s*\)/gi, (m) => `__datecol(${m})`);
          return this._restoreStrings(s, sm);
      },

      // 行コンストラクタの直前に現れ得る語（この語のあとの '(' は関数呼び出しではない）
      _ROW_CTX_KEYWORDS: new Set(['where', 'and', 'or', 'not', 'on', 'having', 'when', 'then', 'else',
                                  'select', 'by', 'is', 'in', 'row', 'case', 'qualify', 'set', 'returns']),

      // 行コンストラクタ比較 (a, b) = (c, d) / <> / IN ((1,2),(3,4)) を
      // 列ごとの比較の AND / OR へ展開する（JS のカンマ演算子として潰れるのを防ぐ）
      _rewriteRowConstructors(s) {
          if (s.indexOf('(') === -1) return s;
          for (let guard = 0; guard < 64; guard++) {
              let hit = false;
              for (let i = 0; i < s.length; i++) {
                  if (s[i] !== '(') continue;
                  // 関数呼び出しの引数リストと区別する。直前が識別子/閉じ括弧なら呼び出し。
                  // 空白を挟む場合は、直前の語が「値が来る位置を作るキーワード」のときだけ
                  // 行コンストラクタとみなす（`IFNULL (a, b)` のような空白付き呼び出し対策）
                  if (i > 0 && /[a-zA-Z0-9_.)\]]/.test(s[i - 1])) continue;
                  const before = s.slice(0, i).replace(/\s+$/, '');
                  const wm = before.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/);
                  if (wm && !this._ROW_CTX_KEYWORDS.has(wm[1].toLowerCase())) continue;
                  const close = this._scanBalanced(s, i);
                  if (close === -1) continue;
                  const lhsItems = this._splitSelectClause(s.slice(i + 1, close));
                  if (lhsItems.length < 2) continue;
                  const tail = s.slice(close + 1);
                  const opM = tail.match(/^\s*(=|<>|!=)\s*\(/);
                  const inM = tail.match(/^\s+(NOT\s+)?IN\s*\(/i);
                  if (!opM && !inM) continue;
                  // tail は s.slice(close + 1) なので、tail 内の '(' 位置は close + 1 + (len - 1)
                  const open2 = close + (opM ? opM[0].length : inM[0].length);
                  const close2 = this._scanBalanced(s, open2);
                  if (close2 === -1) continue;
                  const inner2 = s.slice(open2 + 1, close2);
                  let repl;
                  if (opM) {
                      const rhsItems = this._splitSelectClause(inner2);
                      if (rhsItems.length !== lhsItems.length) {
                          throw new Error(`Row constructor comparison requires equal arity (${lhsItems.length} vs ${rhsItems.length}).`);
                      }
                      const eq = '(' + lhsItems.map((l, k) => `(${l}) = (${rhsItems[k]})`).join(' AND ') + ')';
                      repl = opM[1] === '=' ? eq : `NOT ${eq}`;
                  } else {
                      const groups = this._splitSelectClause(inner2).map(g => g.trim()).filter(g => g !== '');
                      if (groups.length === 0) { repl = inM[1] ? 'TRUE' : 'FALSE'; }
                      else {
                          const ors = groups.map(g => {
                              const gm = g.match(/^\(([\s\S]*)\)$/);
                              if (!gm) throw new Error('Row constructor IN requires parenthesized value groups.');
                              const vals = this._splitSelectClause(gm[1]);
                              if (vals.length !== lhsItems.length) {
                                  throw new Error(`Row constructor IN requires equal arity (${lhsItems.length} vs ${vals.length}).`);
                              }
                              return '(' + lhsItems.map((l, k) => `(${l}) = (${vals[k]})`).join(' AND ') + ')';
                          });
                          repl = (inM[1] ? 'NOT ' : '') + '(' + ors.join(' OR ') + ')';
                      }
                  }
                  s = s.slice(0, i) + repl + s.slice(close2 + 1);
                  hit = true;
                  break;
              }
              if (!hit) break;
          }
          return s;
      },

      // CAST/CONVERT/'::' が受け取る型名を正準名＋桁指定へ正規化する。
      // 商用DBの型名は方言差が大きく別名も多いので、ここで一箇所に寄せてから
      // __cast へ渡す（行評価ごとの型名パースを避けるためコンパイル時に解く）。
      // 未知の型名は正準名を null にして「変換せず素通し」にする（従来挙動）
      _normalizeCastType(raw) {
          const m = String(raw).match(/^\s*([a-zA-Z][a-zA-Z0-9_]*(?:\s+[a-zA-Z][a-zA-Z0-9_]*)?)\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?\s*$/);
          if (!m) return { name: null, p: null, s: null };
          const key = m[1].replace(/\s+/g, ' ').toUpperCase();
          const p = m[2] === undefined ? null : parseInt(m[2], 10);
          const s = m[3] === undefined ? null : parseInt(m[3], 10);
          const name = CAST_TYPE_ALIASES[key] || null;
          return { name, p, s, raw: key };
      },

      // 正規化した型を __cast の引数リストへ落とす。
      // 知らない型名は拒否する。従来は素通し（値をそのまま返す）だったため、
      // CAST(x AS INTEGR) のような綴り違いが何も変換せずに成功し、
      // 変換したつもりの値がそのまま流れていた。CREATE DOMAIN / CREATE TYPE で
      // 定義した名前は基底型として通す
      _castArgs(raw) {
          const t = this._normalizeCastType(raw);
          if (!t.name) {
              const key = (t.raw || String(raw).replace(/\s+/g, ' ').toUpperCase()).replace(/'/g, '');
              const dom = this.domains && this.domains[key.toLowerCase()];
              if (dom) {
                  const base = this._normalizeCastType(dom.base || 'TEXT');
                  return `'${base.name || 'TEXT'}', ${base.p === null ? 'null' : base.p}, ${base.s === null ? 'null' : base.s}`;
              }
              throw new Error(`Unknown type '${key}' in CAST/CONVERT. `
                  + `Use INTEGER, DECIMAL, FLOAT, TEXT, BOOLEAN, DATE, DATETIME, TIMESTAMP or TIME `
                  + `(dialect aliases such as INT, VARCHAR, NUMBER are accepted).`);
          }
          return `'${t.name}', ${t.p === null ? 'null' : t.p}, ${t.s === null ? 'null' : t.s}`;
      },

      // 関数呼び出し fname(...) の実引数を、括弧の対応を見ながら全ての出現について取り出す。
      // 「キーワード引数（'base64' / 'one' / タイムゾーン名など）が正しいか」を
      // **コンパイル時に**検査するために使う。実行時 throw は行評価の catch に
      // 飲まれて黙って NULL になるので、綴りの誤りはここで弾く
      _scanCallArgs(s, fname) {
          const head = new RegExp('(^|[^A-Za-z0-9_.])' + fname + '\\s*\\(', 'gi');
          const out = [];
          let m;
          while ((m = head.exec(s))) {
              let depth = 1, i = m.index + m[0].length;
              const start = i;
              for (; i < s.length && depth > 0; i++) {
                  if (s[i] === '(') depth++;
                  else if (s[i] === ')') depth--;
              }
              if (depth !== 0) continue;   // 括弧が閉じていない形には触れない
              const body = s.slice(start, i - 1);
              out.push(body.trim() === '' ? [] : this._splitSelectClause(body).map(x => x.trim()));
          }
          return out;
      },

      // 実引数が文字列リテラルならその中身を返す（リテラルでなければ null）。
      // _scanCallArgs と組で「綴りのコンパイル時検査」に使う
      _argLiteralText(tok, strMap) {
          const t = String(tok || '').trim();
          const m = /^__STR_(\d+)__$/.exec(t);
          if (m) return strMap ? this._unquoteLiteral(strMap[Number(m[1])]) : null;
          if (/^'[\s\S]*'$/.test(t)) return t.slice(1, -1).replace(/''/g, "'");
          return null;
      },

      // CAST(expr AS TYPE) / CONVERT(expr, TYPE) / CONVERT(TYPE, expr) を、括弧の対応を
      // 見ながら「最も後ろ（＝最も内側）」から順に __cast(...) へ書き換える。
      // 深さ制限つきの正規表現で切っていたため、`CAST(SUBSTRING(CAST(d AS TEXT), 1, 4) AS INT)`
      // のように 2 段以上ネストした形はどの位置にも一致せず、CAST がそのまま残って
      // 「関数 CAST は存在しません。CAST の間違いでは？」という意味不明なエラーになっていた。
      // 形が読めないものには触れない（後段の構文エラーに任せる）
      _rewriteCastCalls(s, fname, form) {
          const head = new RegExp('\\b' + fname + '\\s*\\(', 'gi');
          for (let guard = 0; guard < 500; guard++) {
              head.lastIndex = 0;
              let m, start = -1, open = -1;
              while ((m = head.exec(s)) !== null) { start = m.index; open = m.index + m[0].length - 1; }
              if (open === -1) return s;
              const close = this._scanBalanced(s, open);
              if (close === -1) return s;
              const parts = this._splitCastBody(s.slice(open + 1, close), form);
              if (!parts) return s;
              s = s.slice(0, start) + `__cast(${parts.expr}, ${this._castArgs(parts.type)})` + s.slice(close + 1);
          }
          return s;
      },

      // CAST/CONVERT の括弧の中身を「値の式」と「型名」へ切り分ける。
      // 区切り（AS / カンマ）は括弧の外側にあるものだけを見る
      _splitCastBody(body, form) {
          const TYPE_RE = /^\s*[a-zA-Z][a-zA-Z0-9_]*(?:\s+[a-zA-Z][a-zA-Z0-9_]*)?\s*(?:\(\s*\d+\s*(?:,\s*\d+\s*)?\))?\s*$/;
          const depths = [];
          let d = 0;
          for (let i = 0; i < body.length; i++) {
              const c = body[i];
              if (c === '(') d++;
              else if (c === ')') d--;
              depths.push(d);
          }
          const cut = (at, len) => ({ head: body.slice(0, at), tail: body.slice(at + len) });
          if (form === 'as') {
              const re = /\s+AS\s+/gi;
              let mm, last = null;
              while ((mm = re.exec(body)) !== null) if (depths[mm.index] === 0) last = mm;
              if (!last) return null;
              const p = cut(last.index, last[0].length);
              return TYPE_RE.test(p.tail) ? { expr: p.head.trim(), type: p.tail.trim() } : null;
          }
          const commas = [];
          for (let i = 0; i < body.length; i++) if (body[i] === ',' && depths[i] === 0) commas.push(i);
          if (commas.length === 0) return null;
          if (form === 'expr,type') {
              const p = cut(commas[commas.length - 1], 1);
              return TYPE_RE.test(p.tail) ? { expr: p.head.trim(), type: p.tail.trim() } : null;
          }
          // 'type,expr'（SQL Server 形の CONVERT）
          const p = cut(commas[0], 1);
          return TYPE_RE.test(p.head) ? { expr: p.tail.trim(), type: p.head.trim() } : null;
      },

      // PostgreSQL の '::' キャスト演算子を __cast(expr, 'TYPE') へ書き換える。
      // 被演算子は '::' の左を後方走査して決める（`(a+b)::INT` / `f(x)::TEXT` /
      // `x::INT::TEXT` の連鎖も 1 単位ずつ正しく取れる）
      _rewriteCastOp(s) {
          if (s.indexOf('::') === -1) return s;
          for (let guard = 0; guard < 256; guard++) {
              const at = s.indexOf('::');
              if (at === -1) return s;
              const tm = s.slice(at + 2).match(/^\s*([a-zA-Z][a-zA-Z0-9_]*(?:\s+(?:PRECISION|VARYING))?)(\s*\(\s*\d+\s*(?:,\s*\d+\s*)?\))?/);
              if (!tm) throw new Error("Syntax Error near '::'. Use <expr>::<type>.");
              let i = at - 1;
              while (i >= 0 && /\s/.test(s[i])) i--;
              if (i < 0) throw new Error("Syntax Error near '::'. Use <expr>::<type>.");
              let start;
              if (s[i] === ')') {
                  // 対応する開き括弧まで戻り、直前に識別子があれば関数呼び出しとして取り込む
                  let d = 0, j = i;
                  for (; j >= 0; j--) {
                      if (s[j] === ')') d++;
                      else if (s[j] === '(') { d--; if (d === 0) break; }
                  }
                  if (j < 0) throw new Error("Syntax Error near '::': unbalanced parentheses.");
                  let k = j - 1;
                  while (k >= 0 && /[a-zA-Z0-9_.]/.test(s[k])) k--;
                  start = k + 1;
              } else {
                  let k = i;
                  while (k >= 0 && /[a-zA-Z0-9_.]/.test(s[k])) k--;
                  if (k === i) throw new Error("Syntax Error near '::'. Use <expr>::<type>.");
                  if (k >= 0 && s[k] === '-' && (k === 0 || !/[a-zA-Z0-9_.)]/.test(s[k - 1]))) k--;
                  start = k + 1;
              }
              const operand = s.slice(start, i + 1);
              s = s.slice(0, start) + `__cast(${operand}, ${this._castArgs(tm[1] + (tm[2] || ''))})` + s.slice(at + 2 + tm[0].length);
          }
          return s;
      },

      // '||' 連結演算子を __concat_op(...) へ畳む。括弧グループを内側から処理し、
      // 引数リストのトップレベルのカンマ区切りは保ったまま各要素を個別に畳む
      // （f(a || b, c) の展開で引数の切れ目を失わないため）
      // 算術演算子を NULL 伝播するヘルパ呼び出しへ畳む。
      //   a + b -> __add(a, b) / a - b -> __sub(a, b) / a * b -> __mul(a, b)
      //   a / b -> __divf(a, b) / a % b -> __modf(a, b) / -a -> __neg(a)
      // SQL では被演算子に NULL があれば結果は NULL。素の JS 演算子は null を 0 として
      // 扱うため、`amt - qty` が qty=NULL のときに amt を返し、`amt * qty` が 0 を返して
      // いた（その 0 が MIN に選ばれ、AVG の分母にも数えられる＝集計まで静かに狂う）。
      // 比較の畳み込み（_rewriteCompareOps）より前に置くこと（算術のほうが強く結合する）
      _rewriteArithOps(s) {
          if (!/[+\-*/%]/.test(s)) return s;
          const PREC = [['*', '/', '%'], ['+', '-']];
          const FN = { '+': '__add', '-': '__sub', '*': '__mul', '/': '__divf', '%': '__modf' };
          // 算術より優先順位の低い区切り。ここを跨いで畳んではいけない
          const SEP = ['===', '!==', '<=', '>=', '&&', '||', '<', '>', '?', ':', ','];

          // 単項マイナスの付いた被演算子を包む（数値リテラルはそのまま）
          const unaryNeg = (atom) => {
              const m = atom.match(/^(\s*)([+-])([\s\S]+)$/);
              if (!m) return atom;
              const inner = unaryNeg(m[2] === '-' ? m[3] : m[3]);
              if (m[2] === '+') return m[1] + inner;
              if (/^\s*\d/.test(m[3])) return atom;          // -3 / -1.5 はリテラルのまま
              return `${m[1]}__neg(${inner.trim()})`;
          };

          // 1 つのオペランド領域（比較・論理を含まない範囲）の中で算術を畳む
          const foldRegion = (text) => {
              if (!/[+\-*/%]/.test(text)) return text;
              const atoms = [], ops = [];
              let cur = '', depth = 0;
              for (let i = 0; i < text.length; i++) {
                  const c = text[i];
                  if (c === '(' || c === '[') { depth++; cur += c; continue; }
                  if (c === ')' || c === ']') { depth--; cur += c; continue; }
                  if (depth === 0 && (c === '+' || c === '-' || c === '*' || c === '/' || c === '%')) {
                      // 指数表記の符号（1e-5 / 1E+5）は数値リテラルの一部
                      if ((c === '+' || c === '-') && /\d[eE]$/.test(cur)) { cur += c; continue; }
                      // 直前が空＝単項。被演算子側へ付ける
                      if (cur.trim() === '') { cur += c; continue; }
                      atoms.push(cur); ops.push(c); cur = '';
                      continue;
                  }
                  cur += c;
              }
              atoms.push(cur);
              if (ops.length === 0) return unaryNeg(atoms[0]);
              if (atoms.some(a => a.trim() === '')) return text;   // 壊れた式は触らない

              let a = atoms.map(unaryNeg), o = ops.slice();
              for (const level of PREC) {
                  const na = [a[0]], no = [];
                  for (let i = 0; i < o.length; i++) {
                      if (level.includes(o[i])) {
                          const left = na.pop();
                          na.push(`${FN[o[i]]}(${left.trim()}, ${a[i + 1].trim()})`);
                      } else { no.push(o[i]); na.push(a[i + 1]); }
                  }
                  a = na; o = no;
              }
              let out = a[0];
              for (let i = 0; i < o.length; i++) out += o[i] + a[i + 1];
              return out;
          };

          // 深さ 0 を比較・論理で区切ってから、各領域を畳む
          const foldLevel = (str) => {
              const out = [];
              let cur = '', depth = 0, i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(' || c === '[') { depth++; cur += c; i++; continue; }
                  if (c === ')' || c === ']') { depth--; cur += c; i++; continue; }
                  if (depth === 0) {
                      const sep = SEP.find(op => str.startsWith(op, i));
                      if (sep) { out.push(foldRegion(cur)); out.push(sep); cur = ''; i += sep.length; continue; }
                      if (c === '!' && str[i + 1] !== '=') { out.push(foldRegion(cur)); out.push('!'); cur = ''; i++; continue; }
                  }
                  cur += c; i++;
              }
              out.push(foldRegion(cur));
              return out.join('');
          };

          const proc = (str) => {
              let out = '', i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(' || c === '[') {
                      const close = c === '(' ? ')' : ']';
                      let d = 0, j = i;
                      for (; j < str.length; j++) {
                          if (str[j] === c) d++;
                          else if (str[j] === close) { d--; if (d === 0) break; }
                      }
                      if (j >= str.length) { out += str.slice(i); break; }
                      out += c + proc(str.slice(i + 1, j)) + close;
                      i = j + 1;
                      continue;
                  }
                  out += c; i++;
              }
              return foldLevel(out);
          };
          try { return proc(s); } catch (e) { return s; }
      },

      // JS の比較演算子を 3 値論理のヘルパ呼び出しへ畳む。
      //   a === b -> __eq(a, b) / a !== b -> __ne(a, b) / a < b -> __lt(a, b) ...
      //   !X      -> __not3(X)
      // SQL では「どちらかが NULL なら結果は UNKNOWN」だが、素の JS 演算子は
      // null を 0 や null と突き合わせてしまう（`v < 100` が NULL 行を拾う、
      // `x = NULL` が NULL 同士で真になる、`NOT (a = 1)` が NULL 行を拾う、
      // `CHECK (b > 0)` が NULL を違反と判定する、等）。
      // 括弧の内側から再帰的に処理し、各深さでは論理演算子・三項・カンマで
      // オペランドへ切り分けてから、その境界にある比較演算子だけを畳む
      _rewriteCompareOps(s) {
          if (!/[<>=!]/.test(s)) return s;
          const CMP = ['===', '!==', '<=', '>=', '<', '>'];
          const FN = { '===': '__eq', '!==': '__ne', '<=': '__le', '>=': '__ge', '<': '__lt', '>': '__gt' };
          const SEP = ['&&', '||', '?', ':', ','];

          // 1 つの深さの中を畳む。括弧の中身は処理済みで、ここでは不可分な塊として扱う
          const foldLevel = (str) => {
              const toks = [];              // { t: 'operand'|'sep'|'cmp', v }
              let cur = '', depth = 0, i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(' || c === '[') { depth++; cur += c; i++; continue; }
                  if (c === ')' || c === ']') { depth--; cur += c; i++; continue; }
                  if (depth === 0) {
                      const sep = SEP.find(o => str.startsWith(o, i));
                      if (sep) { toks.push({ t: 'operand', v: cur }); toks.push({ t: 'sep', v: sep }); cur = ''; i += sep.length; continue; }
                      const cmp = CMP.find(o => str.startsWith(o, i));
                      if (cmp) { toks.push({ t: 'operand', v: cur }); toks.push({ t: 'cmp', v: cmp }); cur = ''; i += cmp.length; continue; }
                  }
                  cur += c; i++;
              }
              toks.push({ t: 'operand', v: cur });

              // オペランドの先頭に付いた NOT(`!`) は 3 値論理の否定へ回す。
              // `!null === true` のままだと `WHERE NOT (v = 10)` が v IS NULL の行まで拾う
              const unary = (txt) => {
                  const m = txt.match(/^(\s*)!(?!=)([\s\S]*)$/);
                  if (!m) return txt;
                  const inner = unary(m[2]);
                  return `${m[1]}__not3(${inner.trim()})`;
              };
              if (!toks.some(t => t.t === 'cmp')) {
                  return toks.map(t => (t.t === 'operand' ? unary(t.v) : t.v)).join('');
              }
              // 左から順に比較を畳む（SQL では比較の連鎖は書けないので実質 1 個）
              const out = [];
              for (let k = 0; k < toks.length; k++) {
                  const t = toks[k];
                  if (t.t !== 'cmp') { out.push(t); continue; }
                  const left = out.pop();
                  const right = toks[k + 1];
                  k++;
                  if (!left || !right || left.v.trim() === '' || right.v.trim() === '') {
                      // 片側が空（`a = ` のような壊れた式）はそのまま返して既存の
                      // 構文エラー経路に委ねる
                      if (left) out.push(left);
                      out.push({ t: 'operand', v: t.v });
                      if (right) out.push(right);
                      continue;
                  }
                  // SQL の NOT は比較より結合が弱い（`NOT a = b` は `NOT (a = b)`）。
                  // 左オペランドの頭に付いた `!`（NOT 由来）は、比較を畳んでから
                  // 外側に掛け直す。そうしないと `NOT v <> 10` が `__ne(!v, 10)` になり、
                  // 「!v は真偽値、10 と等しくない」＝常に真として全行が通っていた
                  let lv = left.v, negs = 0, um;
                  while ((um = lv.match(/^\s*!(?!=)([\s\S]*)$/))) { negs++; lv = um[1]; }
                  let folded = `${FN[t.v]}(${lv.trim()}, ${right.v.trim()})`;
                  for (let n = 0; n < negs; n++) folded = `__not3(${folded})`;
                  out.push({ t: 'operand', v: `${left.v.match(/^\s*/)[0]}${folded}` });
              }
              return out.map(t => (t.t === 'operand' ? unary(t.v) : t.v)).join('');
          };

          const proc = (str) => {
              let out = '', i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(' || c === '[') {
                      const close = c === '(' ? ')' : ']';
                      let d = 0, j = i;
                      for (; j < str.length; j++) {
                          if (str[j] === c) d++;
                          else if (str[j] === close) { d--; if (d === 0) break; }
                      }
                      if (j >= str.length) { out += str.slice(i); break; }
                      out += c + proc(str.slice(i + 1, j)) + close;
                      i = j + 1;
                      continue;
                  }
                  out += c; i++;
              }
              return foldLevel(out);
          };
          try { return proc(s); } catch (e) { return s; }
      },

      // AND / OR を 3 値論理のヘルパ呼び出しへ畳む。
      //   a && b -> __and3(a, b) / a || b -> __or3(a, b)
      // JS の && / || は「左が偽なら左を返す」ので、左辺が NULL のとき SQL と食い違う。
      //   NULL AND FALSE : SQL は FALSE（片方が偽なら偽）だが JS は null
      //   NULL OR  FALSE : SQL は NULL（真と言い切れない）だが JS は false
      // 右辺が NULL の場合はたまたま一致していたため、左辺だけが NULL のときに
      // 静かに誤った真偽値が出ていた。とくに NOT で包むと真偽が反転し、
      // 本来除かれる行が WHERE を通ってしまう
      _rewriteLogicOps(s) {
          if (s.indexOf('&&') === -1 && s.indexOf('||') === -1) return s;
          // 1 つの深さを畳む。括弧の中身は処理済みで、ここでは不可分な塊として扱う。
          // カンマ・三項は演算子の対象外なので、その区切りごとに独立して畳む
          const foldLevel = (str) => {
              const SEG = [',', '?', ':'];
              const parts = [], seps = [];
              let cur = '', depth = 0, i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(' || c === '[') { depth++; cur += c; i++; continue; }
                  if (c === ')' || c === ']') { depth--; cur += c; i++; continue; }
                  if (depth === 0 && SEG.indexOf(c) !== -1) {
                      parts.push(cur); seps.push(c); cur = ''; i++; continue;
                  }
                  cur += c; i++;
              }
              parts.push(cur);
              const folded = parts.map(seg => {
                  if (seg.indexOf('&&') === -1 && seg.indexOf('||') === -1) return seg;
                  // OR のほうが弱いので先に切る
                  const splitTop = (text, op) => {
                      const out = []; let buf = '', d = 0, k = 0;
                      while (k < text.length) {
                          const ch = text[k];
                          if (ch === '(' || ch === '[') { d++; buf += ch; k++; continue; }
                          if (ch === ')' || ch === ']') { d--; buf += ch; k++; continue; }
                          if (d === 0 && text.startsWith(op, k)) { out.push(buf); buf = ''; k += 2; continue; }
                          buf += ch; k++;
                      }
                      out.push(buf);
                      return out;
                  };
                  const build = (text, op, fn, next) => {
                      const items = splitTop(text, op);
                      if (items.length === 1) return next ? next(text) : text;
                      const mapped = items.map(x => (next ? next(x) : x));
                      if (mapped.some(x => x.trim() === '')) return text;   // 壊れた式は触らない
                      const lead = mapped[0].match(/^\s*/)[0];
                      // 右辺は矢印関数で包む（左辺だけで決まるときに評価しないため）
                      return lead + mapped.map(x => x.trim()).reduce((a, b) => `${fn}(${a}, () => (${b}))`);
                  };
                  return build(seg, '||', '__or3', (x) => build(x, '&&', '__and3', null));
              });
              let out = folded[0];
              for (let k = 0; k < seps.length; k++) out += seps[k] + folded[k + 1];
              return out;
          };
          const proc = (str) => {
              let out = '', i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(' || c === '[') {
                      const close = c === '(' ? ')' : ']';
                      let d = 0, j = i;
                      for (; j < str.length; j++) {
                          if (str[j] === c) d++;
                          else if (str[j] === close) { d--; if (d === 0) break; }
                      }
                      if (j >= str.length) { out += str.slice(i); break; }
                      out += c + proc(str.slice(i + 1, j)) + close;
                      i = j + 1;
                      continue;
                  }
                  out += c; i++;
              }
              return foldLevel(out);
          };
          try { return proc(s); } catch (e) { return s; }
      },

      _rewriteConcatOp(s) {
          if (s.indexOf('||') === -1) return s;
          // 1 つのオペランド（比較・論理演算子を含まない範囲）の中の '||' だけを畳む
          const foldOperand = (text) => {
              if (text.indexOf('||') === -1) return text;
              const parts = [];
              let cur = '', depth = 0;
              for (let i = 0; i < text.length; i++) {
                  const c = text[i];
                  if (c === '(') depth++;
                  else if (c === ')') depth--;
                  if (depth === 0 && c === '|' && text[i + 1] === '|') { parts.push(cur); cur = ''; i++; continue; }
                  cur += c;
              }
              parts.push(cur);
              if (parts.length < 2) return text;
              if (parts.some(p => p.trim() === '')) throw new Error("Syntax Error: '||' requires operands on both sides.");
              // 前後の空白は元のまま残す（隣接するキーワードとくっつかないように）
              const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
              return lead + '__concat_op(' + parts.map(p => p.trim()).join(', ') + ')' + trail;
          };
          // SQL の優先順位では '||' は比較・論理演算子より強く結合する。
          // そこで低優先度の演算子でオペランドへ切り分け、その内側でだけ畳む
          // （`name || dept = 'x'` を `__concat_op(name, dept = 'x')` にしないため）
          const SYM_OPS = ['===', '!==', '<=', '>=', '<>', '!=', '=', '<', '>', '?', ':'];
          const WORD_OPS = /^(AND|OR|NOT|IN|IS|LIKE|ILIKE|BETWEEN|SIMILAR)\b/i;
          const foldTop = (str) => {
              if (str.indexOf('||') === -1) return str;
              const out = [];
              let cur = '', depth = 0, i = 0;
              while (i < str.length) {
                  const c = str[i];
                  if (c === '(') { depth++; cur += c; i++; continue; }
                  if (c === ')') { depth--; cur += c; i++; continue; }
                  if (depth === 0) {
                      if (c === '|' && str[i + 1] === '|') { cur += '||'; i += 2; continue; }
                      if (c === ':' && str[i + 1] === ':') { cur += '::'; i += 2; continue; }
                      const sym = SYM_OPS.find(op => str.startsWith(op, i));
                      if (sym) { out.push(foldOperand(cur)); out.push(sym); cur = ''; i += sym.length; continue; }
                      if (i === 0 || !/[a-zA-Z0-9_]/.test(str[i - 1])) {
                          const wm = WORD_OPS.exec(str.slice(i));
                          if (wm) { out.push(foldOperand(cur)); out.push(wm[0]); cur = ''; i += wm[0].length; continue; }
                      }
                  }
                  cur += c;
                  i++;
              }
              out.push(foldOperand(cur));
              return out.join('');
          };
          const scan = (str) => {
              let out = '', i = 0;
              while (i < str.length) {
                  if (str[i] === '(') {
                      const close = this._scanBalanced(str, i);
                      if (close === -1) { out += str.slice(i); return foldTop(out); }
                      const inner = str.slice(i + 1, close);
                      out += '(' + this._splitSelectClause(inner).map(scan).join(', ') + ')';
                      i = close + 1;
                      continue;
                  }
                  out += str[i++];
              }
              return foldTop(out);
          };
          return scan(s);
      },

      // ------------------------------------------------------------------
      // コンパイル済み式のキャッシュ
      //
      // _compileCondition は正規表現を数百本かけてから new Function する。1 行の
      // 評価は速くても「小さいクエリを何百回も投げる」アプリ側の使い方では
      // コンパイルが支配的になる。式テキスト（文字列リテラル復元後）をキーに
      // LRU で持ち回すことで、同じ形のクエリの 2 回目以降を丸ごと省ける。
      //
      // 注意: 生成コードには userVars / LAST_INSERT_ID / UDF 定義がリテラルとして
      // 畳み込まれるため、それらが絡む式はキャッシュしない（値が古くなるため）。
      // ------------------------------------------------------------------
      _exprCacheGet(key) {
        const c = DatabaseEngine._exprCache;
        const hit = c.get(key);
        if (hit === undefined) { DatabaseEngine._exprCacheStats.miss++; return undefined; }
        // LRU: 参照したものを末尾へ移す
        c.delete(key); c.set(key, hit);
        DatabaseEngine._exprCacheStats.hit++;
        return hit;
      },
      _exprCachePut(key, fn) {
        const c = DatabaseEngine._exprCache;
        c.set(key, fn);
        if (c.size > DatabaseEngine._exprCacheMax) c.delete(c.keys().next().value);
      },
      // この式をキャッシュしてよいか（実行時点の状態を畳み込む構文が無いこと）
      _isCacheableExpr(text) {
        if (/@|\bLAST_INSERT_ID\b|\bNEXTVAL\b|\bCURRVAL\b|\bSETVAL\b|\bSETSEED\b/i.test(text)) return false;
        // ユーザー定義関数は定義変更で意味が変わるので、定義が 1 つでもあれば見送る
        if (this.functions && Object.keys(this.functions).length > 0) return false;
        // 相関サブクエリのトークンは文ごとに採番されるためキャッシュ不可
        if (/__CORR(?:EX|SC|IN)_\d+__/.test(text)) return false;
        return true;
      },

      _compileCondition(expr, strMap) {
          // 文字列リテラルを戻したテキストをキーにする（__STR_n__ の採番は文ごとに変わるため）
          let cacheKey = null;
          if (typeof expr === 'string' && expr.length <= 4000 && this._isCacheableExpr(expr)) {
              cacheKey = this._restoreStrings(expr, strMap);
              const hit = this._exprCacheGet(cacheKey);
              if (hit !== undefined) return hit;
          }
          const compiled = this._compileConditionUncached(expr, strMap);
          if (cacheKey !== null) this._exprCachePut(cacheKey, compiled);
          return compiled;
      },

      // 組み込み関数の引数個数の検査。
      //
      // 対象は「カンマ区切りの引数しか取らない」関数だけに絞ってある。
      // `EXTRACT(YEAR FROM d)` / `CAST(x AS INT)` / `TRIM(BOTH 'x' FROM y)` /
      // `SUBSTRING(s FROM 2 FOR 3)` / `POSITION(a IN b)` のような**キーワード区切りの
      // 引数を持つ綴りは表に入れない**（1 引数と数えて誤って弾いてしまう）。
      // 集計関数・ウィンドウ関数・ユーザー定義関数も対象外（別経路で検証済み）。
      // 表に無い名前は従来どおり寛容なままなので、この検査は純粋な追加で既存の
      // 動作を狭めない
      _checkBuiltinArity(expr) {
          if (!expr || expr.indexOf('(') === -1) return;
          const re = /(^|[^a-zA-Z0-9_.$])([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
          let m;
          while ((m = re.exec(expr))) {
              const name = m[2].toUpperCase();
              const spec = LUMINA_FN_ARITY[name];
              if (!spec) continue;
              // ユーザー定義関数が同名を持つなら触らない
              if (this.functions && this.functions[name.toLowerCase()]) continue;
              const open = m.index + m[0].length - 1;
              let depth = 0, close = -1;
              for (let i = open; i < expr.length; i++) {
                  const ch = expr[i];
                  if (ch === '(' || ch === '[') depth++;
                  else if (ch === ')' || ch === ']') { depth--; if (depth === 0) { close = i; break; } }
              }
              if (close === -1) continue;   // 括弧が閉じていない → 別の経路のエラーに任せる
              const inner = expr.slice(open + 1, close);
              // キーワード区切りの綴りが混ざっていたら数え方が変わるので見送る
              if (/(^|\s)(from|for|as|in|using|placing|both|leading|trailing|order\s+by|separator)(\s|$)/i.test(inner)) continue;
              const args = inner.trim() === '' ? [] : this._splitSelectClause(inner);
              const n = args.length;
              if (n < spec[0] || (spec[1] !== null && n > spec[1])) {
                  const want = spec[1] === null
                      ? `at least ${spec[0]}`
                      : (spec[0] === spec[1] ? `${spec[0]}` : `${spec[0]} to ${spec[1]}`);
                  throw new Error(`Incorrect parameter count in the call to native function '${name}': got ${n}, expected ${want}.`);
              }
              // 次の走査は開き括弧の位置から続ける（入れ子の呼び出しも個別に検査する）。
              // open + 1 にすると、正規表現が要求する「名前の直前の区切り文字」を
              // 消費できず入れ子が丸ごと読み飛ばされる（ABS(POWER(2)) が通ってしまう）
              re.lastIndex = open;
          }
      },

      _compileConditionUncached(expr, strMap) {
          // 防御的措置: 式は new Function でJSへコンパイルされる。識別子は __resolve() へ
          // ラップされ文字列リテラルは退避されるため通常のSQLは安全だが、本方言が使わない
          // テンプレートリテラル構文(バックティック / ${...})はそのままJSソースへ紛れ込み
          // 任意コード実行の足がかりになり得るため、コンパイル前に拒否する。
          if (/[`]|\$\{/.test(expr)) {
              throw new Error("Syntax Error: unsupported characters in expression.");
          }
          // 組み込み関数の引数個数を検査する（誤った個数は黙って NULL / 変な値 /
          // 列の消失になっていた）。名前だけの正規表現写像で JS 関数へ落とすため、
          // JS の「足りない引数は undefined・余った引数は無視」がそのまま漏れていた
          this._checkBuiltinArity(expr);
          let s = expr;

          // 関数名と開き括弧の間の空白・改行を詰める（`ABS (x)` / `COUNT (\n *\n )`）。
          // 関数の写像は `\bNAME\(` の形なので、空白が挟まると名前が変換されないまま残り
          // 「関数 ABS は存在しません。ABS の間違いでは？」という意味不明なエラーになっていた。
          // 括弧を伴う構文語（IN / EXISTS / NOT / CASE ...）はそのままにする
          if (/[a-zA-Z_]\s+\(/.test(s)) {
              s = s.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s+\(/g,
                  (m, name) => LUMINA_PAREN_KEYWORDS.has(name.toUpperCase()) ? m : name + '(');
          }
          // 中身が空白だけの括弧は空の引数リストとして扱う（`PI( )` / `NOW(\n)`）
          if (/\(\s+\)/.test(s)) s = s.replace(/\(\s+\)/g, '()');

          // 連続ハイフン (5--3 のような二重否定) は JS のデクリメント演算子として
          // 誤解釈され構文エラーになるため空白で分割する（コメントは除去済み）
          s = s.replace(/--/g, '- -');

          // ユーザー定義関数 (CREATE FUNCTION) を本体へ展開する（CASE を含み得るので最初に）
          s = this._inlineUserFunctions(s, strMap, 0);

          // Enhanced CASE WHEN to support multiple WHEN clauses
          // ネストした CASE に対応するため、本体に CASE を含まない最内側のブロックから
          // 置換する（外側は次のループ反復で処理される）
          let caseRegex = /\bCASE\b((?:(?!\bCASE\b)[\s\S])+?)\bEND\b/i;
          let cm;
          while((cm = s.match(caseRegex))) {
              let body = cm[1];
              // 複数行に整形した CASE（WHEN ごとに改行する書き方）を受けるため [\s\S] で受ける。
              // `.` は改行に一致しないので、以前は WHEN 節が 1 つも取れずに ELSE だけの式へ、
              // ELSE 値の後ろで改行すると ELSE 自体が消えて NULL へと、いずれも黙って誤答していた
              let whenRegex = /WHEN\s+([\s\S]+?)\s+THEN\s+([\s\S]+?)(?=\s+WHEN\b|\s+ELSE\b|$)/gi;
              let wm;
              let elseStr = 'null';
              let elseMatch = body.match(/ELSE\s+([\s\S]+?)\s*$/i);
              if(elseMatch) {
                  elseStr = elseMatch[1].trim();
                  body = body.substring(0, elseMatch.index);
              }
              // 簡易CASE (CASE <expr> WHEN <val> THEN ...): CASE と最初の WHEN の間の式を
              // 演算対象として取り出し、各 WHEN 値との等価比較へ展開する
              let operand = null;
              const firstWhen = body.search(/\bWHEN\b/i);
              if (firstWhen > 0) {
                  const op = body.slice(0, firstWhen).trim();
                  if (op) operand = op;
              }
              let conditions = [];
              while((wm = whenRegex.exec(body))) {
                  conditions.push({ cond: wm[1].trim(), res: wm[2].trim() });
              }
              let resStr = elseStr;
              for(let i = conditions.length - 1; i >= 0; i--) {
                  const condExpr = operand ? `(${operand}) = (${conditions[i].cond})` : conditions[i].cond;
                  resStr = `((${condExpr}) ? (${conditions[i].res}) : (${resStr}))`;
              }
              s = s.replace(cm[0], resStr);
          }

          s = this._rewriteStandardSyntax(s, strMap);

          s = this._foldVariables(s, strMap);

          // JSON アクセス演算子（-> ->> #> #>> @> <@）。
          // ユーザー変数の畳み込みより後に置くこと（`a < @lim` が '<@' に見えてしまうため）。
          // 比較演算子より強く結合するので、比較・論理の書き換えより前に畳む
          s = this._rewriteJsonOps(s);
          // PostgreSQL の ~ / ~* / !~ / !~* / ~~ / ~~* / !~~ / !~~*
          s = this._rewriteMatchOps(s);

          // LHS が数値リテラル / 文字列トークンの場合は列解決せずそのまま比較し、
          // 関数呼び出し（括弧を含む: UPPER(name) LIKE ... 等）はそのまま式として残す
          // （後続の関数マッピングと識別子解決が中身を処理する）
          const _lhs = (col) => {
              if (col.indexOf('(') !== -1) return col;
              // NULL / TRUE / FALSE はリテラル。列名として解決しようとすると
              // `NULL LIKE 'x'` が "Column 'null' not found." になっていた
              if (/^(null|true|false)$/i.test(col)) return col.toLowerCase();
              return (/^\d+(?:\.\d+)?$/.test(col) || /^__STR_\d+__$/.test(col))
                  ? col
                  : `__resolve('${col.toLowerCase()}', ptrs, dbTables, aliases)`;
          };
          // LIKE / BETWEEN / IN / REGEXP の左辺: 識別子・リテラル、または関数呼び出し
          // （引数の括弧は1段のネストまで対応）
          const LHS = '([a-zA-Z0-9_.]+(?:\\((?:[^()]|\\([^()]*\\))*\\))?)';
          // BETWEEN / IN の左辺は算術式まで取れる必要がある。
          // 識別子だけを拾っていたため `-1 BETWEEN 0 AND 10` が `-(1 >= 0 && 1 <= 10)`、
          // `a - b IN (...)` が `a - __in(b, ...)` と解釈され、
          // 真偽値ではなく数値が返っていた（WHERE では -1 が真扱いになり行が通る）。
          // 「被演算子（符号・括弧・関数呼び出しを含む）を算術演算子でつないだ並び」を
          // 貪欲に取る。比較・論理演算子やカンマは含めないので句の境界は越えない
          // 先頭に空白を含めないこと。含めると直前の語との間の空白まで飲み込み、
          // 置換後に `AND__not3(...)` のように語が繋がってしまう
          const _OPD = '-?(?:\\((?:[^()]|\\([^()]*\\))*\\)|[a-zA-Z0-9_.]+(?:\\((?:[^()]|\\([^()]*\\))*\\))?)';
          const ALHS = '((?:' + _OPD + '\\s*(?:[-+*/%]|\\|\\|)\\s*)*' + _OPD + ')';
          // 左辺が単なる識別子・リテラルでないときは式としてそのまま埋め込む
          const _alhs = (col) => {
              const c = String(col).trim();
              return /^[a-zA-Z0-9_.]+$/.test(c) ? _lhs(c) : `(${c})`;
          };

          // 全文検索 MATCH (col, ...) AGAINST ('query' [IN BOOLEAN|NATURAL LANGUAGE MODE])。
          // 対象列を空白連結した1本のテキストに対して語照合する。真偽値としても
          // スコア（一致語数）としても使える。IN の書き換えより前に消すこと
          s = s.replace(/\bMATCH\s*\(([^()]*)\)\s+AGAINST\s*\(\s*((?:[^()]|\([^()]*\))*?)\s*\)/gi, (m, cols, arg) => {
              const parts = this._splitSelectClause(cols).map(c => c.trim()).filter(c => c !== '');
              if (parts.length === 0) throw new Error("MATCH requires at least one column.");
              const mm = arg.match(/^([\s\S]+?)\s+IN\s+(BOOLEAN|NATURAL\s+LANGUAGE)\s+MODE\s*$/i);
              const q = (mm ? mm[1] : arg).trim();
              const mode = mm ? mm[2].toUpperCase().replace(/\s+/g, ' ') : 'NATURAL LANGUAGE';
              return `__match_against(__concat_ws(' ', ${parts.join(', ')}), ${q}, '${mode}')`;
          });

          // ARRAY[...] コンストラクタ（PostgreSQL）。'ANY(ARRAY[...])' は量化比較が
          // 値リストとして扱えるよう、括弧付きのリストへ落とす
          if (/\bARRAY\s*\[/i.test(s)) {
              for (let g = 0; g < 64; g++) {
                  const am = s.match(/\bARRAY\s*\[/i);
                  if (!am) break;
                  const open = am.index + am[0].length - 1;
                  let depth = 0, close = -1;
                  for (let i = open; i < s.length; i++) {
                      if (s[i] === '[') depth++;
                      else if (s[i] === ']') { depth--; if (depth === 0) { close = i; break; } }
                  }
                  if (close === -1) throw new Error("Syntax Error in ARRAY[...]: missing ']'.");
                  const items = s.slice(open + 1, close);
                  // 直前が ANY/SOME/ALL の開き括弧なら、量化比較が読める素の値リストにする
                  const before = s.slice(0, am.index).replace(/\s+$/, '');
                  const quant = /\b(?:ANY|SOME|ALL)\s*\($/i.test(before);
                  s = s.slice(0, am.index) + (quant ? items : `__array(${items})`) + s.slice(close + 1);
              }
          }

          // 添字・スライス a[n] / a[lo:hi]（SQL は 1 始まり）。ARRAY[...] を畳んだ後なので、
          // ここに残る '[' は必ず「直前の 1 単位」に対する後置演算子である
          s = this._rewriteSubscripts(s);

          // (s1, e1) OVERLAPS (s2, e2): 期間の重なり。行コンストラクタの書き換えより前に消す
          s = s.replace(/\(((?:[^()]|\([^()]*\))*)\)\s*OVERLAPS\s*\(((?:[^()]|\([^()]*\))*)\)/gi, (m, a, b) => {
              const l = this._splitSelectClause(a), r = this._splitSelectClause(b);
              if (l.length !== 2 || r.length !== 2) throw new Error("OVERLAPS requires two (start, end) pairs.");
              return `__overlaps(${l[0]}, ${l[1]}, ${r[0]}, ${r[1]})`;
          });

          // BETWEEN SYMMETRIC: 境界の大小が逆でも受け付ける（SQL標準）
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?BETWEEN\\s+SYMMETRIC\\s+(.+?)\\s+AND\\s+(.+?)(?=\\s*(?:AND\\b|OR\\b|\\)|$))', 'gi'),
              (m, col, not, a, b) => `${not ? '!' : ''}((${_lhs(col)} >= __least(${a}, ${b})) && (${_lhs(col)} <= __greatest(${a}, ${b})))`);

          // 行コンストラクタ比較 (a, b) = (c, d) / (a, b) IN ((1,2),(3,4)) を
          // 列ごとの比較へ展開する（IN / 比較演算子の書き換えより前に行う）
          s = s.replace(/\bROW\s*\(/gi, '(');
          s = this._rewriteRowConstructors(s);

          // <expr> AT TIME ZONE <tz>: 後置演算子なので COLLATE と同じ後方走査で被演算子を取る
          if (/\bAT\s+TIME\s+ZONE\b/i.test(s)) {
              for (let g = 0; g < 32; g++) {
                  const tm = s.match(/\bAT\s+TIME\s+ZONE\s+(__STR_\d+__|'[^']*'|[a-zA-Z_][a-zA-Z0-9_]*)/i);
                  if (!tm) break;
                  const { start, end } = this._operandStartBefore(s, tm.index, 'AT TIME ZONE');
                  const operand = s.slice(start, end + 1);
                  const tz = /^[a-zA-Z_]/.test(tm[1]) && !/^__STR_/.test(tm[1]) ? `'${tm[1]}'` : tm[1];
                  // タイムゾーン名がリテラルなら妥当性をコンパイル時に検査する
                  // （実行時 throw は行評価の catch に飲まれて黙って NULL になるため）
                  {
                      const lit = /^__STR_(\d+)__$/.exec(tm[1]);
                      const nameText = lit ? this._unquoteLiteral(strMap[Number(lit[1])])
                                           : (/^'/.test(tm[1]) ? tm[1].slice(1, -1) : tm[1]);
                      __EXPR_LIB.__at_time_zone('1970-01-01 00:00:00', nameText);
                  }
                  s = s.slice(0, start) + `__at_time_zone(${operand}, ${tz})` + s.slice(tm.index + tm[0].length);
              }
          }

          // <expr> COLLATE <name>: 比較・並べ替え用の正規化（キャストと同じく後置で最も強く結合）
          s = this._rewriteCollate(s);

          // PostgreSQL のキャスト演算子 expr::TYPE。最も強く結合するので連結より先に畳む
          // （被演算子は '::' の直前から後方走査。関数呼び出しや括弧も 1 単位で拾える）
          s = this._rewriteCastOp(s);

          // 日付 ± INTERVAL（キャスト後・連結前。DATE '...' は既に __cast(...) になっている）
          s = this._rewriteIntervalMath(s);

          // '||' 連結演算子 → __concat_op(...)。
          // LIKE / BETWEEN / IN の左辺として使えるよう、それらの書き換えより前に畳む
          // （'OR' が '||' へ写像されるのはさらに後なので、ここで見える '||' は連結だけ）
          s = this._rewriteConcatOp(s);

          // 量化比較: <expr> <op> ANY|SOME|ALL (v1, v2, ...) を OR / AND へ分配する。
          // サブクエリは _expandSubqueries が既に値リストへ畳み込んでいる。
          // 空リストは ANY→FALSE（どれとも一致しない）/ ALL→TRUE（反例なし）が SQL 標準。
          s = s.replace(new RegExp(LHS + '\\s*(=|<>|!=|>=|<=|>|<)\\s*(ANY|SOME|ALL)\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)', 'gi'),
              (m, col, op, quant, listStr) => {
                  const items = this._splitSelectClause(listStr).map(x => x.trim()).filter(x => x !== '');
                  const isAll = quant.toUpperCase() === 'ALL';
                  if (items.length === 0) return isAll ? 'TRUE' : 'FALSE';
                  const joiner = isAll ? ' AND ' : ' OR ';
                  return '(' + items.map(v => `${_lhs(col)} ${op} ${v}`).join(joiner) + ')';
              });

          // IS [NOT] DISTINCT FROM / <=> の左辺は NULL・TRUE・FALSE や負数リテラルも取り得る。
          // 通常の LHS（列・関数呼び出し向け）だと '-1' の符号が落ち NULL が列名扱いになるため、
          // これらの演算子には符号とキーワードリテラルを許す専用パターンを使う。
          const NDL = '(-?[a-zA-Z0-9_.]+(?:\\((?:[^()]|\\([^()]*\\))*\\))?)';
          const _ndl = (col) => (/^-?\d+(?:\.\d+)?$/.test(col) || /^__STR_\d+__$/.test(col) || /^(null|true|false)$/i.test(col))
              ? col
              : `__resolve('${col.toLowerCase()}', ptrs, dbTables, aliases)`;
          // IS [NOT] DISTINCT FROM: NULL を値として扱う比較（NULL IS DISTINCT FROM NULL は偽）。
          // IS NULL 変換より前に処理する（'IS NOT' の部分一致を避ける）
          s = s.replace(new RegExp(NDL + '\\s+IS\\s+(NOT\\s+)?DISTINCT\\s+FROM\\s+(.+?)(?=\\s*(?:AND\\b|OR\\b|\\)|$))', 'gi'),
              (m, col, not, rhs) => `${not ? '!' : ''}__is_distinct(${_ndl(col)}, ${rhs})`);
          // MySQL の NULL 安全等価演算子 <=>
          s = s.replace(new RegExp(NDL + '\\s*<=>\\s*(.+?)(?=\\s*(?:AND\\b|OR\\b|\\)|$))', 'gi'),
              (m, col, rhs) => `!__is_distinct(${_ndl(col)}, ${rhs})`);

          // <expr> IS [NOT] JSON [VALUE|OBJECT|ARRAY|SCALAR]（SQL:2016）。
          // 左辺に NULL / TRUE / FALSE / 負数リテラルが来るので NDL 側のパターンを使う。
          // IS NULL / IS UNKNOWN の変換より前に消すこと
          // 左辺は括弧で包まれた式も取り得る（(NULL) IS JSON など）ので専用パターンを使う
          const JLHS = '(\\((?:[^()]|\\([^()]*\\))*\\)|-?[a-zA-Z0-9_.]+(?:\\((?:[^()]|\\([^()]*\\))*\\))?)';
          s = s.replace(new RegExp(JLHS + '\\s+IS\\s+(NOT\\s+)?JSON(?:\\s+(VALUE|OBJECT|ARRAY|SCALAR))?\\b', 'gi'),
              (m, col, not, kind) => {
                  // 関数呼び出し（JSON_OBJECT(...) IS JSON など）は列名ではないので
                  // そのまま式として残す。_ndl に通すと '__json_object(...)' という
                  // 名前の列を探しに行って「見つからない」と言われていた
                  const isCall = /^[a-zA-Z_][a-zA-Z0-9_]*\s*\(/.test(col);
                  const operand = (col[0] === '(' || isCall) ? col : _ndl(col);
                  return `${not ? '!' : ''}__is_json(${operand}, '${(kind || 'VALUE').toUpperCase()}')`;
              });

          // <expr> IS [NOT] TRUE|FALSE (SQL標準の真偽述語)。
          // NULL に対しては IS TRUE / IS FALSE がどちらも偽、IS NOT TRUE / IS NOT FALSE が
          // どちらも真になる（3値論理）ため、単純な `=== true` 比較では表せず専用ヘルパーを使う。
          // IS NULL / IS UNKNOWN の変換より前に置くこと（`IS NOT TRUE` の NOT を取り違えないため）
          s = this._rewriteIsBool(s);

          // IS [NOT] UNKNOWN (SQL標準): 3値論理の UNKNOWN 判定。ブール式に対する IS NULL と同義
          // IS [NOT] UNKNOWN も IS [NOT] NULL と同じ述語（比較ではない）ので専用トークンへ
          s = s.replace(/\bIS\s+NOT\s+UNKNOWN\b/gi, ' __ISNOTNULL__').replace(/\bIS\s+UNKNOWN\b/gi, ' __ISNULL__');
          // IS [NOT] NULL は「NULL かどうか」を真偽で返す述語であって比較ではない。
          // そのまま `=== null` にすると、後段の 3 値論理の畳み込み（_rewriteCompareOps）が
          // __eq(x, null) へ変えてしまい必ず UNKNOWN になる。専用の後置トークンへ退避し、
          // 畳み込みの直後にヘルパ呼び出しへ直す
          s = s.replace(/\bIS\s+NOT\s+NULL\b/gi, ' __ISNOTNULL__').replace(/\bIS\s+NULL\b/gi, ' __ISNULL__');
          s = s.replace(new RegExp(ALHS + '\\s+(NOT\\s+)?BETWEEN\\s+(.+?)\\s+AND\\s+(.+?)(?=\\s*(?:AND\\b|OR\\b|\\)|$))', 'gi'), (m, col, not, a, b) => `${not ? '!' : ''}(${_alhs(col)} >= ${a} && ${_alhs(col)} <= ${b})`);
          // LIKE ANY / ALL (pat1, pat2, ...): 複数パターンの OR / AND（Snowflake / Teradata）
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?(?:LIKE|ILIKE)\\s+(ANY|SOME|ALL)\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)', 'gi'),
              (m, col, not, quant, listStr) => {
                  const ci = /ilike/i.test(m);
                  const items = this._splitSelectClause(listStr).map(x => x.trim()).filter(x => x !== '');
                  const isAll = quant.toUpperCase() === 'ALL';
                  if (items.length === 0) return isAll ? 'TRUE' : 'FALSE';
                  const body = '(' + items.map(v => `${ci ? '__ilike' : '__like'}(${_lhs(col)}, ${v})`).join(isAll ? ' && ' : ' || ') + ')';
                  return not ? `!${body}` : body;
              });
          // LIKE ... ESCAPE 'c'（エスケープ文字は1文字。ESCAPE 付きを先に処理する）
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?LIKE\\s+(__STR_\\d+__)\\s+ESCAPE\\s+__STR_(\\d+)__', 'gi'), (m, col, not, strRef, escIdx) => {
              const escLit = this._unquoteLiteral(strMap[Number(escIdx)]);
              if (escLit.length !== 1) throw new Error("ESCAPE clause requires a single character.");
              return not ? `__not3(__like(${_lhs(col)}, ${strRef}, __STR_${escIdx}__))` : `__like(${_lhs(col)}, ${strRef}, __STR_${escIdx}__)`;
          });
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?LIKE\\s+(__STR_\\d+__)', 'gi'), (m, col, not, strRef) => not ? `__not3(__like(${_lhs(col)}, ${strRef}))` : `__like(${_lhs(col)}, ${strRef})`);
          // ILIKE (PostgreSQL): 大文字小文字を区別しない LIKE
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?ILIKE\\s+(__STR_\\d+__)\\s+ESCAPE\\s+__STR_(\\d+)__', 'gi'), (m, col, not, strRef, escIdx) => {
              const escLit = this._unquoteLiteral(strMap[Number(escIdx)]);
              if (escLit.length !== 1) throw new Error("ESCAPE clause requires a single character.");
              return not ? `__not3(__ilike(${_lhs(col)}, ${strRef}, __STR_${escIdx}__))` : `__ilike(${_lhs(col)}, ${strRef}, __STR_${escIdx}__)`;
          });
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?ILIKE\\s+(__STR_\\d+__)', 'gi'), (m, col, not, strRef) => not ? `__not3(__ilike(${_lhs(col)}, ${strRef}))` : `__ilike(${_lhs(col)}, ${strRef})`);
          // 右辺がリテラルでない LIKE / ILIKE（`name LIKE '%' || key || '%'` /
          // `LIKE pat_col` / `LIKE CONCAT(a, '%')`）。リテラル形は上で処理済みなので
          // ここへ来るのは列・関数呼び出し・連結などの式だけ。以前はどれも
          // 「Malformed expression」になり、絞り込み条件を式で組めなかった。
          // 右辺は「被演算子を算術・連結演算子でつないだ並び」(ALHS) までを取るので、
          // 後続の AND / OR / ORDER BY といった句の境界は越えない
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?(LIKE|ILIKE)\\s+' + ALHS
                  + '(?:\\s+ESCAPE\\s+(__STR_\\d+__))?', 'gi'),
              (m, col, not, kw, pat, escRef) => {
                  const fn = kw.toUpperCase() === 'ILIKE' ? '__ilike' : '__like';
                  const body = `${fn}(${_lhs(col)}, ${_alhs(pat)}${escRef ? ', ' + escRef : ''})`;
                  return not ? `__not3(${body})` : body;
              });
          // SIMILAR TO (SQL標準): LIKE のワイルドカードと正規表現メタ文字を併用するパターン
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?SIMILAR\\s+TO\\s+__STR_(\\d+)__', 'gi'), (m, col, not, strIdx) => {
              // ReDoS 緩和: 実行時 throw は行評価の catch に飲まれるのでコンパイル時に弾く
              const lit = strMap[Number(strIdx)];
              if (lit && lit.length > 1002) throw new Error("SIMILAR TO pattern too long (max 1000 characters).");
              return not ? `__not3(__similar(${_lhs(col)}, __STR_${strIdx}__))` : `__similar(${_lhs(col)}, __STR_${strIdx}__)`;
          });
          s = s.replace(new RegExp(LHS + '\\s+(NOT\\s+)?REGEXP\\s+__STR_(\\d+)__', 'gi'), (m, col, not, strIdx) => {
              // DoSガード(ReDoS緩和): 異常に長い正規表現パターンをコンパイル時に拒否する
              const lit = strMap[Number(strIdx)];
              if (lit && lit.length > 1002) throw new Error("REGEXP pattern too long (max 1000 characters).");
              return not ? `__not3(__regexp(${_lhs(col)}, __STR_${strIdx}__))` : `__regexp(${_lhs(col)}, __STR_${strIdx}__)`;
          });

          // Execute IN / NOT IN replacements before standalone NOT replacements
          // レジストリへ預けた長いリスト（`(__INREG_3__)`）は、値を展開せず番号で引く。
          // 一般形より先に捌く（後だと `[__INREG_3__]` という壊れた配列になる）。
          // 名前は __INLIST_ と紛れないこと（あちらは _hoistInListLiterals が
          // 生成する定数名。同じ綴りにして実際にぶつけた）
          s = s.replace(new RegExp(ALHS + '\\s+NOT\\s+IN\\s*\\(\\s*__INREG_(\\d+)__\\s*\\)', 'gi'),
              (m, col, k) => `__not3(__inreg(${k}, ${_alhs(col)}, dbTables))`);
          s = s.replace(new RegExp(ALHS + '\\s+IN\\s*\\(\\s*__INREG_(\\d+)__\\s*\\)', 'gi'),
              (m, col, k) => `__inreg(${k}, ${_alhs(col)}, dbTables)`);
          // リストは1段の括弧ネストまで対応（IN (ROUND(1.4), 2) 等の関数呼び出しを許容）
          s = s.replace(new RegExp(ALHS + '\\s+NOT\\s+IN\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)', 'gi'), (m, col, vals) => `__not3(__in(${_alhs(col)}, [${vals}]))`);
          s = s.replace(new RegExp(ALHS + '\\s+IN\\s*\\(((?:[^()]|\\([^()]*\\))*)\\)', 'gi'), (m, col, vals) => `__in(${_alhs(col)}, [${vals}])`);

          // 相関サブクエリのトークン（_expandSubqueries が登録）を実行時評価の呼び出しへ変換する
          // 3 値論理の否定。素の `!` だと UNKNOWN(null) が true に化けて、
          // NOT IN が NULL を含むリストの行まで拾う（v1.24 で素の IN 側だけ直っていた）
          s = s.replace(new RegExp(LHS + '\\s+NOT\\s+IN\\s+__CORRIN_(\\d+)__', 'gi'), (m, col, k) => `__not3(__corr_in(${k}, ${_lhs(col)}, ptrs, dbTables, aliases))`);
          s = s.replace(new RegExp(LHS + '\\s+IN\\s+__CORRIN_(\\d+)__', 'gi'), (m, col, k) => `__corr_in(${k}, ${_lhs(col)}, ptrs, dbTables, aliases)`);
          s = s.replace(/__CORREX_(\d+)__/g, (m, k) => `__corr_exists(${k}, ptrs, dbTables, aliases)`);
          s = s.replace(/__CORRSC_(\d+)__/g, (m, k) => `__corr_scalar(${k}, ptrs, dbTables, aliases)`);

          // CAST(expr AS TYPE) -> __cast(expr, 'TYPE', p, s)。括弧の対応を見て内側から畳む。
          // 型名は 'DECIMAL(10,2)' / 'DOUBLE PRECISION' / 'VARCHAR(20)' の各形を受ける。
          // TRY_CAST / TRY_CONVERT（SQL Server の安全変換）は __cast が変換不可時に
          // null を返すので実装を共用する。TRY_ 付きを先に畳むこと
          // （CAST の頭一致が TRY_CAST の中を先に食わないよう、\b で語頭を固定してある）
          s = this._rewriteCastCalls(s, 'TRY_CAST', 'as');
          s = this._rewriteCastCalls(s, 'TRY_CONVERT', 'type,expr');
          s = this._rewriteCastCalls(s, 'CAST', 'as');
          // CONVERT(expr, TYPE) は CAST の別形（MySQL互換）。
          // SQL Server 形 CONVERT(TYPE, expr) は引数順が逆なので型名が先頭に来る形も受ける
          s = this._rewriteCastCalls(s, 'CONVERT', 'expr,type');
          s = this._rewriteCastCalls(s, 'CONVERT', 'type,expr');

          // String/Math/Date/Logic Functions mapping
          s = s.replace(/\bUPPER\(/gi, '__upper(');
          s = s.replace(/\bLOWER\(/gi, '__lower(');
          s = s.replace(/\bLENGTH\(/gi, '__length(');
          s = s.replace(/\bROUND\(/gi, '__round(');
          s = s.replace(/\bCOALESCE\(/gi, '__coalesce(');
          s = s.replace(/\bSUBSTRING_INDEX\(/gi, '__substring_index(');
          s = s.replace(/\bSUBSTRING\(/gi, '__substring(');
          s = s.replace(/\bCONCAT_WS\(/gi, '__concat_ws(');
          s = s.replace(/\bCONCAT\(/gi, '__concat(');
          s = s.replace(/\bLOCATE\(/gi, '__locate(');
          s = s.replace(/\bCEILING\(/gi, '__ceil(');
          s = s.replace(/\bTRUNCATE\(/gi, '__truncate(');
          s = s.replace(/\bREPLACE\(/gi, '__replace(');
          s = s.replace(/\bTRIM\(/gi, '__trim(');
          s = s.replace(/\bABS\(/gi, '__abs(');
          s = s.replace(/\bCEIL\(/gi, '__ceil(');
          s = s.replace(/\bFLOOR\(/gi, '__floor(');
          s = s.replace(/\bNOW\(\)/gi, '__now()');
          s = s.replace(/\bLPAD\(/gi, '__lpad(');
          s = s.replace(/\bRPAD\(/gi, '__rpad(');
          s = s.replace(/\bPOWER\(/gi, '__power(');
          s = s.replace(/\bSQRT\(/gi, '__sqrt(');
          s = s.replace(/\bYEAR\(/gi, '__year(');
          s = s.replace(/\bMONTH\(/gi, '__month(');
          s = s.replace(/\bDAY\(/gi, '__day(');
          s = s.replace(/\bMOD\(/gi, '__mod(');
          s = s.replace(/\bSIGN\(/gi, '__sign(');
          s = s.replace(/\bRAND\(\)/gi, '__rand()');
          s = s.replace(/\bDATEDIFF\(/gi, '__datediff(');
          s = s.replace(/\bDATE\(/gi, '__date(');
          s = s.replace(/\bIFNULL\(/gi, '__ifnull(');
          s = s.replace(/\bNULLIF\(/gi, '__nullif(');
          s = s.replace(/\bIF\(/gi, '__if(');
          s = s.replace(/\bLEFT\(/gi, '__left(');
          s = s.replace(/\bRIGHT\(/gi, '__right(');
          s = s.replace(/\bINSTR\(/gi, '__instr(');
          s = s.replace(/\bREVERSE\(/gi, '__reverse(');
          s = s.replace(/\bREPEAT\(/gi, '__repeat(');
          s = s.replace(/\bGREATEST\(/gi, '__greatest(');
          s = s.replace(/\bLEAST\(/gi, '__least(');
          s = s.replace(/\bEXP\(/gi, '__exp(');
          s = s.replace(/\bLOG10\(/gi, '__log10(');
          s = s.replace(/\bLOG\(/gi, '__log(');
          s = s.replace(/\bPI\(\)/gi, '__pi()');
          s = s.replace(/\bHOUR\(/gi, '__hour(');
          s = s.replace(/\bMINUTE\(/gi, '__minute(');
          s = s.replace(/\bSECOND\(/gi, '__second(');
          // 追加関数: 文字列 / 三角関数 / 追加日付関数
          s = s.replace(/\bLTRIM\(/gi, '__ltrim(');
          s = s.replace(/\bRTRIM\(/gi, '__rtrim(');
          s = s.replace(/\bASCII\(/gi, '__ascii(');
          s = s.replace(/\bCHAR\(/gi, '__char(');
          s = s.replace(/\bSINH\(/gi, '__sinh(');
          s = s.replace(/\bASIN\(/gi, '__asin(');
          s = s.replace(/\bACOS\(/gi, '__acos(');
          s = s.replace(/\bATAN2\(/gi, '__atan2(');
          s = s.replace(/\bATAN\(/gi, '__atan(');
          s = s.replace(/\bSIN\(/gi, '__sin(');
          s = s.replace(/\bCOS\(/gi, '__cos(');
          s = s.replace(/\bTAN\(/gi, '__tan(');
          s = s.replace(/\bDEGREES\(/gi, '__degrees(');
          s = s.replace(/\bRADIANS\(/gi, '__radians(');
          s = s.replace(/\bLN\(/gi, '__ln(');
          s = s.replace(/\bCBRT\(/gi, '__cbrt(');
          s = s.replace(/\bDATE_ADD\(/gi, '__date_add(');
          s = s.replace(/\bDATE_SUB\(/gi, '__date_sub(');
          s = s.replace(/\bDAYOFWEEK\(/gi, '__dayofweek(');
          s = s.replace(/\bDAYOFYEAR\(/gi, '__dayofyear(');
          s = s.replace(/\bQUARTER\(/gi, '__quarter(');
          s = s.replace(/\bLAST_DAY\(/gi, '__last_day(');
          s = s.replace(/\bCURDATE\(\)/gi, '__curdate()');
          s = s.replace(/\bCURRENT_TIMESTAMP\b/gi, '__now()');
          s = s.replace(/\bCURRENT_DATE\b/gi, '__curdate()');
          // v1.1 追加関数: 数値 / 文字列 / 日付 / JSON / メタ情報
          s = s.replace(/\bPOW\(/gi, '__power(');
          s = s.replace(/\bLOG2\(/gi, '__log2(');
          s = s.replace(/\bCOT\(/gi, '__cot(');
          s = s.replace(/\bDATE_FORMAT\(/gi, '__date_format(');
          s = s.replace(/\bFORMAT\(/gi, '__format(');
          s = s.replace(/\bHEX\(/gi, '__hex(');
          s = s.replace(/\bBIN\(/gi, '__bin(');
          s = s.replace(/\bOCT\(/gi, '__oct(');
          s = s.replace(/\bCONV\(/gi, '__conv(');
          s = s.replace(/\bSPACE\(/gi, '__space(');
          s = s.replace(/\bSTRCMP\(/gi, '__strcmp(');
          s = s.replace(/\bELT\(/gi, '__elt(');
          s = s.replace(/\bFIELD\(/gi, '__field(');
          s = s.replace(/\bMID\(/gi, '__substring(');
          s = s.replace(/\bUCASE\(/gi, '__upper(');
          s = s.replace(/\bLCASE\(/gi, '__lower(');
          s = s.replace(/\bINITCAP\(/gi, '__initcap(');
          s = s.replace(/\bMONTHNAME\(/gi, '__monthname(');
          s = s.replace(/\bDAYNAME\(/gi, '__dayname(');
          s = s.replace(/\bWEEKOFYEAR\(/gi, '__weekofyear(');
          s = s.replace(/\bWEEKDAY\(/gi, '__weekday(');
          s = s.replace(/\bWEEK\(/gi, '__week(');
          s = s.replace(/\bUNIX_TIMESTAMP\(/gi, '__unix_timestamp(');
          s = s.replace(/\bFROM_UNIXTIME\(/gi, '__from_unixtime(');
          s = s.replace(/\bADDDATE\(/gi, '__date_add(');
          s = s.replace(/\bSUBDATE\(/gi, '__date_sub(');
          s = s.replace(/\bJSON_EXTRACT\(/gi, '__json_extract(');
          s = s.replace(/\bJSON_VALUE\(/gi, '__json_extract(');
          s = s.replace(/\bJSON_ARRAY\(/gi, '__json_array(');
          s = s.replace(/\bJSON_OBJECT\(/gi, '__json_object(');
          s = s.replace(/\bJSON_LENGTH\(/gi, '__json_length(');
          s = s.replace(/\bJSON_KEYS\(/gi, '__json_keys(');
          s = s.replace(/\bJSON_VALID\(/gi, '__json_valid(');
          s = s.replace(/\bJSON_TYPE\(/gi, '__json_type(');
          s = s.replace(/\bJSON_CONTAINS\(/gi, '__json_contains(');
          s = s.replace(/\bJSON_SET\(/gi, '__json_set(');
          s = s.replace(/\bJSON_REMOVE\(/gi, '__json_remove(');
          s = s.replace(/\bUUID\(\)/gi, '__uuid()');
          s = s.replace(/\bVERSION\(\)/gi, '__version()');
          s = s.replace(/\bDATABASE\(\)/gi, '__database()');
          // CURRENT_CATALOG / CURRENT_DATABASE（SQL標準 / PostgreSQL）は DATABASE() と同義
          s = s.replace(/\bCURRENT_CATALOG\b(?:\s*\(\s*\))?/gi, '__database()');
          s = s.replace(/\bCURRENT_DATABASE\s*\(\s*\)/gi, '__database()');
          // v1.2 追加関数: 正規表現 / 文字列 / ビット / 時刻
          s = s.replace(/\bREGEXP_REPLACE\(/gi, '__regexp_replace(');
          s = s.replace(/\bREGEXP_SUBSTR\(/gi, '__regexp_substr(');
          s = s.replace(/\bREGEXP_LIKE\(/gi, '__regexp_like(');
          s = s.replace(/\bSPLIT_PART\(/gi, '__split_part(');
          s = s.replace(/\bQUOTE\(/gi, '__quote(');
          s = s.replace(/\bBIT_COUNT\(/gi, '__bit_count(');
          s = s.replace(/\bSEC_TO_TIME\(/gi, '__sec_to_time(');
          s = s.replace(/\bTIME_TO_SEC\(/gi, '__time_to_sec(');
          s = s.replace(/\bMAKEDATE\(/gi, '__makedate(');
          s = s.replace(/\bSTR_TO_DATE\(/gi, '__str_to_date(');
          // v1.3 追加: 別名・時刻部分抽出
          s = s.replace(/\bCHAR_LENGTH\(/gi, '__char_length(');
          s = s.replace(/\bCHARACTER_LENGTH\(/gi, '__char_length(');
          s = s.replace(/\bUTC_TIMESTAMP\(\)/gi, '__now()');
          s = s.replace(/\bSYSDATE\(\)/gi, '__now()');
          s = s.replace(/\bTIME\(/gi, '__time(');
          // v1.5 追加関数: ハッシュ / エンコード / ネットワーク / 文字列 / 日付 / JSON
          s = s.replace(/\bMD5\(/gi, '__md5(');
          s = s.replace(/\bCRC32\(/gi, '__crc32(');
          s = s.replace(/\bTO_BASE64\(/gi, '__to_base64(');
          s = s.replace(/\bFROM_BASE64\(/gi, '__from_base64(');
          s = s.replace(/\bINET_ATON\(/gi, '__inet_aton(');
          s = s.replace(/\bINET_NTOA\(/gi, '__inet_ntoa(');
          s = s.replace(/\bSOUNDEX\(/gi, '__soundex(');
          s = s.replace(/\bTRANSLATE\(/gi, '__translate(');
          // MySQL の文字列関数 INSERT(str, pos, len, newstr)。INSERT 文はこの層に来ないため衝突しない
          s = s.replace(/\bINSERT\(/gi, '__str_insert(');
          s = s.replace(/\bCOSH\(/gi, '__cosh(');
          s = s.replace(/\bTANH\(/gi, '__tanh(');
          s = s.replace(/\bTO_DAYS\(/gi, '__to_days(');
          s = s.replace(/\bFROM_DAYS\(/gi, '__from_days(');
          s = s.replace(/\bMAKETIME\(/gi, '__maketime(');
          s = s.replace(/\bCURTIME\(\)/gi, '__curtime()');
          s = s.replace(/\bCURRENT_TIME\b/gi, '__curtime()');
          s = s.replace(/\bUTC_DATE(?:\(\))?/gi, '__curdate()');
          s = s.replace(/\bDAYOFMONTH\(/gi, '__day(');
          s = s.replace(/\bTRUNC\(/gi, '__truncate(');
          s = s.replace(/\bRANDOM\(\)/gi, '__rand()');
          s = s.replace(/\bNVL\(/gi, '__ifnull(');
          s = s.replace(/\bFORMAT_BYTES\(/gi, '__format_bytes(');
          s = s.replace(/\bJSON_PRETTY\(/gi, '__json_pretty(');
          s = s.replace(/\bJSON_QUOTE\(/gi, '__json_quote(');
          s = s.replace(/\bJSON_UNQUOTE\(/gi, '__json_unquote(');
          s = s.replace(/\bJSON_ARRAY_APPEND\(/gi, '__json_array_append(');
          s = s.replace(/\bJSON_ARRAY_INSERT\(/gi, '__json_array_insert(');
          s = s.replace(/\bJSON_MERGE_PATCH\(/gi, '__json_merge_patch(');
          // v1.33 追加関数: 他DBで一般的なのに未実装だったスカラー関数
          s = s.replace(/\bBTRIM\(/gi, '__btrim(');
          if (/\bENCODE\s*\(/i.test(s)) {
              this._scanCallArgs(s, 'ENCODE').forEach(args => {
                  if (args.length !== 2) return;
                  const fmt = this._argLiteralText(args[1], strMap);
                  if (fmt !== null) __EXPR_LIB.__encode('', fmt);
              });
          }
          s = s.replace(/\bENCODE\(/gi, '__encode(');
          s = s.replace(/\bORD\(/gi, '__ord(');
          s = s.replace(/\bUNISTR\(/gi, '__unistr(');
          s = s.replace(/\bCONTAINS\(/gi, '__contains(');
          s = s.replace(/\bTIMEDIFF\(/gi, '__timediff(');
          s = s.replace(/\bYEARWEEK\(/gi, '__yearweek(');
          s = s.replace(/\bPERIOD_ADD\(/gi, '__period_add(');
          s = s.replace(/\bPERIOD_DIFF\(/gi, '__period_diff(');
          s = s.replace(/\bJULIAN_DAY\(/gi, '__julian_day(');
          s = s.replace(/\bJULIANDAY\(/gi, '__julian_day(');
          // キーワード引数の綴りはコンパイル時に検査する（実行時 throw は行評価の
          // catch に飲まれて黙って NULL になるため。AT TIME ZONE と同じ扱い）
          if (/\bCONVERT_TZ\s*\(/i.test(s)) {
              this._scanCallArgs(s, 'CONVERT_TZ').forEach(args => {
                  if (args.length !== 3) return;   // 引数個数の誤りは arity 検査に任せる
                  [1, 2].forEach(k => {
                      const nm = this._argLiteralText(args[k], strMap);
                      if (nm !== null) __EXPR_LIB.__tz_minutes(nm);
                  });
              });
          }
          s = s.replace(/\bCONVERT_TZ\(/gi, '__convert_tz(');
          if (/\bJSON_SEARCH\s*\(/i.test(s)) {
              this._scanCallArgs(s, 'JSON_SEARCH').forEach(args => {
                  if (args.length !== 3) return;
                  const mode = this._argLiteralText(args[1], strMap);
                  if (mode !== null) __EXPR_LIB.__json_search('{}', mode, 'x');
              });
          }
          s = s.replace(/\bJSON_SEARCH\(/gi, '__json_search(');
          s = s.replace(/\bJSON_MERGE_PRESERVE\(/gi, '__json_merge_preserve(');
          s = s.replace(/\bARRAY_DISTINCT\(/gi, '__array_distinct(');
          s = s.replace(/\bARRAY_CAT\(/gi, '__array_cat(');
          s = s.replace(/\bARRAY_REVERSE\(/gi, '__array_reverse(');
          // LOCALTIME / LOCALTIMESTAMP は MySQL に合わせて NOW() と同義（括弧は任意）
          s = s.replace(/\bLOCALTIMESTAMP\b(\s*\(\s*\))?/gi, '__now()');
          s = s.replace(/\bLOCALTIME\b(\s*\(\s*\))?/gi, '__now()');
          s = s.replace(/\bJSON_DEPTH\(/gi, '__json_depth(');
          // 部分更新（MySQL）: INSERT は無いパスだけ / REPLACE は有るパスだけ書く
          s = s.replace(/\bJSON_INSERT\(/gi, '__json_insert(');
          s = s.replace(/\bJSON_REPLACE\(/gi, '__json_replace(');
          s = s.replace(/\bJSON_CONTAINS_PATH\(/gi, '__json_contains_path(');
          // v1.6 追加関数: ハッシュ / バイト長 / 日付切り捨て / 型 / 別名 / シーケンス
          s = s.replace(/\bSHA1\(/gi, '__sha1(');
          s = s.replace(/\bSHA\(/gi, '__sha1(');
          // SHA-2 系（長い綴りから順に置換する）
          s = s.replace(/\bSHA256\(/gi, '__sha256(');
          s = s.replace(/\bSHA224\(/gi, '__sha224(');
          s = s.replace(/\bSHA2\(/gi, '__sha2(');
          s = s.replace(/\bSUBSTR\(/gi, '__substring(');
          s = s.replace(/\bIIF\(/gi, '__if(');
          s = s.replace(/\bOCTET_LENGTH\(/gi, '__octet_length(');
          s = s.replace(/\bBIT_LENGTH\(/gi, '__bit_length(');
          s = s.replace(/\bUNHEX\(/gi, '__unhex(');
          s = s.replace(/\bDATE_TRUNC\(/gi, '__date_trunc(');
          s = s.replace(/\bTYPEOF\(/gi, '__typeof(');
          s = s.replace(/\bREGEXP_COUNT\(/gi, '__regexp_count(');
          // シーケンス関数はエンジン到達用に dbTables を第1引数として注入する
          s = s.replace(/\bNEXTVAL\s*\(/gi, '__nextval(dbTables, ');
          s = s.replace(/\bCURRVAL\s*\(/gi, '__currval(dbTables, ');
          s = s.replace(/\bSETVAL\s*\(/gi, '__setval(dbTables, ');
          // v1.8 追加関数: 商用DB(Oracle / SQL Server / PostgreSQL)頻用のスカラー関数と別名
          s = s.replace(/\bDECODE\(/gi, '__decode(');
          s = s.replace(/\bNVL2\(/gi, '__nvl2(');
          s = s.replace(/\bZEROIFNULL\(/gi, '__zeroifnull(');
          s = s.replace(/\bNULLIFZERO\(/gi, '__nullifzero(');
          s = s.replace(/\bCHOOSE\(/gi, '__choose(');
          s = s.replace(/\bISNULL\(/gi, '__ifnull(');
          s = s.replace(/\bSTARTS_WITH\(/gi, '__starts_with(');
          s = s.replace(/\bENDS_WITH\(/gi, '__ends_with(');
          s = s.replace(/\bCHARINDEX\(/gi, '__charindex(');
          s = s.replace(/\bLEN\(/gi, '__len(');
          s = s.replace(/\bSTUFF\(/gi, '__stuff(');
          s = s.replace(/\bREGEXP_INSTR\(/gi, '__regexp_instr(');
          s = s.replace(/\bSQUARE\(/gi, '__square(');
          s = s.replace(/\bPOW\(/gi, '__power(');
          s = s.replace(/\bGCD\(/gi, '__gcd(');
          s = s.replace(/\bLCM\(/gi, '__lcm(');
          s = s.replace(/\bFACTORIAL\(/gi, '__factorial(');
          s = s.replace(/\bWIDTH_BUCKET\(/gi, '__width_bucket(');
          s = s.replace(/\bADD_MONTHS\(/gi, '__add_months(');
          s = s.replace(/\bMONTHS_BETWEEN\(/gi, '__months_between(');
          s = s.replace(/\bDATE_PART\(/gi, '__date_part(');
          s = s.replace(/\bGETDATE\(\)/gi, '__now()');
          s = s.replace(/\bSYSTIMESTAMP\b(?:\(\))?/gi, '__now()');
          // v1.9 追加関数: 変換 / 文字列 / ビット演算 / 日付ビルダー
          s = s.replace(/\bQUOTENAME\(/gi, '__quotename(');
          s = s.replace(/\bPATINDEX\(/gi, '__patindex(');
          s = s.replace(/\bBITAND\(/gi, '__bitand(');
          s = s.replace(/\bBITOR\(/gi, '__bitor(');
          s = s.replace(/\bBITXOR\(/gi, '__bitxor(');
          s = s.replace(/\bBITNOT\(/gi, '__bitnot(');
          s = s.replace(/\bISNUMERIC\(/gi, '__isnumeric(');
          s = s.replace(/\bEOMONTH\(/gi, '__eomonth(');
          s = s.replace(/\bMAKE_DATE\(/gi, '__make_date(');
          s = s.replace(/\bMAKE_TIMESTAMP\(/gi, '__make_timestamp(');
          s = s.replace(/\bTO_NUMBER\(/gi, '__to_number(');
          s = s.replace(/\bTO_TIMESTAMP\(/gi, '__to_timestamp(');
          s = s.replace(/\bTO_DATE\(/gi, '__to_date(');
          s = s.replace(/\bCHR\(/gi, '__char(');
          s = s.replace(/\bSTRPOS\(/gi, '__instr(');
          s = s.replace(/\bREPLICATE\(/gi, '__repeat(');
          // v1.11 追加関数: 商用DB(Oracle / SQL Server / PostgreSQL / DB2)頻用
          s = s.replace(/\bTO_CHAR\(/gi, '__to_char(');
          s = s.replace(/\bTO_HEX\(/gi, '__to_hex(');
          s = s.replace(/\bNEXT_DAY\(/gi, '__next_day(');
          s = s.replace(/\bNANVL\(/gi, '__nanvl(');
          s = s.replace(/\bREMAINDER\(/gi, '__remainder(');
          s = s.replace(/\bSHIFTLEFT\(/gi, '__shiftleft(');
          s = s.replace(/\bSHIFTRIGHT\(/gi, '__shiftright(');
          s = s.replace(/\bPARSENAME\(/gi, '__parsename(');
          s = s.replace(/\bQUOTE_IDENT\(/gi, '__quote_ident(');
          s = s.replace(/\bQUOTE_LITERAL\(/gi, '__quote_literal(');
          // OVERLAY: SQL標準の PLACING ... FROM ... [FOR ...] 構文をカンマ形式へ正規化してから写像
          s = s.replace(/\bOVERLAY\s*\(([^()]*?)\s+PLACING\s+([^()]*?)\s+FROM\s+([^()]*?)\s+FOR\s+([^()]*?)\)/gi, (m, a, b, c, d) => `__overlay(${a}, ${b}, ${c}, ${d})`);
          s = s.replace(/\bOVERLAY\s*\(([^()]*?)\s+PLACING\s+([^()]*?)\s+FROM\s+([^()]*?)\)/gi, (m, a, b, c) => `__overlay(${a}, ${b}, ${c})`);
          s = s.replace(/\bOVERLAY\(/gi, '__overlay(');
          s = s.replace(/\bSYSDATETIME\(\)/gi, '__now()');
          s = s.replace(/\bSYSUTCDATETIME\(\)/gi, '__now()');
          s = s.replace(/\bGETUTCDATE\(\)/gi, '__now()');
          s = s.replace(/\bNEWID\(\)/gi, '__newid()');
          s = s.replace(/\bSYS_GUID\(\)/gi, '__sys_guid()');
          s = s.replace(/\b(?:CURRENT_USER|SESSION_USER|SYSTEM_USER)\b(?:\s*\(\s*\))?/gi, '__sys_user()');
          s = s.replace(/\b(?:USER|SUSER_NAME|SUSER_SNAME)\s*\(\s*\)/gi, '__sys_user()');
          s = s.replace(/\bCURRENT_SCHEMA\b(?:\s*\(\s*\))?/gi, '__current_schema()');
          s = s.replace(/\bSCHEMA_NAME\s*\(\s*\)/gi, '__current_schema()');
          // v1.14: 決定的乱数の種（テストデータ生成の再現性のため）
          s = s.replace(/\bSETSEED\s*\(/gi, '__setseed(');
          // v1.16: 時系列バケット / 期間差 / JSON 述語
          s = s.replace(/\bDATE_BIN\s*\(/gi, '__date_bin(');
          s = s.replace(/\bTIME_BUCKET\s*\(/gi, '__date_bin(');
          {
              // 0 以下の固定間隔はコンパイル時に弾く（実行時 throw は行評価の catch に飲まれ、
              // 黙って NULL が返ってしまうため）
              const zeroIv = s.match(/__date_bin\(\s*__interval\(\((-?\d+(?:\.\d+)?)\)/);
              if (zeroIv && Number(zeroIv[1]) <= 0) throw new Error('DATE_BIN requires a positive interval.');
          }
          s = s.replace(/\bAGE\s*\(/gi, '__age(');
          s = s.replace(/\bJSON_EXISTS\s*\(/gi, '__json_exists(');
          s = s.replace(/\bJSON_QUERY\s*\(/gi, '__json_query(');
          // v1.17: 配列 / あいまい照合 / 正規表現 / 数値 / タイムゾーン
          s = s.replace(/\bARRAY_LENGTH\s*\(/gi, '__array_length(');
          s = s.replace(/\bARRAY_POSITION\s*\(/gi, '__array_position(');
          s = s.replace(/\bARRAY_CONTAINS\s*\(/gi, '__array_contains(');
          s = s.replace(/\bARRAY_APPEND\s*\(/gi, '__array_append(');
          s = s.replace(/\bARRAY_PREPEND\s*\(/gi, '__array_prepend(');
          s = s.replace(/\bARRAY_REMOVE\s*\(/gi, '__array_remove(');
          s = s.replace(/\bARRAY_TO_STRING\s*\(/gi, '__array_to_string(');
          s = s.replace(/\bSTRING_TO_ARRAY\s*\(/gi, '__string_to_array(');
          s = s.replace(/\bARRAY_SORT\s*\(/gi, '__array_agg_sort(');
          s = s.replace(/\bLEVENSHTEIN\s*\(/gi, '__levenshtein(');
          s = s.replace(/\bEDIT_DISTANCE\s*\(/gi, '__levenshtein(');
          s = s.replace(/\bSIMILARITY\s*\(/gi, '__similarity(');
          s = s.replace(/\bDIFFERENCE\s*\(/gi, '__difference(');
          s = s.replace(/\bREGEXP_MATCHES\s*\(/gi, '__regexp_matches(');
          s = s.replace(/\bREGEXP_SPLIT_TO_ARRAY\s*\(/gi, '__regexp_split_to_array(');
          s = s.replace(/\bSAFE_DIVIDE\s*\(/gi, '__safe_divide(');
          s = s.replace(/\bDIV\s*\(/gi, '__div(');
          // MySQL の中置整数除算 `a DIV b`。関数形 DIV(a, b) を先に潰してから、
          // 残った中置形を関数呼び出しへ畳む（被演算子は前後の1プライマリ）
          s = this._rewriteDivOp(s);
          // 日付 ± 数値 / 日付 - 日付。CAST(... AS DATE) や CURRENT_DATE が
          // 関数呼び出しへ畳まれた後でないと「日付である」と判らないのでここで行う
          s = this._rewriteDateArith(s);

          s = s.replace(/\bTRUE\b/gi, 'true');
          s = s.replace(/\bFALSE\b/gi, 'false');
          // 単独の NULL リテラル（大文字含む）を JS の null へ正規化する。
          // IS [NOT] NULL は既に上で変換済みのため、ここに残るのは値としての NULL。
          // （パラメータバインドは null を 'NULL' として埋め込むため、これが無いと
          //   SELECT ? / WHERE col = ? に null を渡すと列名誤認識でエラーになる）
          s = s.replace(/\bNULL\b/gi, 'null');

          s = s.replace(/\bAND\b/gi, '&&').replace(/\bOR\b/gi, '||').replace(/\bNOT\b/gi, '!')
               .replace(/!==/g, '__NEQ__').replace(/===/g, '=')
               .replace(/<=/g, '__LTE__').replace(/>=/g, '__GTE__').replace(/<>/g, '__NEQ__').replace(/!=/g, '__NEQ__')
               .replace(/</g, '__LT__').replace(/>/g, '__GT__')
               .replace(/=/g, '===')
               .replace(/__LTE__/g, '<=').replace(/__GTE__/g, '>=').replace(/__NEQ__/g, '!==').replace(/__LT__/g, '<').replace(/__GT__/g, '>');

          // IS [NOT] NULL の後置トークンを述語ヘルパへ直す（比較の畳み込みより前）。
          // 被演算子は後方走査で取る（`__cast(x, 'DATE') IS NULL` のような呼び出しも拾う）
          while (/__IS(?:NOT)?NULL__/.test(s)) {
              const at = s.search(/__IS(?:NOT)?NULL__/);
              const tok = s.slice(at).match(/^__IS(NOT)?NULL__/);
              const neg = !!tok[1];
              const { start, end } = this._operandStartBefore(s, at, tok[0]);
              const operand = s.slice(start, end + 1).trim();
              s = s.slice(0, start) + `${neg ? '__notnull' : '__isnull'}(${operand})` + s.slice(at + tok[0].length);
          }

          // 算術の NULL 伝播（比較より前。算術のほうが強く結合する）
          s = this._rewriteArithOps(s);

          // 比較を 3 値論理のヘルパへ畳む（識別子解決より前に置くこと）
          s = this._rewriteCompareOps(s);

          // AND / OR も 3 値論理へ。比較の畳み込みの後に置く（先に置くと
          // 比較の両辺が矢印関数の中へ入り、境界の判定が変わる）。
          // 連結の '||' は _rewriteConcatOp で既に __concat_op へ直っているので
          // ここに残る '||' は論理和だけ
          s = this._rewriteLogicOps(s);

          const protectedKeywords = ['&&', '||', '!', 'true', 'false', 'null', 'undefined', '__cast', '__like', '__regexp', '__upper', '__lower', '__length', '__round', '__coalesce', '__substring', '__substring_index', '__concat', '__concat_ws', '__locate', '__truncate', '__replace', '__trim', '__abs', '__ceil', '__floor', '__now', '__lpad', '__rpad', '__power', '__sqrt', '__year', '__month', '__day', '__mod', '__sign', '__rand', '__date', '__datediff', '__ifnull', '__nullif', '__is_distinct', '__if', '__left', '__right', '__instr', '__reverse', '__repeat', '__greatest', '__least', '__exp', '__log', '__log10', '__pi', '__hour', '__minute', '__second', '__ltrim', '__rtrim', '__ascii', '__char', '__sin', '__cos', '__tan', '__sinh', '__asin', '__acos', '__atan', '__atan2', '__degrees', '__radians', '__ln', '__cbrt', '__datecol', '__date_add', '__date_sub', '__dayofweek', '__dayofyear', '__quarter', '__last_day', '__curdate', '__log2', '__cot', '__format', '__hex', '__bin', '__oct', '__conv', '__space', '__strcmp', '__elt', '__field', '__initcap', '__monthname', '__dayname', '__week', '__weekday', '__weekofyear', '__unix_timestamp', '__from_unixtime', '__date_format', '__extract', '__timestampdiff', '__interval', '__json_extract', '__json_array', '__json_object', '__json_length', '__json_keys', '__json_valid', '__json_type', '__json_contains', '__json_set', '__json_remove', '__uuid', '__version', '__database', '__regexp_replace', '__regexp_substr', '__regexp_like', '__split_part', '__quote', '__bit_count', '__sec_to_time', '__time_to_sec', '__makedate', '__str_to_date', '__trim_dir', '__corr_exists', '__corr_scalar', '__corr_in', '__inreg', '__time', '__md5', '__crc32', '__to_base64', '__from_base64', '__inet_aton', '__inet_ntoa', '__soundex', '__translate', '__str_insert', '__cosh', '__tanh', '__to_days', '__from_days', '__maketime', '__curtime', '__format_bytes', '__timestampadd', '__json_pretty', '__json_quote', '__json_unquote', '__json_array_append', '__json_merge_patch', '__json_depth', '__sha1', '__sha2', '__sha256', '__sha224', '__octet_length', '__bit_length', '__char_length', '__unhex', '__date_trunc', '__typeof', '__regexp_count', '__nextval', '__currval', '__setval', '__decode', '__nvl2', '__zeroifnull', '__nullifzero', '__choose', '__starts_with', '__ends_with', '__charindex', '__len', '__stuff', '__regexp_instr', '__square', '__gcd', '__lcm', '__factorial', '__width_bucket', '__add_months', '__months_between', '__date_part', '__quotename', '__patindex', '__bitand', '__bitor', '__bitxor', '__bitnot', '__isnumeric', '__eomonth', '__make_date', '__make_timestamp', '__to_number', '__to_date', '__to_timestamp', '__dateadd', '__datepart', '__datename', '__next_day', '__nanvl', '__remainder', '__shiftleft', '__shiftright', '__to_hex', '__parsename', '__quote_ident', '__quote_literal', '__overlay', '__sys_user', '__current_schema', '__newid', '__sys_guid', '__to_char', '__op_like', '__op_nlike', '__op_ilike', '__op_nilike', '__op_regex', '__op_iregex', '__op_nregex', '__op_niregex', '__ilike', '__similar', '__concat_op', '__setseed', '__collate', '__match_against', '__ft_tokens', '__overlaps', '__date_bin', '__age', '__is_json', '__json_exists', '__json_query', '__array', '__subscript', '__array_slice', '__toArray', '__array_length', '__array_position', '__array_contains', '__array_append', '__array_prepend', '__array_remove', '__array_to_string', '__string_to_array', '__array_agg_sort', '__levenshtein', '__similarity', '__difference', '__regexp_matches', '__regexp_split_to_array', '__div', '__safe_divide', '__at_time_zone', '__tz_minutes', '__convert_tz', '__btrim', '__encode', '__ord', '__unistr', '__contains', '__timediff', '__yearweek', '__period_add', '__period_diff', '__julian_day', '__json_search', '__json_merge_preserve', '__array_distinct', '__array_cat', '__array_reverse', '__json_insert', '__json_replace', '__json_array_insert', '__json_arrow', '__json_arrow_text', '__json_hash_arrow', '__json_hash_arrow_text', '__json_has_key', '__json_contains_path', '__is_bool', '__not3', '__and3', '__or3', '__b3', '__nul', '__in', '__DATEISH', '__dnum', '__cpair', '__num', '__add', '__sub', '__mul', '__divf', '__modf', '__neg', '__isnull', '__notnull', '__eq', '__ne', '__lt', '__le', '__gt', '__ge', '__resolve', 'ptrs', 'dbTables', 'aliases', 'includes', 'Math', 'Date'];
          s = s.replace(/('([^'\\]|\\.)*'|"([^"\\]|\\.)*")|\b([a-zA-Z_][a-zA-Z0-9_.]*)\b/g, (m, stringLit, _1, _2, word, offset, whole) => {
              if (stringLit) return m;
              if (!word) return m;
              if (protectedKeywords.includes(word) || word.startsWith('__STR_')) return word;
              // ここまでのどの関数写像にも当たらなかった名前が `(` を伴っていれば「未知の関数」。
              // 従来は列参照として解決され、実行時に "Column 'foo' not found." になっていて
              // 「関数名が間違っている」と気づけなかった
              if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(word) && /^\s*\(/.test(String(whole).slice(offset + word.length))) {
                  const lw = word.toLowerCase();
                  const isAgg = new RegExp('^(?:' + LUMINA_AGG_NAMES + ')$', 'i').test(word);
                  const isWin = typeof LUMINA_WINDOW_FN_NAMES !== 'undefined' && LUMINA_WINDOW_FN_NAMES.has(word.toUpperCase());
                  const isUdf = this.functions && this.functions[lw];
                  if (!isAgg && !isWin && !isUdf) {
                      const names = (typeof LUMINA_BUILTIN_FN_NAMES !== 'undefined') ? [...LUMINA_BUILTIN_FN_NAMES] : [];
                      const sug = this._suggestName ? this._suggestName(lw, names) : null;
                      throw new Error(`Function '${word}' does not exist.${sug ? ` Did you mean '${sug.toUpperCase()}'?` : ''}`);
                  }
                  // ウィンドウ専用の関数がここへ来たということは OVER が付いていない。
                  // そのまま列参照へ落とすと "Column 'lag' not found." という
                  // 見当違いのエラーになり、書き忘れに気づけない
                  if (isWin && !isAgg && !isUdf) {
                      throw new Error(`Window function ${word.toUpperCase()}() requires an OVER clause, `
                          + `for example ${word.toUpperCase()}(...) OVER (ORDER BY <column>).`);
                  }
              }
              return `__resolve('${word.toLowerCase()}', ptrs, dbTables, aliases)`;
          });

          strMap.forEach((str, i) => {
              // 生の改行（および U+2028 / U+2029）は JS のシングルクォート文字列内に
              // そのまま置けず new Function が構文エラーになるため、エスケープ列へ直す。
              // 対象は「実際の制御文字」だけなので、SQL 中の 2 文字の '\n' 表記には触れない
              const safe = /[\n\r\u2028\u2029]/.test(str)
                  ? str.replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
                  : str;
              // 置換文字列はコールバックで返す。値に含まれる '$'（$&, $', $1 等）が
              // String.replace の特殊置換パターンとして誤解釈され、'^A$' のような
              // リテラル（末尾$や$+特殊文字）を壊すのを防ぐ
              s = s.replace(new RegExp(`__STR_${i}__`, 'g'), () => safe);
          });

          // IN のリテラルリストは行ごとに作り直さない。
          // 宣言は返す関数の**外**（プレリュードの直後）へ置くので 1 度だけ評価され、
          // __in が持っている Set 化（LUMINA_IN_SETS）がそのまま効くようになる
          const __hoisted = this._hoistInListLiterals(s);
          s = __hoisted.src;

          // new Function は JS としての構文エラーを投げる。そのまま外へ出すと
          // "Unexpected token ';'. Expected ')' ..." のような JS の言い回しが
          // ユーザーへ届いてしまうので、SQL 側の言葉へ言い換える
          try {
          return new Function('__L', __EXPR_PRELUDE + __hoisted.decls +
              '\nreturn function(ptrs, dbTables, aliases) {' +
              '\n    try {' +
              // 個別の関数で拾いきれなかった NaN / Infinity もここで NULL へ揃える
              '\n        var __r = (' + s + ');' +
              '\n        return (typeof __r === "number" && !isFinite(__r)) ? null : __r;' +
              '\n    } catch (e) {' +
              // __sqlError: 利用者へ必ず伝える誤り（単位名の綴り違い等）。
              // __fatal: 文の実行時間上限。どちらも NULL へ丸めてはならない
              '\n        if (e && (e.__sqlError || e.__fatal)) throw e;' +
              "\n        if (e.message && e.message.includes('not found')) throw e;" +
              // ここまで来た例外は「行の評価が転んだ」もの。SQL としては NULL へ丸めるが、
              // **黙って消さない**。飲み込んだことを警告として残し、
              // SHOW WARNINGS と画面のコンソールに出す。
              //
              // 組み込み関数を足した人が __sqlError を立て忘れると、その関数の誤りが
              // 「結果が NULL」としてしか現れず、原因に辿り着けなかった。
              // _warn は同じ文の中で重複を畳み、64 件で打ち切るので行数ぶん増えることはない
              '\n        try {' +
              '\n            var __eng = dbTables && dbTables.__engine__;' +
              "\n            if (__eng && __eng._warn) __eng._warn('EXPR_EVAL_FAILED'," +
              "\n                'An expression failed to evaluate and became NULL: ' + ((e && e.message) || e));" +
              '\n        } catch (__ignored) { /* 警告が出せなくても評価は続ける */ }' +
              '\n        return null;' +
              '\n    }' +
              '\n};')(__EXPR_LIB);
          } catch (e) {
              if (e instanceof SyntaxError) {
                  const src = (strMap && this._restoreStrings) ? this._restoreStrings(expr, strMap) : expr;
                  const shown = String(src).trim();
                  // 「文がもう 1 つ続いている」のがいちばん多い壊れ方。
                  // `SELECT 1 a; SELECT 2 b` を渡すと式の壊れ方としてしか説明されず、
                  // 複文が渡せないことに辿り着けなかった
                  const semi = shown.replace(/'(?:[^']|'')*'/g, '').replace(/--[^\n]*/g, '').replace(/;\s*$/, '');
                  const tail = semi.indexOf(';') !== -1
                      ? ` It looks like more than one statement was passed — executeQuery() runs a single statement; use LuminaDB.exec(script) for several.`
                      // 次に多いのが句のキーワードの打ち間違い。`SELECT * FORM users` は
                      // ここへ落ちて「式が壊れています」としか言われなかった。
                      // 打ち間違えた語は目の前にあるので、拾って言う
                      : (this._clauseTypoHint ? this._clauseTypoHint(shown.replace(/^[*\s]+/, '')) : '');
                  throw new Error(`Malformed expression: ${shown.slice(0, 120)} — check for unbalanced parentheses, an unclosed quote, or a missing operand.${tail}`);
              }
              throw e;
          }
      },

      // 句をトップレベルのカンマで分割する。括弧に加えて角括弧も数える
      // （`ARRAY[1, 2]` の内側のカンマで割れてしまわないように。文字列リテラルは
      //   呼び出し前に __STR_n__ へ退避済みなので引用符は考慮しなくてよい）
      _splitSelectClause(clause) {
          let parts = [], current = "", depth = 0;
          for (let i = 0; i < clause.length; i++) {
              let c = clause[i];
              if (c === '(' || c === '[') depth++;
              if (c === ')' || c === ']') depth--;
              if (c === ',' && depth === 0) { parts.push(current.trim()); current = ""; }
              else { current += c; }
          }
          parts.push(current.trim());
          return parts;
      },

      // SELECT 項目の「AS を省いた後置別名」を切り出す。
      //   'id x' -> { expr: 'id', alias: 'x' } / 'COUNT(*) c' -> { expr: 'COUNT(*)', alias: 'c' }
      // 末尾が裸の語になる構文（`a IS NULL` / `INTERVAL 1 DAY` / `x COLLATE NOCASE` /
      // `LAG(x) IGNORE NULLS OVER (...)`）を別名と誤認しないよう、
      //   (a) 別名になり得ない語の集合、(b) 直前の語が被演算子を要求するか、
      //   (c) 直前が演算子記号か
      // の 3 条件で保守的に弾く。判定できないときは null（＝従来どおり別名なし）を返す
      _trailingAlias(part) {
          const m = part.match(/^([\s\S]*[^\s,])\s+([a-zA-Z_][a-zA-Z0-9_]*)$/);
          if (!m) return null;
          const head = m[1].trim();
          const cand = m[2];
          if (head === '') return null;
          if (LUMINA_NON_ALIAS_WORDS.has(cand.toLowerCase())) return null;
          // 直前の語が「次に被演算子が来る」種類なら、cand は別名ではなく被演算子
          const prevWord = (head.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/) || [])[1];
          if (prevWord && LUMINA_OPERAND_EXPECTING_WORDS.has(prevWord.toLowerCase())) return null;
          // 直前が演算子記号（`a +` など）なら式の途中
          if (/[+\-*/%=<>!&|^~,.(]$/.test(head)) return null;
          // 括弧の対応が取れていない断片は式として壊れているので触らない
          let depth = 0;
          for (const ch of head) { if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--; }
          if (depth !== 0) return null;
          return { expr: head, alias: cand };
      }
    });
