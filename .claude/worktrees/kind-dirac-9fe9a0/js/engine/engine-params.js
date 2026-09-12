    // ============================================================================
    // [Params] - 値を SQL のリテラルへ埋める
    //
    // これはもともと js/api/api.js（画面用の外部 API）の中だけにあった。
    // その結果、**npm から使う人には値を安全に渡す手段が無かった**:
    //
    //     import { createDatabase } from 'luminadb';
    //     const db = createDatabase();
    //     db.query("SELECT * FROM t WHERE id = ?", [1]);   // ← 存在しなかった
    //
    // README は「値を渡すのは安全、SQL 文そのものを組み立てさせない」と書いている。
    // ところが配っているパッケージにはその道が無く、利用者は文字列連結で
    // SQL を組むしかなかった——README が禁じている形そのものになる。
    //
    // 実装をエンジン側に 1 本だけ置き、画面用の API もここを呼ぶ。
    // エスケープの実装が 2 つあると、片方だけ直る事故が起きる。
    //
    // 注意: これは**本物のバインド変数ではない**。値をリテラルとして
    // 文字列に埋めてから解析する。型と形は検査するが、
    // 「SQL 文の一部」を渡す用途には使えない（識別子は quoteIdent を使う）。
    // ============================================================================

    // 1 つの値を SQL のリテラルへ。
    //
    // オブジェクト・関数・シンボルは、意味の決まった変換が無い。
    // String() に落とすと '[object Object]' や '() => 1' が値として入るので、
    // 何が起きたか判るエラーにして止める
    function luminaScalarLiteral(v) {
        if (v === null || v === undefined) return 'NULL';
        if (typeof v === 'number') {
            if (!isFinite(v)) throw new Error('Cannot bind non-finite number parameter.');
            return String(v);
        }
        if (typeof v === 'bigint') return String(v);
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (v instanceof Date) {
            if (isNaN(v.getTime())) throw new Error('Cannot bind an Invalid Date parameter.');
            return `DATE('${v.toISOString().replace('T', ' ').slice(0, 19)}')`;
        }
        if (typeof v === 'string') return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
        throw new Error(`Cannot bind a value of type ${typeof v}. `
            + `Bind a string, number, boolean, Date, null, or an array of those.`);
    }

    function luminaToLiteral(v) {
        if (Array.isArray(v)) {
            // 配列は **カンマ区切りのリテラル列**へ展開する。`IN (:ids)` のためで、
            // これが無かったころは [1, 3] が String() で '1,3' という 1 本の文字列になり、
            //     WHERE id IN (:ids)  →  WHERE id IN ('1,3')
            // が **エラーも警告も無く 0 件**を返していた。
            //
            // 空配列は IN () が書けないので、決して一致しない形にする
            // （IN (NULL) は三値論理で「不明」になり、NOT IN でも真にならない）
            if (v.length === 0) return 'NULL';
            if (v.some(x => Array.isArray(x))) throw new Error('Cannot bind a nested array parameter.');
            return v.map(luminaScalarLiteral).join(', ');
        }
        return luminaScalarLiteral(v);
    }

    // プレースホルダを安全なリテラルへ置換する（文字列リテラル内は無視）。
    //   - 配列       : '?' を順番にバインドする
    //   - オブジェクト: ':name' / '@name' を名前でバインドする
    function luminaBindParams(sql, params) {
        if (params == null) return sql;
        const isNamed = !Array.isArray(params) && typeof params === 'object' && !(params instanceof Date);
        if (!isNamed && params.length === 0) return sql;
        let out = '';
        let inStr = null;
        let idx = 0;
        let mixedAt = null;      // 混ざっていた場合の、残ってしまう側の書き方
        for (let p = 0; p < sql.length; p++) {
            const ch = sql[p];
            if (inStr) {
                // バックスラッシュエスケープは次の1文字ごと取り込む
                // （'\\' の直後の引用符を「エスケープ済み」と誤認して文字列が閉じなくなるのを防ぐ）
                if (ch === '\\') {
                    out += ch;
                    if (p + 1 < sql.length) { out += sql[p + 1]; p++; }
                    continue;
                }
                out += ch;
                if (ch === inStr) inStr = null;
                continue;
            }
            if (ch === "'" || ch === '"') { inStr = ch; out += ch; continue; }
            // '::' は PostgreSQL のキャスト演算子。名前付きバインドのときに
            // 素通りさせると `age::TEXT` の 2 つ目の ':' が ':TEXT' という
            // 名前付きプレースホルダに見えて、「TEXT の値が無い」と落ちていた
            if (ch === ':' && sql[p + 1] === ':') { out += '::'; p++; continue; }
            // 混在の検出は**走査の途中で**行う。あとから出来上がりを見ると、
            // 文字列リテラルの中の '?'（`WHERE note LIKE 'a ? b'`）まで拾ってしまう
            if (isNamed && ch === '?') { mixedAt = mixedAt || '?'; }
            if (!isNamed && (ch === ':' || ch === '@')) {
                const nm2 = sql.slice(p).match(/^[:@]([a-zA-Z_][a-zA-Z0-9_]*)/);
                if (nm2) mixedAt = mixedAt || nm2[0];
            }
            if (!isNamed && ch === '?') {
                if (idx >= params.length) throw new Error(`Parameter binding failed: placeholder #${idx + 1} has no value.`);
                out += luminaToLiteral(params[idx++]);
                continue;
            }
            if (isNamed && (ch === ':' || ch === '@')) {
                const nm = sql.slice(p).match(/^[:@]([a-zA-Z_][a-zA-Z0-9_]*)/);
                if (nm) {
                    const key = nm[1];
                    if (!(key in params)) throw new Error(`Parameter binding failed: no value for named parameter '${ch}${key}'.`);
                    out += luminaToLiteral(params[key]);
                    p += nm[0].length - 1;
                    continue;
                }
            }
            out += ch;
        }
        if (!isNamed && idx < params.length) throw new Error(`Parameter binding failed: ${params.length} values given but only ${idx} placeholders found.`);
        // 位置指定（?）と名前指定（:name / @name）は混ぜられない。
        //
        // 混ぜると、埋まらなかったほうがそのまま SQL に残って
        // 「Malformed expression: a = 1 AND b = :b」という、何が悪いのか
        // 判らない構文エラーになっていた。ここで名指しする
        if (mixedAt) {
            throw new Error(`Parameter binding failed: the statement mixes '?' with named parameters `
                + `(found '${mixedAt}' left over). Use one style for the whole statement — `
                + `either query(sql, [v1, v2]) or query(sql, { name: v }).`);
        }
        return out;
    }

    // 表名・列名を SQL へ入れる。
    //
    // 値のバインドはあっても、**識別子を渡す手段が無かった**。
    //     db.query(`SELECT * FROM ${table}`)      ← 利用者が組み立てるしかない
    // 名前は値と違ってリテラルにできないので、検証して引用符で包む。
    // 使える字だけを通し、それ以外は通さない（黙って直さない）
    function luminaQuoteIdent(name) {
        const s = String(name === null || name === undefined ? '' : name);
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) {
            throw new Error(`'${s}' cannot be used as a table or column name. `
                + `Use letters, digits and underscores, starting with a letter or underscore.`);
        }
        return `"${s}"`;
    }
