    // ============================================================================
    // [Share] - クエリを URL の断片（#sql=...）で受け渡す
    //
    //   1 ファイルを配って使う道具なので、「このリンクを開いて実行してみて」が
    //   そのまま成立する。サーバも要らず、データも載らない（載るのは SQL だけ）。
    //
    //   **開いても自動では実行しない**。リンクは他人が作れるので、踏んだ瞬間に
    //   DROP TABLE が走るような作りにはできない。エディタへ入れて、
    //   実行するかどうかは読んだ人が決める。
    //
    //   断片（# の後ろ）に置くのは、クエリを外へ送らないため。
    //   ? のクエリ文字列と違い、断片はサーバへ送信されない
    //   — この道具は file:// でも社内の閉じた網でも使われる。
    // ============================================================================
    const SHARE_PREFIX = '#sql=';
    // リンクとして扱える長さの目安。これを超えるとメーラーやチャットが折るので、
    // 黙って壊れたリンクを渡すより先に伝える
    const SHARE_SOFT_MAX = 6000;

    // UTF-8 -> base64url。日本語のコメント付き SQL でも壊れないよう、
    // btoa へ渡す前に必ずバイト列へ落とす
    function shareEncode(sql) {
        const bytes = new TextEncoder().encode(String(sql));
        let bin = '';
        // apply の引数上限（環境により 6 万前後）を超えないよう小分けにする
        for (let i = 0; i < bytes.length; i += 8192) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        }
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function shareDecode(token) {
        const b64 = String(token).replace(/-/g, '+').replace(/_/g, '/');
        const pad = b64 + '==='.slice((b64.length + 3) % 4);
        const bin = atob(pad);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder().decode(bytes);
    }

    // いまのページを指す共有リンク。既存の断片は捨てて付け替える
    function shareLinkFor(sql) {
        // いま開いている URL の ?… をそのまま連れて行かない。
        // 手元のキャッシュ避けや、埋め込み先が足したパラメータまで
        // 相手へ配ることになる（リンクは SQL を渡すためのもの）
        const base = location.origin + location.pathname;
        return base + SHARE_PREFIX + shareEncode(sql);
    }

    // 「共有リンクをコピー」。対象はカーソル位置の文ではなくエディタ全体
    //（受け取る側は文脈ごと欲しい。CREATE と SELECT が対で要ることが多い）
    function copyShareLink() {
        const sql = els.query.value.trim();
        if (!sql) { showToast(i18nT('共有するクエリがありません。'), true); return null; }
        const url = shareLinkFor(sql);
        if (url.length > SHARE_SOFT_MAX) {
            showToast(i18nT('リンクが長すぎます（{0} 文字）。途中で折られる恐れがあるので、SQL ファイルとして渡してください。',
                url.length.toLocaleString()), true);
            return null;
        }
        // リンクには SQL がそのまま載る＝**そこに書いた値も載る**。
        // 警告は長さについてだけで、「顧客番号や氏名を貼ったまま配ろうとしている」
        // ことは何も言っていなかった。リテラルが含まれるときは、その旨を先に出す
        const hasLiteral = /'[^']*[^\s']/.test(sql.replace(/--[^\n]*/g, ''));
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url)
                .then(() => showToast(hasLiteral
                    ? i18nT('共有リンクをコピーしました（{0} 文字）。SQL に書いた値もリンクに含まれます — 配る相手を確かめてください。', url.length.toLocaleString())
                    : i18nT('共有リンクをコピーしました（{0} 文字）。開くとエディタに入ります（自動では実行しません）。', url.length.toLocaleString())))
                .catch(() => showToast(i18nT('クリップボードへコピーできませんでした。'), true));
        }
        return url;
    }

    // 起動時に断片を読む。読んだら履歴から消しておく
    // （リロードのたびに書きかけを上書きされると、事故にしかならない）
    function consumeShareLink() {
        const hash = location.hash || '';
        if (!hash.startsWith(SHARE_PREFIX)) return null;
        let sql = null;
        try { sql = shareDecode(hash.slice(SHARE_PREFIX.length)); }
        catch (e) { showToast(i18nT('共有リンクを読めませんでした（壊れているようです）。'), true); }
        // 読めても読めなくても断片は落とす。replaceState が使えない環境では
        // 断片だけ残るが、次の起動でもう一度エディタへ入るだけで害はない
        try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) { /* file:// 等 */ }
        if (!sql || !sql.trim()) return null;
        loadIntoEditor(sql);
        // 実行しないことをはっきり言う。押せばよいだけだと判るように
        showToast(i18nT('共有リンクの SQL をエディタへ入れました。中身を確かめてから実行してください。'));
        logToConsole('info', i18nT('共有リンクから読み込み'), sqlSummary(sql), sql);
        return sql;
    }

    window.luminaShareLinkFor = shareLinkFor;
    window.luminaCopyShareLink = copyShareLink;
    window.luminaConsumeShareLink = consumeShareLink;
    window.luminaShareEncode = shareEncode;
    window.luminaShareDecode = shareDecode;
