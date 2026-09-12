    // ============================================================================
    // [Main] - 起動時の自動読み込み / ヘッドレステストランナー用フック
    // ============================================================================

    // ?autotest=1 付きで開かれた場合は、保存データを読み込まずに全テストを実行し、
    // 結果 JSON を #autotest-result へ書き出す。ヘッドレスブラウザ（--dump-dom）が
    // これを回収して CI 的に pass/fail を判定する。通常起動には一切影響しない。
    (function bootstrap() {
        const isAutoTest = (typeof location !== 'undefined') && /[?&]autotest=1\b/.test(location.search || '');

        // 表示言語を適用する（既定は日本語。選択は localStorage に残る）。
        // 画面を組み立てる前に一度当てておかないと、英語表示のまま開いても
        // 最初の 1 フレームだけ日本語が見えてしまう
        if (typeof initI18n === 'function') initI18n();

        if (isAutoTest) {
            (async function runAutoTest() {
                const el = document.createElement('pre');
                el.id = 'autotest-result';
                document.body.appendChild(el);
                // DOM ダンプ時の HTML エスケープで壊れないよう base64 で書き出す
                const write = (obj) => {
                    const json = JSON.stringify(obj);
                    el.textContent = 'AUTOTEST_B64:' + btoa(unescape(encodeURIComponent(json)));
                };
                try {
                    // テストは静的に読み込まれていないので、ここで取り寄せる
                    await loadTestSuites();
                    await runTestSuite();
                    const data = (typeof currentResultData !== 'undefined' && currentResultData) ? currentResultData : [];
                    const fails = data.filter(r => r.Status !== 'PASS');
                    write({
                        ok: fails.length === 0,
                        version: (typeof LUMINA_VERSION !== 'undefined' ? LUMINA_VERSION : '?'),
                        total: data.length,
                        pass: data.length - fails.length,
                        fails: fails.map(f => ({ name: f.TestName, error: f.Error })).slice(0, 100)
                    });
                } catch (e) {
                    write({ ok: false, error: String((e && e.message) || e) });
                }
            })();
            return;
        }

        // 起動の合図。ここまで来ればエンジンも画面も動く
        (function bootDone() {
            const l = document.getElementById('bootLoading');
            const r = document.getElementById('bootReady');
            if (l) l.classList.add('hidden');
            if (r) r.classList.remove('hidden');
            // 結果領域は data-i18n-skip。この 2 文だけ手で当て直す（英語で開いたとき用）
            if (typeof luminaSyncBootText === 'function') luminaSyncBootText();
        })();

        (async function autoLoad() {
            try {
                const dump = await loadDB();
                if (dump) {
                    db.importFromIDB(dump);
                    // 名前が使えない表は載らない。黙って消さずに知らせる
                    if (typeof luminaNoteSkippedTables === 'function') luminaNoteSkippedTables();
                    renderTree();
                    // 読み込んだことは状態表示（サイドバー）とコンソールが言う。
                    // 結果領域は「次に何をするか」の場所なので、
                    // 前回の読み込み結果でその案内を潰さない
                    // （英語のままだったこともあり、日本語の画面に 1 文だけ英語が出ていた）
                    logToConsole('info', i18nT('前回の続きを読み込みました'),
                        i18nT('{0} 表 · {1} 行', Object.keys(db.tables).length,
                              Object.values(db.tables).reduce((a, t) => a + (t.rowCount || 0), 0).toLocaleString()));
                }
            } catch (e) {
                console.error("Auto-load error:", e);
                // 復号失敗などをユーザーへ通知する（黙って初期データで起動すると気づけないため）
                if (typeof showToast === 'function') showToast(i18nT('自動読み込みに失敗しました: {0}', e.message), true);
            }
            // 共有リンク（#sql=...）は保存データを読んだ**後**に取り込む。
            // 先に入れると、復元されたエディタタブに上書きされて消える。
            // 読み込みが転んでも取り込みは行う（クエリだけは渡ってほしい）ので try の外に置く
            try {
                if (typeof luminaConsumeShareLink === 'function') luminaConsumeShareLink();
            } catch (e) { console.error('Share link error:', e); }
        })();
    })();
