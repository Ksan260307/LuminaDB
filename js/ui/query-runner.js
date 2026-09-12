    // ============================================================================
    // [Query Runner] - クエリ実行と結果反映
    // ============================================================================
    // コンソールへ1行記録する薄いラッパ（console.js 未読込でも安全）
    // sql を渡すとコンソール上でクリック→エディタ再読込できる
    function logToConsole(type, msg, detail, sql) {
      if (typeof logConsole === 'function') logConsole(type, msg, detail, sql);
    }
    // 結果セットの書き出し系ボタンをまとめて有効/無効にする。
    // 5 つは「書き出し ▾」メニューの中にあるので、開くボタンも一緒に切り替える
    // why: 押せないときの理由。
    // 押せない状態の説明が「絞り込み後の全行が対象です」のままだったので、
    // **何をするか**は書いてあるのに**なぜ今は押せないか**はどこにも無かった
    // （隣の「比較」は「先に 📌 で結果を留めてください」と言えている）。
    const EXPORT_TIP_ON = () => i18nT('絞り込み後の全行が対象です（画面に出す件数の設定は影響しません）');
    function setResultExportEnabled(on, why) {
      ['exportCsvBtn', 'exportJsonBtn', 'exportReportBtn', 'copyMdBtn', 'copyTsvBtn', 'copyInsertBtn', 'exportMenuBtn']
          .forEach(id => { const el = document.getElementById(id); if (el) el.disabled = !on; });
      const btn = document.getElementById('exportMenuBtn');
      if (btn) btn.title = on ? EXPORT_TIP_ON()
          : (why || i18nT('書き出せる表がありません。SELECT を実行すると押せるようになります。'));
      if (!on && typeof closeExportMenu === 'function') closeExportMenu();
    }

    // ------------------------------------------------------------------
    // 「書き出し ▾」メニューの開閉
    // ------------------------------------------------------------------
    function closeExportMenu() {
        const menu = document.getElementById('exportMenu');
        const btn = document.getElementById('exportMenuBtn');
        if (!menu || menu.classList.contains('hidden')) return;
        const hadFocus = menu.contains(document.activeElement);
        menu.classList.add('hidden');
        if (btn) {
            btn.setAttribute('aria-expanded', 'false');
            if (hadFocus) { try { btn.focus(); } catch (e) { /* 消えていれば何もしない */ } }
        }
    }
    (function bindExportMenu() {
        const menu = document.getElementById('exportMenu');
        const btn = document.getElementById('exportMenuBtn');
        if (!menu || !btn) return;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const opening = menu.classList.contains('hidden');
            menu.classList.toggle('hidden', !opening);
            btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
            if (opening) {
                const first = menu.querySelector('button:not([disabled])');
                if (first) setTimeout(() => { try { first.focus(); } catch (e2) {} }, 0);
            }
        });
        // 項目を選んだら閉じる（実際の処理は data-io.js 側の個別ハンドラが行う）
        menu.addEventListener('click', (e) => { if (e.target.closest('button')) closeExportMenu(); });
        menu.addEventListener('keydown', (e) => {
            const items = [...menu.querySelectorAll('button:not([disabled])')];
            const i = items.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
            else if (e.key === 'Escape') { e.preventDefault(); closeExportMenu(); }
        });
        document.addEventListener('click', (e) => {
            if (!e.target.closest || (!e.target.closest('#exportMenu') && !e.target.closest('#exportMenuBtn'))) closeExportMenu();
        });
        // Esc は dismiss.js が 1 か所で捌く（ここで直に拾うと、
        // モーダルを閉じたときにこのメニューまで巻き添えで閉じる）
        luminaRegisterDismiss({
            name: 'exportMenu',
            priority: LUMINA_DISMISS_PRIORITY.popover,
            isOpen: () => menu && !menu.classList.contains('hidden'),
            close: closeExportMenu
        });
    })();

    // ------------------------------------------------------------------
    // 行の上に浮くメニュー（「実行 ▾」「その他 ▾」）。
    //
    // どちらも前は <details> か、平らに並べたボタン列だった。<details> は
    // 開くとその場で横に伸びるので、幅が足りない行では summary と中身が
    // 別の段に分かれ、隣の項目まで押し出して並びが崩れていた。
    // 浮かせれば行の幅は開いても変わらない。
    //
    // 「書き出し ▾」（上の bindExportMenu）と同じ振る舞いだが、あちらは
    // 押せる / 押せないの制御が絡むので別に置いてある
    // ------------------------------------------------------------------
    function luminaClosePopoverMenu(menuId, btnId) {
        const menu = document.getElementById(menuId);
        const btn = document.getElementById(btnId);
        if (!menu || menu.classList.contains('hidden')) return;
        const hadFocus = menu.contains(document.activeElement);
        menu.classList.add('hidden');
        if (btn) {
            btn.setAttribute('aria-expanded', 'false');
            if (hadFocus) { try { btn.focus(); } catch (e) { /* 消えていれば何もしない */ } }
        }
    }
    function luminaBindPopoverMenu(btnId, menuId, dismissName) {
        const menu = document.getElementById(menuId);
        const btn = document.getElementById(btnId);
        if (!menu || !btn) return;
        const close = () => luminaClosePopoverMenu(menuId, btnId);
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const opening = menu.classList.contains('hidden');
            menu.classList.toggle('hidden', !opening);
            btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
            if (opening) {
                const first = menu.querySelector('button:not([disabled])');
                if (first) setTimeout(() => { try { first.focus(); } catch (e2) {} }, 0);
            }
        });
        // 項目を選んだら閉じる（実際の処理は各ボタンの個別ハンドラが行う）
        menu.addEventListener('click', (e) => { if (e.target.closest('button')) close(); });
        menu.addEventListener('keydown', (e) => {
            const items = [...menu.querySelectorAll('button:not([disabled])')];
            if (items.length === 0) return;
            const i = items.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
            else if (e.key === 'Escape') { e.preventDefault(); close(); }
        });
        document.addEventListener('click', (e) => {
            if (!e.target.closest || (!e.target.closest('#' + menuId) && !e.target.closest('#' + btnId))) close();
        });
        // Esc は dismiss.js が 1 か所で捌く（ここで直に拾うと、
        // モーダルを閉じたときにこのメニューまで巻き添えで閉じる）
        luminaRegisterDismiss({
            name: dismissName,
            priority: LUMINA_DISMISS_PRIORITY.popover,
            isOpen: () => menu && !menu.classList.contains('hidden'),
            close
        });
    }
    luminaBindPopoverMenu('runMenuBtn', 'runMenu', 'runMenu');
    luminaBindPopoverMenu('resultMoreBtn', 'resultMoreMenu', 'resultMoreMenu');

    // ------------------------------------------------------------------
    // 実行の結末を支援技術へ伝える。
    //
    // 画面には件数・所要時間・結果の表が出るが、そのどれも aria-live 領域では
    // なかった。実測すると、実行しても失敗しても読み上げは**完全に無音**で、
    // 唯一の aria-live であるトーストは SELECT の成功では鳴らない。
    // スクリーンリーダーで使う人は Ctrl+Enter を押したあと、
    // 「3 件返ったのか、表が無くて落ちたのか」を自分で探しに行くしかなかった。
    //
    // 短く、要点だけを読ませる（表の中身は結果領域を辿れば読める）。
    // aria-atomic="true" なので、毎回全文が読み直される
    // ------------------------------------------------------------------
    function announceResult(text) {
        const el = document.getElementById('resultAnnounce');
        if (!el) return;
        // 同じ文言が続くと読み上げが起きない環境があるので、末尾に不可視の差を作る
        el.textContent = (el.textContent === text) ? text + '​' : text;
    }

    // 結果セット / 状態行 / エラーのそれぞれに合った 1 文を作る
    function announceQueryOutcome(res, sql) {
        try {
            if (!res) return;
            if (res.error) {
                announceResult(i18nT('エラー: {0}', String(res.error)));
                return;
            }
            const rows = Array.isArray(res.data) ? res.data : [];
            const ms = res.executionTime !== undefined ? String(res.executionTime) : null;
            if (isResultSet(rows)) {
                announceResult(rows.length === 0
                    ? i18nT('該当する行はありません。')
                    : i18nT('{0} 件取得しました{1}。', rows.length.toLocaleString(), ms ? i18nT('（{0} ms）', ms) : ''));
            } else {
                const msg = rows.length > 0 && rows[0].Message ? String(rows[0].Message) : i18nT('完了しました。');
                announceResult(msg);
            }
        } catch (e) { /* 読み上げが作れなくても実行は妨げない */ }
    }

    // 読み取り専用のあいだ、状態バーに印を出す。
    //
    // SET read_only = ON はリファレンスから 1 クリックで実行できるのに、
    // 入ったことを示すものが画面に何も無かった。以降の書き込みが全部
    // 「Database is in read-only mode」で落ちるが、なぜそうなったかは判らない
    function refreshReadOnlyBadge() {
        const el = document.getElementById('readOnlyBadge');
        if (!el) return;
        // 文言は JS 側で入れる。この帯は data-i18n-skip の中（実行時に数字が変わる
        // 領域なので DOM 走査の対象外）なので、辞書の自動差し替えが届かない
        el.textContent = db.readOnlyLocked ? i18nT('読み取り専用（固定）') : i18nT('読み取り専用');
        el.title = db.readOnlyLocked
            ? i18nT('このページを組み込んだ側が固定しています。SQL からは解除できません。')
            : i18nT('SET read_only = OFF で解除できます');
        el.classList.toggle('hidden', !db.readOnly);
        // ワーカー実行も書き込みを通さない。押せるままだと
        // 「本体では断られたので裏で回す」という抜け道に見えてしまう
        const bgBtn = document.getElementById('bgRunBtn');
        if (bgBtn) {
            bgBtn.classList.toggle('opacity-50', !!db.readOnly);
            bgBtn.title = db.readOnly
                ? i18nT('読み取り専用のあいだ、ワーカーでも書き込みは通りません。')
                : i18nT('別スレッド（ワーカー）で実行する。画面が固まらず、途中で止められます。');
        }
    }
    window.refreshReadOnlyBadge = refreshReadOnlyBadge;
    // 錠を掛け外ししたら、いま出ている結果の編集可否も当て直す。
    // 帯だけ変えて grid をそのままにすると、
    // 「読み取り専用」と「編集可」が同じ並びに出たままになる
    window.luminaSyncEditableWithLock = function () {
        if (typeof setEditContext !== 'function') return;
        setEditContext(lastResultSql, lastResultSql ? undefined : 'no result');
        if (typeof renderDisplay === 'function' && currentResultData) renderDisplay(true);
    };
    // 起動直後にも当てる（保存データを読んだ結果が読み取り専用のことがある）
    try { refreshReadOnlyBadge(); } catch (e) { /* まだ帯が無ければ次回に任せる */ }

    // エラーの置き場所。
    //
    // それまでは `m-auto text-center` で結果領域のど真ん中に置いていた。
    // 波線が引かれるのは編集欄（画面の上）なので、文面はそこから
    // 300px ほど下の、横も中央という**一番遠い場所**に出ていた。
    // 左上へ寄せて編集欄の真下に着けると、赤い線と文面が一続きに読める
    const ERR_BOX = 'w-full max-w-3xl text-left p-4';

    // 実行時間の見せ方。
    //
    // エンジンは常に小数 2 桁で返すので、17,807.10 ms と 0.20 ms が
    // 同じ書式・同じ桁数で並んでいた。桁が違えば読み方も違う
    function formatMs(ms) {
        const n = Number(ms);
        if (!Number.isFinite(n)) return String(ms);
        if (n >= 60000) return i18nT('{0} 分 {1} 秒', Math.floor(n / 60000), Math.round((n % 60000) / 1000));
        if (n >= 1000) return i18nT('{0} 秒', (n / 1000).toFixed(n >= 10000 ? 0 : 1));
        if (n >= 10) return i18nT('{0} ms', Math.round(n));
        return i18nT('{0} ms', n.toFixed(2));
    }
    window.luminaFormatMs = formatMs;

    // ログ表示用にSQLを1行へ畳んで長さを制限する
    function sqlSummary(sql) {
      const one = String(sql).replace(/\s+/g, ' ').trim();
      return one.length > 120 ? one.slice(0, 117) + '...' : one;
    }

    // 「結果セット」か「DML/DDL の状態行」かを 1 か所で判定する。
    // 以前は `!res.data[0].Result` で見ていたため、`SELECT note AS Result FROM t` の
    // ように Result という列名を持つ**本物の結果セット**が状態行と誤判定され、
    // 書き出し・コピーの5ボタンが理由も出さずに無効化されていた。
    // 状態行は必ず {Result, Message} の2キーだけなので、そこまで見て判定する
    // いま出ている結果が「並べ替えてはいけないもの」か。
    // 実行計画は Step の順に読むもので、Details で並べ替えると意味が壊れる
    window.currentResultOrdered = false;
    function markResultOrdered(sql) {
        window.currentResultOrdered = /^\s*explain\b/i.test(String(sql || ''));
    }
    window.markResultOrdered = markResultOrdered;

    function isStatusRows(data) {
      if (!Array.isArray(data) || data.length === 0) return false;
      const k = Object.keys(data[0]);
      return k.length === 2 && k.includes('Result') && k.includes('Message');
    }
    function isResultSet(data) {
      return Array.isArray(data) && !isStatusRows(data);
    }
    window.isStatusRows = isStatusRows;
    window.isResultSet = isResultSet;

    // ------------------------------------------------------------------
    // エラーが起きた場所をエディタで指す
    //
    // エンジンのメッセージは「何が悪いか」は言うが「どこが悪いか」は言わない。
    // 20 文のスクリプトで 'Column x not found' とだけ出ても、目で探すしかなかった。
    // locateSqlError（editor.js）が当てた範囲に波線を引き、結果領域からも飛べるようにする
    // ------------------------------------------------------------------
    function markSqlError(message, statement) {
        if (typeof setSqlErrorRange !== 'function') return null;
        // エディタの中身に対して位置を出す。sqlOverride で走らせた文も
        // 元はエディタに書いてあるので、そこを探せば当たる
        const range = locateSqlError(els.query.value, message, statement);
        return setSqlErrorRange(range);
    }

    // 「エラー箇所へ」のリンク。範囲を当てられなかったときは出さない
    // （押しても何も起きないボタンは、無いほうがましなので）
    // ------------------------------------------------------------------
    // エンジンのエラーに、表示言語での補足を 1 行添える。
    //
    // エンジンのメッセージは表示言語にかかわらず英語で返す（他のデータベースの
    // メッセージと見比べられるように、という決めごと。README にも書いてある）。
    // ただ「英語だから直せない」ではなく「英語のまま、何をすればよいかが判らない」
    // のが実際の詰まりどころなので、原文はそのまま出して、下に読み方を足す。
    //
    // 当てはまるものが無ければ何も出さない（当てずっぽうを出さない）。
    // 日本語表示なら日本語、英語表示なら英語で出るので、
    // 英語で使っている人にも「次にどうするか」は届く
    // ------------------------------------------------------------------
    const SQL_ERROR_HINTS = [
        [/Table '([^']+)' not found/i,
            () => i18nT('表の名前が違うか、まだ作られていません。左のツリーに一覧があります（SHOW TABLES でも出ます）。')],
        [/Column '([^']+)' not found/i,
            (m, sql) => {
                // FROM が無い SELECT で列が見つからないのは、たいてい
                // 「列名の誤り」ではなく「FROM の書き忘れ」。
                //   SELECT id users  →  Column 'id' not found.
                // 原因のほうを先に言う
                if (/^\s*select\b/i.test(String(sql || '')) && !/\bfrom\b/i.test(String(sql || ''))) {
                    return i18nT('この文に FROM がありません。どの表から読むのかを FROM で指定してください（例: SELECT {0} FROM 表名）。', m[1]);
                }
                return i18nT('列名が違うか、その表には無い列です。表名をクリックすると列の一覧が出ます。');
            }],
        [/Function '([^']+)' does not exist/i,
            () => i18nT('関数名が違います。ヘルプで似た名前を探せます。')],
        [/requires an OVER clause/i,
            () => i18nT('ウィンドウ関数は OVER (...) が要ります。例: ROW_NUMBER() OVER (ORDER BY id)')],
        [/Malformed expression/i,
            () => i18nT('式の形が崩れています。括弧の閉じ忘れ・引用符の閉じ忘れ・演算子の右側が空、のどれかが多いです（エディタが括弧の対応を色で示します）。')],
        [/Syntax Error/i,
            () => i18nT('その位置の綴りと区切りを見てください。赤い波線がある場合はそこが原因です。')],
        [/Type mismatch/i,
            () => i18nT('列の型と入れようとした値が合いません。CAST(値 AS 型) で揃えられます。')],
        [/(?:Foreign key constraint failed|violates foreign key)/i,
            () => i18nT('参照先に無い値を入れようとしています。先に参照先の行を作るか、参照先の値に合わせてください。')],
        [/(?:UNIQUE|PRIMARY KEY) constraint failed|Duplicate entry|already exists in column/i,
            () => i18nT('既にある値と重なっています。値を変えるか、INSERT の代わりに UPSERT（ON CONFLICT）を使ってください。')],
        [/NOT NULL constraint failed/i,
            () => i18nT('その列は空にできません。値を入れるか、既定値を決めてください。')],
        [/statement timeout|exceeded .* ms/i,
            () => i18nT('時間の上限に達しました。WHERE で絞る / LIMIT を付ける / 対象の列に索引を作る / 「実行 ▾」からバックグラウンドで実行する、のいずれかを試してください。どうしても最後まで走らせたいときだけ SET statement_timeout = 0 で上限を外せます（外すと止める手段がありません）。')],
        [/read-only/i,
            () => i18nT('読み取り専用にしているので、書き込みは通りません。')],
        [/Correlated subquery failed/i,
            () => i18nT('相関サブクエリの中でエラーが起きています。内側だけを取り出して、単独で実行してみてください。')]
    ];

    // エラー文に対する補足の HTML（無ければ空文字）
    // 全角の記号 -> 半角。日本語入力のまま SQL を打つと必ず混ざる。
    // 括弧・カンマ・引用符・空白・演算子・セミコロンが対象
    const FULLWIDTH_MAP = {
        '（': '(', '）': ')', '，': ',', '、': ',', '；': ';', '：': ':',
        '＝': '=', '＜': '<', '＞': '>', '＊': '*', '＋': '+', '－': '-', '／': '/',
        '＇': "'", '’': "'", '‘': "'", '”': '"', '“': '"', '｀': '`',
        '［': '[', '］': ']', '｛': '{', '｝': '}', '％': '%', '｜': '|', '　': ' ',
        '．': '.', '！': '!', '＆': '&', '＿': '_', '＠': '@', '＃': '#', '＄': '$', '？': '?'
    };
    const FULLWIDTH_RE = new RegExp('[' + Object.keys(FULLWIDTH_MAP).join('') + ']', 'g');

    // 文字列リテラルの中は触らない（'（テスト）' はそのままでよい）。
    // 引用符そのものが全角だと literal を認識できないので、素朴に
    // 「半角の ' " ` に挟まれた範囲」だけを避ける
    function maskSqlStrings(sql) {
        return String(sql).replace(/'(?:[^']|'')*'|"(?:[^"])*"|`(?:[^`])*`/g, (m) => ' '.repeat(m.length));
    }

    // SQL の外側（＝リテラルでない場所）にある全角記号を拾う
    function fullwidthOutsideStrings(sql) {
        const masked = maskSqlStrings(sql);
        const hits = new Set();
        let m;
        FULLWIDTH_RE.lastIndex = 0;
        while ((m = FULLWIDTH_RE.exec(masked))) hits.add(m[0]);
        return [...hits];
    }

    // 全角記号を半角へ直した SQL（リテラルの中は残す）
    function normalizeFullwidth(sql) {
        const s = String(sql);
        const masked = maskSqlStrings(s);
        let out = '';
        for (let i = 0; i < s.length; i++) {
            // masked が空白に潰されている位置＝リテラルの中なので触らない
            const inLiteral = masked[i] === ' ' && s[i] !== ' ' && s[i] !== '　';
            out += (!inLiteral && FULLWIDTH_MAP[s[i]]) ? FULLWIDTH_MAP[s[i]] : s[i];
        }
        return out;
    }

    // 文が 2 つ以上あるか（素朴に、リテラルの外のセミコロンを数える）
    function looksMultiStatement(sql) {
        const masked = maskSqlStrings(String(sql)).replace(/--[^\n]*/g, '');
        return masked.replace(/;\s*$/, '').indexOf(';') !== -1;
    }

    // エラーの手掛かり。メッセージだけでなく **書かれた SQL 本文**も見る。
    //
    // 以前はメッセージしか渡していなかったので、日本語入力で混ざった全角の
    // 「（」「、」「’」も、複文も、区別なく「式の形が崩れています」で片付いていた。
    // いちばん多い詰まり方に、いちばん一般的な助言しか返せていなかったことになる
    function renderErrorHintHtml(msg, sql) {
        const text = String(msg || '');
        const wrap = (html, extra) =>
            `<div class="mt-2 text-xs text-gray-600 max-w-xl">${html}${extra || ''}</div>`;

        if (sql) {
            const fw = fullwidthOutsideStrings(sql);
            if (fw.length > 0) {
                const fixed = normalizeFullwidth(sql);
                lastFullwidthFix = fixed;
                return wrap(
                    escapeHtml(i18nT('全角の記号が混ざっています: {0}。SQL の記号は半角で書きます（文字列の中はそのままで構いません）。',
                        fw.map(c => `「${c}」`).join(' '))),
                    `<div class="mt-1.5"><button type="button" id="fixFullwidthBtn"`
                    + ` class="text-xs px-2 py-1 rounded border border-blue-300 text-blue-700 bg-blue-50 hover:bg-blue-100">`
                    + `${escapeHtml(i18nT('半角に直す'))}</button></div>`);
            }
            if (looksMultiStatement(sql) && /Malformed expression|Syntax Error/i.test(text)) {
                return wrap(escapeHtml(i18nT('文が 2 つ以上あります。画面の実行（Ctrl+Enter）はまとめて流せますが、JS API から 1 本ずつ渡すときは LuminaDB.exec(script) を使ってください。')));
            }
        }

        for (const [re, make] of SQL_ERROR_HINTS) {
            // 助言によっては、文そのものを見て言い方を変える（FROM の書き忘れなど）
            const m = re.exec(text);
            if (m) return wrap(escapeHtml(make(m, sql)));
        }
        return '';
    }

    // 「半角に直す」で入れ替える中身（直前に組み立てたもの）
    let lastFullwidthFix = null;
    document.addEventListener('click', (e) => {
        const b = e.target && e.target.closest && e.target.closest('#fixFullwidthBtn');
        if (!b || lastFullwidthFix === null) return;
        loadIntoEditor(lastFullwidthFix);
        lastFullwidthFix = null;
        showToast(i18nT('記号を半角に直しました。もう一度実行してください。'));
        els.query.focus();
    });

    function renderErrorJumpHtml() {
        if (typeof luminaSqlErrorRange !== 'function' || !luminaSqlErrorRange()) return '';
        return `<button type="button" id="errorJumpBtn"`
            + ` class="mt-3 text-xs border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-1.5 rounded transition-colors">`
            + `${escapeHtml(i18nT('エラー箇所へ移動'))}</button>`;
    }
    function bindErrorJump() {
        const b = document.getElementById('errorJumpBtn');
        if (b) b.addEventListener('click', () => { if (typeof focusSqlError === 'function') focusSqlError(); });
    }

    // 複数文スクリプトの結果セット群。タブで切り替える。
    // 要素は成功なら { sql, data }、失敗なら { sql, error }。
    // 失敗した文もタブとして並べるのは、以前「1 文でも転ぶと成功分の結果を
    // 全部捨てて要約だけ出す」実装だったため。10 文中 8 文目が転ぶと
    // 1〜7 の結果がまとめて見えなくなっていた
    let scriptResultSets = [];
    let scriptActiveSet = 0;

    function renderResultTabs() {
      const wrap = document.getElementById('resultTabs');
      if (!wrap) return;
      if (scriptResultSets.length < 2) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
      }
      wrap.classList.remove('hidden');
      wrap.innerHTML = scriptResultSets.map((s, i) => {
        const on = i === scriptActiveSet;
        const bad = !!s.error;
        const cls = on
            ? (bad ? 'bg-white border-red-300 border-b-white text-red-700 font-semibold'
                   : 'bg-white border-gray-300 border-b-white text-blue-700 font-semibold')
            : (bad ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100'
                   : 'bg-gray-100 border-gray-200 text-gray-600 hover:bg-gray-50');
        // 失敗した文は件数の代わりにエラー印を出す
        const tail = bad ? '⚠' : s.data.length.toLocaleString();
        const tip = bad ? `${sqlSummary(s.sql)} → ${s.error}` : sqlSummary(s.sql);
        return `<button type="button" data-set="${i}" title="${escapeHtml(tip)}"`
            + ` class="text-xs px-2.5 py-1 border rounded-t -mb-px ${cls}">`
            + `#${i + 1} · ${escapeHtml(shortLabel(s.sql))} · ${tail}</button>`;
      }).join('');
    }

    // タブに出す短い見出し（文の種類＋対象名）
    function shortLabel(sql) {
      const one = String(sql).replace(/\s+/g, ' ').trim();
      const m = one.match(/^\s*(select|with|table|values|show|describe|desc|explain|pragma)\b/i);
      const verb = m ? m[1].toUpperCase() : one.split(/\s+/)[0].toUpperCase();
      const t = one.match(/\bfrom\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
      return t ? `${verb} ${t[1]}` : verb;
    }

    function showResultSet(i) {
      if (!scriptResultSets[i]) return;
      scriptActiveSet = i;
      const s = scriptResultSets[i];
      if (s.error) {
        // 「エラー」の見出しを付けて、何を読まされているのかを明示する。
        // エンジンのメッセージは英語なので、見出しが無いと結果セットとの区別が付きにくい。
        // XSS対策: SQL・エラーメッセージともユーザー入力由来なのでエスケープする
        setResultSource(s.sql);
        els.resArea.innerHTML = `<div class="w-full text-sm font-mono max-w-full overflow-auto p-4">`
            + `<div class="text-red-600 font-semibold mb-1">${escapeHtml(i18nT('エラー'))}</div>`
            + `<div class="text-red-600 font-medium mb-2">${escapeHtml(s.error)}</div>`
            + `<div class="text-gray-600 text-xs whitespace-pre-wrap">${escapeHtml(s.sql)}</div>`
            + renderErrorJumpHtml()
            + `</div>`;
        // タブを切り替えたら、エディタの波線もその文へ移す
        markSqlError(s.error, s.sql);
        announceResult(i18nT('エラー: {0}', String(s.error)));
        bindErrorJump();
        currentResultData = [];
        setEditContext(null, 'no result');
        setResultExportEnabled(false, i18nT('この文はエラーで終わりました。書き出せる表がありません。'));
        els.mRows.textContent = '---';
        renderResultTabs();
        return;
      }
      currentResultData = s.data;
      currentSort = { col: null, asc: true };
      setResultSource(s.sql);
      markResultOrdered(s.sql);
      setRowsMetricKind(isResultSet(s.data) ? 'rows' : 'affected');
      // この結果を出した文。セルからの絞り込みはこれを包んで組み立てる
      lastResultSql = isResultSet(s.data) ? s.sql : null;
      if (typeof clearSqlErrorRange === 'function') clearSqlErrorRange();
      renderDisplay(true);
      setResultExportEnabled(isResultSet(s.data) && s.data.length > 0,
          isResultSet(s.data) ? i18nT('返ってきた行が 0 件です。') : i18nT('この文は表を返しません（実行の結末だけです）。'));
      els.mRows.textContent = s.data.length.toLocaleString();
      renderResultTabs();
    }
    // タブは差し替わるのでイベント委譲で拾う
    (function bindResultTabs() {
      const wrap = document.getElementById('resultTabs');
      if (!wrap) return;
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-set]');
        if (b) showResultSet(Number(b.getAttribute('data-set')));
      });
    })();

    function clearResultTabs() {
      scriptResultSets = [];
      scriptActiveSet = 0;
      renderResultTabs();
    }

    // カーソル位置の 1 文だけを実行する（Ctrl+Enter）。
    // エディタの内容は変えず、その文を一時的に渡して runQuery を再利用する
    function runQueryAtCursor() {
      const stmt = statementAtCursor(els.query.value, els.query.selectionStart);
      if (!stmt) { runQuery(); return; }
      // 全文と同じなら通常実行（絞り込みの表示ノイズを出さない）
      if (stmt === els.query.value.trim().replace(/;$/, '').trim()) { runQuery(); return; }
      runQuery(stmt);
    }

    // ------------------------------------------------------------------
    // 実行中の表示。
    //
    // メインスレッドの実行は同期なので、走っている間ブラウザは何も描けない。
    // 以前はそのため進行中の合図が一切無く、重いクエリではタブが固まったまま
    // 既定 30 秒の上限まで**完全に無反応**だった（ワーカー実行という逃げ道は
    // あるのに、それが要る場面に入ってから気づく導線が無かった）。
    //
    // 「busy を描く → 1 フレーム譲る → 実行する」の順にして、
    // 少なくとも走り出したことが判るようにする。実行そのものは同期のままなので、
    // テストが呼ぶ runQuery() の契約は変えていない
    // ------------------------------------------------------------------
    const SLOW_HINT_MS = 1500;   // これを超えたらワーカー実行を案内する
    // 「古い写しの上に書く」ことを一度断ったか。毎回止めると邪魔になる
    let staleWriteAcked = false;
    function setRunBusy(on) {
        // 走り始めたら、前の実行について出していた知らせを畳む。
        // 残しておくと、新しい結果の手前に**別の実行の話**が重なって出る
        if (on) {
            if (typeof clearToasts === 'function') clearToasts();
            if (typeof luminaCommitTabName === 'function') luminaCommitTabName();
        }
        const run = document.getElementById('executeBtn');
        const bg = document.getElementById('bgRunBtn');
        if (run) {
            run.disabled = on;
            run.textContent = on ? i18nT('実行中…') : i18nT('実行');
            run.setAttribute('aria-busy', on ? 'true' : 'false');
        }
        if (bg) bg.disabled = on;
        const area = document.getElementById('resultsContainer');
        if (area) area.setAttribute('aria-busy', on ? 'true' : 'false');
    }

    // ------------------------------------------------------------------
    // 一度待たされたクエリは、次から裏で走らせる。
    //
    // これまでは「Run ⧉ で実行すると固まりません」と案内するだけだった。
    // 案内を読んでボタンを覚えて次から押し分ける、というのは
    // **こちらが知っていることを利用者に肩代わりさせている**。
    // 同じクエリが前回 1.5 秒かかったのなら、今回もかかると判って呼んでいる。
    //
    // 条件は 3 つ。ひとつでも欠けたら従来どおり同期で走る:
    //   ・前回の実測が閾値を超えている（推測ではなく、この端末での実測）
    //   ・全ての文が参照系（書き込みはメインスレッドの担当。唯一の正を割らない）
    //   ・ワーカーが使える（file:// では使えない）
    // 勝手に切り替わったことは必ずコンソールへ書く（黙って経路が変わらない）。
    // ------------------------------------------------------------------
    // 正規化した SQL -> 直近の実測 ms。この 1 セッションのあいだだけ覚える
    const slowQuerySeen = new Map();
    const SLOW_MEMO_MAX = 200;
    // 文字の並びではなく「どの表を、どういう形で読むか」で覚える。
    // 以前は空白を畳んだ SQL そのものを鍵にしていたので、
    // `LIMIT 10` を `LIMIT 20` に変えるだけで前回の実測を見失い、
    // また 3 秒固まるところからやり直しになっていた。
    // 数値リテラル・文字列リテラルは形に含めない
    const normalizeForMemo = (sql) => String(sql)
        .replace(/'(?:[^'\\]|\\.|'')*'/g, "'?'")   // 文字列リテラル
        .replace(/\b\d+(?:\.\d+)?\b/g, '?')         // 数値リテラル
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

    // 実測が無いときの見当。
    //
    // 「前回かかったから次は裏で」は、**初回の 1 回は必ず固まる**という意味でもある。
    // 3.4 秒のあいだ画面は完全に止まり、中止も出ない（中止はワーカー経路にしか無い）。
    // 実測が無くても、読む対象が大きければ最初から裏で走らせる。
    // 参照系に限るので、唯一の正（メインスレッド側の db）は割らない
    const BIG_SCAN_ROWS = 200000;   // 参照する表の合計行数がこれを超えたら裏で走らせる
    function estimatedScanRows(sql) {
        try {
            const names = Object.keys(db.tables);
            const low = String(sql).toLowerCase();
            let total = 0;
            for (const n of names) {
                if (n.startsWith('__tmp_')) continue;
                // 語として現れる表だけ数える（`users` が `users_old` に当たらないように）
                if (new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(low)) {
                    total += db.tables[n].rowCount || 0;
                }
            }
            return total;
        } catch (e) { return 0; }
    }

    function rememberDuration(sql, ms) {
        const key = normalizeForMemo(sql);
        if (!key) return;
        // 覚えすぎない。古いものから捨てる（Map は挿入順）
        if (slowQuerySeen.size >= SLOW_MEMO_MAX && !slowQuerySeen.has(key)) {
            slowQuerySeen.delete(slowQuerySeen.keys().next().value);
        }
        slowQuerySeen.set(key, ms);
    }

    function shouldAutoWorker(sql) {
        if (typeof isTesting !== 'undefined' && isTesting) return false;
        const prev = slowQuerySeen.get(normalizeForMemo(sql));
        // 実測が無くても、読む対象が大きいなら裏で走らせる（初回の固まりを避ける）
        const big = prev === undefined && estimatedScanRows(sql) >= BIG_SCAN_ROWS;
        if (!(prev >= SLOW_HINT_MS) && !big) return false;
        if (typeof LuminaDB === 'undefined' || !LuminaDB.worker || !LuminaDB.worker.supported()) return false;
        try {
            const stmts = db.splitStatements(sql);
            return stmts.length > 0 && stmts.every(st => db._isReadOnlyStatement(st));
        } catch (e) { return false; }
    }

    // 画面から呼ぶ実行。busy を 1 タスク分見せてから同期実行する
    function runQueryFromUi(sqlOverride, atCursor) {
        const src = (sqlOverride === undefined ? els.query.value : sqlOverride).trim();
        const runNow = () => { if (atCursor) runQueryAtCursor(); else runQuery(sqlOverride); };
        // runtest と空文は busy を出さない（前者は自前で進行を出す）。
        //
        // テスト中も遅らせない。**executeBtn.click() の直後に結果を読む**検査が
        // 多数あり、遅らせるとそれが全部空振りする。busy 表示は人向けの演出なので、
        // 自動実行のときは素通しでよい
        if (!src || src.toLowerCase() === 'runtest' || (typeof isTesting !== 'undefined' && isTesting)) {
            runNow();
            return;
        }
        // 前回この端末で待たされたクエリは、案内せずにそのまま裏へ回す
        if (!atCursor && shouldAutoWorker(src)) {
            const prev = slowQuerySeen.get(normalizeForMemo(src));
            logToConsole('info', sqlSummary(src), prev !== undefined
                ? i18nT('前回 {0} ms かかったので、画面を止めないようワーカーで実行します（中止できます）。', Math.round(prev))
                : i18nT('読む対象が {0} 行あるので、画面を止めないようワーカーで実行します（中止できます）。',
                        estimatedScanRows(src).toLocaleString()));
            runQueryInWorker(src);
            return;
        }
        // 別のタブが先に保存しているのに、こちらが書こうとしているとき。
        // 黙って進むと 2 つの写しが分かれるので、一度だけ確かめる
        if (typeof luminaIsStale === 'function' && luminaIsStale() && !staleWriteAcked) {
            let writes = false;
            try { writes = db.splitStatements(src).some(st => !db._isReadOnlyStatement(st)); } catch (e) { writes = false; }
            if (writes) {
                staleWriteAcked = true;   // 一度断ったら、そのあとは通す（毎回止めない）
                showToast(i18nT('別のタブの更新をまだ取り込んでいません。このまま書くと、2 つのタブの内容が分かれます。'), true, {
                    label: i18nT('このまま実行'),
                    fn: () => runQueryFromUi(sqlOverride, atCursor)
                });
                return;
            }
        }
        setRunBusy(true);
        // rAF は隠れたタブで発火しないので setTimeout だけで 1 タスク譲る
        setTimeout(() => {
            const t0 = performance.now();
            try {
                runNow();
            } finally {
                setRunBusy(false);
            }
            // 待たされたときだけ、次はワーカーで走らせられることを伝える。
            // 毎回出すと邪魔なので、閾値を超えたときと参照系のときに限る
            const ms = performance.now() - t0;
            rememberDuration(src, ms);
            if (ms >= SLOW_HINT_MS && typeof db._isReadOnlyStatement === 'function') {
                try {
                    const stmts = db.splitStatements(src);
                    if (stmts.every(st => db._isReadOnlyStatement(st))) {
                        logToConsole('info', i18nT('{0} ms かかりました', ms.toFixed(0)),
                            i18nT('次に同じクエリを実行するときは、自動でワーカーへ回します（「実行 ▾」または Ctrl+Alt+Enter でいつでも手動実行できます）。'));
                    }
                } catch (e) { /* 判定できなければ案内しないだけ */ }
            }
        }, 0);
    }

    // 文が出した警告を、結果の上に**残す**。
    //
    // これまではトーストとコンソールだけだった。トーストは閉じれば消え、
    // コンソールは既定で閉じている（バッジに数が出るだけ）。つまり
    // 「WHERE なしで 10 行すべて消えた」という話が、**画面のどこにも
    // 残っていない**状態になり得た。結果の上なら、あとから見に来ても読める
    // 名前は lumina 前置（素のスクリプトなのでトップレベル宣言は window へ乗る）
    function luminaRenderResultWarnings(warnings, sql) {
        const box = document.getElementById('resultWarnings');
        if (!box) return;
        const list = (warnings || []).filter(w => w && w.Message);
        if (list.length === 0) { box.classList.add('hidden'); box.innerHTML = ''; return; }
        const rows = list.slice(0, 5).map(w =>
            `<li><span class="font-mono text-[10px] bg-amber-100 border border-amber-300 rounded px-1 mr-1">`
            + `${escapeHtml(String(w.Code || 'WARNING'))}</span>${escapeHtml(String(w.Message))}</li>`).join('');
        const more = list.length > 5
            ? `<li class="text-amber-800">${escapeHtml(i18nT('ほか {0} 件', list.length - 5))}</li>` : '';
        box.innerHTML = `<div class="font-semibold mb-1">${escapeHtml(i18nT('この実行についての注意'))}</div>`
            + `<ul class="list-disc pl-5 space-y-0.5">${rows}${more}</ul>`;
        box.classList.remove('hidden');
    }
    window.luminaRenderResultWarnings = luminaRenderResultWarnings;

    // ------------------------------------------------------------------
    // 取り返しのつかない DML の直前に、退避を取っておく。
    //
    // WHERE なしの UPDATE / DELETE / TRUNCATE は、押した瞬間に全行が変わる。
    // エンジンは NO_WHERE 警告を出しているが、受け皿のコンソールは既定で閉じている。
    // そのうえ元に戻す手段が実質無く（トランザクションは手で開いた人だけ、
    // スナップショットは SQL からしか作れない）、自動保存が 1 秒後に確定させる。
    //
    // ここでは実行の直前に内部スナップショットを取り、成功したら
    // 「元に戻す」付きのトーストを出す。名前は '__' 始まりなので
    // SHOW SNAPSHOTS には出ない（利用者の一覧を汚さない）
    // ------------------------------------------------------------------
    const UNDO_SNAPSHOT = '__undo';
    // 退避のコストは DB の大きさに比例する。大きすぎるときは取らずに、
    // 取らなかったことを伝える（黙って諦めない）
    const UNDO_MAX_ROWS = 300000;

    // WHERE を伴わない UPDATE / DELETE と TRUNCATE。
    // 文字列リテラルの中の 'where' に反応しないよう、退避してから見る
    function isUnguardedDml(sql) {
        // 文字列リテラルと行コメントを空に潰してから見る
        // （データの中の 'where' に反応しないように）。
        // 正規表現でエスケープを重ねるより、1 文字ずつ見るほうが読み違えない
        let bare = '', inStr = false, i = 0;
        const src = String(sql);
        while (i < src.length) {
            const ch = src[i];
            if (inStr) {
                if (ch === '\\') { i += 2; continue; }
                if (ch === "'") inStr = false;
                i++;
                continue;
            }
            if (ch === "'") { inStr = true; bare += ' '; i++; continue; }
            if (ch === '-' && src[i + 1] === '-') {
                while (i < src.length && src[i] !== '\n') i++;
                bare += ' ';
                continue;
            }
            bare += ch;
            i++;
        }
        if (/^\s*truncate\s+/i.test(bare)) return true;
        // DROP TABLE / DROP VIEW も同じ扱いにする。
        //
        // 外部キーで参照されている表は engine が断るが、**参照されていない表は
        // 確認なしに消える**。1 秒後には自動保存が確定させるので、押した瞬間に
        // 取り返しが付かない。確認ダイアログは足さない——「はい」を押す癖が
        // 付くだけで、戻せるほうが実際に助かる
        if (/^\s*drop\s+(table|view|materialized\s+view)\b/i.test(bare)) return true;
        if (!/^\s*(update|delete)\s+/i.test(bare)) return false;
        return !/\bwhere\b/i.test(bare);
    }

    function dbRowCount() {
        let n = 0;
        for (const t of Object.keys(db.tables)) n += db.tables[t].rowCount || 0;
        return n;
    }

    // 退避を試みる。取れたら true
    // 取り消しは 1 段だけではなく、**積む**。
    //
    // 危ない文を 2 つ続けて流すと（`DELETE FROM a` のあと `DELETE FROM b`）、
    // 1 段しか無いときは 1 つ目の退避が 2 つ目に上書きされ、**最初の DELETE には
    // もう戻れない**。慌てているときほど続けて流すので、そこが効かないのは痛い。
    //
    // 深さは 5。DB 全体の写しなので、いくらでも積むとメモリを食う
    // （1 つあたりの目安は UNDO_MAX_ROWS で抑えてある）
    const LUMINA_UNDO_DEPTH = 5;
    let luminaUndoStack = [];          // 新しいものが末尾
    let luminaUndoSeq = 0;

    function takeUndoSnapshot() {
        if (db.inTransaction) return false;        // トランザクション中は ROLLBACK が本来の手段
        if (dbRowCount() > UNDO_MAX_ROWS) return false;
        try {
            const name = `${UNDO_SNAPSHOT}_${++luminaUndoSeq}`;
            const r = db.executeQuery(`CREATE SNAPSHOT ${name}`);
            if (r.error) return false;
            luminaUndoStack.push(name);
            // 溢れたぶんは古いほうから捨てる
            while (luminaUndoStack.length > LUMINA_UNDO_DEPTH) {
                const old = luminaUndoStack.shift();
                db.executeQuery(`DROP SNAPSHOT IF EXISTS ${old}`);
            }
            return true;
        } catch (e) { return false; }
    }

    function restoreUndoSnapshot() {
        const name = luminaUndoStack.pop();
        if (!name) { showToast(i18nT('戻せる地点がもうありません。'), true); return; }
        const r = db.executeQuery(`RESTORE SNAPSHOT ${name}`);
        if (r.error) { showToast(i18nT('元に戻せませんでした: {0}', r.error), true); return; }
        db.executeQuery(`DROP SNAPSHOT IF EXISTS ${name}`);
        currentResultData = null;
        setEditContext(null, 'no result');
        renderTree();
        renderDisplay(true);
        triggerAutoSave();
        const left = luminaUndoStack.length;
        showToast(left > 0
            ? i18nT('表の中身を実行前へ戻しました。あと {0} 回戻せます（入力欄の文字は変わりません）。', left)
            : i18nT('表の中身を実行前へ戻しました（入力欄の文字は変わりません）。'));
    }
    // 検査から見えるように（積まれている数）と、呼べるように。
    // これまで取り消しはトーストのボタンからしか呼べず、
    // トーストを閉じたあとは**積んであるのに呼ぶ手段が無い**状態だった
    window.luminaUndoDepth = () => luminaUndoStack.length;
    window.luminaRestoreUndo = restoreUndoSnapshot;

    // sqlOverride を渡すとエディタの内容ではなくその文を実行する
    function runQuery(sqlOverride) {
      let sql = (sqlOverride === undefined ? els.query.value : sqlOverride).trim();
      // プレースホルダ（:name / ?）があれば、実行の直前に画面の値を埋める。
      // 埋め込みは JS API と同じ bindQueryParams を通す（引用符の扱いを二重に書かない）。
      // 履歴とコンソールには**埋めた後**の文を残す — 後から見て何が走ったのか判るように
      if (typeof bindParamsForRun === 'function') {
        const bound = bindParamsForRun(sql);
        if (bound.error) {
          els.resArea.innerHTML = `<div class="${ERR_BOX}"><div class="text-red-600 text-sm font-mono font-medium">${escapeHtml(bound.error)}</div>`
              + renderErrorHintHtml(bound.error, sql) + `</div>`;
          showToast(bound.error, true);
          logToConsole('error', sqlSummary(sql), bound.error, sql);
          return;
        }
        sql = bound.sql.trim();
      }
      // 一度でも実行したら、取引バーの「Ctrl+Enter で…」は役目を終える。
      // 初回の案内を出しっぱなしにすると、毎回読むものが 1 つ増えるだけになる
      try { document.body.dataset.hasRun = '1'; } catch (e) { /* 画面が無い環境では要らない */ }
      // 空のまま押されたら黙って帰らない。画面でいちばん大きいボタンが
      // 無反応なのは、初めて触った人にとって行き止まりでしかない
      if (!sql) {
        showToast(i18nT('SQL を入力してから実行してください。表をクリックすると例が入ります。'), true);
        return;
      }

      if (sql.toLowerCase() === 'runtest') {
          logToConsole('info', i18nT('runtest — テストスイートを実行'));
          // テストは製品ページに同梱していないので、初回だけ取り寄せる
          loadTestSuites()
              .then(() => runTestSuite())
              .catch(e => {
                  logToConsole('error', i18nT('テストの読み込みに失敗しました: {0}', e.message));
              });
          return;
      }

      currentSort = { col: null, asc: true }; // reset sort on new query
      hideSuggestions();
      pushQueryHistory(sql);
      clearResultTabs();

      // ';' 区切りの複数文はスクリプトとして順次実行し、最後の結果セットを表示する
      const statements = db.splitStatements(sql);
      if (statements.length > 1) {
          // 途中で転んでも、そこまでの文は当たったままになる
          //（実測: 4 文中 3 文目が失敗して 1・2・4 文目が適用された）。
          // 書き込む文が混ざっているなら、走らせる前に退避を取っておく
          const scriptWrites = statements.some(st => { try { return !db._isReadOnlyStatement(st); } catch (e) { return true; } });
          const scriptUndo = scriptWrites ? takeUndoSnapshot() : false;
          const script = db.executeScript(sql);
          const errors = script.results.filter(r => r.error);
          // 表示する結果セットは「最後の**結果セット**」。以前は
          // `data.length > 0` の最後を探していたため、末尾の SELECT が 0 件だと
          // 途中の別の文の結果を「答え」として出していた（0 件の DELETE の後に
          // 状態行が出る、途中の SELECT 1 が出る等）。
          // 結果セットが複数あるときはタブで全部見られるようにする。
          // **失敗した文もタブに混ぜる**（以前はエラーが 1 件でもあると
          // 成功分の結果セットを丸ごと捨てて要約だけ出していた）
          scriptResultSets = script.results
              .filter(r => r.error || isResultSet(r.data))
              .map(r => r.error ? { sql: r.sql, error: r.error } : { sql: r.sql, data: r.data });
          const okSets = scriptResultSets.filter(r => !r.error);
          const lastData = okSets.length > 0 ? okSets[okSets.length - 1] : null;
          if (errors.length > 0) {
              // 最初に転んだ文を開いておく（原因から読み始められるように）。
              // 成功分は隣のタブに残るので、そのまま見比べられる
              const firstBad = scriptResultSets.findIndex(r => r.error);
              scriptActiveSet = firstBad >= 0 ? firstBad : 0;
              showResultSet(scriptActiveSet);
              // 「タブで切り替えられます」と言えるのは、実際にタブが出るときだけ。
              // 結果セットが 1 つも無いスクリプト（INSERT ばかり等）では
              // タブは 0 個で、案内だけが宙に浮いていた。
              // そして、途中まで当たっていることを言い、戻す手立てを添える
              const canTab = scriptResultSets.length > 1;
              const head = i18nT('{0} / {1} 文が成功（{2}）。', script.succeeded, script.total,
                  i18nPlural(errors.length, 'エラー', 'error', 'errors'));
              const tail = canTab ? i18nT('タブで結果とエラーを切り替えられます。') : '';
              const changed = scriptWrites && script.succeeded > 0
                  ? i18nT('成功した {0} 文はすでに反映されています。', script.succeeded) : '';
              showToast(head + changed + tail, true,
                  scriptUndo ? { label: i18nT('実行前へ戻す'), fn: restoreUndoSnapshot } : null);
              logToConsole('error', i18nT('Script: {0}/{1} 文成功', script.succeeded, script.total), i18nT('{0} 件のエラー: {1}', errors.length, errors[0] ? errors[0].error : ''), sql);
          } else if (lastData) {
              scriptActiveSet = scriptResultSets.length - 1;
              // 末尾の結果セットを既定で見せる（0 件でも「0 件だった」と分かるように出す）
              showResultSet(scriptActiveSet);
              const label = lastData.data.length === 0
                  ? i18nT('最終結果 0 件')
                  : i18nT('最終結果 {0} 件', lastData.data.length.toLocaleString());
              const tabs = scriptResultSets.length > 1 ? i18nT('／結果セット {0} 個', scriptResultSets.length) : '';
              showToast(i18nT('{0} / {1} 文を実行しました（{2}{3}）。', script.succeeded, script.total, label, tabs));
          } else {
              els.resArea.innerHTML = `<div class="m-auto text-gray-500 text-sm">${escapeHtml(i18nT('{0} / {1} 文を実行しました（返す行はありません）。', script.succeeded, script.total))}</div>`;
              clearResultTabs();
              showToast(i18nT('{0} / {1} 文を実行しました。', script.succeeded, script.total));
          }
          // 警告はコンソールへ流す。WHERE を書き忘れた DELETE / UPDATE がいちばん
          // 起きやすいのは複数文をまとめて流すときなのに、そこだけ警告が
          // どこにも出ていなかった（engine 側で束ねるようにしたぶんをここで拾う）
          (script.warnings || []).forEach(w => {
              logToConsole('warn', `${w.Code}`, `${w.Message}${w.Statement ? ` — ${w.Statement}` : ''}`, w.Statement || sql);
          });
          if ((script.warnings || []).some(w => w.Code === 'NO_WHERE')) {
              showToast(i18nT('WHERE の無い UPDATE / DELETE が {0} 件ありました（コンソールに残しています）。',
                  script.warnings.filter(w => w.Code === 'NO_WHERE').length), true);
          }
          // 実行時間は各文の合計、件数は表示中の結果セットの件数（showResultSet が設定する）
          const totalMs = script.results.reduce((a, r) => a + (Number(r.executionTime) || 0), 0);
          setResultBarState(true);
          els.mTime.textContent = formatMs(totalMs);
          // 件数は表示中の結果セットのもの（showResultSet が入れる）。
          // 以前はここで**文の本数**を上書きしていたため、「件数 3」が
          // 3 行ではなく 3 文の意味になっていた
          if (!lastData && errors.length === 0) els.mRows.textContent = '---';
          // 複数文スクリプトの結果はどの文に由来するか特定できないので編集不可にする
          setEditContext(null);
          renderTree();
          if (script.results.some(r => !r.error && !/^\s*(select|explain|show|describe|desc|table)\b/i.test(r.sql))) triggerAutoSave();
          renderTxnState();
          return;
      }

      // 取り返しのつかない文なら、実行の前に退避を取る
      const guarded = isUnguardedDml(sql);
      const undoTaken = guarded ? takeUndoSnapshot() : false;

      const res = db.executeQuery(sql);
      if (res.error) {
        // 前のクエリの数字を残さない。
        //
        // 失敗しても「実行時間 19.90 ms / 件数 5」が前の成功のまま出ていたので、
        // エラー画面に**別のクエリの答え**が併記されている状態だった
        els.mTime.textContent = '---';
        els.mRows.textContent = '---';
        setResultBarState(false);
        setResultExportEnabled(false, i18nT('この文はエラーで終わりました。書き出せる表がありません。'));
        // XSS対策: エラーメッセージにはユーザー入力由来の値が含まれるためエスケープする
        markSqlError(res.error, sql);
        announceResult(i18nT('エラー: {0}', String(res.error)));
        els.resArea.innerHTML = `<div class="${ERR_BOX}">`
            // 最初に目へ入る 1 行を、読み手の言語にする。
            // エンジンのメッセージは英語のままにしておく（検索できる原文として要る）が、
            // 「何が起きたか」の見出しが無いと、英語の 1 文が唐突に出るだけだった
            + `<div class="text-red-600 text-sm font-semibold mb-1">${escapeHtml(i18nT('実行できませんでした'))}</div>`
            // **意味を先に言い切る**。これまでは
            //   実行できませんでした → Table 'uesrs' not found. → 表の名前が違うか…
            // という並びで、英語の 1 行が 2 つの日本語に挟まれていた。
            // エンジンのメッセージが英語なのは仕様なので、そこは動かさずに
            // 順番だけ変える（英語は「技術的な詳細」として下に置く）
            + renderErrorHintHtml(res.error, sql)
            + `<div class="text-red-700 text-xs font-mono mt-1.5">${escapeHtml(res.error)}</div>`
            + renderErrorJumpHtml()
            + `</div>`;
        bindErrorJump();
        setEditContext(null, 'no result');
        lastResultSql = null;
        logToConsole('error', sqlSummary(sql), res.error, sql);
        (res.warnings || []).forEach(w => logToConsole('warn', `${w.Code}`, w.Message, sql));
        luminaRenderResultWarnings(res.warnings, sql);
      } else {
        // 通ったら波線を消す。残しておくと「直したのにまだ赤い」に見える
        if (typeof clearSqlErrorRange === 'function') clearSqlErrorRange();
        setResultBarState(true);
        markResultOrdered(sql);
        if (typeof luminaDropStaleResultUi === 'function') luminaDropStaleResultUi();
        if (typeof luminaResetResultView === 'function') luminaResetResultView();
        setResultSource(sql);
        els.mTime.textContent = formatMs(res.executionTime);
        els.mRows.textContent = res.scannedRows.toLocaleString();
        // 結果セット(SELECT等)は取得件数、DML/DDLは処理行数を表示する
        const isSet = isResultSet(res.data);
        setRowsMetricKind(isSet ? 'rows' : 'affected');
        const detail = isSet
            ? i18nT('{0} 件取得 · {1} ms', res.data.length.toLocaleString(), res.executionTime)
            : i18nT('{0} 行処理 · {1} ms', (res.scannedRows || 0).toLocaleString(), res.executionTime);
        logToConsole('query', sqlSummary(sql), detail, sql);
        // 全行が変わった文は、コンソールを開いていない人にも必ず伝える。
        // 退避が取れていれば、その場で戻せるようにする
        if (guarded) {
            const affected = res.scannedRows || 0;
            const dropped = /^\s*drop\s+/i.test(String(sql).replace(/^[\s;]+/, ''));
            const msg = dropped
                ? i18nT('表ごと消しました。自動保存は 1 秒後です。')
                : i18nT('WHERE を指定していません。{0} 行すべてが対象になりました。', affected.toLocaleString());
            // 「元に戻す」は編集欄の Ctrl+Z と同じ言葉で、**指す先が違う**のに
            // 見分けが付かなかった。こちらは書いた文字ではなく、表の中身の話
            if (undoTaken) showToast(msg, true, { label: i18nT('データを元に戻す'), fn: restoreUndoSnapshot });
            // 何回ぶん戻せるかは、押す前に知りたい
            else showToast(i18nT('{0} 退避が大きすぎるため取っていません。', msg), true);
        }
        // 文が出した警告（黙って無視された DDL・WHERE なしの全行更新など）を
        // コンソールへ出す。SQL からは SHOW WARNINGS でも読める
        (res.warnings || []).forEach(w => logToConsole('warn', `${w.Code}`, w.Message, sql));

        refreshReadOnlyBadge();
        currentResultData = res.data;
        // 0 件でも見出しを出せるよう、エンジンが返した列名を控える
        currentResultColumns = Array.isArray(res.columns) ? res.columns : null;
        announceQueryOutcome(res, sql);
        // セルの右クリックから「この値だけ見る」を組み立てるのに、
        // いまの結果を出した文が要る（結果の列名は別名かもしれないので、
        // 元の文を導出表として包む形にする）
        lastResultSql = isSet ? sql : null;
        // 判定はエンジンに任せる。
        //
        // ここで /^select/ を先に見ていたので、`-- メモ` を 1 行足すだけで
        // 「SELECT ではない」と判定され、結果グリッドが編集できなくなっていた
        // （エンジン側はコメントを落として正しく判定できる）
        setEditContext(sql);
        renderDisplay(true);
        // **描き直したあとに出す**。前に置くと renderDisplay の描き直しで消える
        luminaRenderResultWarnings(res.warnings, sql);

        // 書き出し・コピーは「行のある結果セット」でだけ有効。
        // Result という別名の列があるだけで無効化されないよう共通判定を使う
        setResultExportEnabled(isSet && res.data.length > 0,
            isSet ? i18nT('返ってきた行が 0 件です。') : i18nT('この文は表を返しません（実行の結末だけです）。'));

        renderTree();
        // 表を作ったなら、**それが一覧のどこに増えたか**を示す。
        // 「できました」だけでは、20 表ある一覧から自分で探すことになる
        const made = String(sql).match(/^\s*create\s+(?:temp(?:orary)?\s+)?(?:table|view)\s+(?:if\s+not\s+exists\s+)?([a-zA-Z_][a-zA-Z0-9_]*)/i);
        if (made && typeof luminaFlashTable === 'function') luminaFlashTable(made[1]);
        if (!/^(select|explain)\s+/i.test(sql)) triggerAutoSave();
      }
      renderTxnState();
    }
    // ============================================================================
    // ワーカーで実行する（Run ⧉ / Ctrl+Alt+Enter）
    //   ※ Ctrl+Shift+Enter は「エディタ全体をメインスレッドで実行」の方
    //
    // JavaScript は単一スレッドなので、メインスレッドで走っているクエリを Cancel
    // ボタンで止めることはできない — クリックのイベントがそもそも処理されない。
    // 重いクエリを止めたいなら、実行そのものを別スレッドへ出すしかない。
    //
    // ここでは読み取り専用の文だけをワーカーへ送る。書き込みをワーカー側でやると
    // 「どちらが本物のデータか」が二つに割れるので、メインスレッドを唯一の正とし、
    // ワーカーには実行の直前に複製を渡す（前回の複製から中身が変わっていなければ省く）。
    // Cancel はワーカーを terminate する。走っている行ループごと消えるので確実に止まる
    // ============================================================================
    let bgSyncedVersion = null;      // 最後にワーカーへ渡した内容の目印
    let bgRunning = false;
    let bgStartedAt = 0;
    let bgTimer = null;

    // ワーカー実行の進み具合。
    // 17.8 秒かかる問い合わせに対して、画面には何も動くものが無かった
    // （手掛かりは道具列に出る「中止」だけ）。
    // 何秒経ったかを出して、止まったのか走っているのかを見分けられるようにする
    let luminaBgProgress = null;   // ワーカーからの { done, total }
    function renderWorkerProgress(on) {
        const bar = document.getElementById('workerProgress');
        if (!bar) return;
        clearInterval(bgTimer);
        if (!on) { bar.classList.add('hidden'); bar.textContent = ''; return; }
        bgStartedAt = performance.now();
        // 何文目まで進んだか。ワーカーが 1 文ごとに送ってくる
        // （出るのは複数文のときだけ。1 文なら分けるところが無い）
        luminaBgProgress = null;
        try {
            LuminaDB.worker.onProgress = (p) => { luminaBgProgress = p; };
        } catch (e) { /* ワーカーが無い環境では経過秒だけ */ }
        const paint = () => {
            const s = (performance.now() - bgStartedAt) / 1000;
            const step = (luminaBgProgress && luminaBgProgress.total > 1)
                ? i18nT(' · {0} / {1} 文', luminaBgProgress.done.toLocaleString(), luminaBgProgress.total.toLocaleString())
                : '';
            bar.textContent = i18nT('ワーカーで実行中… {0} 秒{1}（「中止」で止められます）', s.toFixed(1), step);
        };
        paint();
        bar.classList.remove('hidden');
        bgTimer = setInterval(paint, 200);
    }

    // 表ごとの変更世代を集めた目印。1 つでも変わっていれば複製し直す
    function dbStateSignature() {
        const parts = [];
        for (const n of Object.keys(db.tables)) {
            const t = db.tables[n];
            parts.push(`${n}:${t.version}:${t.rowCount}`);
        }
        return parts.join('|');
    }

    function setBgRunning(on) {
        bgRunning = on;
        const cancel = document.getElementById('cancelRunBtn');
        const bg = document.getElementById('bgRunBtn');
        const run = document.getElementById('executeBtn');
        if (cancel) cancel.classList.toggle('hidden', !on);
        if (bg) bg.disabled = on;
        if (run) {
            run.disabled = on;
            // 同期実行と同じ顔にする。ワーカー実行のときだけ
            // 「実行」のままだったので、2 つの経路で見え方が違っていた
            run.textContent = on ? i18nT('実行中…') : i18nT('実行');
            run.setAttribute('aria-busy', on ? 'true' : 'false');
        }
        // 走っているあいだ、結果領域には前のクエリの表が残っていた
        // （実測 17.8 秒。古いことを示すものは何も無かった）。
        // 薄くして「いま作り直している」ことを見せ、進み具合も出す
        // 実行中であることをメインスレッド側と同じ形で伝える。
        // Cancel ボタンは出るのに aria-busy が立っておらず、
        // 支援技術には二つの実行経路が違う顔に見えていた
        const area = document.getElementById('resultsContainer');
        if (area) {
            area.classList.toggle('lumina-busy', on);
            area.setAttribute('aria-busy', on ? 'true' : 'false');
        }
        renderWorkerProgress(on);
    }

    async function runQueryInWorker(sqlOverride) {
        if (bgRunning) return;
        const sql = (sqlOverride === undefined ? els.query.value : sqlOverride).trim();
        if (!sql) return;
        if (!LuminaDB.worker.supported()) {
            showToast(i18nT('この環境では Worker を使えません。'), true);
            return;
        }
        // 書き込みはメインスレッドの担当（唯一の正を割らないため）
        const statements = db.splitStatements(sql);
        if (statements.some(st => !db._isReadOnlyStatement(st))) {
            showToast(i18nT('ワーカー実行は参照系の文だけです。書き込みは「実行」を使ってください。'), true);
            return;
        }
        setBgRunning(true);
        const started = performance.now();
        try {
            if (!LuminaDB.worker.running()) await LuminaDB.worker.start();
            const sig = dbStateSignature();
            if (sig !== bgSyncedVersion) {
                await LuminaDB.worker.sync();
                bgSyncedVersion = sig;
            }
            const res = await LuminaDB.worker.query(sql);
            const ms = (performance.now() - started).toFixed(2);
            els.mTime.textContent = formatMs(ms);
            els.mRows.textContent = (res.scannedRows || 0).toLocaleString();
            const isSet = isResultSet(res.data);
            currentResultData = res.data;
            lastResultSql = isSet ? sql : null;
            if (typeof clearSqlErrorRange === 'function') clearSqlErrorRange();
            setEditContext(null, 'it came from the worker copy');
            renderDisplay(true);
            setResultExportEnabled(isSet && res.data.length > 0,
                isSet ? i18nT('返ってきた行が 0 件です。') : i18nT('この文は表を返しません（実行の結末だけです）。'));
            logToConsole('query', sqlSummary(sql),
                i18nT('{0} 件取得 · {1} ms（ワーカー）', (res.data || []).length.toLocaleString(), ms), sql);
        } catch (e) {
            const msg = (e && e.message) || String(e);
            if (/stopped/i.test(msg)) {
                els.resArea.innerHTML = `<div class="m-auto text-gray-500 text-sm">${escapeHtml(i18nT('実行を中止しました。'))}</div>`;
                logToConsole('warn', sqlSummary(sql), i18nT('実行を中止しました。'), sql);
            } else {
                markSqlError(msg, sql);
                announceResult(i18nT('エラー: {0}', String(msg)));
                els.resArea.innerHTML = `<div class="${ERR_BOX}">`
                    + `<div class="text-red-600 text-sm font-mono font-medium">${escapeHtml(msg)}</div>`
            + renderErrorHintHtml(msg, sql)
                    + renderErrorJumpHtml()
                    + `</div>`;
                bindErrorJump();
                logToConsole('error', sqlSummary(sql), msg, sql);
            }
            lastResultSql = null;
            setEditContext(null, 'no result');
        } finally {
            setBgRunning(false);
        }
    }

    function cancelWorkerRun() {
        if (!bgRunning) return;
        // terminate なので、走っている行ループごと消える。次回は起動し直す
        LuminaDB.worker.stop();
        bgSyncedVersion = null;
        setBgRunning(false);
        showToast(i18nT('実行を中止しました。'));
    }

    document.getElementById('executeBtn').addEventListener('click', () => { saveQueryState(); runQueryFromUi(); });
    document.getElementById('bgRunBtn').addEventListener('click', () => { saveQueryState(); runQueryInWorker(); });
    document.getElementById('cancelRunBtn').addEventListener('click', cancelWorkerRun);

    // ============================================================================
    // Explain: カーソル位置（無ければ全体）の SELECT の実行計画だけを見る。
    // データを書き換えないので、重い UPDATE/DELETE を「先に確かめる」用途にも使える
    // ============================================================================
    // ------------------------------------------------------------------
    // 書き込む文を「実行せずに」確かめる（下見）
    //
    // 実行計画は SELECT 専用なので、UPDATE / DELETE / TRUNCATE には
    // 事前に確かめる経路が 1 つも無かった。押した後に「元に戻す」を出す仕組みは
    // v1.43 で入れたが、あれは事後の手当てで、しかも大きな DB では退避を取らない。
    //
    // ここでは WHERE をそのままにして SELECT へ読み替え、
    // **これから変わる行**を先に見せる。読み替えが忠実にできない形
    // （複数表の UPDATE ... FROM / DELETE ... USING / JOIN）は、
    // 黙って別のものを見せるより「できない」と言うほうが安全なので断る
    // ------------------------------------------------------------------
    // 文字列リテラルと行コメントを空白へ潰した写し（位置は元と 1 対 1）
    function bareSql(src) {
        let out = '', inStr = false, i = 0;
        const s = String(src);
        while (i < s.length) {
            const ch = s[i];
            if (inStr) {
                if (ch === "'" ) { inStr = false; out += ' '; i++; continue; }
                out += ' '; i++; continue;
            }
            if (ch === "'") { inStr = true; out += ' '; i++; continue; }
            if (ch === '-' && s[i + 1] === '-') {
                while (i < s.length && s[i] !== '\n') { out += ' '; i++; }
                continue;
            }
            out += ch; i++;
        }
        return out;
    }

    // 書き込む文 -> 対象行を数える SELECT。読み替えられなければ { reason } を返す
    function dmlToSelect(sql) {
        const src = String(sql).trim().replace(/;\s*$/, '');
        const bare = bareSql(src);
        if (/\b(join|using)\b/i.test(bare) || /\bset\b[\s\S]*\bfrom\b/i.test(bare)) {
            return { reason: i18nT('複数の表にまたがる文は下見できません（対象を 1 つの表に絞れないため）。') };
        }
        // 別名（`DELETE FROM t x WHERE …` の x）は省けるが、素直に書くと
        // 後ろの **WHERE を別名として食う**。そうなると WHERE が消えた
        // `SELECT * FROM t WHERE` が組み上がって構文エラーになり、
        // 下見が黙って前の結果を出したままになる（UPDATE は後ろに SET があるので
        // 後戻りして助かっていた ＝ DELETE でだけ起きる）
        const ALIAS = '(?:as\\s+([A-Za-z_][A-Za-z0-9_]*)'
            + '|(?!where\\b|order\\b|limit\\b|returning\\b|using\\b|set\\b|from\\b|join\\b)([A-Za-z_][A-Za-z0-9_]*))?';
        let m = new RegExp('^\\s*delete\\s+from\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*' + ALIAS, 'i').exec(bare);
        if (m) return { sql: buildPreviewSelect(src, bare, m), verb: 'DELETE' };
        m = new RegExp('^\\s*update\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*' + ALIAS + '\\s+set\\b', 'i').exec(bare);
        if (m) return { sql: buildPreviewSelect(src, bare, m), verb: 'UPDATE' };
        m = /^\s*truncate\s+(?:table\s+)?([A-Za-z_][A-Za-z0-9_]*)/i.exec(bare);
        if (m) return { sql: `SELECT * FROM ${m[1]}`, verb: 'TRUNCATE' };
        return { reason: i18nT('この文は下見できません（対象になる行を数えられる形ではありません）。') };
    }

    // WHERE から後ろ（ORDER BY / LIMIT を含む）は原文のまま持ち越す。
    // 潰した写しで位置を探し、切り出しは原文から行う（リテラルを壊さないため）
    function buildPreviewSelect(src, bare, m) {
        const table = m[1];
        const alias = m[2] || m[3] || '';
        const w = /\bwhere\b/i.exec(bare.slice(m[0].length));
        const tail = w ? src.slice(m[0].length + w.index) : '';
        return `SELECT * FROM ${table}${alias ? ' ' + alias : ''}${tail ? '\n' + tail : ''}`;
    }

    // 「実行していない」ことを見間違えようがない形で出す
    function showDryRunBanner(verb, sql, count) {
        const area = els.resArea;
        if (!area) return;
        const zero = count === 0;
        const html = `<div class="mb-3 shrink-0 rounded border px-3 py-2 text-xs leading-relaxed `
            + (zero ? 'border-gray-300 bg-gray-50 text-gray-700' : 'border-amber-300 bg-amber-50 text-amber-900') + `">`
            + `<div class="font-semibold mb-0.5">${escapeHtml(i18nT('下見 — まだ実行していません'))}</div>`
            + `<div>${escapeHtml(zero
                  ? i18nT('この {0} が対象にする行はありません。', verb)
                  : i18nT('この {0} を実行すると、下の {1} 行が対象になります。', verb, count.toLocaleString()))}</div>`
            + `<div class="mt-1 font-mono text-[11px] opacity-80">${escapeHtml(sql.replace(/\s+/g, ' ').slice(0, 200))}</div>`
            + `</div>`;
        area.insertAdjacentHTML('afterbegin', html);
    }

    function explainCurrent() {
      const whole = els.query.value.trim().replace(/;$/, '').trim();
      const stmt = (statementAtCursor(els.query.value, els.query.selectionStart) || whole).trim();
      if (!stmt) return;
      if (/^explain\b/i.test(stmt)) { runQuery(stmt); return; }
      if (/^(select|with|table|values)\b/i.test(stmt)) { runQuery(`EXPLAIN ${stmt}`); return; }

      // 書き込む文は「実行計画」ではなく「対象になる行」を見せる
      const plan = dmlToSelect(stmt);
      if (!plan.sql) {
        showToast(plan.reason, true);
        return;
      }
      const res = db.executeQuery(plan.sql);
      if (res.error) {
        markSqlError(res.error, stmt);
        announceResult(i18nT('エラー: {0}', String(res.error)));
        els.resArea.innerHTML = `<div class="${ERR_BOX}">`
            + `<div class="text-red-600 text-sm font-mono font-medium">${escapeHtml(res.error)}</div>`
            + renderErrorHintHtml(res.error, stmt)
            + renderErrorJumpHtml() + `</div>`;
        bindErrorJump();
        return;
      }
      clearResultTabs();
      currentResultData = res.data;
      currentSort = { col: null, asc: true };
      markResultOrdered(plan.sql);
      lastResultSql = plan.sql;
      // 下見の結果はセル編集の対象にしない（元の文はまだ走っていないので、
      // ここで 1 行だけ直せてしまうと「何をしたのか」が判らなくなる）
      setEditContext(null, 'it is a preview, not the statement itself');
      renderDisplay(true);
      setResultExportEnabled(res.data.length > 0, i18nT('対象になる行がありません。'));
      els.mTime.textContent = formatMs(res.executionTime);
      els.mRows.textContent = res.data.length.toLocaleString();
      showDryRunBanner(plan.verb, stmt, res.data.length);
      logToConsole('info', i18nT('下見: {0}', sqlSummary(stmt)),
          i18nT('{0} 行が対象（実行はしていません）', res.data.length.toLocaleString()), plan.sql);
    }
    const explainBtn = document.getElementById('explainBtn');
    if (explainBtn) explainBtn.addEventListener('click', () => { saveQueryState(); explainCurrent(); });

    // ============================================================================
    // トランザクション操作バー
    // 明示的な境界を UI から扱えるようにする（実DBクライアントと同じ操作体系）。
    // 自動保存はトランザクション中に走らせない（未確定の状態を永続化しないため）
    // ============================================================================
    function renderTxnState() {
      const inTx = !!(db && db.inTransaction);
      const dot = document.getElementById('txnDot');
      const label = document.getElementById('txnLabel');
      const ind = document.getElementById('txnIndicator');
      if (!dot || !label || !ind) return;
      dot.className = `w-2 h-2 rounded-full ${inTx ? 'bg-amber-500 animate-pulse' : 'bg-gray-300'}`;
      // SQL の語（BEGIN / COMMIT / ROLLBACK）はそのままにするが、
      // 状態の説明は読み手の言葉で出す。
      // 帯だけが `IN TRANSACTION (0 変更)` と混ざっていた
      label.textContent = inTx
          ? i18nT('トランザクション中 · {0} 件の変更', db.undoLog.length.toLocaleString())
          : i18nT('自動確定（AUTOCOMMIT）');
      ind.className = `inline-flex items-center gap-1.5 font-semibold ${inTx ? 'text-amber-600' : 'text-gray-500'}`;
      document.getElementById('txnBeginBtn').disabled = inTx;
      document.getElementById('txnCommitBtn').disabled = !inTx;
      document.getElementById('txnRollbackBtn').disabled = !inTx;
      // 押せないときの理由。「COMMIT — 変更を確定」とだけ書いてあっても、
      // なぜ今は押せないのかは分からない
      document.getElementById('txnBeginBtn').title = inTx
          ? i18nT('すでにトランザクション中です。')
          : i18nT('BEGIN — トランザクションを開始');
      document.getElementById('txnCommitBtn').title = inTx
          ? i18nT('COMMIT — 変更を確定')
          : i18nT('確定する変更がありません。先に Begin でトランザクションを開始してください。');
      document.getElementById('txnRollbackBtn').title = inTx
          ? i18nT('ROLLBACK — 変更を破棄')
          : i18nT('破棄する変更がありません。先に Begin でトランザクションを開始してください。');
      // トランザクション中は自動保存が止まる。保存状態の行にもそれを出す
      if (typeof refreshStorageState === 'function') refreshStorageState();
    }
    // 言語を切り替えたら描き直す（帯の文言は描いた時点の言語で焼き付く）
    window.renderTxnState = renderTxnState;

    // エンジンの結末（英語）を、画面の言葉へ寄せる。
    // 原文は SQL の結果として残る（コンソールにも出る）ので、
    // ここで訳しても「検索できる原文が消える」ことにはならない
    const TXN_MESSAGE_JA = {
        'Transaction Started': 'トランザクションを開始しました。COMMIT するまで、このブラウザへは書き込みません。',
        'Transaction Committed': 'トランザクションを確定しました。',
        'Transaction Rolled Back': 'トランザクションを取り消しました。開始時点へ戻しています。'
    };

    // トランザクション文をエディタを経由せず直接実行する（履歴も汚さない）
    function runTxnCommand(sql) {
      const res = db.executeQuery(sql);
      if (res.error) {
        showToast(res.error, true);
        logToConsole('error', sqlSummary(sql), res.error, sql);
      } else {
        const raw = res.data[0].Message || sql;
        showToast(TXN_MESSAGE_JA[raw] ? i18nT(TXN_MESSAGE_JA[raw]) : raw);
        logToConsole('query', sqlSummary(sql), raw, sql);
        renderTree();
        // COMMIT / ROLLBACK でメモリ上の状態が確定したので永続化を促す
        if (/^(commit|rollback)/i.test(sql)) triggerAutoSave();
      }
      renderTxnState();
    }

    // ============================================================================
    // 実行時間の上限（1 文あたり）
    // ブラウザ内 DB はクエリが UI スレッドを占有するため、書き間違えた結合ひとつで
    // タブが永久に固まる。既定で上限を掛け、必要なら画面から外せるようにする。
    // 選択はブラウザに保存する
    // ============================================================================
    (function initStatementTimeout() {
      const sel = document.getElementById('stmtTimeout');
      if (!sel) return;
      const KEY = 'luminadb_stmt_timeout';
      const apply = (ms) => {
        db.statementTimeoutMs = Number(ms) || 0;
        sel.value = String(db.statementTimeoutMs);
      };
      let saved = null;
      try { saved = localStorage.getItem(KEY); } catch (e) { /* プライベートモード等 */ }
      apply(saved !== null ? saved : sel.value);
      sel.addEventListener('change', () => {
        apply(sel.value);
        try { localStorage.setItem(KEY, String(db.statementTimeoutMs)); } catch (e) { /* 保存できなくても動く */ }
        showToast(db.statementTimeoutMs === 0
            ? i18nT('実行時間の上限を外しました。')
            : i18nT('実行時間の上限を {0} 秒にしました。', db.statementTimeoutMs / 1000));
      });
      // Clear DB などで db インスタンスが作り直されても設定を引き継ぐ
      window.reapplyStatementTimeout = () => { db.statementTimeoutMs = Number(sel.value) || 0; };
    })();

    document.getElementById('txnBeginBtn').addEventListener('click', () => runTxnCommand('BEGIN'));
    document.getElementById('txnCommitBtn').addEventListener('click', () => runTxnCommand('COMMIT'));
    document.getElementById('txnRollbackBtn').addEventListener('click', () => runTxnCommand('ROLLBACK'));
    renderTxnState();
