    // ============================================================================
    // [Ingest] - 画面のどこへでも落とせる / 貼り付けられる入口
    //
    // データを持っている人が最初にやる動作は 2 つで、どちらも受け口が無かった。
    //
    //   1. **ファイルを画面へ落とす**
    //      落とせる場所は「データ — 保存 / 読み込み / 入出力」を開いて、
    //      さらに「読み込み」タブへ切り替えた先の破線の枠だけだった
    //      （`#dataDropZone`）。**その画面へ辿り着くには、落とせることを
    //      先に知っている必要がある**——順番が逆になっている。
    //
    //   2. **表計算からコピーして貼る**
    //      Excel / Google スプレッドシートで範囲を選んでコピーすると、
    //      クリップボードにはタブ区切りのテキストが入る。受け口が無かったので、
    //      いったんファイルへ保存してから読み込ませるしかなかった。
    //
    // どちらも既存の取り込み画面（文字コードと列の割り当てを見せる画面）へ
    // 渡すだけにする。**ここで直接読まない**——UTF-8 決め打ちで読むと
    // Excel が書いた Shift_JIS が黙って文字化けしたまま表になる。
    // ============================================================================
    (function initGlobalIngest() {

        // --- 落としたものをどこへ渡すか（既存の経路を使う） -------------------
        function routeFile(file) {
            if (!file) return;
            if (typeof clearImportLog === 'function') clearImportLog();
            // Excel のブックはそのままでは読めない。拡張子で判って言う。
            // 黙って何も起きないのがいちばん困る
            if (/\.(xlsx|xls|xlsm|numbers|ods)$/i.test(file.name)) {
                if (typeof showToast === 'function') {
                    showToast(i18nT('{0} はそのままでは読めません。表計算で「CSV（コンマ区切り）」として保存し直してから落としてください。',
                        file.name.replace(/^.*\./, '.')), true);
                }
                return;
            }
            if (/\.(csv|tsv|txt)$/i.test(file.name) && typeof openCsvImport === 'function') {
                openCsvImport(file);
                return;
            }
            if (/\.(sql)$/i.test(file.name)) {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    if (typeof openModal === 'function') openModal('dataModal');
                    if (typeof runSqlImport === 'function') runSqlImport(ev.target.result, file.name);
                };
                reader.readAsText(file);
                return;
            }
            // バックアップのファイル（.lumina / .json）は復元の経路へ
            if (/\.(lumina|json)$/i.test(file.name) && typeof luminaRestoreFromFile === 'function') {
                luminaRestoreFromFile(file);
                return;
            }
            if (typeof showToast === 'function') {
                showToast(i18nT('{0} は読めません。CSV / TSV / SQL のファイルを落としてください。', file.name), true);
            }
        }

        // --- 画面全体で受ける ------------------------------------------------
        // 覆いは**落としている最中だけ**出す。常時置くと、下にあるものが
        // 押せなくなる（pointer-events を切っても、覆いが在ること自体が邪魔）
        const overlay = document.getElementById('dropOverlay');
        let depth = 0;   // dragenter / dragleave は子要素をまたぐたびに飛ぶので数える

        const hasFiles = (e) => {
            const dt = e.dataTransfer;
            if (!dt) return false;
            if (dt.types && [...dt.types].includes('Files')) return true;
            return !!(dt.files && dt.files.length);
        };
        const show = (on) => { if (overlay) overlay.classList.toggle('hidden', !on); };

        window.addEventListener('dragenter', (e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            depth++; show(true);
        });
        window.addEventListener('dragover', (e) => {
            if (!hasFiles(e)) return;
            // これを止めないと、ブラウザが**ファイルを開いて画面を置き換える**
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        });
        window.addEventListener('dragleave', (e) => {
            if (!hasFiles(e)) return;
            depth = Math.max(0, depth - 1);
            if (depth === 0) show(false);
        });
        window.addEventListener('drop', (e) => {
            // **中身を見る前に数え直しを終える**。
            // ここで早く帰ると、dragenter で数えたぶんが残り、
            // 次にドラッグしたときに覆いが消えなくなる（落とすのは、
            // 中身が何であれドラッグの終わり）
            depth = 0; show(false);
            if (!hasFiles(e)) return;
            e.preventDefault();
            const f = e.dataTransfer.files && e.dataTransfer.files[0];
            routeFile(f);
        });

        // --- 貼り付けで受ける ------------------------------------------------
        // 表計算からのコピーはタブ区切り。**入力欄にいるときは受けない**
        // （エディタへ SQL を貼る、検索欄へ語を貼る、が本来の動作）
        const EDITABLE = /^(INPUT|TEXTAREA|SELECT)$/;
        function inEditable(el) {
            if (!el) return false;
            if (EDITABLE.test(el.tagName)) return true;
            return !!(el.isContentEditable);
        }
        // 表として受けてよい形か。少なくとも 2 行あり、区切りで 2 列以上に割れること。
        // ここが緩いと、ただの文章を貼っただけで取り込み画面が開く
        function looksLikeTable(text) {
            const s = String(text || '');
            if (s.length < 4 || s.length > 20 * 1024 * 1024) return false;
            const lines = s.replace(/\r\n/g, '\n').split('\n').filter(l => l !== '');
            if (lines.length < 2) return false;
            const delim = (typeof LuminaDB !== 'undefined' && LuminaDB._detectCsvDelimiter)
                ? LuminaDB._detectCsvDelimiter(s) : ',';
            const head = lines[0].split(delim).length;
            if (head < 2) return false;
            // 本文の過半数が見出しと同じ列数であること（判定は取り込み側と同じ考え方）
            const body = lines.slice(1, 20);
            const agree = body.filter(l => l.split(delim).length === head).length;
            return agree * 2 > body.length;
        }

        document.addEventListener('paste', (e) => {
            if (inEditable(document.activeElement)) return;
            // モーダルが開いているときは、そちらの操作を邪魔しない
            if (document.querySelector('[role="dialog"][aria-modal="true"]:not(.hidden)')) return;
            const cd = e.clipboardData;
            if (!cd) return;
            // ファイルそのものを貼った場合（スクリーンショット等ではなく CSV）
            const f = cd.files && cd.files[0];
            if (f && /\.(csv|tsv|txt|sql)$/i.test(f.name)) { e.preventDefault(); routeFile(f); return; }
            const text = cd.getData('text/plain');
            if (!looksLikeTable(text)) return;
            e.preventDefault();
            if (typeof openCsvImport === 'function') {
                // File として渡す（取り込み画面はファイルを受ける作りなので、
                // 貼り付けだけのために別経路を作らない）
                const name = i18nT('貼り付けたデータ') + '.csv';
                const file = new File([text], name, { type: 'text/csv' });
                openCsvImport(file);
                if (typeof showToast === 'function') {
                    showToast(i18nT('貼り付けた内容を取り込み画面で開きました。列名と型を確かめてから取り込んでください。'), false);
                }
            }
        });

        // 検査から呼べるようにしておく（貼り付けの判定だけを試したいことがある）
        window.luminaLooksLikeTable = looksLikeTable;
        window.luminaRouteDroppedFile = routeFile;
    })();
