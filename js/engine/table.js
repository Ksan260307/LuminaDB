    // ============================================================================
    // [Table] - Zero Allocation & TypedArray Columnar Storage
    // ============================================================================
    class Table {
        constructor(capacity = 10000) {
            this.capacity = capacity;
            this.rowCount = 0;
            // データ由来の文字列（列名・格納値）をキーにする辞書は null プロトタイプで生成する。
            // 通常の {} だと '__proto__' や 'constructor' というキーがプロトタイプ汚染や
            // Object.prototype 由来の誤ヒットを引き起こすため
            this.cols = Object.create(null);
            // 列名は小文字へ畳んで持つ（照合を単純にするため）が、**書かれた綴り**は
            // 別に覚えておく。CSV の見出し `OrderID` を取り込んで書き出すと
            // `orderid` になって返ってくる、という往復の目減りを防ぐためのもの。
            // 小文字名 -> 元の綴り。参照は必ず label(col) を通す
            this.colLabels = Object.create(null);
            this.colTypes = Object.create(null); // データ型の保持用
            this.strPools = Object.create(null);
            this.strMaps = Object.create(null);
            this.indices = Object.create(null);
            this.foreignKeys = [];
            this.uniqueCols = [];
            this.primaryKey = null;
            this.notNullCols = [];
            this.defaults = Object.create(null);
            this.autoIncrementCol = null;
            // CHECK 制約: [{ name, expr }]（expr は復元済みの真偽式テキスト）
            this.checks = [];
            // 複合 UNIQUE / PRIMARY KEY: [{ cols: [...], isPK }]
            this.compositeKeys = [];
            // 名前付き制約の索引: name -> { kind: 'pk'|'unique'|'fk'|'check', cols: [...] }。
            // ALTER TABLE ... ADD CONSTRAINT <name> ... で登録し
            // DROP CONSTRAINT <name> の逆引きに使う（実体は uniqueCols/foreignKeys 側）
            this.constraintNames = Object.create(null);
            // 生成列 (GENERATED ALWAYS AS): col -> 式テキスト（STORED相当。INSERT/UPDATE時に評価）
            this.generatedCols = Object.create(null);
            // ON UPDATE CURRENT_TIMESTAMP を持つ列名（UPDATE 時に自動更新）
            this.onUpdateNowCols = [];
            // 変更世代。setValue / 列操作のたびに増える。IndexedDB の差分保存で
            // 「この表は前回保存から変わったか」を O(1) で判定するために使う
            this.version = 0;
            // CREATE TEMPORARY TABLE で作られたテーブル（IDB保存・SQLエクスポート対象外）
            this.isTemp = false;
            // AUTO_INCREMENT の採番下限。TRUNCATE ... CONTINUE IDENTITY が設定する
            // （通常は既存行の最大値+1 で決まるので 1 のまま）
            this.identityFloor = 1;
            // 列の照合順序: col -> 'NOCASE' | 'NOACCENT' | 'NUMERIC' 等。
            // 指定された列は比較・並べ替え・一意性判定で正規化した値を使う
            this.collations = Object.create(null);
            // 宣言された桁・長さ: col -> {kind:'DECIMAL', p, s} | {kind:'TEXT', len}
            // 従来は DECIMAL(10,2) / VARCHAR(3) の指定を捨てていたため、
            // 宣言が単なる飾りになっていた（CAST は正しく丸める / 切り詰めるのに、
            // 格納時は素通し）。IDB 保存・cloneFull・列の改名 / 削除に追随させる
            this.colTypeSpec = Object.create(null);
            // 全文検索の索引: name -> { cols: [...] }。実体（語 -> 行）は ftPostings が
            // 遅延で作るので、ここに持つのは「どの列を検索対象にするか」だけ
            this.ftIndexes = Object.create(null);
            // 列ごとの変更世代。自動保存の粒度をこれで決める。
            // 表全体の version だけだと、1 列を直しただけで全列を書き直していた
            // （20 万行 4 列で 86ms / 12.3MB）
            this.colVersion = Object.create(null);
        }

        addColumn(col, type = 'ANY') {
            const written = String(col);
            col = col.toLowerCase();
            if (this.cols[col]) return;
            if (written !== col) this.colLabels[col] = written;
            this.version++;
            this.colVersion[col] = (this.colVersion[col] || 0) + 1;
            this.colTypes[col] = type;
            // 32-bit packing for Memory efficiency and Cache Locality
            // Type(8bit) + String Index(24bit) packed into a single Uint32Array
            // Type: 0=Null, 1=Number, 2=String, 3=Boolean, 4=Date
            this.cols[col] = {
                num: new Float64Array(this.capacity),
                meta: new Uint32Array(this.capacity)
            };
            this.strPools[col] = [];
            this.strMaps[col] = Object.create(null);
        }

        // 式テキスト中の列参照だけを置換する（文字列リテラルの中身は触らない）。
        // CHECK 制約・生成列の式は復元済みの SQL テキストなので、改名に追随させないと
        // 「存在しない列」を参照し続けて、その表が挿入不能になる
        static renameColRefs(text, oldCol, newCol) {
            if (text == null) return text;
            return String(text).replace(
                /'(?:[^']|'')*'|"(?:[^"]|"")*"|\b[a-zA-Z_][a-zA-Z0-9_]*\b/g,
                (m) => (m[0] === "'" || m[0] === '"') ? m : (m.toLowerCase() === oldCol ? newCol : m)
            );
        }

        // 式テキストがその列を参照しているか（改名・削除の依存判定用）
        static exprRefsCol(text, col) {
            if (text == null) return false;
            let hit = false;
            String(text).replace(
                /'(?:[^']|'')*'|"(?:[^"]|"")*"|\b[a-zA-Z_][a-zA-Z0-9_]*\b/g,
                (m) => { if (m[0] !== "'" && m[0] !== '"' && m.toLowerCase() === col) hit = true; return m; }
            );
            return hit;
        }

        // キーの挿入順を保ったまま 1 つのキーだけ改名する。
        // `delete` してから代入すると末尾へ移動し、`SELECT *` や DESCRIBE の
        // 列順が変わってしまう（従来はこれで列順が壊れていた）
        // 指定位取りへゼロから遠い方向で丸める。DECIMAL(p,s) 列の格納時に使う。
        // 10^sc の乗算だと 1.005*100 が 100.49999... になる（1.005 が二進で表せない）ため、
        // 指数表記の文字列を経由して小数点を移す — engine-expression の __round_scale と
        // 同じ手順で、CAST と格納で結果が食い違わないようにしている
        // 宣言された型名を検査用の正準名へ寄せる。colTypes には書かれたままの綴りを
        // 残す（DESCRIBE で見せるため）が、値の検査はここで揃える。
        // 従来は綴りをそのまま比較していたので `INTEGER` の列だけが型検査を受け、
        // `INT` / `BIGINT` / `SMALLINT` の列は小数も文字列も素通しだった。
        // `TEXT` 以外の文字列型に '' を入れると NULL になるという食い違いもあった。
        // 日付系は DATE と DATETIME / TIMESTAMP で保持する情報が違うので分けたままにする
        static _canonType(t) {
            if (!t) return 'ANY';
            const k = String(t).toUpperCase().replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
            return Table.TYPE_KINDS[k] || k;
        }

        static _roundScale(n, sc) {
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
        }

        static _renameKeyInPlace(dict, oldKey, newKey) {
            const out = Object.create(null);
            for (const k in dict) out[k === oldKey ? newKey : k] = dict[k];
            return out;
        }

        renameColumn(oldCol, newCol) {
            this.version++;
            const written = String(newCol);
            oldCol = oldCol.toLowerCase();
            newCol = newCol.toLowerCase();
            if (!this.cols[oldCol] || this.cols[newCol] || oldCol === newCol) return;

            this.cols = Table._renameKeyInPlace(this.cols, oldCol, newCol);
            this.colTypes = Table._renameKeyInPlace(this.colTypes, oldCol, newCol);
            // 改名したら元の綴りも新しいほうへ移す（呼び出し側が書いた綴りは
            // engine 側で setColumnLabel を通して入れ直す）
            delete this.colLabels[oldCol];
            if (written !== newCol) this.colLabels[newCol] = written;
            else delete this.colLabels[newCol];
            if (this.colTypeSpec && oldCol in this.colTypeSpec) {
                this.colTypeSpec = Table._renameKeyInPlace(this.colTypeSpec, oldCol, newCol);
            }
            this.strPools = Table._renameKeyInPlace(this.strPools, oldCol, newCol);
            this.strMaps = Table._renameKeyInPlace(this.strMaps, oldCol, newCol);

            if (this.indices[oldCol]) {
                this.indices = Table._renameKeyInPlace(this.indices, oldCol, newCol);
            }

            if (this.primaryKey === oldCol) this.primaryKey = newCol;
            this.uniqueCols = (this.uniqueCols || []).map(c => c === oldCol ? newCol : c);
            this.notNullCols = (this.notNullCols || []).map(c => c === oldCol ? newCol : c);
            if (this.defaults && oldCol in this.defaults) {
                this.defaults[newCol] = this.defaults[oldCol];
                delete this.defaults[oldCol];
            }
            if (this.autoIncrementCol === oldCol) this.autoIncrementCol = newCol;
            if (this.collations && oldCol in this.collations) {
                this.collations[newCol] = this.collations[oldCol];
                delete this.collations[oldCol];
            }
            if (this.generatedCols && oldCol in this.generatedCols) {
                this.generatedCols = Table._renameKeyInPlace(this.generatedCols, oldCol, newCol);
            }
            // 生成列の「式」と CHECK 制約の「式」に出てくる旧列名も書き換える。
            // ここを追随させないと `GENERATED ALWAYS AS (b*2)` / `CHECK (b > 0)` が
            // 改名後に解決できず、正しい値の INSERT まで必ず失敗するようになる
            if (this.generatedCols) {
                for (const c in this.generatedCols) {
                    this.generatedCols[c] = Table.renameColRefs(this.generatedCols[c], oldCol, newCol);
                }
            }
            this.checks = (this.checks || []).map(ck => ({ ...ck, expr: Table.renameColRefs(ck.expr, oldCol, newCol) }));
            (this.compositeKeys || []).forEach(ck => {
                ck.cols = ck.cols.map(c => c === oldCol ? newCol : c);
            });
            // 名前付き制約の台帳（DROP CONSTRAINT の逆引きに使う）の列名も追随させる
            for (const nm in (this.constraintNames || {})) {
                const rec = this.constraintNames[nm];
                if (rec && Array.isArray(rec.cols)) rec.cols = rec.cols.map(c => c === oldCol ? newCol : c);
            }
            this.onUpdateNowCols = (this.onUpdateNowCols || []).map(c => c === oldCol ? newCol : c);
            // 外部キーの参照元列名も追随させる（従来は取り残されて制約が効かなくなっていた）。
            // 単一列は { col }、複合列は { cols: [...] } の両形を持つ
            (this.foreignKeys || []).forEach(fk => {
                if (fk.cols) fk.cols = fk.cols.map(c => c === oldCol ? newCol : c);
                else if (fk.col === oldCol) fk.col = newCol;
            });
        }

        dropColumn(col) {
            col = col.toLowerCase();
            if (!this.cols[col]) return;
            delete this.cols[col];
            delete this.colLabels[col];
            delete this.colTypes[col];
            if (this.colTypeSpec) delete this.colTypeSpec[col];
            delete this.strPools[col];
            delete this.strMaps[col];
            delete this.indices[col];
            this.uniqueCols = (this.uniqueCols || []).filter(c => c !== col);
            if (this.primaryKey === col) this.primaryKey = null;
            this.notNullCols = (this.notNullCols || []).filter(c => c !== col);
            if (this.defaults) delete this.defaults[col];
            if (this.autoIncrementCol === col) this.autoIncrementCol = null;
            if (this.collations) delete this.collations[col];
            if (this.generatedCols) delete this.generatedCols[col];
            // 列を含む複合キー制約は列ごと削除する（部分キーとして残すと意味が変わるため）
            this.compositeKeys = (this.compositeKeys || []).filter(ck => !ck.cols.includes(col));
            // 同じ理由で、その列を含む外部キーも落とす（残すと存在しない列を参照し続ける）
            this.foreignKeys = (this.foreignKeys || []).filter(fk => !(fk.cols || [fk.col]).includes(col));
            // その列を参照する CHECK 制約も落とす。残すと存在しない列を参照し続け、
            // 以後この表への INSERT / UPDATE が必ず失敗するようになる（孤児制約）
            this.checks = (this.checks || []).filter(ck => !Table.exprRefsCol(ck.expr, col));
            this.onUpdateNowCols = (this.onUpdateNowCols || []).filter(c => c !== col);
        }

        // transform: 行ごとの新しい値の配列（ALTER COLUMN ... USING <expr> 用）。
        // 指定時は既存値のキャストではなくこの値を格納する
        changeColumnType(col, newType, transform) {
            this.version++;
            col = col.toLowerCase();
            const c = this.cols[col];
            if (!c || (this.colTypes[col] === newType && !transform)) return;

            const oldType = this.colTypes[col] || 'ANY';

            // Backup before cast
            const backupNum = new Float64Array(c.num);
            const backupMeta = new Uint32Array(c.meta);
            const backupStrPools = [...this.strPools[col]];
            const backupStrMaps = Object.assign(Object.create(null), this.strMaps[col]);

            this.colTypes[col] = newType;
            this.strPools[col] = [];
            this.strMaps[col] = Object.create(null);

            try {
                for (let i = 0; i < this.rowCount; i++) {
                    const meta = backupMeta[i];
                    const type = meta >>> 24;
                    let val = null;
                    if (type !== 0) {
                        if (type === 1) val = backupNum[i];
                        else if (type === 3) val = backupNum[i] === 1;
                        else if (type === 4) {
                            let d = new Date(backupNum[i]);
                            val = d.toISOString().replace('T', ' ').slice(0, 19);
                        } else {
                            val = backupStrPools[meta & 0xFFFFFF];
                        }
                    }
                    this.setValue(col, i, transform ? transform[i] : val);
                }

                if (this.indices[col]) {
                    this.createIndex(col);
                }
            } catch (e) {
                // Rollback on failure
                this.colTypes[col] = oldType;
                c.num.set(backupNum);
                c.meta.set(backupMeta);
                this.strPools[col] = backupStrPools;
                this.strMaps[col] = backupStrMaps;
                throw e;
            }
        }

        grow() {
            this.version++;
            const newCap = this.capacity === 0 ? 10000 : this.capacity * 2;
            for (let col in this.cols) {
                const c = this.cols[col];
                const newNum = new Float64Array(newCap); newNum.set(c.num); c.num = newNum;
                const newMeta = new Uint32Array(newCap); newMeta.set(c.meta); c.meta = newMeta;
            }
            this.capacity = newCap;
        }

        setValue(col, idx, val) {
            col = col.toLowerCase();
            const c = this.cols[col];
            if (!c) return;
            this.version++;   // 差分保存用の変更世代（整数 1 加算のみ）
            this.colVersion[col] = (this.colVersion[col] || 0) + 1;
            const expectedType = Table._canonType(this.colTypes[col]);

            // Type Checking & Casting
            if (val === null || val === undefined || (val === '' && expectedType !== 'TEXT' && expectedType !== 'ANY')) {
                val = null;
            } else if (expectedType === 'INTEGER') {
                // 文字列は数値へ寄せる前に桁を見る。Number へ通してからでは
                // 既に丸まっているので「元の綴りと違う値が入った」ことが判らない
                if (typeof val === 'string' && /^-?\d+$/.test(val.trim())) {
                    const t = val.trim();
                    const n = parseInt(t, 10);
                    if (!Number.isSafeInteger(n)) {
                        throw new Error(`Integer out of exact range for column '${col}': |value| must be`
                            + ` <= ${Number.MAX_SAFE_INTEGER}, but '${t}' would be silently rounded to ${n}`
                            + ` (numbers are held as 64-bit floats).`
                            + ` Store such identifiers as TEXT to keep every digit.`);
                    }
                    val = n;
                }
                if (typeof val === 'number') {
                    if (!Number.isInteger(val)) throw new Error(`Type mismatch: Cannot cast '${val}' to INTEGER for column '${col}'`);
                    // 2^53 を超える整数は float64 で表しきれない。従来は黙って丸めた値を
                    // 格納していたので、9007199254740993 が ...992 になり、
                    // 9223372036854775807（BIGINT の上限）は 9223372036854776000 になっていた。
                    // 外部システムの ID（Snowflake ID・Java の long・伝票番号）を入れた
                    // 瞬間にデータが壊れる類なので、黙って壊さずに断る
                    if (!Number.isSafeInteger(val)) {
                        throw new Error(`Integer out of exact range for column '${col}': |value| must be`
                            + ` <= ${Number.MAX_SAFE_INTEGER}, but this one reached the engine as ${val}`
                            + ` (already rounded, since numbers are held as 64-bit floats).`
                            + ` Store such identifiers as TEXT to keep every digit.`);
                    }
                } else if (typeof val !== 'number') {
                    throw new Error(`Type mismatch: Cannot cast '${val}' to INTEGER for column '${col}'`);
                }
            } else if (expectedType === 'FLOAT') {
                if (typeof val === 'number') {
                    // NaN だけでなく ±Infinity も拒む。1e309 のような桁あふれを黙って
                    // 受け入れると Infinity が格納され、読み出しても比較しても
                    // 実DBには無い値が出てくる（INTEGER 側は既に弾いている）
                    if (!isFinite(val)) throw new Error(`Type mismatch: Cannot cast '${val}' to FLOAT for column '${col}'`);
                } else if (typeof val === 'string' && /^-?\d+(\.\d+)?$/.test(val.trim())) {
                    val = parseFloat(val);
                } else {
                    throw new Error(`Type mismatch: Cannot cast '${val}' to FLOAT for column '${col}'`);
                }
            } else if (expectedType === 'BOOLEAN') {
                if (typeof val === 'boolean') {
                    // pass
                } else if (val === 1 || val === 0) {
                    val = val === 1;
                } else if (typeof val === 'string' && (val.trim().toLowerCase() === 'true' || val.trim().toLowerCase() === 'false' || val.trim() === '1' || val.trim() === '0')) {
                    const s = val.trim().toLowerCase();
                    val = s === 'true' || s === '1';
                } else {
                    throw new Error(`Type mismatch: Cannot cast '${val}' to BOOLEAN for column '${col}'`);
                }
            } else if (expectedType === 'DATE') {
                if (val instanceof Date) {
                    if (isNaN(val.getTime())) throw new Error(`Type mismatch: Invalid DATE for column '${col}'`);
                } else if (typeof val === 'string') {
                    const s = val.trim();
                    // 受け付ける書き方は式の側（engine-expression の __date_parse）と揃える。
                    //
                    // ここだけが 0 埋めの `YYYY-MM-DD` しか通さなかったため、
                    // `SELECT DATE('2026/1/6')` は読めるのに
                    // `INSERT INTO t (d) VALUES ('2026/1/6')` は落ちる、という
                    // 片側だけの制限になっていた。Excel が書き出す `YYYY/M/D` が
                    // まさにその形なので、CSV の日付列を DATE にできなかった
                    // 時刻の後ろの Z / ±HH:MM も従来どおり受ける
                    const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
                    if (!ymd) {
                        throw new Error(`Type mismatch: Cannot cast '${val}' to DATE for column '${col}'. Use YYYY-MM-DD or YYYY/M/D (an optional time may follow)`);
                    }
                    // 月だけは範囲を見る（13 月は入力の誤り）。日は従来どおり繰り上げる
                    // — `2023-02-29` が 3/1 になるのは以前からの挙動で、そこは変えない
                    const mm = +ymd[2];
                    if (mm < 1 || mm > 12) {
                        throw new Error(`Type mismatch: Cannot cast '${val}' to DATE for column '${col}'`);
                    }
                    // 数字から直に組む。文字列を JS の解釈に渡すと、区切りの違いで
                    // UTC とローカルが入れ替わって 1 日ずれる
                    const d = new Date(0);
                    d.setUTCFullYear(+ymd[1], mm - 1, +ymd[3]);   // 0-99 年が 1900 年代へ寄るのを避ける
                    d.setUTCHours(+(ymd[4] || 0), +(ymd[5] || 0), +(ymd[6] || 0), +(ymd[7] || 0));
                    // 末尾の時差表記があれば UTC へ寄せる
                    const tz = ymd[8];
                    if (tz && tz !== 'Z') {
                        const tm = /^([+-])(\d{2}):?(\d{2})$/.exec(tz);
                        if (tm) {
                            const off = (Number(tm[2]) * 60 + Number(tm[3])) * (tm[1] === '-' ? -1 : 1);
                            d.setTime(d.getTime() - off * 60000);
                        }
                    }
                    if (isNaN(d.getTime())) throw new Error(`Type mismatch: Cannot cast '${val}' to DATE for column '${col}'`);
                    val = d;
                } else {
                    throw new Error(`Type mismatch: Cannot cast '${val}' to DATE for column '${col}'`);
                }
                // DATE と宣言した列は日付だけを持つ。時刻付きの値を入れると
                // そのまま保持され、同じ日が時刻ごとに別の値として扱われていた
                // （GROUP BY / DISTINCT / 等値比較が日単位にならない）
                if (/^DATE$/i.test(expectedType) && val instanceof Date && !isNaN(val.getTime())) {
                    // Date.UTC は 0〜99 年を 1900 年代へ寄せるので、
                    // `0001-01-01` が 1901 年になっていた。setUTCFullYear は寄せない
                    const only = new Date(0);
                    only.setUTCFullYear(val.getUTCFullYear(), val.getUTCMonth(), val.getUTCDate());
                    only.setUTCHours(0, 0, 0, 0);
                    val = only;
                }
            } else if (expectedType === 'TEXT') {
                val = typeof val === 'object' ? JSON.stringify(val) : String(val);
            }

            // 宣言された桁・長さを適用する。CAST は以前から正しく丸め／切り詰めていたのに
            // 格納時は素通しだったため、DECIMAL(10,2) の列に 123.4567 がそのまま入り、
            // VARCHAR(3) に 8 文字が入っていた（宣言が飾りになっていた）
            const spec = this.colTypeSpec && this.colTypeSpec[col];
            if (spec && val !== null && val !== undefined) {
                if (spec.kind === 'DECIMAL' && typeof val === 'number') {
                    if (spec.s !== null) val = Table._roundScale(val, spec.s);
                    if (spec.p !== null && spec.s !== null && Math.abs(val) >= Math.pow(10, spec.p - spec.s)) {
                        throw new Error(`Out of range value ${val} for column '${col}' DECIMAL(${spec.p},${spec.s})`);
                    }
                } else if (spec.kind === 'TEXT' && typeof val === 'string' && spec.len !== null && val.length > spec.len) {
                    throw new Error(`Data too long for column '${col}' (declared length ${spec.len}, got ${val.length})`);
                }
            }

            // rowCount 以降は未使用領域（行削除後の残留データを含む）であり、
            // 新規行への書き込みでは「旧値なし」として扱う。残留値と新値が偶然一致すると
            // 下のインデックス差分更新がスキップされ、新行がインデックスから漏れるため
            let oldVal = idx < this.rowCount ? this.getValue(col, idx) : null;

            if (val === null || val === undefined) {
                c.meta[idx] = 0; // type 0 = Null
            } else if (typeof val === 'boolean') {
                c.meta[idx] = 3 << 24; // type 3 = Boolean
                c.num[idx] = val ? 1 : 0;
            } else if (val instanceof Date) {
                c.meta[idx] = 4 << 24; // type 4 = Date
                c.num[idx] = val.getTime();
            } else if (typeof val === 'number') {
                c.meta[idx] = 1 << 24; // type 1 = Number
                c.num[idx] = val;
            } else {
                const s = String(val);
                let sIdx = this.strMaps[col][s];
                if (sIdx === undefined) {
                    sIdx = this.strPools[col].length;
                    // meta の文字列インデックスは 24bit 幅。超過すると別の文字列を指して
                    // データが静かに壊れるため、上限到達時は明示的にエラーにする
                    if (sIdx > 0xFFFFFF) throw new Error(`String pool overflow: column '${col}' exceeds 16,777,215 distinct strings. Run VACUUM to reclaim unused entries.`);
                    this.strPools[col].push(s);
                    // UPDATE で書き換えられた古い文字列は誰も参照しなくなるが、プールからは
                    // 消えない。同じ列を繰り返し更新するだけでプールが伸び続け（5,000 行の
                    // 列を 6 回更新すると 35,000 件）、最後は上の 1,677 万件の上限に当たって
                    // 挿入が失敗していた。VACUUM は 1.4ms で完全に戻せるのに、自動では
                    // 走っていなかった。生きている値に対して膨らみすぎたら印を付け、
                    // 文の成功後にエンジンが回収する（ここで詰めるとロールバックが壊れる）
                    if (this.strPools[col].length > 1024 && this.strPools[col].length > this.rowCount * 4) {
                        this._poolBloat = true;
                    }
                    this.strMaps[col][s] = sIdx;
                }
                c.meta[idx] = (2 << 24) | (sIdx & 0xFFFFFF); // type 2 = String + 24bit index
            }

            // Update Index if exists
            if (this.indices[col]) {
                let newVal = this.getValue(col, idx);
                if (oldVal !== newVal) {
                    if (oldVal !== null && oldVal !== undefined) {
                        let arr = this.indices[col].get(oldVal);
                        if(arr) {
                            let i = arr.indexOf(idx);
                            if(i > -1) arr.splice(i, 1);
                            // 空配列を残すと「値が存在する」と誤判定される（FK/LEFT JOIN等）ため削除
                            if(arr.length === 0) this.indices[col].delete(oldVal);
                        }
                    }
                    if (newVal !== null && newVal !== undefined) {
                        let arr = this.indices[col].get(newVal);
                        if(!arr) { arr = []; this.indices[col].set(newVal, arr); }
                        arr.push(idx);
                    }
                }
            }
        }

        getValue(col, idx) {
            col = col.toLowerCase();
            if (!this.cols[col]) return null;
            const meta = this.cols[col].meta[idx];
            const type = meta >>> 24;
            if (type === 0) return null;
            if (type === 1) return this.cols[col].num[idx];
            if (type === 3) return this.cols[col].num[idx] === 1;
            if (type === 4) {
                const iso = new Date(this.cols[col].num[idx]).toISOString();
                // DATE と宣言した列は日付だけを返す（DATETIME / TIMESTAMP は時刻も返す）。
                // 従来は常に 'YYYY-MM-DD HH:MM:SS' を返しており、CAST(x AS DATE) が
                // 日付だけを返すのと食い違っていた（同じ日付が二通りの綴りで出る）
                return /^DATE$/i.test(this.colTypes[col] || '') ? iso.slice(0, 10)
                                                                : iso.replace('T', ' ').slice(0, 19);
            }
            return this.strPools[col][meta & 0xFFFFFF];
        }

        getColumnNames() {
            return Object.keys(this.cols);
        }

        // 画面・結果の見出し・書き出しに使う「書かれたとおりの綴り」。
        // 内部の照合はすべて小文字名で行うので、値の取り出しには使わないこと
        label(col) {
            const lc = String(col).toLowerCase();
            return this.colLabels[lc] || lc;
        }

        // 元の綴りの一覧（getColumnNames と同じ並び）
        getColumnLabels() {
            return Object.keys(this.cols).map(c => this.label(c));
        }

        reorderColumns(newOrder) {
            const newCols = Object.create(null);
            const newColTypes = Object.create(null);
            const newStrPools = Object.create(null);
            const newStrMaps = Object.create(null);
            const newIndices = Object.create(null);

            newOrder.forEach(col => {
                col = col.toLowerCase();
                if (this.cols[col]) {
                    newCols[col] = this.cols[col];
                    newColTypes[col] = this.colTypes[col] || 'ANY';
                    newStrPools[col] = this.strPools[col];
                    newStrMaps[col] = this.strMaps[col];
                    if (this.indices[col]) newIndices[col] = this.indices[col];
                }
            });

            this.cols = newCols;
            this.colTypes = newColTypes;
            this.strPools = newStrPools;
            this.strMaps = newStrMaps;
            this.indices = newIndices;
        }

        createIndex(col) {
            col = col.toLowerCase();
            if (!this.cols[col]) throw new Error(`Column '${col}' not found.`);
            this.indices[col] = new Map();
            for(let i=0; i<this.rowCount; i++) {
                let val = this.getValue(col, i);
                if(val !== null && val !== undefined) {
                    let arr = this.indices[col].get(val);
                    if(!arr) { arr = []; this.indices[col].set(val, arr); }
                    arr.push(i);
                }
            }
        }

        rebuildIndices() {
            let cols = Object.keys(this.indices);
            this.indices = Object.create(null);
            cols.forEach(c => this.createIndex(c));
        }

        // 行を削除した後の索引を、値を読み直さずに詰め直す。
        //
        // 削除のたびに rebuildIndices() を呼んでいたが、あれは全行について
        // getValue() を掛け直す（文字列列では文字列プールの引き直しが行数ぶん走る）。
        // 20 万行の表から 1 行消すのに 23ms かかっていた原因はここだった。
        // 消えた行番号より後ろは一律に前へ詰まるだけなので、
        // 索引に入っている行番号を **付け替える**だけで足りる。
        // delSorted は昇順・重複なしの削除行番号
        remapIndicesAfterDelete(delSorted) {
            const cols = Object.keys(this.indices);
            if (cols.length === 0 || delSorted.length === 0) return;
            // 索引の要素数は行数と同じ桁になるので、1 要素あたりの手数を削る。
            // 1 行だけ消す（画面の「行を削除」）が圧倒的に多いので、その場合は
            // 二分探索も Set も使わず、しきい値との比較 1 回で済ませる
            const dl = delSorted.length;
            const d0 = delSorted[0];
            const dLast = delSorted[dl - 1];
            const delSet = dl > 1 ? new Set(delSorted) : null;
            const shiftOf = dl === 1
                ? (r) => (r < d0 ? r : (r === d0 ? -1 : r - 1))
                : (r) => {
                      if (r < d0) return r;
                      if (delSet.has(r)) return -1;
                      let lo = 0, hi = dl;
                      while (lo < hi) { const mid = (lo + hi) >> 1; if (delSorted[mid] < r) lo = mid + 1; else hi = mid; }
                      return r - lo;
                  };
            let empties = null;
            for (const c of cols) {
                const map = this.indices[c];
                for (const [val, arr] of map) {
                    // 全部が削除位置より前なら、この値は動かない（多くはここで終わる）
                    if (arr.length === 1) {
                        const r = arr[0];
                        if (r < d0) continue;
                        const n = shiftOf(r);
                        if (n === -1) { (empties || (empties = [])).push([map, val]); }
                        else arr[0] = n;
                        continue;
                    }
                    let w = 0;
                    for (let i = 0; i < arr.length; i++) {
                        const r = arr[i];
                        if (r < d0) { arr[w++] = r; continue; }
                        if (r > dLast) { arr[w++] = r - dl; continue; }
                        const n = shiftOf(r);
                        if (n !== -1) arr[w++] = n;
                    }
                    if (w === 0) (empties || (empties = [])).push([map, val]);
                    else if (w !== arr.length) arr.length = w;
                }
            }
            // 空になった値は最後にまとめて外す（走査中の delete を避ける）
            if (empties) for (const [map, val] of empties) map.delete(val);
        }

        // UNIQUE / PRIMARY KEY チェック用: 指定値を持つ行インデックスを返す
        findValueRows(col, val) {
            col = col.toLowerCase();
            if (!this.cols[col]) return [];
            if (this.indices[col]) {
                return this.indices[col].get(val) || [];
            }
            const rows = [];
            for (let i = 0; i < this.rowCount; i++) {
                if (this.getValue(col, i) === val) rows.push(i);
            }
            return rows;
        }

        // 構造変更（ADD/DROP/RENAME COLUMN・型変更）のロールバック用の完全クローン。
        // cloneData() が列データのみ複製するのに対し、列構成・型・制約・インデックスを
        // 含むテーブル全体を独立したオブジェクトとして複製する
        cloneFull() {
            const t = new Table(this.capacity);
            t.rowCount = this.rowCount;
            for (const col in this.cols) {
                t.cols[col] = {
                    num: new Float64Array(this.cols[col].num),
                    meta: new Uint32Array(this.cols[col].meta)
                };
                t.colTypes[col] = this.colTypes[col] || 'ANY';
                t.strPools[col] = [...this.strPools[col]];
                t.strMaps[col] = Object.assign(Object.create(null), this.strMaps[col]);
            }
            t.foreignKeys = JSON.parse(JSON.stringify(this.foreignKeys || []));
            t.uniqueCols = [...(this.uniqueCols || [])];
            t.primaryKey = this.primaryKey;
            t.notNullCols = [...(this.notNullCols || [])];
            t.defaults = Object.assign(Object.create(null), this.defaults || {});
            t.autoIncrementCol = this.autoIncrementCol;
            t.checks = JSON.parse(JSON.stringify(this.checks || []));
            t.onUpdateNowCols = [...(this.onUpdateNowCols || [])];
            t.colTypeSpec = JSON.parse(JSON.stringify(this.colTypeSpec || {}));
            t.version = this.version;
            t.compositeKeys = JSON.parse(JSON.stringify(this.compositeKeys || []));
            t.constraintNames = Object.assign(Object.create(null), JSON.parse(JSON.stringify(this.constraintNames || {})));
            t.generatedCols = Object.assign(Object.create(null), this.generatedCols || {});
            t.isTemp = !!this.isTemp;
            t.identityFloor = this.identityFloor || 1;
            t.collations = Object.assign(Object.create(null), this.collations || {});
            Object.keys(this.indices).forEach(c => t.createIndex(c));
            return t;
        }

        // Deep copy for Copy-on-Write transaction snapshots
        cloneData() {
            const clonedCols = Object.create(null);
            for (let col in this.cols) {
                clonedCols[col] = {
                    num: new Float64Array(this.cols[col].num),
                    meta: new Uint32Array(this.cols[col].meta)
                };
            }
            const strPoolsSizes = Object.create(null);
            for (let col in this.strPools) {
                strPoolsSizes[col] = this.strPools[col].length;
            }
            return {
                capacity: this.capacity,
                rowCount: this.rowCount,
                cols: clonedCols,
                strPoolsSizes: strPoolsSizes,
                foreignKeys: JSON.parse(JSON.stringify(this.foreignKeys))
            };
        }

        // 全文検索の転置索引（語 -> 行番号の配列）を返す。
        //
        // MATCH ... AGAINST は行ごとに本文を語へ切って走査していたので、
        // 20 万行の表なら毎回 20 万回の語切りが走っていた。CREATE FULLTEXT INDEX で
        // 対象列を登録しておくと、ここで語 -> 行の対応を 1 度だけ作って引けるようになる。
        //
        // 作り直しは遅延で、表の変更世代が進んでいたら次に引くときに作り直す
        // （sortedIndexKeys と同じ方式。setValue の増分保守やロールバックに
        // 手を入れずに済むので、巻き戻しの整合性を壊さない）。
        //
        // 語切りは照合側と同じ LUMINA_FT_TOKENS を使う。ここが食い違うと
        // 「索引では拾えないが全表走査では一致する」行が出る
        ftPostings(cols) {
            const key = cols.join('\0');
            if (!this._ftCache) this._ftCache = Object.create(null);
            const hit = this._ftCache[key];
            if (hit && hit.version === this.version) return hit.map;

            const map = new Map();
            for (let i = 0; i < this.rowCount; i++) {
                const seen = new Set();
                for (const c of cols) {
                    if (!this.cols[c]) continue;
                    const v = this.getValue(c, i);
                    if (v === null || v === undefined) continue;
                    for (const tok of LUMINA_FT_TOKENS(v)) {
                        if (seen.has(tok)) continue;
                        seen.add(tok);
                        let arr = map.get(tok);
                        if (!arr) { arr = []; map.set(tok, arr); }
                        arr.push(i);
                    }
                }
            }
            this._ftCache[key] = { version: this.version, map };
            return map;
        }

        // 索引キーを並べた配列を返す（範囲検索・MIN/MAX 用）。
        //
        // indices[col] はハッシュ（Map）なので等価一致しか引けない。`col > 100` や
        // `MIN(col)` は索引があっても全表走査に落ちていた。ここでキーを並べた配列を
        // 作って持ち、二分探索で範囲の両端を求められるようにする。
        //
        // 作り直しは遅延。表の変更世代が進んでいたら次に必要になったときだけ並べ直す
        // （相異なりキー数ぶんの並べ替えなので、値が偏っている列では非常に軽い）。
        //
        // 型が混ざっている列は使わない。比較側（__lt / __eq）は数値らしい文字列を
        // 数値へ寄せるので、生値を素の `<` で並べた順序と食い違う。混在を見つけたら
        // usable=false にして、呼ぶ側は全表走査へ落ちる（速さより一致を採る）
        sortedIndexKeys(col) {
            if (!this.indices[col]) return null;
            if (!this._sortedKeys) this._sortedKeys = Object.create(null);
            const cached = this._sortedKeys[col];
            if (cached && cached.version === this.version) return cached.usable ? cached.keys : null;

            const keys = [];
            let kind = null, usable = true;
            for (const k of this.indices[col].keys()) {
                if (k === null || k === undefined) continue;   // NULL は範囲比較に参加しない
                const t = typeof k;
                if (t !== 'number' && t !== 'string') { usable = false; break; }
                if (kind === null) kind = t;
                else if (kind !== t) { usable = false; break; }
                keys.push(k);
            }
            if (usable) {
                keys.sort(kind === 'number' ? (a, b) => a - b : undefined);
            }
            this._sortedKeys[col] = { version: this.version, keys, usable, kind };
            return usable ? keys : null;
        }

        // 並べたキーの中で「v 以上の最初の位置」（下限）を二分探索で求める
        static lowerBound(keys, v) {
            let lo = 0, hi = keys.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (keys[mid] < v) lo = mid + 1; else hi = mid;
            }
            return lo;
        }

        // 未参照文字列だけを回収する（予約容量は触らない）。
        //
        // vacuum() は容量の縮小も行うので、増えている途中の表に対して自動で呼ぶと
        // 縮めては伸ばすの繰り返しになる。自動回収はプールだけを対象にする。
        //
        // 注意: 文単位ロールバックとトランザクションは「プールの長さ」を控えて
        // splice で巻き戻すので、その控えが生きている間にプールを詰めると
        // 復元が壊れる。呼ぶ側（エンジン）が文の成功後・トランザクション外で
        // だけ呼ぶこと
        compactStringPools() {
            this._poolBloat = false;
            let freedStrings = 0;
            for (const col in this.cols) {
                const oldPool = this.strPools[col];
                if (!oldPool || oldPool.length === 0) continue;
                const newPool = [];
                const newMap = Object.create(null);
                const meta = this.cols[col].meta;
                for (let i = 0; i < this.rowCount; i++) {
                    if ((meta[i] >>> 24) !== 2) continue;
                    const s = oldPool[meta[i] & 0xFFFFFF];
                    let idx = newMap[s];
                    if (idx === undefined) { idx = newPool.length; newPool.push(s); newMap[s] = idx; }
                    meta[i] = (2 << 24) | (idx & 0xFFFFFF);
                }
                if (newPool.length !== oldPool.length) {
                    freedStrings += oldPool.length - newPool.length;
                    this.strPools[col] = newPool;
                    this.strMaps[col] = newMap;
                    this.version++;
                }
            }
            return freedStrings;
        }

        // 未参照文字列のGCと予約容量の縮小（VACUUM / OPTIMIZE 用）
        vacuum() {
            this.version++;
            let freedStrings = 0;
            for (const col in this.cols) {
                const oldPool = this.strPools[col];
                if (oldPool.length > 0) {
                    const newPool = [];
                    const newMap = Object.create(null);
                    const meta = this.cols[col].meta;
                    for (let i = 0; i < this.rowCount; i++) {
                        if ((meta[i] >>> 24) !== 2) continue;
                        const s = oldPool[meta[i] & 0xFFFFFF];
                        let idx = newMap[s];
                        if (idx === undefined) { idx = newPool.length; newPool.push(s); newMap[s] = idx; }
                        meta[i] = (2 << 24) | (idx & 0xFFFFFF);
                    }
                    freedStrings += oldPool.length - newPool.length;
                    this.strPools[col] = newPool;
                    this.strMaps[col] = newMap;
                }
            }
            let freedCapacity = 0;
            const newCap = Math.max(1024, this.rowCount);
            if (newCap < this.capacity) {
                for (const col in this.cols) {
                    const c = this.cols[col];
                    const num = new Float64Array(newCap); num.set(c.num.subarray(0, this.rowCount)); c.num = num;
                    const m2 = new Uint32Array(newCap); m2.set(c.meta.subarray(0, this.rowCount)); c.meta = m2;
                }
                freedCapacity = this.capacity - newCap;
                this.capacity = newCap;
            }
            return { freedStrings, freedCapacity };
        }

        // Restore from snapshot for ROLLBACK
        restoreData(snapshot) {
            this.capacity = snapshot.capacity;
            this.rowCount = snapshot.rowCount;
            this.version++;   // 復元も内容の変更なので世代を進める
            this.cols = snapshot.cols;
            for (let col in snapshot.strPoolsSizes) {
                const size = snapshot.strPoolsSizes[col];
                if (this.strPools[col].length > size) {
                    const removed = this.strPools[col].splice(size);
                    removed.forEach(s => delete this.strMaps[col][s]);
                }
            }
            this.foreignKeys = snapshot.foreignKeys || [];
            this.rebuildIndices();
        }
    }

    // 列の宣言型 -> 検査用の正準名（_canonType が引く）
    Table.TYPE_KINDS = {
        'INT': 'INTEGER', 'INTEGER': 'INTEGER', 'SMALLINT': 'INTEGER', 'BIGINT': 'INTEGER',
        'TINYINT': 'INTEGER', 'MEDIUMINT': 'INTEGER', 'INT2': 'INTEGER', 'INT4': 'INTEGER',
        'INT8': 'INTEGER', 'SERIAL': 'INTEGER', 'BIGSERIAL': 'INTEGER',
        'SIGNED': 'INTEGER', 'UNSIGNED': 'INTEGER',
        'FLOAT': 'FLOAT', 'REAL': 'FLOAT', 'DOUBLE': 'FLOAT', 'DOUBLE PRECISION': 'FLOAT',
        'BINARY_FLOAT': 'FLOAT', 'BINARY_DOUBLE': 'FLOAT',
        // DECIMAL 系は桁の丸めを colTypeSpec 側で行うため、値の検査は FLOAT と同じでよい
        'DECIMAL': 'FLOAT', 'NUMERIC': 'FLOAT', 'DEC': 'FLOAT', 'NUMBER': 'FLOAT',
        'MONEY': 'FLOAT', 'SMALLMONEY': 'FLOAT',
        'TEXT': 'TEXT', 'VARCHAR': 'TEXT', 'CHAR': 'TEXT', 'CHARACTER': 'TEXT',
        'CHARACTER VARYING': 'TEXT', 'VARCHAR2': 'TEXT', 'NVARCHAR': 'TEXT', 'NVARCHAR2': 'TEXT',
        'NCHAR': 'TEXT', 'STRING': 'TEXT', 'CLOB': 'TEXT', 'NCLOB': 'TEXT',
        'LONGTEXT': 'TEXT', 'MEDIUMTEXT': 'TEXT', 'TINYTEXT': 'TEXT',
        'BOOL': 'BOOLEAN', 'BOOLEAN': 'BOOLEAN',
        'DATE': 'DATE'
        // DATETIME / TIMESTAMP / TIME は文字列のまま保持する（現行の挙動を変えない）
    };
