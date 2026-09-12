    // ============================================================================
    // [UI State] - 共有状態 / DOM参照 / トースト表示
    // ============================================================================
    let db = new DatabaseEngine();
    // 画面から実行する文には既定の時間上限を置く。
    //
    // JavaScript は単一スレッドなので、同期実行中のクエリを Cancel ボタンで止める
    // ことはできない（クリックのイベントがそもそも処理されない）。上限が無いと
    // 暴走したクエリでタブが固まったまま、閉じる以外の手が無くなる。
    // 30 秒あれば普通の集計・結合は通り、事故は自分で止まる。
    // 外したい / 変えたいときは `SET statement_timeout = 0` / `= 60000`。
    //
    // エンジン既定は 0（無制限）のままにしてある。ライブラリとして使う場合は
    // 上限を決めるのは呼ぶ側の仕事なので、UI の方針を押し付けない
    db.statementTimeoutMs = 30000;
    // ------------------------------------------------------------------
    // 実データが混ざる小さな覚え書き（履歴・タブ・保存済みクエリ）の置き場。
    //
    // 表そのものは IndexedDB で暗号化しているのに、これらは localStorage へ
    // 平文で置いていた。SQL には値がそのまま書かれるので
    //   luminadb_query_history: ["SELECT * FROM kokyaku WHERE tel = '090-1111-2222'"]
    // のような形で残る。表より素通しで残る、という逆転が起きていた
    // （同じ逆転は v1.46 で params.js だけ直してある）。
    //
    // 読み書きは暗号化した IndexedDB を通す。同期で読めないので、
    // ・まず前回のメモリ内の値（＝起動直後は空）で描く
    // ・読めた時点で描き直す
    // という params.js と同じ形にする。旧版が残した平文は引き取って消す
    // ------------------------------------------------------------------
    const luminaSecretCache = Object.create(null);
    const luminaSecretReady = Object.create(null);

    // name: 保存名 / legacyKey: 旧版が使っていた localStorage のキー（あれば移行して消す）
    function luminaSecretLoad(name, legacyKey, fallback) {
        if (luminaSecretReady[name]) return Promise.resolve(luminaSecretCache[name]);
        let legacy;
        if (legacyKey) {
            try {
                const raw = localStorage.getItem(legacyKey);
                if (raw) { legacy = JSON.parse(raw); localStorage.removeItem(legacyKey); }
            } catch (e) { /* 読めない・使えない環境では移行しない */ }
        }
        // 読み込みの最中に書き込みがあったら、そちらを勝たせる。
        // 読めた値で上書きすると、起動直後に保存した内容が数 ms 後に巻き戻る
        const done = (v) => {
            if (luminaSecretReady[name]) return luminaSecretCache[name];
            luminaSecretCache[name] = (v === undefined || v === null) ? (legacy !== undefined ? legacy : fallback) : v;
            luminaSecretReady[name] = true;
            if (legacy !== undefined) luminaSecretSave(name, luminaSecretCache[name]);
            return luminaSecretCache[name];
        };
        if (typeof luminaLoadSecret !== 'function') return Promise.resolve(done(undefined));
        return luminaLoadSecret(name).then(done).catch(() => done(undefined));
    }

    // 書き込みは束ねる（1 文字打つたびに暗号化しない）
    const luminaSecretTimers = Object.create(null);
    function luminaSecretSave(name, value) {
        luminaSecretCache[name] = value;
        luminaSecretReady[name] = true;
        if (typeof isTesting !== 'undefined' && isTesting) return;
        clearTimeout(luminaSecretTimers[name]);
        luminaSecretTimers[name] = setTimeout(() => {
            if (typeof luminaSaveSecret !== 'function') return;
            luminaSaveSecret(name, value).catch(() => { /* 保存できなくてもその場では効く */ });
        }, 250);
    }
    // いま手元にある値（まだ読めていなければ undefined）
    function luminaSecretPeek(name) { return luminaSecretCache[name]; }
    // 「初期化」で手元の写しも捨てる（IndexedDB から消しても、開いたままの
    // ページはメモリ上の履歴・タブを持ち続けてしまう）
    function luminaSecretForget() {
        Object.keys(luminaSecretCache).forEach(k => { delete luminaSecretCache[k]; });
        Object.keys(luminaSecretReady).forEach(k => { delete luminaSecretReady[k]; });
        Object.keys(luminaSecretTimers).forEach(k => { clearTimeout(luminaSecretTimers[k]); delete luminaSecretTimers[k]; });
    }
    window.luminaSecretLoad = luminaSecretLoad;
    window.luminaSecretSave = luminaSecretSave;
    window.luminaSecretPeek = luminaSecretPeek;
    window.luminaSecretForget = luminaSecretForget;

    let currentResultData = null;
    // いまの結果の列名。0 件でも見出しを出すために持つ。
    // エンジンは executeQuery().columns で返しているのに、画面は data しか
    // 見ていなかったので、空の結果から列名が消えていた
    let currentResultColumns = null;
    let currentSort = { col: null, asc: true };
    let isTesting = false;

    // 結果グリッドの絞り込み文字列（全列を対象にした部分一致。空なら絞り込みなし）
    let resultFilter = '';
    // 結果の見せ方: 'table'（表）か 'chart'（グラフ）。
    // 同じ結果セットを別の描き方で見るだけなので、切り替えても再実行はしない
    let resultView = 'table';
    // 列ごとの幅の上書き（列名 -> px）。結果セットが変わるたびに捨てる。
    // 既定の max-w-md（28rem）で切られると読めない説明欄・JSON を広げるためのもの
    let resultColWidths = Object.create(null);
    // いま画面に出ている結果を出した SQL。
    // セルから「この値で絞り込む」を作るときに、元の問い合わせを包む必要がある
    // （結果の列名は別名かもしれないので、元の文へ WHERE を足すのでは当たらない）
    let lastResultSql = null;
    // 結果グリッドの直接編集の可否。db.analyzeEditableSelect() の結果を保持する
    // （{ editable, table, keyCols, colMap } / { editable: false, reason }）
    let editContext = { editable: false, reason: 'the result is not from a SELECT' };

    const els = {
       query: document.getElementById('queryInput'),
       hl: document.getElementById('highlightLayer'),
       suggestBox: document.getElementById('suggestBox'),
       resArea: document.getElementById('resultsArea'),
       mTime: document.getElementById('metricTime'),
       mRows: document.getElementById('metricRows'),
       dispLimit: document.getElementById('displayLimit'),
       resFilter: document.getElementById('resultFilter'),
       toastMsg: document.getElementById('toastMsg')
    };

    // XSS対策: ユーザー由来の値を innerHTML へ挿入する前に必ずエスケープする
    function escapeHtml(v) {
      return String(v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // 画面右下の一時メッセージ。
    //
    // 注意が 3 つある。
    //  1. **pointer-events-none を落とさないこと**。className を丸ごと差し替える書き方で
    //     HTML 側に付けてあったこのクラスが消え、透明（opacity:0）のまま当たり判定だけが
    //     結果グリッドの右下に残り続けていた。一度トーストが出ると以降そこのセルが
    //     クリックできなくなる（見えないので原因に辿り着けない）。
    //  2. **タイマーを持ち回ること**。使い回しの 1 要素なので、前回の消灯タイマーが
    //     生きていると次のメッセージが 3 秒経たずに消える。
    //  3. **aria-live で読ませること**。保存・コピー・実行結果の通知はここにしか出ないので、
    //     これが無いと支援技術には一切届かない（HTML 側で role/aria-live を宣言してある）。
    let toastTimer = null;
    // action: { label, fn } を渡すと、押せるボタン付きのトーストになる。
    // 「全行を書き換えました → 元に戻す」のように、直後だけ意味のある操作を
    // その場で出すために使う。ボタン付きのときは長めに出し、
    // 当たり判定も戻す（通常のトーストは pointer-events-none のまま）
    // 出しかけの知らせを順番待ちさせる。
    //
    // 以前は showToast を呼ぶたびに前の文面を上書きしていたので、
    // 1 回の実行で 2 つ以上知らせることがある場面（WHERE 無しの警告 →
    // 自動保存の失敗、取り込みの完了 → 型の推定結果）で、
    // **先に出たほうは一度も読まれずに消えていた**。
    // 待ち行列にして順に出す。エラーは待たせず先へ割り込ませる
    // （読み落とすと困る度合いが違う）。
    let toastQueue = [];
    let toastShowing = false;

    // 新しい実行を始めるときに呼ぶ。前の実行の知らせを畳んで待ち行列も捨てる。
    // これが無かったので、失敗した実行の赤い帯が、次の成功した結果の上に
    // 3 秒間そのまま残っていた（どちらの話なのか見分けが付かない）
    function clearToasts() {
      toastQueue = [];
      toastShowing = false;
      toastHasAction = false;
      pendingToast = null;
      clearTimeout(toastTimer);
      if (els.toastMsg) els.toastMsg.style.opacity = 0;
    }
    window.clearToasts = clearToasts;

    // ブラウザのタブ名。
    //
    // 複数タブで開く前提（BroadcastChannel で同期している）なのに、
    // どのタブも「LuminaDB」だった。開いているファイル名か、
    // いま書いているクエリの見出しを添えて見分けられるようにする。
    // 何も無ければ元の 1 語に戻す
    function refreshDocumentTitle() {
        let tag = '';
        // 画面（モーダル）が 16 枚になった。開いているのがどれなのかは
        // 中を読めば判るが、**タブを見ただけでは判らない**。
        // 開いているあいだは、その名前を先に出す
        try {
            if (typeof luminaTopModalTitle === 'function') {
                const m = luminaTopModalTitle();
                if (m) {
                    const t = `${m} — LuminaDB`;
                    if (document.title !== t) document.title = t;
                    return;
                }
            }
        } catch (e) { /* 画面が無ければ下の既定へ */ }
        try {
            const f = document.getElementById('openFileLabel');
            const fileName = f && !f.classList.contains('hidden') ? (f.textContent || '').trim() : '';
            if (fileName) tag = fileName;
            else if (typeof luminaActiveTabName === 'function') tag = luminaActiveTabName() || '';
        } catch (e) { tag = ''; }
        const next = tag ? `${tag} — LuminaDB` : 'LuminaDB';
        if (document.title !== next) document.title = next;
    }
    window.refreshDocumentTitle = refreshDocumentTitle;

    // いま出ているのが「取り消し」を持つ知らせか。
    // これは 12 秒出しっぱなしにするので、後ろに並ばせると
    // その 12 秒ぶんだけ次の知らせが遅れる
    let toastHasAction = false;
    let toastShownAt = 0;

    function showToast(msg, isError = false, action = null) {
      // 押した操作の結果は、押したときに出す。
      //
      // v1.50 で待ち行列にしたとき、**エラーも並ばせて**しまった。
      // 「元に戻す」付きの知らせは 12 秒出るので、その裏に回った
      // エラーは実測 12.1 秒待たされ、忘れたころに届いていた。
      // 押したことの結末は待たせない——エラーと、操作ボタンを持つものは
      // いま出ているものを畳んで先に出す
      const urgent = isError || (action && typeof action.fn === 'function');
      if (toastShowing && !urgent) {
        if (toastQueue.length < 4) toastQueue.push({ msg, isError, action });
        return;
      }
      if (toastShowing && urgent) {
        // 押しのける相手が、まだ 1 秒も出ていない「取り消し」付きなら、
        // そちらを待ち行列の先頭へ戻して読み落とさないようにする
        if (toastHasAction && performance.now() - toastShownAt < 1000 && toastQueue.length < 4) {
          toastQueue.unshift(pendingToast);
        }
        clearTimeout(toastTimer);
        toastShowing = false;
      }
      paintToast(msg, isError, action);
    }

    let pendingToast = null;

    function paintToast(msg, isError, action) {
      const el = els.toastMsg;
      toastShowing = true;
      toastHasAction = !!(action && typeof action.fn === 'function');
      toastShownAt = performance.now();
      pendingToast = { msg, isError, action };
      clearTimeout(toastTimer);
      el.textContent = '';
      const text = document.createElement('span');
      text.textContent = msg;
      el.appendChild(text);
      if (action && typeof action.fn === 'function') {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = action.label;
        b.className = 'ml-3 underline font-semibold hover:no-underline';
        b.addEventListener('click', () => { el.style.opacity = 0; toastShowing = false; action.fn(); nextToast(); });
        el.appendChild(b);
      }
      // 閉じるボタン。読み終わった人が待たされないように。
      // 3 秒は「読み切れないことがある長さ」で、続けて別のトーストが出ると
      // 前のものは読まれないまま消える（内容は console.js がログへ流している）
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '✕';
      close.className = 'ml-3 opacity-80 hover:opacity-100 leading-none w-6 h-6 inline-grid place-items-center rounded';
      close.setAttribute('aria-label', i18nT('閉じる'));
      close.addEventListener('click', () => { clearTimeout(toastTimer); el.style.opacity = 0; toastShowing = false; nextToast(); });
      el.appendChild(close);
      el.className = `absolute bottom-4 right-4 px-4 py-2 rounded shadow-lg transition-opacity duration-300 z-50 text-sm font-medium `
        + (isError ? 'bg-red-100 text-red-800 border border-red-300' : 'bg-green-100 text-green-800 border border-green-300');
      // 緊急度を切り替える。エラーは読み上げ中の内容に割り込ませる
      el.setAttribute('aria-live', isError ? 'assertive' : 'polite');
      el.style.opacity = 1;
      // 取り消しを持つ知らせは長めに置く。
      // 12 秒固定だったので、20 万行を書き換えたあとでも
      // 12 秒で「戻す」手立てが消えていた
      toastTimer = setTimeout(() => { el.style.opacity = 0; toastShowing = false; nextToast(); },
          action ? 30000 : 3000);
    }

    // 待っている知らせを次に出す。畳むアニメーションぶん間を空ける
    function nextToast() {
      if (toastShowing || toastQueue.length === 0) return;
      const t = toastQueue.shift();
      setTimeout(() => { if (!toastShowing) paintToast(t.msg, t.isError, t.action); }, 320);
    }
