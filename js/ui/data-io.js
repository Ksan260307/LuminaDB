    // ============================================================================
    // [Data IO] - DB保存/読込/クリア、SQL・CSVのインポート/エクスポート、テストデータ生成
    // ============================================================================

    // ------------------------------------------------------------------
    // 時間のかかる処理を「押した合図」付きで走らせる。
    //
    // ここの操作は同期で、その間ブラウザは何も描けない。ダミー行を 10 万件
    // 生成すると 4 秒強かかるのに、ボタンは押せたまま・表示も変わらないため、
    // 反応が無いと思ってもう一度押せてしまった（二重に生成される）。
    // クエリ実行には実行中の表示を入れてあるので、こちらも同じ扱いに揃える。
    //
    // 「busy を描く → 1 タスク譲る → 処理する」の順にする。
    // テスト中は遅らせない。click() の直後に結果を読む検査があり、
    // 遅らせるとそれが空振りするため（busy 表示は人向けの演出）
    // ------------------------------------------------------------------
    function runWithBusy(btn, busyLabel, work) {
        if (!btn || (typeof isTesting !== 'undefined' && isTesting)) { return work(); }
        const label = btn.textContent;
        const done = () => {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            btn.textContent = label;
        };
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = busyLabel;
        setTimeout(() => {
            let r;
            try {
                r = work();
            } catch (e) {
                done();
                throw e;
            }
            // 非同期の処理（保存・読み込み）は終わるまで待ってから戻す
            if (r && typeof r.then === 'function') r.then(done, done);
            else done();
        }, 0);
    }

    // SQLテキストを ';' 区切りで文へ分割する。
    // 文字列リテラル内の ';' は保護し、エスケープは SQL標準の引用符二重化 ('')
    // と exportSQL が出力するバックスラッシュ形式 (\') の両方を認識する。
    // コメント (-- 行 / ブロック) 内の ';' も区切りとして扱わない。
    function splitSqlStatements(text) {
        const statements = [];
        let currentStmt = '';
        let inString = false;
        let stringChar = '';
        for (let i = 0; i < text.length; i++) {
            const char = text[i];
            if (inString) {
                if (char === '\\') {
                    // バックスラッシュエスケープ: 次の1文字を文字列の一部として取り込む
                    currentStmt += char;
                    if (i + 1 < text.length) { currentStmt += text[i + 1]; i++; }
                    continue;
                }
                if (char === stringChar) {
                    if (text[i + 1] === stringChar) {
                        currentStmt += char; i++;
                    } else {
                        inString = false;
                    }
                }
                currentStmt += char;
            } else {
                if (char === '-' && text[i + 1] === '-') {
                    while (i < text.length && text[i] !== '\n') i++;
                    currentStmt += ' ';
                    continue;
                }
                if (char === '/' && text[i + 1] === '*') {
                    i += 2;
                    while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
                    i++; // 閉じの '/' を消費（forの i++ で次文字へ）
                    currentStmt += ' ';
                    continue;
                }
                if (char === "'" || char === '"') {
                    inString = true;
                    stringChar = char;
                    currentStmt += char;
                } else if (char === ';') {
                    if (currentStmt.trim() !== '') statements.push(currentStmt.trim());
                    currentStmt = '';
                } else {
                    currentStmt += char;
                }
            }
        }
        if (currentStmt.trim() !== '') statements.push(currentStmt.trim());
        return statements;
    }

    // ------------------------------------------------------------------
    // 保存状態の表示（v1.34）
    //
    // 保存系のボタンをモーダルへ移したぶん、「今どこに何が残っているのか」は
    // 画面から読み取れないといけない。ここでは
    //   ・いま抱えているデータの規模（表数・行数）
    //   ・前回このブラウザへ書き込んだときの結果（差分保存なので「書いた表数」が出る）
    //   ・開いているファイル
    // を組み立てる。数値は表示専用で、これ自体は何も保存しない
    // ------------------------------------------------------------------
    function currentDbScale() {
        const names = Object.keys(db.tables).filter(t => !t.startsWith('__tmp_') && !db.tables[t].isTemp);
        return { tables: names.length, rows: names.reduce((s, t) => s + db.tables[t].rowCount, 0) };
    }
    // サイドバーの 1 行。保存待ちがあるかどうかで色と文言を変える。
    // 保存ボタンをモーダルへ移したので、「まだ書けていない変更があるか」は
    // ここだけが伝える情報になる
    // 「いま何列目を書いているか」。保存中だけ数字が入る
    let saveProgressCols = 0;
    let luminaSaveProgressTotal = 0;   // 何列中の何列か。分母の無い数は進み具合にならない
    let saveInFlight = false;
    // 最後に書き終えた時刻。「自動保存されている」ことは書いてあったが、
    // **いつ**書けたのかはどこにも出ていなかった。
    // 30 分作業したあと「最後に保存されたのはいつか」を知る手立てが無い
    let lastSavedAt = null;
    window.luminaNoteSaved = function () { lastSavedAt = new Date(); refreshStorageState(); };

    // 保存状態の行から、保存先と消える条件へ 1 クリックで行けるようにする
    (function bindStorageStateLine() {
        const line = document.getElementById('storageStateLine');
        if (!line || line.tagName !== 'BUTTON') return;
        line.addEventListener('click', () => {
            if (typeof openModal === 'function') openModal('dataModal');
        });
    })();

    function refreshStorageState() {
        const line = document.getElementById('storageStateLine');
        if (!line) return;
        const pending = (typeof hasUnsavedChanges === 'function') && hasUnsavedChanges();
        const dot = line.querySelector('span');
        const text = line.querySelector('span:last-child');
        // トランザクションを開いているあいだ、自動保存は**完全に止まる**
        // （未コミットの状態を永続化しないため）。それは正しいのだが、
        // 画面には何も出ていなかったので、BEGIN のまま何時間か作業して
        // 「自動保存だと思っていたのに何も保存されていない」が起こり得た
        if (db.inTransaction) {
            if (dot) dot.className = 'inline-block w-1.5 h-1.5 rounded-full shrink-0 bg-amber-500';
            if (text) text.textContent = i18nT('トランザクション中（自動保存は止まっています）');
            line.title = i18nT('COMMIT または ROLLBACK までは、このブラウザへ書き込みません。未コミットの状態を残さないためです。');
            return;
        }
        // 実際に書いている最中は、そう出す。
        // 大きい表では 1 秒近く掛かるので、「止まった」と「書いている」を区別できないと困る
        const busy = saveInFlight;
        if (dot) dot.className = `inline-block w-1.5 h-1.5 rounded-full shrink-0 ${busy ? 'bg-blue-500 animate-pulse' : pending ? 'bg-amber-500' : 'bg-green-500'}`;
        if (text) {
            text.textContent = busy
                ? (luminaSaveProgressTotal
                    ? i18nT('保存しています… {0} / {1} 列', saveProgressCols.toLocaleString(), luminaSaveProgressTotal.toLocaleString())
                    : i18nT('保存しています…（{0} 列）', saveProgressCols.toLocaleString()))
                : pending ? i18nT('このブラウザへ保存中…')
                : lastSavedAt ? i18nT('このブラウザへ自動保存 · {0}', lastSavedAt.toLocaleTimeString())
                : i18nT('このブラウザへ自動保存');
        }
        line.title = busy
            ? i18nT('このブラウザ（IndexedDB）へ書き込んでいます。大きい表では少し時間が掛かります。')
            : pending
            ? i18nT('変更を検知しました。まもなくこのブラウザ（IndexedDB）へ書き込みます。Ctrl + S で今すぐ保存できます。')
            : i18nT('変更は 1 秒後にこのブラウザ（IndexedDB）へ自動保存されます。Ctrl + S で今すぐ保存できます。');
    }
    window.refreshStorageState = refreshStorageState;

    // ------------------------------------------------------------------
    // 別のタブが先に保存したときの状態。
    //
    // 消えるトーストで消えない状態を伝えていたので、3 秒後には手掛かりが
    // 画面から消え、そのまま書き込むと 2 つのタブが黙って分かれていた
    // （実測: tab-2 が id 99 を入れた直後に tab-1 が id 98 を入れて、
    //   tab-1 は 98 だけを持つ状態になった）。
    // 帯で出し続け、書き込む前に一度止める
    // ------------------------------------------------------------------
    let staleVersion = null;
    function luminaIsStale() { return staleVersion !== null; }
    window.luminaIsStale = luminaIsStale;

    function renderStaleBar() {
        const bar = document.getElementById('staleBar');
        if (!bar) return;
        if (staleVersion === null) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
        bar.innerHTML = '';
        const msg = document.createElement('span');
        msg.textContent = i18nT('別のタブがこのブラウザのデータを更新しました（v{0}）。いま画面に出ているのは古い写しです。', staleVersion);
        const load = document.createElement('button');
        load.type = 'button';
        load.className = 'shrink-0 border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 px-2 py-1 rounded';
        load.textContent = i18nT('最新を読み込む');
        load.addEventListener('click', () => { const b = document.getElementById('loadIdbBtn'); if (b) b.click(); });
        const keep = document.createElement('button');
        keep.type = 'button';
        keep.className = 'shrink-0 text-amber-800 underline hover:no-underline';
        keep.textContent = i18nT('このまま続ける');
        keep.title = i18nT('読み込まずに続けます。この先の書き込みは、別のタブの変更を含まない状態の上に積まれます。');
        keep.addEventListener('click', () => luminaSetStaleState(null));
        bar.append(msg, load, keep);
        bar.classList.remove('hidden');
    }

    function luminaSetStaleState(version) {
        staleVersion = (typeof version === 'number') ? version : null;
        renderStaleBar();
    }
    window.luminaSetStaleState = luminaSetStaleState;
    window.renderStaleBar = renderStaleBar;

    // 読み込み直したら解消する
    const _loadBtn = document.getElementById('loadIdbBtn');
    if (_loadBtn) _loadBtn.addEventListener('click', () => setTimeout(() => luminaSetStaleState(null), 0));

    // 保存前の変更を抱えたまま閉じようとしたら引き止める。
    //
    // 自動保存は 1 秒後なので、書いた直後に閉じるとその 1 秒が落ちる。
    // トランザクション中は自動保存が**完全に止まる**ので、
    // BEGIN のまま閉じると、その間の作業はまるごと消える。
    // ブラウザは文面を選べない（既定の確認文になる）が、
    // 「本当に閉じるか」を訊くこと自体に意味がある
    window.addEventListener('beforeunload', (e) => {
        if (typeof isTesting !== 'undefined' && isTesting) return;
        const risky = db.inTransaction
            || ((typeof hasUnsavedChanges === 'function') && hasUnsavedChanges());
        if (!risky) return;
        e.preventDefault();
        e.returnValue = '';
    });

    // ストレージ層から進捗を受け取る。列を 1 つ書き終えるごとに呼ばれる
    if (typeof luminaSetSaveProgressHook === 'function') {
        // 置き場は前から (done, total) を渡していたのに、受ける側が done しか
        // 見ていなかった。**分母の無い数は進み具合にならない**（増えているのは
        // 判るが、終わりが近いのかどうかが判らない）
        luminaSetSaveProgressHook((done, total) => {
            saveInFlight = true;
            saveProgressCols = done;
            luminaSaveProgressTotal = Number(total) || 0;
            refreshStorageState();
            // 書き終えたあと「保存しています…」が残らないよう、少し後に戻す
            clearTimeout(window.__luminaSaveDoneTimer);
            window.__luminaSaveDoneTimer = setTimeout(() => {
                saveInFlight = false; saveProgressCols = 0; luminaSaveProgressTotal = 0; refreshStorageState();
            }, 400);
        });
    }

    // ------------------------------------------------------------------
    // 保存領域の使用量・上限・永続化の状態。
    //
    // getStorageInfo() は前からあったが、読んでいたのは LuminaDB.status() だけで
    // 画面には一度も出していなかった。ブラウザ内データベースがいちばん多く
    // 失敗するのは容量なのに、「保存に失敗しました（上限）」で初めて知る形だった。
    //
    // 永続化（navigator.storage.persist）も同じで、要求する経路が JS API にしか
    // 無かった。要求していない領域は、ブラウザが空き容量の都合で**予告なく捨てられる**。
    // 押せる場所を置いて、いまどちらなのかを常に出す
    // ------------------------------------------------------------------
    const fmtBytes = (n) => {
        if (n === null || n === undefined) return '—';
        const u = ['B', 'KB', 'MB', 'GB', 'TB'];
        let i = 0, v = Number(n);
        while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
        return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
    };

    async function refreshStorageQuota() {
        const line = document.getElementById('idbQuotaLine');
        const btn = document.getElementById('persistBtn');
        if (!line) return;
        let info = null;
        try { info = (typeof luminaStorageInfo === 'function') ? await luminaStorageInfo() : null; }
        catch (e) { info = null; }
        if (!info || !info.supported) {
            line.textContent = i18nT('このブラウザは使用量を教えてくれません。');
            if (btn) btn.classList.add('hidden');
            return;
        }
        const pct = info.usagePercent;
        // 「全部書き直しているのか、変わったところだけか」は、保存が遅いときに
        // いちばん知りたいことなのに、数字は saveStats が持っているだけで
        // どこにも出ていなかった。直近 1 回の内訳を添える
        let deltaNote = '';
        try {
            const st = (typeof getSaveStats === 'function') ? getSaveStats() : null;
            if (st && typeof st.written === 'number' && (st.written + st.skipped) > 0) {
                deltaNote = ' ' + (st.full
                    ? i18nT('直近の保存は全 {0} 表を書き直しました。', st.tables)
                    : i18nT('直近の保存は {0} 表中 {1} 表だけを書きました。', st.tables, st.written));
            }
        } catch (e) { /* 保存前なら出さない */ }
        line.textContent = i18nT('保存領域: {0} / {1} を使用（{2}%）。{3}',
            fmtBytes(info.usage), fmtBytes(info.quota), pct === null ? '—' : pct,
            info.persisted ? i18nT('この領域は保持されます。') : i18nT('空き容量が減ると、ブラウザに消される場合があります。'))
            + deltaNote;
        // 8 割を超えたら色を変える（数字だけだと気づかない）。
        // **色が変わっても、次に何をすればよいかは判らなかった**ので、
        // いちばん場所を取っている表を名指しする。行数は表が持っている
        if (pct !== null && pct >= 80) {
            try {
                const big = Object.keys(db.tables)
                    .filter(n => !n.startsWith('__tmp_') && !db.tables[n].isTemp)
                    .map(n => ({ n, rows: db.tables[n].rowCount || 0 }))
                    .sort((a, b) => b.rows - a.rows)
                    .slice(0, 3)
                    .filter(t => t.rows > 0);
                if (big.length) {
                    line.textContent += ' ' + i18nT('大きい表: {0}。要らないものは DROP TABLE で消せます（消す前に「DB ファイル」でバックアップを取ってください）。',
                        big.map(t => i18nT('{0}（{1} 行）', t.n, t.rows.toLocaleString())).join(' · '));
                }
            } catch (e) { /* 数えられなければ数字だけ出す */ }
        }
        line.className = (pct !== null && pct >= 80)
            ? 'text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1'
            : 'text-xs text-gray-500 mt-1';
        if (btn) btn.classList.toggle('hidden', !!info.persisted);
    }
    window.refreshStorageQuota = refreshStorageQuota;

    (function bindPersistButton() {
        const btn = document.getElementById('persistBtn');
        if (!btn) return;
        btn.addEventListener('click', async () => {
            try {
                const granted = (typeof luminaRequestPersistence === 'function') ? await luminaRequestPersistence() : false;
                showToast(granted
                    ? i18nT('この保存領域は保持されるようになりました。')
                    : i18nT('ブラウザが保持を認めませんでした。大事なデータはファイルにも保存してください。'), !granted);
            } catch (e) {
                showToast(i18nT('保持を申請できませんでした: {0}', e.message), true);
            }
            refreshStorageQuota();
        });
    })();

    function refreshStorageInfo() {
        refreshStorageState();
        const line = document.getElementById('idbStatusLine');
        if (line) {
            const { tables, rows } = currentDbScale();
            const st = (typeof getSaveStats === 'function') ? getSaveStats() : null;
            const saved = st && st.tables
                ? i18nT('前回の保存: {0} 表中 {1} 表を書き込み（{2} 表は変更なしで省略）', st.tables, st.written, st.skipped)
                : i18nT('このセッションではまだ手動保存していません（自動保存は動いています）');
            line.textContent = i18nT('いまのデータ: {0} 表 / {1} 行 — {2}', tables, rows.toLocaleString(), saved);
        }
        // 暗号化されているかを必ず出す。
        //
        // 保存は Web Crypto が使えないと黙って平文へ落ちる。落ちるのは
        // 「古い環境」ではなく、README が案内している python -m http.server に
        // 同僚が LAN の IP（http://192.168.x.x）で繋いだとき — つまり
        // 社内で配って使う、いちばん普通の形。画面に出ていなければ気づけない
        const enc = document.getElementById('idbCryptoLine');
        if (enc) {
            const on = (typeof luminaStorageEncrypted === 'function') ? luminaStorageEncrypted() : true;
            enc.textContent = on
                ? i18nT('このブラウザでは保存データを暗号化しています（AES-GCM）。')
                : i18nT('暗号化せずに保存しています。https:// か localhost で開くと暗号化されます。');
            enc.className = on
                ? 'text-xs text-gray-500 mt-1'
                : 'text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1';
        }
        refreshStorageQuota();
        updateFileLabel();
    }
    window.refreshStorageInfo = refreshStorageInfo;

    document.getElementById('saveIdbBtn').addEventListener('click', (e) => {
      runWithBusy(e.currentTarget, i18nT('保存中…'), async () => {
      try {
        await saveDB(db.exportForIDB());
        refreshStorageInfo();
        showToast(i18nT('IndexedDB にデータを保存しました。'));
      } catch (err) {
        showToast(i18nT('保存エラー: {0}', err.message), true);
      }
      });
    });

    document.getElementById('loadIdbBtn').addEventListener('click', (e) => {
      runWithBusy(e.currentTarget, i18nT('読み込み中…'), async () => {
      try {
        const dump = await loadDB();
        if (dump) {
            db.importFromIDB(dump);
            if (typeof luminaNoteSkippedTables === 'function') luminaNoteSkippedTables();
            renderTree();
            refreshStorageInfo();
            showToast(i18nT('IndexedDB からデータを読み込みました。'));
        } else {
            showToast(i18nT('保存されたデータがありません。'), true);
        }
      } catch(err) { showToast(i18nT('読み込みエラー: {0}', err.message), true); }
      });
    });

    // 消える中身を数で並べる。押す前に「これは消してよい量か」を判断できるように
    function renderClearSummary() {
      const box = document.getElementById('clearSummary');
      if (!box) return;
      const tables = Object.keys(db.tables).filter(t => !t.startsWith('__tmp_'));
      const rows = tables.reduce((a, t) => a + (db.tables[t].rowCount || 0), 0);
      const views = Object.keys(db.views || {}).length;
      const saved = (typeof loadSavedQueries === 'function' ? loadSavedQueries() : []).length;
      const hist = (typeof loadQueryHistory === 'function' ? loadQueryHistory() : []).length;
      const items = [
          i18nT('表 {0} 個 · 行 {1} 件', tables.length.toLocaleString(), rows.toLocaleString()),
          i18nT('ビュー {0} 個', views.toLocaleString()),
          i18nT('保存済みクエリ {0} 本 · 履歴 {1} 本', saved.toLocaleString(), hist.toLocaleString())
      ];
      box.innerHTML = '';
      items.forEach(t => { const li = document.createElement('li'); li.textContent = '· ' + t; box.appendChild(li); });
    }
    window.renderClearSummary = renderClearSummary;

    // 初期化の確認に「バックアップ」の段を出す。
    //
    // 実行の取り消し（5 段）は初期化を対象にしていない——全部消したあとに
    // 戻す先が無いからで、そこは変えられない。**取り消せないなら、
    // 消す前にバックアップを取る道をその場に置く**しかない
    function luminaRenderClearBackupLine() {
        const line = document.getElementById('clearBackupLine');
        if (!line) return;
        const rec = (typeof luminaLastBackup === 'function') ? luminaLastBackup() : null;
        if (!rec || !rec.at) {
            line.textContent = i18nT('この操作は取り消せません。バックアップはまだ一度も取っていません。');
            return;
        }
        const days = Math.floor((Date.now() - rec.at) / 86400000);
        line.textContent = i18nT('この操作は取り消せません。最後のバックアップは {0}（{1}）です。',
            new Date(rec.at).toLocaleString(), days <= 0 ? i18nT('今日') : i18nT('{0} 日前', days));
    }
    (function bindClearBackup() {
        const b = document.getElementById('clearBackupBtn');
        if (!b) return;
        b.addEventListener('click', async () => {
            // 消す前の 1 本。ファイル選択を閉じられたら、消さずに戻る
            await saveDbToFile(false);
            luminaRenderClearBackupLine();
        });
    })();

    document.getElementById('clearIdbBtn').addEventListener('click', () => {
      renderClearSummary();
      luminaRenderClearBackupLine();
      openModal('clearConfirmModal');
    });

    document.getElementById('execClearIdbBtn').addEventListener('click', async () => {
      await clearDB();
      db = new DatabaseEngine();
      // エンジンを作り直すと実行時間の上限が既定へ戻るので、画面の設定を貼り直す
      if (typeof reapplyStatementTimeout === 'function') reapplyStatementTimeout();
      currentResultData = null;
      renderTree();
      els.resArea.innerHTML = `<div class="m-auto text-gray-500 text-sm">${i18nT('クエリを実行すると、ここに結果が出ます。')}</div>`;
      showToast(i18nT('このブラウザの保存データ・履歴・保存済みクエリ・パラメータをすべて削除し、初期状態へ戻しました。'));
      closeModal('clearConfirmModal');
    });

    // ファイルを 1 本のヘルパーで落とす（従来は書き出しごとに同じ 5 行を書いていた）
    // text は文字列でも「断片の配列」でもよい。大きなダンプは配列で渡すと
    // 巨大な 1 本の文字列を作らずに済む（Blob は断片をそのまま連結できる）
    function downloadText(text, filename, mime) {
        const blob = new Blob(Array.isArray(text) ? text : [text], { type: `${mime};charset=utf-8;` });
        downloadBlob(blob, filename);
    }

    // Blob を 1 本のファイルとして落とす。書き出しは全部ここを通す。
    //
    // 以前は a.click() の直後に URL.revokeObjectURL(url) を呼んでいた。
    // Chrome は間に合うが、**Firefox は取得が始まる前に URL が失効して
    // 0 バイトのファイルになる**ことがある。README は Firefox / Safari 対応を
    // 謳っている一方、テストはヘッドレス Chrome / Edge しか回していないので、
    // この種の差はテストに映らない。
    // <a> を DOM へ挿してから押し、次のタスクで外して捨てる
    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            try { a.remove(); } catch (e) { /* 既に外れていれば何もしない */ }
            URL.revokeObjectURL(url);
        }, 1000);
    }
    window.luminaDownloadBlob = downloadBlob;

    // ------------------------------------------------------------------
    // ディスク上のファイルとして開く / 保存する（File System Access API）
    //
    // ブラウザ内 DB の弱点は「データがそのブラウザのそのオリジンに閉じている」こと。
    // IndexedDB はサイトデータを消せば消えるし、別の PC へ持って行けない。
    // ファイルハンドルを保持すれば、通常のアプリと同じく「開いて編集して上書き保存」
    // ができ、バックアップも共有も OS 側の道具で扱える。
    // 未対応ブラウザ（Firefox / Safari / file://）ではダウンロード＋ファイル選択に落とす
    // ------------------------------------------------------------------
    const fsSupported = () => typeof window.showSaveFilePicker === 'function'
        && typeof window.showOpenFilePicker === 'function';
    window.luminaFsSupported = fsSupported;

    // 「上書き保存」用に、いま開いているファイルのハンドルを覚えておく
    let currentFileHandle = null;
    window.luminaCurrentFileName = () => (currentFileHandle && currentFileHandle.name) || null;

    const DB_FILE_TYPES = [{
        description: 'LuminaDB database (JSON)',
        accept: { 'application/json': ['.luminadb', '.json'] }
    }];

    function dbFileText() {
        // バックアップ形式（api.js の backup と同じ土台）をそのまま使う。
        // 表・ビュー・トリガー・シーケンス等を含む完全なスナップショット
        return LuminaDB.backup();
    }

    // ------------------------------------------------------------------
    // バックアップ（ファイル）を最後に取ったのはいつか
    //
    // 自動保存は**このブラウザの中だけ**なので、端末が壊れたら一緒に消える。
    // 「ファイルへ出したのがいつか」はどこにも出ていなかったので、
    // 3 か月前のバックアップしか無いことに気づく機会が無かった
    // ------------------------------------------------------------------
    const LUMINA_BACKUP_KEY = 'lumina_last_backup';
    function luminaNoteBackup(what) {
        try {
            localStorage.setItem(LUMINA_BACKUP_KEY, JSON.stringify({ at: Date.now(), what: String(what || '') }));
        } catch (e) { /* 覚えられなくてもバックアップそのものは取れている */ }
        luminaRefreshBackupLine();
    }
    function luminaRefreshBackupLine() {
        const line = document.getElementById('lastBackupLine');
        if (!line) return;
        let rec = null;
        try { rec = JSON.parse(localStorage.getItem(LUMINA_BACKUP_KEY) || 'null'); } catch (e) { rec = null; }
        if (!rec || !rec.at) {
            line.textContent = i18nT('まだバックアップを取っていません。このブラウザの中だけに入っているので、端末が変わると読めません。');
            line.className = 'text-xs text-amber-700 leading-relaxed';
            return;
        }
        const d = new Date(rec.at);
        const days = Math.floor((Date.now() - rec.at) / 86400000);
        line.textContent = i18nT('最後のバックアップ: {0}（{1}）· {2}',
            d.toLocaleString(),
            days <= 0 ? i18nT('今日') : i18nT('{0} 日前', days),
            rec.what || i18nT('ファイルへの保存'));
        line.className = days >= 7 ? 'text-xs text-amber-700 leading-relaxed' : 'text-xs text-gray-500 leading-relaxed';
    }
            window.luminaLastBackup = () => {
        try { return JSON.parse(localStorage.getItem(LUMINA_BACKUP_KEY) || 'null'); } catch (e) { return null; }
    };

    async function saveDbToFile(useExisting) {
        const text = dbFileText();
        if (!fsSupported()) {
            downloadText(text, 'luminadb.luminadb.json', 'application/json');
            showToast(i18nT('このブラウザはファイルへの直接保存に未対応のため、ダウンロードしました。'));
            luminaNoteBackup('luminadb.luminadb.json');
            return { fallback: true };
        }
        try {
            let handle = useExisting ? currentFileHandle : null;
            if (!handle) {
                handle = await window.showSaveFilePicker({
                    suggestedName: 'luminadb.luminadb',
                    types: DB_FILE_TYPES
                });
            }
            const w = await handle.createWritable();
            await w.write(text);
            await w.close();
            currentFileHandle = handle;
            updateFileLabel();
            showToast(i18nT('{0} に保存しました（{1} 文字）。', handle.name, text.length.toLocaleString()));
            luminaNoteBackup(handle.name);
            return { name: handle.name, bytes: text.length };
        } catch (e) {
            // ユーザーがダイアログを閉じただけならエラー扱いにしない
            if (e && e.name === 'AbortError') return { cancelled: true };
            showToast(i18nT('ファイルに保存できませんでした: {0}', e && e.message), true);
            return { error: String(e && e.message) };
        }
    }

    // 落とした / 貼ったバックアップのファイルを読む口。画面のどこへ落としても
    // 同じところへ着くように、ここを外へ出しておく（js/ui/ingest.js が呼ぶ）。
    //
    // 名前付きの関数宣言にすると、素のスクリプトなので**無印のグローバルが 1 つ増える**
    // （lint #17 が数えている）。window へ直に置く
    window.luminaRestoreFromFile = function (file) {
        const reader = new FileReader();
        reader.onload = (ev) => {
            const res = LuminaDB.restoreBackup(ev.target.result);
            if (res && res.error) { showToast(i18nT('読み込めませんでした: {0}', res.error), true); return; }
            renderTree();
            if (typeof reapplyStatementTimeout === 'function') reapplyStatementTimeout();
            showToast(i18nT('{0} を読み込みました。', file.name));
        };
        reader.readAsText(file);
    };

    async function openDbFromFile() {
        const load = (text, name) => {
            const res = LuminaDB.restoreBackup(text);
            if (res && res.error) { showToast(i18nT('読み込めませんでした: {0}', res.error), true); return false; }
            renderTree();
            if (typeof reapplyStatementTimeout === 'function') reapplyStatementTimeout();
            showToast(i18nT('{0} を読み込みました。', name));
            return true;
        };
        if (!fsSupported()) {
            // ファイル選択にフォールバック（ハンドルは持てないので上書き保存はできない）
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.luminadb,.json';
            input.addEventListener('change', () => {
                const f = input.files && input.files[0];
                if (!f) return;
                const r = new FileReader();
                r.onload = () => load(String(r.result), f.name);
                r.readAsText(f);
            });
            input.click();
            return { fallback: true };
        }
        try {
            const [handle] = await window.showOpenFilePicker({ types: DB_FILE_TYPES, multiple: false });
            const file = await handle.getFile();
            const text = await file.text();
            if (!load(text, handle.name)) return { error: 'restore failed' };
            currentFileHandle = handle;
            updateFileLabel();
            return { name: handle.name, bytes: text.length };
        } catch (e) {
            if (e && e.name === 'AbortError') return { cancelled: true };
            showToast(i18nT('ファイルを開けませんでした: {0}', e && e.message), true);
            return { error: String(e && e.message) };
        }
    }

    // 開いているファイル名をサイドバーとモーダルに出し、「上書き保存」の可否を切り替える。
    // 未対応ブラウザでは代わりに何が起きるのかもモーダル側で伝える
    function updateFileLabel() {
        const el = document.getElementById('openFileLabel');
        const saveBtn = document.getElementById('fileSaveBtn');
        if (el) {
            el.textContent = currentFileHandle ? i18nT('ファイル: {0}', currentFileHandle.name) : '';
            el.classList.toggle('hidden', !currentFileHandle);
        }
        if (saveBtn) saveBtn.disabled = !currentFileHandle;
        // ブラウザのタブ名にもファイル名を出す（複数タブの見分けが付くように）
        if (typeof refreshDocumentTitle === 'function') refreshDocumentTitle();
        const name = document.getElementById('openFileName');
        if (name) {
            name.textContent = currentFileHandle
                ? i18nT('開いているファイル: {0}', currentFileHandle.name)
                : i18nT('開いているファイルはありません（「名前を付けて保存」または「開く」から始めます）');
        }
        const note = document.getElementById('fileApiNote');
        if (note) {
            const unsupported = !fsSupported();
            note.classList.toggle('hidden', !unsupported);
            if (unsupported) {
                note.textContent = i18nT('このブラウザ（または file:// で開いた場合）はファイルを直接読み書きできません。')
                    + i18nT('「保存」はダウンロード、「開く」はファイル選択に切り替わります。上書き保存はできないため、毎回新しいファイルになります。');
            }
        }
    }

    window.saveDbToFile = saveDbToFile;
    window.openDbFromFile = openDbFromFile;

    (function initFileButtons() {
        const openBtn = document.getElementById('fileOpenBtn');
        const saveAsBtn = document.getElementById('fileSaveAsBtn');
        const saveBtn = document.getElementById('fileSaveBtn');
        if (openBtn) openBtn.addEventListener('click', () => openDbFromFile());
        if (saveAsBtn) saveAsBtn.addEventListener('click', () => saveDbToFile(false));
        if (saveBtn) saveBtn.addEventListener('click', () => saveDbToFile(true));
        updateFileLabel();
        refreshStorageState();
    })();

    // 保存の 2 つはモーダルを開かずに呼べるようにする（v1.34 でボタンを移したぶんの代替）。
    //   Ctrl + S        … このブラウザ（IndexedDB）へ保存
    //   Ctrl + Shift + S … 開いているファイルへ上書き保存（無ければ名前を付けて保存）
    // ブラウザ既定の「ページを保存」は意味がないので preventDefault する
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        if (e.key.toLowerCase() !== 's') return;
        e.preventDefault();
        if (e.shiftKey) {
            saveDbToFile(!!currentFileHandle);
            return;
        }
        saveDB(db.exportForIDB())
            .then(() => { refreshStorageInfo(); showToast(i18nT('IndexedDB にデータを保存しました。')); })
            .catch(err => showToast(i18nT('保存エラー: {0}', err.message), true));
    });

    // ------------------------------------------------------------------
    // 見本の業務データ
    //
    // 試すためのデータが「ダミー行」しか無く、**数字の羅列**だった。
    // examples/ には受注 600 行・入金 587 行の CSV が置いてあるが、
    // このページは connect-src 'none'（網へ出ない）なので取りに行けない。
    // それはこのページの性質そのものなので、見本のために緩めない。
    //
    // 同じ形のデータを**その場で組み立てる**。file:// でも動き、57KB を
    // 同梱せずに済む。中身の約束は examples/README.md と揃える:
    //   ・受注 600 行 / 入金 587 行
    //   ・入金の無い受注が 13 件
    //   ・金額の合わない受注が 1 件
    // 乱数は種を固定する（毎回同じデータが出る。README の道順が通るように）
    // ------------------------------------------------------------------
    const LUMINA_SAMPLE_REGIONS = ['東京', '大阪', '名古屋', '札幌', '福岡', '仙台'];
    const LUMINA_SAMPLE_CHANNELS = ['店頭', '通販', '代理店'];
    const LUMINA_SAMPLE_PRODUCTS = [
        { code: 'P-1001', name: 'ノートPC', price: 128000 },
        { code: 'P-1002', name: 'モニター', price: 32800 },
        { code: 'P-1003', name: 'キーボード', price: 8900 },
        { code: 'P-1004', name: 'マウス', price: 4200 },
        { code: 'P-1005', name: 'ドック', price: 21500 },
        { code: 'P-1006', name: 'ヘッドセット', price: 15800 }
    ];
    function luminaSampleRows(n) {
        // 線形合同法。種を固定するので、何度押しても同じ表になる
        let seed = 20260301;
        const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
        const pick = (a) => a[Math.floor(rnd() * a.length)];
        const sales = [], pays = [];
        // 入金の無い受注を 13 件、金額の合わない受注を 1 件混ぜる
        const unpaid = new Set();
        while (unpaid.size < 13) unpaid.add(1 + Math.floor(rnd() * n));
        const wrong = 1 + Math.floor(rnd() * n);
        for (let i = 1; i <= n; i++) {
            const p = pick(LUMINA_SAMPLE_PRODUCTS);
            const qty = 1 + Math.floor(rnd() * 10);
            const disc = pick([0, 0, 0, 5, 10]);
            const day = new Date(Date.UTC(2026, 0, 1) + Math.floor(rnd() * 300) * 86400000);
            const iso = (d) => d.toISOString().slice(0, 10);
            const id = 'S-' + String(i).padStart(5, '0');
            sales.push({
                order_id: id, order_date: iso(day), region: pick(LUMINA_SAMPLE_REGIONS),
                channel: pick(LUMINA_SAMPLE_CHANNELS), product_code: p.code, product_name: p.name,
                qty, unit_price: p.price, discount_pct: disc
            });
            if (unpaid.has(i)) continue;
            const amount = Math.round(qty * p.price * (100 - disc) / 100);
            pays.push({
                order_id: id,
                paid_date: iso(new Date(day.getTime() + (10 + Math.floor(rnd() * 40)) * 86400000)),
                // 1 件だけわざと合わない（突き合わせて見つける、までが見本）
                paid_amount: i === wrong ? amount - 1000 : amount
            });
        }
        return { sales, pays };
    }
    function luminaLoadSampleData() {
        const info = document.getElementById('sampleDataInfo');
        const say = (t, bad) => {
            if (info) { info.textContent = t; info.className = 'text-xs ' + (bad ? 'text-amber-700' : 'text-gray-500'); }
        };
        const { sales, pays } = luminaSampleRows(600);
        const steps = [
            'DROP TABLE IF EXISTS sales',
            'DROP TABLE IF EXISTS payments',
            'CREATE TABLE sales (order_id TEXT PRIMARY KEY, order_date DATE, region TEXT, channel TEXT,'
                + ' product_code TEXT, product_name TEXT, qty INTEGER, unit_price INTEGER, discount_pct INTEGER)',
            'CREATE TABLE payments (order_id TEXT PRIMARY KEY, paid_date DATE, paid_amount INTEGER)'
        ];
        for (const sql of steps) {
            const r = db.executeQuery(sql);
            if (r.error) { say(i18nT('{0} を取り込めませんでした: {1}', 'sales / payments', r.error), true); return { error: r.error }; }
        }
        const a = LuminaDB.insert('sales', sales);
        if (a.error) { say(i18nT('{0} を取り込めませんでした: {1}', 'sales', a.error), true); return { error: a.error }; }
        const b = LuminaDB.insert('payments', pays);
        if (b.error) { say(i18nT('{0} を取り込めませんでした: {1}', 'payments', b.error), true); return { error: b.error }; }
        if (typeof renderTree === 'function') renderTree();
        if (typeof luminaFlashTable === 'function') luminaFlashTable('sales');
        if (typeof triggerAutoSave === 'function') triggerAutoSave();
        const done = `sales ${sales.length.toLocaleString()} · payments ${pays.length.toLocaleString()}`;
        say(i18nT('入れました: {0}', done));
        if (typeof showToast === 'function') showToast(i18nT('見本データを入れました（{0}）。', done));
        return { sales: sales.length, payments: pays.length };
    }
    (function bindSampleData() {
        const b = document.getElementById('loadSampleDataBtn');
        if (b) b.addEventListener('click', () => luminaLoadSampleData());
    })();

    // 取り込み結果をモーダル内に出す。従来は件数だけをトーストで流していたため、
    // 「何件か失敗した」ことは判っても、どの文がなぜ落ちたのかを追えなかった
    function showImportLog(lines, isError) {
        const box = document.getElementById('dataImportLog');
        if (!box) return;
        box.classList.remove('hidden');
        box.className = `text-xs border rounded p-3 max-h-40 overflow-y-auto font-mono ${
            isError ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-800'}`;
        // XSS対策: SQL とエラーはファイル由来なので必ずエスケープする
        box.innerHTML = lines.map(l => `<div class="whitespace-pre-wrap break-all">${escapeHtml(l)}</div>`).join('');
    }
    function clearImportLog() {
        const box = document.getElementById('dataImportLog');
        if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
    }

    document.getElementById('exportSqlBtn').addEventListener('click', (e) => {
      runWithBusy(e.currentTarget, i18nT('書き出し中…'), () => {
        // 断片のまま Blob へ渡す（20 万行のダンプで 5.5MB の文字列を作らない）
        const parts = db.exportSQLParts();
        downloadText(parts, 'luminadb_export.sql', 'text/sql');
        let sqlLen = 0;
        for (const p of parts) sqlLen += p.length;
        const info = document.getElementById('exportSqlInfo');
        const tables = Object.keys(db.tables).filter(t => !t.startsWith('__tmp_') && !db.tables[t].isTemp).length;
        if (info) info.textContent = i18nT('{0} 表 / {1} 文字を luminadb_export.sql として保存しました。', tables, sqlLen.toLocaleString());
        showToast(i18nT('SQL ダンプを書き出しました（{0} 表）。', tables));
        luminaNoteBackup('luminadb_export.sql');
      });
    });

    // 全テーブルを JSON で書き出す（結果セットではなくデータベース全体）
    const exportJsonAllBtn = document.getElementById('exportJsonAllBtn');
    if (exportJsonAllBtn) exportJsonAllBtn.addEventListener('click', (e) => {
      runWithBusy(e.currentTarget, i18nT('書き出し中…'), () => {
        const out = {};
        Object.keys(db.tables).forEach(t => {
            if (t.startsWith('__tmp_') || db.tables[t].isTemp) return;
            const r = db.executeQuery(`SELECT * FROM ${t}`);
            out[t] = r.error ? { __error: r.error } : r.data;
        });
        const names = Object.keys(out);
        if (names.length === 0) { showToast(i18nT('書き出せる表がありません。'), true); return; }
        downloadText(JSON.stringify(out, null, 2), 'luminadb_export.json', 'application/json');
        showToast(i18nT('{0} 表を JSON として書き出しました。', names.length));
      });
    });

    document.getElementById('importSqlBtn').addEventListener('click', () => {
        document.getElementById('sqlFileInput').click();
    });

    // SQL テキストを取り込む。ファイル選択とドラッグ&ドロップの共通経路
    function runSqlImport(text, label) {
        try {
            const statements = splitSqlStatements(text);
            let successCount = 0;
            const failures = [];
            statements.forEach(stmt => {
                const res = db.executeQuery(stmt);
                if (res.error) failures.push({ sql: stmt, error: res.error });
                else successCount++;
            });

            renderTree();
            if (failures.length === 0) {
                showImportLog([i18nT('{0}: {1} 件の SQL 文をすべて実行しました。', label, successCount)], false);
                showToast(i18nT('{0} 件の SQL 文を実行しました。', successCount));
            } else {
                // 失敗した文は「何行目のどの文がなぜ落ちたか」まで出す（最大 20 件）
                const head = i18nT('{0}: {1} / {2} 件成功、{3} 件失敗', label, successCount, statements.length, failures.length);
                const lines = [head].concat(
                    failures.slice(0, 20).map(f => `✕ ${f.sql.replace(/\s+/g, ' ').slice(0, 100)}\n   → ${f.error}`)
                );
                if (failures.length > 20) lines.push(i18nT('… 他 {0} 件', failures.length - 20));
                showImportLog(lines, true);
                showToast(i18nT('{0} 件の SQL 文が失敗しました（詳細はモーダル内）。', failures.length), true);
            }
            if (successCount > 0) triggerAutoSave();
            return { successCount, failed: failures.length };
        } catch (err) {
            showImportLog([i18nT('SQL の取り込みに失敗しました: {0}', err.message)], true);
            showToast(i18nT('SQL の取り込みに失敗しました: {0}', err.message), true);
            return { successCount: 0, failed: 1 };
        }
    }

    document.getElementById('sqlFileInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => runSqlImport(event.target.result, file.name);
        reader.readAsText(file);
        e.target.value = '';
    });

    document.getElementById('generateBtn').addEventListener('click', (e) => {
       runWithBusy(e.currentTarget, i18nT('生成中…'), () => {
       const tbl = document.getElementById('genTableSelect').value;
       const inputVal = parseInt(document.getElementById('genRowCount').value, 10);
       const count = isNaN(inputVal) || inputVal < 1 ? 10000 : inputVal;

       try {
           const before = db.tables[tbl] ? db.tables[tbl].rowCount : 0;
           const generatedCount = db.generateDummyData(tbl, count);
           renderTree();
           // 「{0}行」と詰まっていたので、他の文言に合わせて空ける
           showToast(i18nT('{0} 行のデータを {1} に追加しました（{2} → {3} 行）。',
               generatedCount.toLocaleString(), tbl,
               before.toLocaleString(), (before + generatedCount).toLocaleString()), false, {
               // 混ぜたダミー行だけを取り消せるようにする。
               // 既定は「users に 10,000 行」なので、初めて触った人が
               // 眺めていたサンプルが 1 クリックで埋まっていた
               label: i18nT('元に戻す'),
               fn: () => {
                   const back = db.executeQuery(`DELETE FROM ${tbl} WHERE __rowid__ > ${before}`);
                   if (back && back.error) {
                       showToast(i18nT('戻せませんでした: {0}', back.error), true);
                       return;
                   }
                   renderTree(); triggerAutoSave();
                   showToast(i18nT('足したダミー行を取り消しました。'));
               }
           });
           triggerAutoSave();
       } catch (err) {
           showToast(i18nT('データ生成失敗: {0}', err.message), true);
       }
       closeModal('dataModal');
       });
    });

    // CSV の取り込みは csv-import.js（取り込み画面）が受け持つ。
    // ここには入口だけを置く: ファイルを選んだら、読まずにそのまま渡す。
    // 以前はこの画面が readAsText で直接読んでいたが、符号化を指定できないので
    // Excel が書く Shift_JIS の CSV が黙って文字化けしたまま表になっていた
    (function initCsvEntry() {
        const btn = document.getElementById('csvChooseBtn');
        const input = document.getElementById('csvFileInput');
        if (!btn || !input) return;
        btn.addEventListener('click', () => { clearImportLog(); input.click(); });
        input.addEventListener('change', () => {
            const file = input.files && input.files[0];
            input.value = '';   // 同じファイルを続けて選び直せるように
            if (file && typeof openCsvImport === 'function') openCsvImport(file);
        });
    })();

    // ============================================================================
    // ドラッグ&ドロップ取り込み（.sql / .csv）
    // ファイル選択ダイアログを開かずに済ませるための入口。拡張子で経路を振り分ける
    // ============================================================================
    (function initDropZone() {
        const zone = document.getElementById('dataDropZone');
        if (!zone) return;
        const hot = (on) => {
            zone.classList.toggle('border-blue-400', on);
            zone.classList.toggle('bg-blue-50', on);
        };
        ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, (e) => {
            e.preventDefault(); e.stopPropagation(); hot(true);
        }));
        ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, (e) => {
            e.preventDefault(); e.stopPropagation(); hot(false);
        }));
        zone.addEventListener('drop', (e) => {
            const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (!file) return;
            clearImportLog();
            // CSV は取り込み画面（プレビュー）へ回す。ここで直接読むと
            // 文字コードを UTF-8 に決め打ちすることになり、Shift_JIS の
            // ファイルが黙って文字化けしたまま表になる
            if (/\.(csv|tsv|txt)$/i.test(file.name) && typeof openCsvImport === 'function') {
                openCsvImport(file);
                return;
            }
            const reader = new FileReader();
            reader.onload = (ev) => runSqlImport(ev.target.result, file.name);
            reader.readAsText(file);
        });
    })();

    // 書き出し対象の行。画面に絞り込みが掛かっているときは「見えている行」を出す
    // （従来は常に絞り込み前の全行を書き出しており、画面と食い違っていた）
    function exportRows() {
        if (typeof filteredResultData === 'function') {
            const f = filteredResultData();
            if (Array.isArray(f)) return f;
        }
        return currentResultData || [];
    }

    // 表計算の数式として実行されうるセルか。
    //
    // `=` `+` `-` `@` タブ 復帰 で始まる**文字列**は、Excel / Google スプレッドシート /
    // LibreOffice が数式として評価する。README は「Excel が書いた CSV を取り込む」用途を
    // 看板にしている＝**書き出した先も Excel** なので、利用者のデータに `=1+1` や
    // `=HYPERLINK(...)` が入っていれば、開いた人の環境でそれが走る。
    //
    // 数値そのもの（-5 や 0.3）と、数値に見える文字列は**除く**。ここを分けないと
    // 負数が全部テキスト扱いになり、書き出した表で合計が取れなくなる
    // ——数式を止めるつもりでデータを壊しては本末転倒
    function csvNeedsFormulaGuard(v, s) {
        if (typeof v === 'number' || typeof v === 'boolean') return false;
        if (!/^[=+\-@\t\r]/.test(s)) return false;
        // '-5' '+3.5' '-1e10' のような素の数値表記は数式ではない
        if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) return false;
        return true;
    }

    // RFC 4180: 引用符が要るのは 区切り文字 / 引用符 / 改行 を含むときだけ。
    // NULL は「引用符なしの空欄」、空文字は `""` として書き分ける（往復で区別が付く）
    // タブ・CR・LF 以外の C0 制御文字。CHAR(0) や CHAR(7) で作れてしまい、
    // CSV へ出すと Excel は NUL でそのセルを切り、ほかの道具は行ごと落とす。
    // 値は書き換えず（勝手に直すほうが危ない）、書き出したあとに何件あったかを言う
    // eslint-disable-next-line no-control-regex
    const CSV_CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
    let csvCtrlCells = 0;
    function csvCell(v) {
        if (v === null || v === undefined) return '';
        let s = String(v);
        if (CSV_CTRL.test(s)) csvCtrlCells++;
        if (csvNeedsFormulaGuard(v, s)) s = '\t' + s;
        return /[",\r\n\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    // CSV の組み立ては行数に比例した同期処理。20 万行 60 列で 6.2MB / 674ms かかり、
    // そのあいだ画面は止まる（保存側は v1.47 で刻んだが、書き出しは手つかずだった）。
    // 5,000 行ごとに一度手を離して、描画とクリックを通す。
    // Blob へ渡す配列は最後にまとめるので、文字列の連結は 1 回で済む
    const CSV_CHUNK_ROWS = 5000;
    async function buildCsvChunks(rows, headers, onProgress) {
        csvCtrlCells = 0;
        const out = [headers.map(csvCell).join(',')];
        for (let i = 0; i < rows.length; i++) {
            out.push(headers.map(h => csvCell(rows[i][h])).join(','));
            if ((i + 1) % CSV_CHUNK_ROWS === 0) {
                if (onProgress) onProgress(i + 1, rows.length);
                await new Promise(r => setTimeout(r, 0));
            }
        }
        return out;
    }

    document.getElementById('exportCsvBtn').addEventListener('click', async () => {
        const rows = exportRows();
        if (!rows || rows.length === 0) return;
        const headers = Object.keys(rows[0]);
        const big = rows.length > CSV_CHUNK_ROWS;
        if (big) showToast(i18nT('{0} 行を CSV にしています…', rows.length.toLocaleString()));
        const csvRows = await buildCsvChunks(rows, headers,
            (done, total) => { if (typeof setProgress === 'function') setProgress(done, total); });
        const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        downloadBlob(blob, `luminadb_export.csv`);
        if (big) showToast(i18nT('{0} 行を CSV へ書き出しました。', rows.length.toLocaleString()));
        if (csvCtrlCells > 0) {
            showToast(i18nT('{0} 個のセルに制御文字（CHAR(0) など）が入っています。Excel はそこでセルを切ります。',
                            csvCtrlCells.toLocaleString()), true);
        }
    });

    // ============================================================================
    // 結果セットを他所へ貼るための書式化（クリップボードへコピー）
    // Markdown 表は課題票やレビューへ、INSERT 文は別のDBへ移す用途
    // ============================================================================
    function resultToMarkdown(rows) {
        const headers = Object.keys(rows[0]);
        // '|' は表の区切りなのでエスケープし、改行はセル内改行の記法へ置き換える
        const cell = (v) => (v === null || v === undefined ? '' : String(v))
            .replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
        const lines = [
            `| ${headers.map(cell).join(' | ')} |`,
            `| ${headers.map(() => '---').join(' | ')} |`
        ];
        rows.forEach(r => lines.push(`| ${headers.map(h => cell(r[h])).join(' | ')} |`));
        return lines.join('\n');
    }

    // 値を SQL リテラルへ。文字列は引用符を二重化して閉じる（インジェクション回避）
    function sqlLiteral(v) {
        if (v === null || v === undefined) return 'NULL';
        if (typeof v === 'number') return isFinite(v) ? String(v) : 'NULL';
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        return `'${String(v).replace(/'/g, "''")}'`;
    }

    function resultToInserts(rows, table) {
        const headers = Object.keys(rows[0]);
        const cols = headers.map(h => String(h).replace(/[^a-zA-Z0-9_]/g, '_')).join(', ');
        return rows.map(r => `INSERT INTO ${table} (${cols}) VALUES (${headers.map(h => sqlLiteral(r[h])).join(', ')});`).join('\n');
    }

    function copyToClipboard(text, label) {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
            showToast(i18nT('このブラウザではクリップボードを利用できません。'), true);
            return;
        }
        navigator.clipboard.writeText(text)
            .then(() => showToast(i18nT('{0} をコピーしました（{1} 文字）。', label, text.length.toLocaleString())))
            .catch(() => showToast(i18nT('クリップボードへのコピーに失敗しました。'), true));
    }

    // 表計算ソフトへそのまま貼れる TSV。値中のタブ・改行は空白へ畳む
    // （TSV には引用の仕組みが無いため、含めると列がずれる）
    function resultToTsv(rows) {
        const headers = Object.keys(rows[0]);
        const cell = (v) => (v === null || v === undefined ? '' : String(v)).replace(/[\t\r\n]+/g, ' ');
        return [headers.map(cell).join('\t')]
            .concat(rows.map(r => headers.map(h => cell(r[h])).join('\t')))
            .join('\n');
    }

    document.getElementById('copyMdBtn').addEventListener('click', () => {
        const rows = exportRows();
        if (!rows || rows.length === 0) return;
        // TSV と INSERT は件数を言うのに、ここだけ「Markdown 表」とだけ言っていた。
        // 何件を持って行ったのかは、貼る前に知りたい
        copyToClipboard(resultToMarkdown(rows), i18nT('Markdown 表 {0} 行', rows.length));
    });

    const copyTsvBtn = document.getElementById('copyTsvBtn');
    if (copyTsvBtn) copyTsvBtn.addEventListener('click', () => {
        const rows = exportRows();
        if (!rows || rows.length === 0) return;
        copyToClipboard(resultToTsv(rows), i18nT('TSV {0} 行', rows.length));
    });

    document.getElementById('copyInsertBtn').addEventListener('click', () => {
        const rows = exportRows();
        if (!rows || rows.length === 0) return;
        // 基底表が判っていればその名前を、判らなければ汎用の名前を使う
        const table = (typeof editContext !== 'undefined' && editContext.editable) ? editContext.table : 'target_table';
        copyToClipboard(resultToInserts(rows, table), i18nT('INSERT 文 {0} 件', rows.length));
    });

    // 結果セットを JSON ファイルとしてダウンロードする（行オブジェクトの配列 / 整形出力）
    document.getElementById('exportJsonBtn').addEventListener('click', () => {
        const rows = exportRows();
        if (!rows || rows.length === 0) return;
        const json = JSON.stringify(rows, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
        downloadBlob(blob, `luminadb_export.json`);
    });
