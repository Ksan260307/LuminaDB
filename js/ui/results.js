    // ============================================================================
    // [Results] - 結果テーブルの描画 / ソート / 無限スクロール
    // ============================================================================
    let currentDisplayOffset = 0;
    // 1 回に足す行数。
    // 50 行だと 1,000 行見るのに 20 回、上限（2 万行）まで 400 回の
    // 「下端まで送る」が要る。描画そのものは 500 行でも 1 フレームに収まるので、
    // 最初のひと塊だけ小さく、そのあとは大きく足す
    const CHUNK_SIZE = 500;
    const FIRST_CHUNK = 50;      // 最初の描画は速さを優先して小さく
    // 1 つの結果に対して DOM へ並べる行数の上限。
    //
    // 表示件数に「All」があり、下までスクロールすると 50 行ずつ足し続ける。
    // 50 万行の結果でそれを続けると、行を捨てる仕組みが無いので DOM が
    // 50 万行ぶん積み上がり、タブが落ちる。上限を置いて、
    // 「ここから先は書き出して見てください」と言うほうが正直
    const MAX_RENDERED_ROWS = 20000;

    // 結果の列に添える読み仮のラベル（列名 -> 表示したい文字）。
    //
    // LuminaDB の識別子は [A-Za-z0-9_] なので、`東京` を列の別名にはできない。
    // クロス集計はそのせいで `v / v_2 / v_3` という読めない見出しを作っていた。
    // 組み立てた側がここへ「本当の値」を預け、見出しの下に出す。
    // 別のクエリを流した時点で捨てる（前の結果のラベルが残ると誤読になる）
    // ラベルは「どの SQL のためのものか」と一緒に覚える。実行の順番に依存させず、
    // 別のクエリを流したら自動的に外れるようにするため
    let resultColumnLabels = Object.create(null);
    let resultColumnLabelsFor = null;
    function setResultColumnLabels(map, forSql) {
        resultColumnLabels = Object.create(null);
        if (map) for (const k in map) resultColumnLabels[k] = map[k];
        resultColumnLabelsFor = forSql === undefined ? null : String(forSql).trim();
    }
    function clearResultColumnLabels() { resultColumnLabels = Object.create(null); resultColumnLabelsFor = null; }
    // いまの結果に対して有効なラベルだけを返す
    function activeColumnLabels() {
        if (resultColumnLabelsFor === null) return resultColumnLabels;
        const now = (els.query && els.query.value ? String(els.query.value) : '').trim();
        return now === resultColumnLabelsFor ? resultColumnLabels : null;
    }
    window.luminaSetResultColumnLabels = setResultColumnLabels;
    window.luminaClearResultColumnLabels = clearResultColumnLabels;

    // --- Interactive Sorting ---
    // 列見出しは tabindex="0" + role="button" の th。
    // 以前は素の th に cursor-pointer を当てただけで、並べ替えは
    // マウス専用だった（キーボードでは到達も実行もできない）
    // 実行計画のように「順序そのものが意味」の結果では並べ替えを封じる。
    // 見出しの側は data-nosort="1" を持っている
    function sortDisabled(col) {
        const th = els.resArea.querySelector(`th[data-col="${CSS.escape(String(col))}"]`);
        return !!(th && th.dataset.nosort === '1');
    }

    function sortByColumn(col) {
        if (sortDisabled(col)) return;
        if (!col || !currentResultData || currentResultData.length === 0) return;
        if (currentSort.col === col) {
            currentSort.asc = !currentSort.asc;
        } else {
            currentSort.col = col;
            currentSort.asc = true;
        }

        currentResultData.sort((a, b) => {
            let va = a[col]; let vb = b[col];
            if (va === vb) return 0;
            if (va === null || va === undefined) return currentSort.asc ? 1 : -1;
            if (vb === null || vb === undefined) return currentSort.asc ? -1 : 1;
            if (va < vb) return currentSort.asc ? -1 : 1;
            return currentSort.asc ? 1 : -1;
        });

        // 並べ替えで行の位置が変わるので選択を解除する。
        // 解除しないと「− Row」が選んだのとは別の行を削除する（データ破壊）
        clearRowSelection();
        renderDisplay(true);
        // 描き直しでフォーカスが飛ぶので、同じ列の見出しへ戻す。
        // 列名は任意の文字を含みうるので、属性セレクタを組み立てずに走査して照合する
        const again = [...els.resArea.querySelectorAll('th[data-col]')]
            .find(th => th.dataset.col === col);
        if (again) { try { again.focus(); } catch (e) { /* 消えていれば何もしない */ } }
    }

    els.resArea.addEventListener('click', (e) => {
        // 見出しの中に「列の要約」ボタンと幅つまみを置いたので、
        // それを押したときまで並べ替えてしまわないよう先に除ける
        if (e.target.closest('.col-menu-btn') || e.target.closest('.col-resizer')) return;
        const th = e.target.closest('th[data-col]');
        if (th) sortByColumn(th.dataset.col);
    });
    // Enter / Space で並べ替える（見出しは role="button" として宣言している）
    els.resArea.addEventListener('keydown', (e) => {
        const el = e.target.closest && e.target.closest('th[data-col], td[data-r]');
        if (!el) return;
        // 列見出し: Enter / Space で並べ替え、Alt+↓ で要約、Shift+←→ で列幅。
        //
        // 幅つまみと要約ボタンを見出しの中に置いたが、どちらも**見出しから直接
        // 操作できるようにする**。つまみを tabindex にすると 1 列あたりの
        // タブ位置が 3 つになり、40 列の結果で 120 回 Tab を押すことになる
        if (el.tagName === 'TH') {
            const col = el.dataset.col;
            if (e.altKey && e.key === 'ArrowDown') {
                e.preventDefault();
                const b = el.querySelector('.col-menu-btn');
                if (b) openColStats(col, b);
                return;
            }
            if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home')) {
                e.preventDefault();
                if (e.key === 'Home') delete resultColWidths[col];
                else {
                    const cur = resultColWidths[col] || Math.round(el.getBoundingClientRect().width);
                    resultColWidths[col] = Math.max(COL_MIN_W, Math.min(COL_MAX_W,
                        cur + (e.key === 'ArrowRight' ? 16 : -16)));
                }
                applyResultColWidths(currentResultData && currentResultData[0] ? Object.keys(currentResultData[0]) : []);
                luminaSaveColWidths();
                return;
            }
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            sortByColumn(col);
            return;
        }
        // データセル: 矢印で移動 / Enter で値の詳細 / F2 で編集。
        // クリックとダブルクリックしか入口が無く、キーボードだけでは
        // 値を読むことも直すこともできなかった
        const moveTo = (r, c) => {
            const next = els.resArea.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
            if (next) { e.preventDefault(); next.focus(); }
        };
        const r = Number(el.dataset.r), c = Number(el.dataset.c);
        // 描かれている範囲の端。2 万行を矢印だけで渡らせない
        const lastCol = () => {
            const row = el.parentElement.querySelectorAll('td[data-c]');
            return row.length ? Number(row[row.length - 1].dataset.c) : c;
        };
        const lastRow = () => {
            const cells = els.resArea.querySelectorAll(`td[data-c="${c}"]`);
            return cells.length ? Number(cells[cells.length - 1].dataset.r) : r;
        };
        const PAGE = 20;
        if (e.key === 'ArrowRight') return moveTo(r, c + 1);
        if (e.key === 'ArrowLeft')  return moveTo(r, c - 1);
        if (e.key === 'ArrowDown')  return moveTo(r + 1, c);
        if (e.key === 'ArrowUp')    return moveTo(r - 1, c);
        // 表計算と同じ割り当て。Ctrl 付きは表の隅へ
        if (e.key === 'Home')     return e.ctrlKey ? moveTo(0, 0) : moveTo(r, 0);
        if (e.key === 'End')      return e.ctrlKey ? moveTo(lastRow(), lastCol()) : moveTo(r, lastCol());
        if (e.key === 'PageDown') return moveTo(Math.min(r + PAGE, lastRow()), c);
        if (e.key === 'PageUp')   return moveTo(Math.max(r - PAGE, 0), c);
        // Ctrl+A は「いま描かれている範囲を全部選ぶ」。
        // コピーの前段でいちばん使うのに、何も起きなかった
        if (e.key === 'a' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            setCellSelection({ r1: 0, c1: 0, r2: lastRow(), c2: lastCol() });
            return;
        }
        if (e.key === 'F2') { e.preventDefault(); beginCellEdit(el); return; }
        if (e.key === 'Enter') {
            e.preventDefault();
            const rows = filteredResultData();
            const row = rows[r];
            if (!row) return;
            const col = Object.keys(row)[c];
            openCellModal(col, row[col]);
        }
    });

    // 行の選択を解除する。表示順が変わる操作（並べ替え・絞り込み・再実行）の直後に
    // 必ず呼ぶこと。選択は「絞り込み後の配列の添字」なので、順序が変われば別の行を指す
    function clearRowSelection() {
        selectedRowIdx = null;
        // セルの範囲選択も一緒に捨てる。選択は「絞り込み後の添字」なので、
        // 並び順が変わると囲んだはずの範囲が別の行を指す
        if (typeof clearCellSelection === 'function') clearCellSelection();
        if (typeof setRowActionsEnabled === 'function') setRowActionsEnabled();
    }

    // 絞り込み後の行配列を返す。どの列でも部分一致（大文字小文字を無視）すれば残す。
    // 商用DBクライアントのグリッドフィルタと同じ「まず全部取ってから目で探す」用途
    // 大文字と小文字を区別するか。エディタの検索には切り替えがあるのに、
    // 結果の絞り込みには無く、`ID` と `id` を撃ち分けられなかった
    let resultFilterCase = false;

    function filteredResultData() {
        if (!currentResultData) return currentResultData;
        const raw = resultFilter.trim();
        if (raw === '') return currentResultData;
        const q = resultFilterCase ? raw : raw.toLowerCase();
        const fold = (s) => resultFilterCase ? s : s.toLowerCase();
        return currentResultData.filter(row => Object.values(row).some(v => {
            if (v === null || v === undefined) return fold('null').includes(q);
            return fold(String(v)).includes(q);
        }));
    }
    (function bindFilterCase() {
        const b = document.getElementById('resultFilterCase');
        if (!b) return;
        b.addEventListener('click', () => {
            resultFilterCase = !resultFilterCase;
            b.setAttribute('aria-pressed', resultFilterCase ? 'true' : 'false');
            b.classList.toggle('bg-blue-100', resultFilterCase);
            b.classList.toggle('text-blue-700', resultFilterCase);
            renderDisplay(true);
            refreshRowMetric();
        });
    })();

    // セル詳細の遅延表示タイマー。renderDisplay と click の両方が触るので、
    // どちらより前に宣言しておく
    let cellClickTimer = null;

    // 結果の脚注（「10 / 10 件を表示」）だけを書き直す。
    //
    // renderDisplay から切り出してある。描き切ったあとの renderDisplay は
    // 「もう足す行が無い」ところで早々に帰るので、脚注だけ直したいとき
    // （＝表示言語を切り替えたとき）にはそこへ辿り着けなかった。
    // 実際、英語へ切り替えても脚注だけ日本語のまま残っていた
    function updateResultsNote() {
       if (!els.resArea) return;
       const noteEl = els.resArea.querySelector('#resultsNote');
       if (!noteEl) return;
       if (!currentResultData || currentResultData.length === 0) return;
       const filtered = filteredResultData();
       const limitVal = els.dispLimit.value;
       const limit = limitVal === 'all' ? filtered.length : parseInt(limitVal, 10);
       const targetData = filtered.slice(0, limit);
       const shown = Math.min(currentDisplayOffset, targetData.length);
       const filteredNote = resultFilter.trim() === ''
           ? ''
           : i18nT('（全 {0} 件から絞り込み）', currentResultData.length.toLocaleString());
       const total = filtered.length;
       const capped = targetData.length < total;      // 「画面に出す件数」で切っている
       // **分母は届く数にする**。
       //
       // 以前は「50 / 50,000 件を表示（画面に出す件数 100 まで）」と出していた。
       // 分母の 50,000 は絞り込み後の全件だが、表示件数の設定が 100 なので
       // どれだけスクロールしても 100 までしか増えない。**届かない分母**を
       // 大きく出したうえで、届く数のほうを括弧に入れていたことになる。
       // 数えているものが 2 つあるなら、進む先を分母に置く
       const shownTotal = capped ? targetData.length : total;
       if (currentDisplayOffset >= MAX_RENDERED_ROWS && currentDisplayOffset < targetData.length) {
           // 上限で止めたことを言う。黙って止まると「続きが読み込まれない不具合」に見える
           noteEl.textContent = i18nT('{0} / {1} 件を表示{2} — 画面に並べるのは {3} 行までです。全件は CSV / レポートで書き出してください',
               shown.toLocaleString(), total.toLocaleString(), filteredNote, MAX_RENDERED_ROWS.toLocaleString());
       } else if (capped && currentDisplayOffset >= targetData.length) {
           // **数字は一度に 2 つまで**。
           //
           // 「50 / 100 件を表示（全 500 件中）」は 3 つの数が並んでいて、
           // どれが何なのかを読み解く必要があった（描いた数 / 描く上限 / 総数）。
           // 上限で止まったなら、言うべきは「ここまで」と「全部で何件か」の 2 つで、
           // 上限の値そのものは**変え方と一緒に**言えばいい
           noteEl.textContent = i18nT('{0} 件まで表示しました（全 {1} 件）{2} — 続きを見るには「画面に出す件数」を増やしてください',
               shown.toLocaleString(), total.toLocaleString(), filteredNote);
       } else if (currentDisplayOffset >= targetData.length) {
           noteEl.textContent = i18nT('{0} 件を表示{1}', shown.toLocaleString(), filteredNote);
       } else {
           // 読み込んでいる最中は「いくつまで届くか」だけでよい。
           // 総数は、届く先まで来てから言う（上の枝）
           noteEl.textContent = i18nT('{0} / {1} 件を表示{2} — 下へスクロールすると続きを読み込みます',
               shown.toLocaleString(), shownTotal.toLocaleString(), filteredNote);
       }
       noteEl.classList.remove('hidden');
    }

    function renderDisplay(reset = true) {
       // 結果を出し直したら、保留中のセル詳細は取り消す。
       //
       // 編集できるグリッドでは、セルのクリックは 220ms 待ってから詳細を開く
       // （ダブルクリックの 1 打目で開かないようにするため）。この待ちは
       // 「編集が始まったか」しか見ていなかったので、待っているあいだに
       // **別のクエリを実行して結果が入れ替わっても生き延び**、
       // もう存在しないセルの詳細が後から勝手にせり上がってきていた。
       // 結果が変わった時点で、その詳細に意味は無い
       if (reset) clearTimeout(cellClickTimer);
       // グラフ表示のときは表を組み立てない。
       // 無限スクロール（reset=false）はグラフには意味が無いので黙って帰る
       // — ここで帰らないと、下までスクロールするたび描き直しが走る
       if (typeof resultView !== 'undefined' && resultView === 'chart') {
           if (reset && typeof renderResultChart === 'function') renderResultChart();
           return;
       }
       if (reset) {
           els.resArea.innerHTML = '';
           currentDisplayOffset = 0;
           document.getElementById('resultsContainer').scrollTop = 0;
       }

       if (!currentResultData || currentResultData.length === 0) {
          if (reset) {
              // 0 件でも **列の名前は出す**。
              //
              // エンジンは executeQuery().columns で列名を返しているのに、画面は
              // res.data しか見ていなかったので、空の結果は「該当する行はありません。」
              // の 1 行だけになっていた。これでは
              //   ・列名を打ち間違えた（本当は列が違う）
              //   ・条件に当たる行が無いだけ（列は合っている）
              // の区別が付かない。見出しが出れば、少なくとも「問い合わせの形は
              // 合っていて、行が無いだけ」と判る
              const cols = (typeof currentResultColumns !== 'undefined' && Array.isArray(currentResultColumns))
                  ? currentResultColumns : null;
              // 空のパラメータのまま実行すると、NULL との比較になって必ず 0 件になる。
              // 「該当する行はありません」だけでは、条件が厳しいのか
              // パラメータを入れ忘れたのかが分からない
              // 0 件には 2 通りある。**表が空**なのと、**条件が厳しい**のと。
              // 「該当する行はありません。」だけでは、次にどちらを疑えばよいか判らない。
              // 文が読んでいる表の行数を添えれば、その場で分かれる
              const emptyTableNote = () => {
                  try {
                      const sql = (typeof lastResultSql === 'string' && lastResultSql) ? lastResultSql : els.query.value;
                      const m = String(sql || '').match(/\bfrom\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
                      if (!m) return '';
                      const t = db.tables[m[1]];
                      if (!t) return '';
                      const n = t.rowCount || 0;
                      return '<div class="mt-1 text-xs text-gray-600">'
                          + escapeHtml(n === 0
                              ? i18nT('{0} には 1 行も入っていません。先にデータを入れてください。', m[1])
                              : i18nT('{0} には {1} 行あります。条件（WHERE）を緩めてみてください。', m[1], n.toLocaleString()))
                          + '</div>';
                  } catch (e) { return ''; }
              };
              const emptyParamNote = () => {
                  try {
                      // いま実行した文が使っているものだけを見る
                      // （置き場には過去のパラメータも残っている）
                      if (typeof luminaDetectParams !== 'function' || typeof luminaParamValues !== 'function') return '';
                      const used = luminaDetectParams(els.query.value) || [];
                      if (used.length === 0) return '';
                      const vals = luminaParamValues();
                      const blank = used.filter(k => vals[k] === '' || vals[k] === null || vals[k] === undefined);
                      if (blank.length === 0) return '';
                      return '<div class="mt-1 text-xs text-amber-700">'
                          + escapeHtml(i18nT('パラメータ {0} が空のままです（NULL として比較されるので、条件に合う行はありません）。',
                              blank.map(k => ':' + k).join(', ')))
                          + '</div>';
                  } catch (e) { return ''; }
              };
              if (cols && cols.length > 0) {
                  const ths = cols.map(c => `<th scope="col" class="px-4 py-2 font-semibold border-r border-gray-200 last:border-0 bg-gray-100 text-left">${escapeHtml(c)}</th>`).join('');
                  els.resArea.innerHTML =
                      `<div class="w-full"><table class="w-full text-sm text-left border-collapse"><thead><tr>${ths}</tr></thead></table>`
                      + `<div class="text-gray-500 text-sm p-4">${escapeHtml(i18nT('該当する行はありません。'))}${emptyParamNote()}${emptyTableNote()}</div></div>`;
              } else {
                  els.resArea.innerHTML = `<div class="m-auto text-gray-500 text-sm">${i18nT('該当する行はありません。')}${emptyParamNote()}${emptyTableNote()}</div>`;
              }
          }
          return;
       }

       // 列見出しは元データ由来（絞り込みで 0 件になっても列は保つ）
       const keys = Object.keys(currentResultData[0]);

       // 1 文の DML/DDL が返す {Result, Message} は「表」ではなく「結末」。
       // それをグリッドで描いていたので、並べ替えのできる列見出し・行番号の列・
       // 「1 / 1 件を表示」の脚注・絞り込み欄が、1 行 2 列の
       // 「Success / 3 rows updated」に対して付いていた。
       // 並べ替える相手も絞り込む相手も居ないのに、押せる場所だけが 6 つある。
       // 結末は結末として、一目で読める札で出す
       if (reset && keys.length === 2 && keys.includes('Result') && keys.includes('Message')
           && currentResultData.length === 1) {
           const r = currentResultData[0];
           const bad = String(r.Result).toLowerCase() !== 'success';
           const tone = bad
               ? 'border-red-200 bg-red-50 text-red-800'
               : 'border-green-200 bg-green-50 text-green-800';
           els.resArea.innerHTML =
               `<div class="w-full max-w-3xl p-4">`
             + `<div class="rounded border ${tone} px-4 py-3 flex items-start gap-3">`
             + `<span aria-hidden="true" class="text-lg leading-none mt-0.5">${bad ? '⚠' : '✓'}</span>`
             + `<div class="min-w-0">`
             + `<div class="text-sm font-semibold">${escapeHtml(String(r.Result))}</div>`
             + `<div class="text-sm mt-0.5 break-words">${escapeHtml(String(r.Message))}</div>`
             + `</div></div></div>`;
           return;
       }
       // この結果は「エンジンが出した状態行」か。
       //   - DML/DDL の結果: {Result, Message} の2キーだけ
       //   - テストスイートの結果: {TestName, Status, Error}
       // 状態色を塗るかどうかをここで一度だけ決め、セルの文字列内容では判定しない
       const statusShape = (keys.length === 2 && keys.includes('Result') && keys.includes('Message'))
           || (keys.includes('TestName') && keys.includes('Status'));
       const filtered = filteredResultData();
       if (filtered.length === 0) {
          if (reset) {
              els.resArea.innerHTML = `<div class="m-auto text-gray-500 text-sm">`
                  + `${i18nT('「{0}」に一致する行がありません（全 {1} 件）。', escapeHtml(resultFilter), currentResultData.length.toLocaleString())}</div>`;
          }
          return;
       }

       const limitVal = els.dispLimit.value;
       const limit = limitVal === 'all' ? filtered.length : parseInt(limitVal, 10);
       const targetData = filtered.slice(0, limit);

       if (currentDisplayOffset >= targetData.length) return;
       if (currentDisplayOffset >= MAX_RENDERED_ROWS) return;

       const chunk = targetData.slice(currentDisplayOffset,
           Math.min(currentDisplayOffset + (currentDisplayOffset === 0 ? FIRST_CHUNK : CHUNK_SIZE), MAX_RENDERED_ROWS));
       const chunkStart = currentDisplayOffset;

       // 行を識別する列は横スクロールしても残す。
       // 40 列の表は内容 3,400px に対して表示が 1,000px ほどしかなく、
       // 右へ送るとキー列が画面外へ出て「これはどの行か」が判らなくなっていた
       // （列見出しは sticky top で縦には残るが、横には何も残らなかった）。
       // 編集可のときは基底表のキー列、そうでなければ先頭列を固定する
       const freezeCol = (editContext.editable && editContext.keyCols && editContext.keyCols.length === 1)
           ? editContext.keyCols[0]
           : keys[0];
       const freezeIdx = keys.indexOf(freezeCol);
       // 1 列しか無い結果で固定しても意味が無い（かつ影が邪魔になる）
       const useFreeze = keys.length > 3 && freezeIdx === 0;

       // 行番号の列。「上から 37 番目」を指せる場所が無かった。
       // 幅は桁数から決め打ちにする（測って当てると、測る前の 1 フレームだけ
       // 固定列が行番号の下に潜り込む）。固定列はこのぶん右へずらす
       const maxRowNo = Math.min(filtered.length, targetData.length);
       const rowNoW = 26 + String(Math.max(1, maxRowNo)).length * 8;
       const rowNoTh = `<th scope="col" role="columnheader" aria-label="${escapeHtml(i18nT('行番号'))}"`
           + ` class="row-no-cell px-2 py-2 font-normal text-gray-600 text-right border-r border-gray-200 sticky -top-4 -left-4 z-30 bg-gray-100 shadow-sm select-none">#</th>`;

       // 列に付いている説明（COMMENT ON COLUMN）を見出しの下に小さく出す。
       //
       // CSV の取り込みは、識別子にできない見出し（日本語）を col1 / col2 に置き換え、
       // 元の見出しを列の説明として保存している。ところが結果グリッドがそれを
       // 読んでいなかったので、日本語の CSV を入れると **どの列が何なのか
       // 画面から判らない**表になっていた（説明は列一覧まで行かないと見えない）。
       // 単一の表から素直に引いた結果でだけ引ける（結合や集計では列の出どころが定まらない）
       const colComment = (k) => {
           try {
               // 画面が明示的に付けたラベル（クロス集計が組み立てた列など）が最優先。
               // 識別子にできない値（`東京`）を別名にはできないので、
               // 見出しの下に本来の値を出すのはここの役目になる
               const labels = activeColumnLabels();
               if (labels && labels[k]) return labels[k];
               const t = editContext && editContext.table;
               if (!t || !db.comments) return null;
               const base = (editContext.colMap && editContext.colMap[k]) || k;
               const c = db.comments['column:' + String(t).toLowerCase() + '.' + String(base).toLowerCase()];
               return (c && c !== k) ? c : null;
           } catch (e) { return null; }
       };

       // 並べ替えを出してよいか。
       //
       //   ・1 行しか無い結果（COUNT(*) の答えなど）には並べる相手が居ない。
       //     それでも「クリックまたは Enter で並べ替え」と書いた見出しが出ていた。
       //   ・実行計画は**順序そのものが意味**なので、並べ替えは結果を壊す操作になる。
       //     Step / Operation / Details / Rows の 4 列すべてに入口が付いていた。
       // どちらも、押せるのに押す意味が無いか、押すと困るものだった
       const sortable = filtered.length > 1 && !window.currentResultOrdered;
       const sortHint = sortable
           ? i18nT('クリックまたは Enter で並べ替え · Alt+↓ で列の要約 · Shift+←→ で列幅（Shift+Home で戻す）')
           : i18nT('Alt+↓ で列の要約 · Shift+←→ で列幅（Shift+Home で戻す）');

       let ths = `<tr role="row">${rowNoTh}${keys.map((k, ki) => {
           let sortIcon = sortable
               ? '<span class="text-gray-500 opacity-60 group-hover:opacity-100 transition-opacity ml-1">⇅</span>'
               : '';
           if (sortable && currentSort.col === k) {
               sortIcon = currentSort.asc
                   ? '<span class="text-blue-500 ml-1 inline-block transform">↑</span>'
                   : '<span class="text-blue-500 ml-1 inline-block transform">↓</span>';
           }
           // aria-sort は「いまこの列で並んでいるか、向きはどちらか」を支援技術へ伝える
           const ariaSort = !sortable ? null
               : currentSort.col === k ? (currentSort.asc ? 'ascending' : 'descending') : 'none';
           // 固定列の見出しは縦横どちらにも残る（z を上げて他の sticky より前に出す）
           const frozen = useFreeze && ki === freezeIdx;
           const pos = frozen ? ' sticky -top-4 -left-4 z-30' : ' sticky -top-4 z-20';
           // 「列の要約」への入口。NULL 率・相異なり数・上位の値は、
           // 一覧を眺めているときにこそ知りたいのに、これまでは
           // サイドバーの列プロファイル（＝基底表が対象）へ回るしかなかった。
           // ここが見るのは **いま画面に出ている結果セット** なので、
           // 結合や集計の結果に対しても答えが出る
           // **常に見せる**。opacity-0 でホバーを待っていたので、
           // 「押せるものがある」こと自体が伝わっていなかった（触る機械には
           // ホバーが無いので、そこに無いのと同じだった）。
           // 薄く出しておいて、近づいたら濃くする
           const menu = `<button type="button" class="col-menu-btn ml-1 w-6 h-6 inline-grid place-items-center rounded text-gray-500 hover:text-blue-600 hover:bg-gray-300/60 opacity-60 group-hover:opacity-100 focus:opacity-100 transition-opacity"`
               + ` data-col="${escapeHtml(k)}" tabindex="0"`
               + ` title="${escapeHtml(i18nT('{0} の要約と絞り込み', k))}"`
               + ` aria-label="${escapeHtml(i18nT('{0} の要約と絞り込み', k))}">▾</button>`;
           // 幅を変えるつまみ。見出しの右端に重ねて置く（列の境界そのものを掴ませる）
           const grip = `<span class="col-resizer" data-col="${escapeHtml(k)}" role="separator" aria-orientation="vertical"`
               + ` title="${escapeHtml(i18nT('ドラッグで列幅を変える（ダブルクリックで既定へ戻す）'))}"></span>`;
           // 説明があれば見出しの下に添える。読み上げにも入るよう本文として出す
           const cmt = colComment(k);
           const cmtHtml = cmt
               ? `<div class="font-normal text-[11px] text-gray-500 leading-tight truncate max-w-[16rem]">${escapeHtml(cmt)}</div>`
               : '';
           // role は columnheader。以前は role="button" だったが、
           // grid の中の見出しとしては誤りで、aria-sort と噛み合わなかった
           return `<th scope="col" role="columnheader" tabindex="0"${ariaSort ? ` aria-sort="${ariaSort}"` : ''}`
               + ` title="${escapeHtml(cmt ? `${k}（${cmt}）· ${sortHint}` : sortHint)}"`
               + ` class="relative px-4 py-2 font-semibold border-r border-gray-200 last:border-0${pos}${frozen ? ' freeze-col' : ''} bg-gray-100 shadow-sm${sortable ? ' cursor-pointer hover:bg-gray-200' : ''} select-none group max-w-md" data-col="${escapeHtml(k)}"${sortable ? '' : ' data-nosort="1"'}>`
               // 見出しも切る。セルは max-w-md で切っているのに見出しは切らなかったので、
               // 80 文字の列名が 957px の列になり、1 列で画面を食い尽くしていた
               + `<span class="inline-block max-w-[22rem] truncate align-bottom">${escapeHtml(k)}</span>${sortIcon}${menu}${grip}${cmtHtml}</th>`;
       }).join('')}</tr>`;

       let trs = chunk.map((row, ri) => {
          // data-r / data-c は「クリックされたセルの元の値」を引くための座標。
          // 属性なので td の子要素は増えない（セル値のエスケープ検証テストが要求する）
          const rowIdx = chunkStart + ri;
          let tds = Object.values(row).map((v, ci) => {
             // data-r / data-c に加えて tabindex / role を持たせる。
             // セルの詳細（クリック）と編集（ダブルクリック）はマウス専用で、
             // キーボードだけでは触れなかった。Enter で詳細・F2 で編集を受ける
             // 省略されたときに中身が判るよう、長い値だけ title を付ける
             //（短い値にまで付けるとツールチップが鬱陶しい）
             const raw = v === null || v === undefined ? '' : String(v);
             const tip = raw.length > 40 ? ` title="${escapeHtml(raw.slice(0, 400))}"` : '';
             // 編集できる結果では、セル自身がそう見えるようにする。
             // これまで手掛かりはバッジの「編集可: users」だけで、
             // ダブルクリックを知っている人しか使えなかった（cursor も既定のまま）
             const editableCell = editContext.editable && !editContext.keyCols.includes(keys[ci]);
             const editHint = editableCell
                 ? ` title="${escapeHtml(i18nT('ダブルクリック（または F2）で編集'))}"`
                 : '';
             const attr = ` data-r="${rowIdx}" data-c="${ci}" tabindex="0" role="gridcell"${tip || editHint}`
                 + (editableCell ? ' data-editable="1"' : '');
             // 固定列は横スクロールしても残す。透けないよう背景を敷く
             const frozen = useFreeze && ci === freezeIdx;
             // 列幅に上限を置いて、超えたぶんは省略する。
             //
             // 上限が無かったので、400 文字のセル 1 つで列が 4,833px に広がり、
             // 表全体が 4,976px（横スクロール約 4,950px）になって 3 列目が
             // 画面外へ出ていた。説明欄・JSON・ログ行なら普通にある長さで、
             // テキスト列を含む実データではグリッドが用を成さなくなる。
             // 全文はセルの詳細（クリック / Enter）で読めるので、
             // ここは「一覧できること」を優先する
             const cell = (extra) => 'px-4 py-1.5 border-r border-gray-200 last:border-0 max-w-md truncate'
                 + (frozen ? ' sticky -left-4 z-10 bg-white freeze-col' : '') + ' ' + extra;
             // XSS対策: セル値は必ずエスケープしてから innerHTML へ挿入する
             const esc = escapeHtml(v);
             // 緑/赤の「状態色」は **結果の形** で決める（statusShape）。
             // 以前はセルの文字列に 'deleted' や 'not found' が含まれるかどうかで
             // 塗っていたため、'record deleted by ops' のような**ただのデータ**が
             // 成功メッセージのように緑になり、'customer not found in CRM' が
             // エラー扱いの赤地になっていた
             if (statusShape) {
                 if(v==="Success"||v==="PASS"||(typeof v==='string' && (v.includes("inserted")||v.includes("updated")||v.includes("deleted")))){
                     return `<td${attr} class="${cell('text-green-600 font-medium')}">${esc}</td>`;
                 }
                 if(v==="FAIL"||(typeof v==='string' && v.includes("Assertion") && !v.includes("not found"))){
                     return `<td${attr} class="${cell('text-red-600 font-medium')}">${esc}</td>`;
                 }
                 if(typeof v==='string' && (v.includes("not found") || v.includes("Type mismatch") || v.includes("Foreign key constraint failed"))) return `<td${attr} class="${cell('text-red-600 font-bold bg-red-50')}">${esc}</td>`;
             }
             // 数は右へ寄せる。等幅で出しているのに左揃えだったので、
             // 1 と 1234567 が同じ列にあっても桁が比べられなかった
             if(typeof v==='number') {
                 const t = numberCellText(v);
                 return `<td${attr} class="${cell('text-blue-600 text-right')}"${t.note ? ` title="${escapeHtml(t.note)}"` : ''}>${escapeHtml(t.text)}${t.mark}</td>`;
             }
             // 真偽値と、たまたま 'true' と書かれた文字列は、色だけの違いだった。
             // NULL と 'null' を [NULL] で分けたのと同じように、印で分ける
             if(typeof v==='boolean') return `<td${attr} class="${cell('text-purple-600 font-semibold')}">${v ? '✓ true' : '✗ false'}</td>`;
             // NULL と文字列 'null' と空文字が同じ見た目だったので区別できる印にする
             // 白地で gray-400 は約 2.6:1、gray-300 は約 1.5:1 しかなく、
             // NULL と空文字を区別する印そのものが読めなかった
             // JSON らしい文字列には印を出す。
             // 詳細モーダルには整形があるのに、grid からは
             // ただの長い 1 行にしか見えなかった
             if (typeof v === 'string' && looksLikeJson(v)) {
                 return `<td${attr} class="${cell('text-gray-700')}" title="${escapeHtml(i18nT('JSON らしい値です。クリックすると整形して読めます。'))}">`
                     + `<span class="text-[10px] text-teal-700 bg-teal-50 border border-teal-200 rounded px-1 mr-1 align-middle">JSON</span>${esc}</td>`;
             }
             if(v===null||v===undefined) return `<td${attr} class="${cell('text-gray-500 italic')}">[NULL]</td>`;
             if(v==='') return `<td${attr} class="${cell('text-gray-500 italic')}">[empty]</td>`;
             return `<td${attr} class="${cell('text-gray-700')}">${esc}</td>`;
          }).join('');
          // 行番号は「上から何番目か」。絞り込み後の並びに対する番号なので、
          // 画面に見えている順そのままになる（基底表の rowid ではない）
          // 行番号は「行の取っ手」。表計算では必ずここで行を選べるのに、
       // data-r を持たせていなかったので押しても何も起きなかった
       // （セルを押せば選べるが、狙う場所としては行番号のほうが自然）
       // 集計した結果には主キーが残らないので、「上から 7 番目」以外に
       // その行を指す言葉が無かった。中身そのものを持たせておく
       // （ぶら下げるのは指したときだけ。1 万行ぶんを先に作らない）
       const no = `<td class="row-no-cell px-2 py-1.5 text-right text-gray-600 border-r border-gray-200 sticky -left-4 z-10 bg-white select-none cursor-pointer"`
           + ` data-rowhandle="${rowIdx}">${rowIdx + 1}</td>`;
          return `<tr role="row" class="hover:bg-gray-50 border-b border-gray-100 last:border-0">${no}${tds}</tr>`;
       }).join('');

       if (reset) {
           els.resArea.innerHTML = `
              <!-- overflow-hidden を置かないこと。
                   overflow が visible 以外の要素は「スクロールの入れ物」になるので、
                   中の position:sticky はスクロールしない**この div** に貼り付き、
                   実際にスクロールしている #resultsContainer に対しては効かない。
                   そのため列見出しの sticky top-0 は当たっているのに一度も機能しておらず、
                   300 行の結果を少し下げるだけで列名が消えていた（角の丸めのために
                   付いていたクラスが、そのまま固定表示を殺していた） -->
              <div class="rounded-lg border border-gray-200 bg-white w-fit min-w-full shadow-sm relative z-10 flex flex-col h-full">
                <!-- aria-rowcount は「この grid を辿ると行き着ける行数」。
                     結果の総数を入れていたので、読み上げは 50,000 行と言うのに
                     実際に辿れるのは描画上限（2 万行）までだった -->
                <table role="grid" aria-rowcount="${Math.min(filtered.length, MAX_RENDERED_ROWS)}" aria-colcount="${keys.length}" class="w-full text-left text-sm whitespace-nowrap">
                  <thead class="bg-gray-100 text-gray-600 text-xs border-b border-gray-200">${ths}</thead>
                  <tbody id="resultsTbody" class="font-mono text-xs">${trs}</tbody>
                </table>
              </div>
              <div id="resultsNote" class="text-xs text-gray-500 p-3 text-center bg-gray-50 border-t border-gray-200 w-full hidden"></div>
           `;
       } else {
           const tbody = els.resArea.querySelector('#resultsTbody');
           if (tbody) tbody.insertAdjacentHTML('beforeend', trs);
       }

       currentDisplayOffset += chunk.length;

       // 脚注。以前は「全部描き切ったとき」だけ出していたため、描画途中は
       // **続きがあることを示す表示が画面上に一つも無かった**。
       // 5 万行の結果でも最初は 50 行しか出ず、件数メトリクスだけが 50,000 を指すので、
       // 「50 件しか返っていない」と読み違えるほかなかった。
       // 途中なら「いくつまで出していて、あと何件あるのか」を出す
       updateResultsNote();
       if (reset) applyResultColWidths(keys, rowNoW);
       syncHScrollHint();
       // 行は後から足されるので、描くたびに選択の印を当て直す
       if (typeof paintSelection === 'function') paintSelection();
    }

    // ============================================================================
    // 列幅の調整
    //
    // セルは max-w-md（448px）で切ってある。400 文字のセル 1 つで表が横 5,000px に
    // 広がるのを防ぐための上限だが、そのぶん「説明欄をあと 200px だけ広げたい」が
    // できなかった（全文はセルの詳細で読めるが、一覧しながら比べることはできない）。
    //
    // 幅は列名ごとに覚える。td へ 1 つずつ style を書くと 1 万行で 1 万回の
    // 書き込みになるので、<style> を 1 枚差し替えるだけで済ませる
    // （nth-child は列の位置に対応する。列の並びは結果セットが決めるので、
    //   描き直しのたびに作り直す）
    // ============================================================================
    const COL_MIN_W = 56;
    const COL_MAX_W = 1200;
    // 直近に描いた行番号列の幅。幅の style を作り直すたびに要るので持ち回る
    // （渡し忘れると、その規則だけ消えて固定列が行番号の下へ潜り込む）
    let lastRowNoWidth = 0;

    // 列の幅は**列名ごと**に覚える。
    //
    // 掴んで広げた幅がその場限りで、開き直すと毎回やり直しだった。
    // 同じ列名の結果をまた見るときは、前に決めた幅がいちばん近い。
    // 名前で覚えるので、別の問い合わせでも同じ列名なら効く
    const LUMINA_COL_W_KEY = 'lumina_col_widths';
    const LUMINA_COL_W_MAX_KEYS = 200;
    function luminaLoadColWidths() {
        try {
            const raw = JSON.parse(localStorage.getItem(LUMINA_COL_W_KEY) || 'null');
            if (!raw || typeof raw !== 'object') return;
            for (const k of Object.keys(raw)) {
                const v = Number(raw[k]);
                if (Number.isFinite(v) && v >= COL_MIN_W && v <= COL_MAX_W) resultColWidths[k] = Math.round(v);
            }
        } catch (e) { /* 読めなければ既定の幅から始める */ }
    }
    let luminaColWTimer = null;
    function luminaSaveColWidths() {
        clearTimeout(luminaColWTimer);
        luminaColWTimer = setTimeout(() => {
            try {
                // 置き場を無限に太らせない。直近に触ったものから残す
                const keys = Object.keys(resultColWidths).slice(-LUMINA_COL_W_MAX_KEYS);
                const out = {};
                keys.forEach(k => { out[k] = resultColWidths[k]; });
                localStorage.setItem(LUMINA_COL_W_KEY, JSON.stringify(out));
            } catch (e) { /* 覚えられなくてもその場では効いている */ }
        }, 250);
    }
    
    window.luminaStoredColWidths = () => {
        try { return JSON.parse(localStorage.getItem(LUMINA_COL_W_KEY) || '{}'); } catch (e) { return {}; }
    };
    luminaLoadColWidths();

    function colWidthStyleEl() {
        let el = document.getElementById('resultColStyle');
        if (!el) {
            el = document.createElement('style');
            el.id = 'resultColStyle';
            document.head.appendChild(el);
        }
        return el;
    }

    // rowNoWidth: 行番号の列幅（px）。固定列はそのぶん右へずらす
    function applyResultColWidths(keys, rowNoWidth) {
        if (rowNoWidth) lastRowNoWidth = rowNoWidth;
        else rowNoWidth = lastRowNoWidth;
        const el = colWidthStyleEl();
        const rules = [];
        if (rowNoWidth) {
            rules.push(`#resultsArea .row-no-cell { width: ${rowNoWidth}px; min-width: ${rowNoWidth}px; left: 0; }`);
            // 固定列は行番号の右隣から始まる。ここを 0 のままにすると
            // 横スクロール中に固定列が行番号の下へ潜り込む
            rules.push(`#resultsArea .freeze-col { left: ${rowNoWidth}px; }`);
        }
        // 列の位置は「行番号 + i」番目。nth-child は 1 始まりなので +2 になる
        (keys || []).forEach((k, i) => {
            const w = resultColWidths[k];
            if (!w) return;
            const n = i + 2;
            // #resultsArea を前置して、Tailwind の .max-w-md より詳細度を上げる
            rules.push(`#resultsArea thead th:nth-child(${n}) { width: ${w}px; min-width: ${w}px; }`);
            rules.push(`#resultsArea #resultsTbody td:nth-child(${n}) { max-width: ${w}px; width: ${w}px; }`);
        });
        el.textContent = rules.join('\n');
    }

    function resetResultColWidths() {
        resultColWidths = Object.create(null);
        lastRowNoWidth = 0;
        applyResultColWidths([], 0);
        colWidthStyleEl().textContent = '';
        try { localStorage.removeItem(LUMINA_COL_W_KEY); } catch (e) { /* 消せなくても画面は戻る */ }
    }

    // つまみのドラッグ。pointer 系で拾うので、マウスでも指でも同じ道を通る
    (function initColResize() {
        let drag = null;   // { col, startX, startW, el }
        els.resArea.addEventListener('pointerdown', (e) => {
            const grip = e.target.closest('.col-resizer');
            if (!grip) return;
            const th = grip.closest('th[data-col]');
            if (!th) return;
            e.preventDefault();
            e.stopPropagation();
            drag = { col: th.dataset.col, startX: e.clientX, startW: th.getBoundingClientRect().width };
            grip.classList.add('is-dragging');
            grip.setPointerCapture(e.pointerId);
            document.body.style.userSelect = 'none';
        });
        els.resArea.addEventListener('pointermove', (e) => {
            if (!drag) return;
            const w = Math.max(COL_MIN_W, Math.min(COL_MAX_W, Math.round(drag.startW + (e.clientX - drag.startX))));
            resultColWidths[drag.col] = w;
            applyResultColWidths(currentResultData && currentResultData[0] ? Object.keys(currentResultData[0]) : []);
            luminaSaveColWidths();
        });
        const end = () => {
            if (!drag) return;
            drag = null;
            document.body.style.userSelect = '';
            els.resArea.querySelectorAll('.col-resizer.is-dragging').forEach(g => g.classList.remove('is-dragging'));
        };
        els.resArea.addEventListener('pointerup', end);
        els.resArea.addEventListener('pointercancel', end);
        // ダブルクリックで既定へ戻す（掴んで広げたあと元に戻す手段が要る）
        els.resArea.addEventListener('dblclick', (e) => {
            const grip = e.target.closest('.col-resizer');
            if (!grip) return;
            e.preventDefault();
            e.stopPropagation();
            delete resultColWidths[grip.dataset.col];
            applyResultColWidths(currentResultData && currentResultData[0] ? Object.keys(currentResultData[0]) : []);
            luminaSaveColWidths();
        });
    })();

    // 行番号に触れたときだけ、その行の中身を説明として作る。
    // 先に 1 万行ぶん作ると、描画そのものが遅くなる
    (function bindRowHandleTitle() {
        if (!els.resArea) return;
        els.resArea.addEventListener('mouseover', (e) => {
            const td = e.target.closest('.row-no-cell[data-rowhandle]');
            if (!td || td.dataset.described === '1') return;
            td.dataset.described = '1';
            let desc = '';
            try {
                const i = Number(td.dataset.rowhandle);
                const rows = filteredResultData();
                const r = rows && rows[i];
                if (r) {
                    desc = Object.keys(r).slice(0, 6)
                        .map(k => `${k} = ${r[k] === null || r[k] === undefined ? 'NULL' : String(r[k]).slice(0, 40)}`)
                        .join('\n');
                }
            } catch (err) { desc = ''; }
            td.title = desc
                ? desc + '\n\n' + i18nT('クリックでこの行を選ぶ')
                : i18nT('クリックでこの行を選ぶ');
        });
    })();

    // ============================================================================
    // 列の要約（見出しの ▾）
    //
    // 対象は **いま画面に出ている結果セット**（絞り込み後）。
    // サイドバーの列プロファイルは基底表が対象なので、結合や集計をした後の
    // 「この列、NULL がどれくらい混じっている？」には答えられなかった。
    // ============================================================================
    function colStatsPopEl() {
        let el = document.getElementById('colStatsPop');
        if (!el) {
            el = document.createElement('div');
            el.id = 'colStatsPop';
            el.setAttribute('data-i18n-skip', '');
            el.className = 'hidden fixed z-50 bg-white border border-gray-200 rounded shadow-xl p-3 text-xs w-72';
            el.setAttribute('role', 'dialog');
            document.body.appendChild(el);
        }
        return el;
    }

    function closeColStats() {
        const el = document.getElementById('colStatsPop');
        if (el) el.classList.add('hidden');
    }

    // 値を 1 行に収める（NULL と空文字を見分けられるようにする）
    function statCell(v) {
        if (v === null || v === undefined) return '—';
        const s = String(v);
        if (s === '') return i18nT('(空文字)');
        return s.length > 28 ? s.slice(0, 27) + '…' : s;
    }

    function openColStats(col, anchorEl) {
        const rows = filteredResultData() || [];
        if (rows.length === 0) return;
        const stats = profileValues(rows.map(r => r[col]), 5);
        const el = colStatsPopEl();
        const line = (label, value) => `<div class="flex justify-between gap-3 py-0.5">`
            + `<span class="text-gray-500">${escapeHtml(label)}</span>`
            + `<span class="text-gray-700 font-mono truncate">${escapeHtml(value)}</span></div>`;
        const nonNull = stats.rows - stats.nulls;
        let html = `<div class="flex items-center justify-between border-b border-gray-200 pb-1.5 mb-1.5">`
            + `<span class="font-semibold text-gray-700 truncate">${escapeHtml(col)}</span>`
            + `<button type="button" id="colStatsClose" class="text-gray-500 hover:text-gray-800 leading-none px-1" aria-label="${escapeHtml(i18nT('閉じる'))}">✕</button></div>`;
        html += line(i18nT('件数'), stats.rows.toLocaleString());
        html += line(i18nT('NULL'), `${stats.nulls.toLocaleString()}（${stats.nullPct}%）`);
        html += line(i18nT('相異なり'), stats.distinct.toLocaleString() + (stats.unique ? ` · ${i18nT('一意')}` : ''));
        if (nonNull > 0) {
            html += line(i18nT('最小'), statCell(stats.min));
            html += line(i18nT('最大'), statCell(stats.max));
            if (stats.avg !== null) html += line(i18nT('平均'), String(stats.avg));
            html += line(i18nT('長さ'), `${stats.minLen} – ${stats.maxLen}`);
        }
        // 値が全部 1 回ずつなら「多い値」は成り立たない。
        // 同じ枠に「相異なり 5 · 一意」と書いてあるのに、
        // その下に「1 ×1、2 ×1、3 ×1 …」が並んでいた
        const allUnique = stats.top.length > 0 && stats.top.every(([, c]) => c === 1);
        if (stats.top.length > 0 && !allUnique) {
            html += `<div class="mt-2 pt-1.5 border-t border-gray-200 text-gray-500 mb-1">${escapeHtml(i18nT('多い値（押すと絞り込み）'))}</div>`;
            const maxCount = stats.top[0][1];
            html += stats.top.map(([v, c]) => {
                const pct = Math.max(2, Math.round((c / maxCount) * 100));
                return `<button type="button" class="col-stat-top w-full text-left relative rounded px-1.5 py-1 hover:bg-gray-100 transition-colors"`
                    + ` data-val="${escapeHtml(String(v))}">`
                    + `<span class="absolute inset-y-0 left-0 rounded bg-blue-100" style="width:${pct}%"></span>`
                    + `<span class="relative flex justify-between gap-2">`
                    + `<span class="truncate text-gray-700 font-mono">${escapeHtml(statCell(v))}</span>`
                    + `<span class="text-gray-500 shrink-0">${c.toLocaleString()}</span></span></button>`;
            }).join('');
        }
        html += `<div class="mt-2 pt-1.5 border-t border-gray-200 flex gap-1.5">`
            + `<button type="button" id="colStatsAsc" class="flex-1 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 rounded py-1 transition-colors">${escapeHtml(i18nT('昇順'))}</button>`
            + `<button type="button" id="colStatsDesc" class="flex-1 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 rounded py-1 transition-colors">${escapeHtml(i18nT('降順'))}</button>`
            + `<button type="button" id="colStatsChart" class="flex-1 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 rounded py-1 transition-colors">${escapeHtml(i18nT('グラフ'))}</button>`
            + `</div>`;
        // CSV から取り込むと型は推定で決まる。**直す場所はスキーマ編集の中だけ**で、
        // 「郵便番号が数値になって先頭の 0 が消えた」に気づいた人が、
        // そこから辿り着く道が無かった。元の表が判るときだけ出す
        // 「編集できるか」ではなく「**元の表が判るか**」で出す。
        // 主キーの無い表は編集できない（行を指す手段が無い）が、
        // だからこそ定義を直しに行きたい場面がある
        const baseTable = (typeof editContext !== 'undefined' && editContext && editContext.table)
            ? editContext.table : null;
        if (baseTable) {
            html += `<div class="mt-1.5 flex">`
                + `<button type="button" id="colStatsType" class="flex-1 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 rounded py-1 transition-colors"`
                + ` title="${escapeHtml(i18nT('{0} の列の定義を開きます（型・NOT NULL・既定値）', baseTable))}">`
                + `${escapeHtml(i18nT('この列の型を変える'))}</button></div>`;
        }
        el.innerHTML = html;
        el.classList.remove('hidden');

        // 画面の外へはみ出さない位置に置く
        const r = anchorEl.getBoundingClientRect();
        const w = el.offsetWidth || 288, h = el.offsetHeight || 240;
        el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
        el.style.top = (r.bottom + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';

        document.getElementById('colStatsClose').addEventListener('click', closeColStats);
        const typeBtn = document.getElementById('colStatsType');
        if (typeBtn) typeBtn.addEventListener('click', () => {
            closeColStats();
            if (typeof openSchemaEditor === 'function') openSchemaEditor(baseTable);
        });
        document.getElementById('colStatsAsc').addEventListener('click', () => {
            closeColStats();
            currentSort = { col, asc: false };   // sortByColumn が反転させるので逆で渡す
            sortByColumn(col);
        });
        document.getElementById('colStatsDesc').addEventListener('click', () => {
            closeColStats();
            currentSort = { col, asc: true };
            sortByColumn(col);
        });
        document.getElementById('colStatsChart').addEventListener('click', () => {
            closeColStats();
            if (typeof setResultView !== 'function') return;
            // この列を縦軸にしたい。数値でなければ横軸として使う
            const spec = typeof luminaChartSpec === 'function' ? luminaChartSpec() : null;
            if (spec) {
                const nums = typeof chartNumericColumns === 'function' ? chartNumericColumns(rows) : [];
                if (nums.includes(col)) chartSpec.ys = [col];
                else chartSpec.x = col;
            }
            setResultView('chart');
        });
        el.querySelectorAll('.col-stat-top').forEach(b => {
            b.addEventListener('click', () => {
                closeColStats();
                applyGridFilter(b.dataset.val);
            });
        });
        el.querySelector('#colStatsClose').focus();
    }

    // 画面上の絞り込み欄へ流し込む（SQL は変えない、いちばん軽い絞り込み）
    function applyGridFilter(text) {
        if (!els.resFilter) return;
        els.resFilter.value = text;
        resultFilter = text;
        clearRowSelection();
        renderDisplay(true);
        refreshRowMetric();
    }

    els.resArea.addEventListener('click', (e) => {
        const b = e.target.closest('.col-menu-btn');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        openColStats(b.dataset.col, b);
    });
    document.addEventListener('click', (e) => {
        if (e.target.closest('#colStatsPop') || e.target.closest('.col-menu-btn')) return;
        closeColStats();
    });
    luminaRegisterDismiss({
        name: 'colStats',
        priority: LUMINA_DISMISS_PRIORITY.popover,
        isOpen: () => { const el = document.getElementById('colStatsPop'); return !!el && !el.classList.contains('hidden'); },
        close: closeColStats
    });

    // ============================================================================
    // セルの右クリック: 値から絞り込みを組み立てる
    //
    // 「この値だけ見たい」と思ったとき、これまでは自分で WHERE を書き足すしか
    // なかった。結果の列名は別名かもしれないので、元の文へ WHERE を継ぎ足すと
    // 当たらないことがある。**元の問い合わせを丸ごと導出表として包む**ことで、
    // 結果に見えている列名がそのまま使える形にする。
    // ============================================================================
    // 予約語や空白を含む列名は逆引用符で囲む（この方言の識別子引用は ` ）
    function quoteIdent(name) {
        return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : '`' + String(name).replace(/`/g, '``') + '`';
    }

    function sqlValueLiteral(v) {
        if (v === null || v === undefined) return null;          // IS NULL で扱う
        if (typeof v === 'number') return String(v);
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        return "'" + String(v).replace(/'/g, "''") + "'";
    }

    // 元の SQL を包んで条件を足す。包めない（SELECT でない・複数文）なら null
    function wrapWithCondition(sql, cond) {
        const body = String(sql || '').trim().replace(/;\s*$/, '');
        if (!body) return null;
        if (!/^\s*(select|with|table|values)\b/i.test(body)) return null;
        if (typeof db.splitStatements === 'function' && db.splitStatements(body).length > 1) return null;
        return `SELECT * FROM (\n${body}\n) AS r\nWHERE ${cond}`;
    }

    function cellMenuEl() {
        let el = document.getElementById('cellMenu');
        if (!el) {
            el = document.createElement('div');
            el.id = 'cellMenu';
            el.setAttribute('data-i18n-skip', '');
            el.setAttribute('role', 'menu');
            el.className = 'hidden fixed z-50 bg-white border border-gray-200 rounded shadow-xl py-1 text-xs min-w-[13rem]';
            document.body.appendChild(el);
        }
        return el;
    }
    function closeCellMenu() {
        const el = document.getElementById('cellMenu');
        if (el) el.classList.add('hidden');
    }

    function openCellMenu(col, value, x, y) {
        const el = cellMenuEl();
        const lit = sqlValueLiteral(value);
        const eq = lit === null ? `${quoteIdent(col)} IS NULL` : `${quoteIdent(col)} = ${lit}`;
        const ne = lit === null ? `${quoteIdent(col)} IS NOT NULL` : `${quoteIdent(col)} <> ${lit}`;
        const shown = value === null || value === undefined ? 'NULL' : statCell(value);
        const items = [
            { label: i18nT('この値だけ見る（{0}）', shown), act: () => runWithCondition(eq) },
            { label: i18nT('この値を除く'), act: () => runWithCondition(ne) },
            { sep: true },
            { label: i18nT('画面だけで絞り込む'), act: () => applyGridFilter(value === null || value === undefined ? '' : String(value)) },
            { label: i18nT('{0} で並べ替え', col), act: () => sortByColumn(col) },
            { sep: true },
            { label: i18nT('値をコピー'), act: () => {
                const text = value === null || value === undefined ? '' : String(value);
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).then(() => showToast(i18nT('セルの値をコピーしました。'))).catch(() => {});
                }
            } },
            { label: i18nT('条件をコピー（{0}）', eq.length > 40 ? eq.slice(0, 39) + '…' : eq), act: () => {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(eq).then(() => showToast(i18nT('条件をコピーしました。'))).catch(() => {});
                }
            } },
            { label: i18nT('値の詳細'), act: () => openCellModal(col, value) }
        ];
        el.innerHTML = '';
        items.forEach(it => {
            if (it.sep) {
                const hr = document.createElement('div');
                hr.className = 'my-1 border-t border-gray-100';
                hr.setAttribute('role', 'separator');
                el.appendChild(hr);
                return;
            }
            const b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'menuitem');
            b.className = 'w-full text-left px-3 py-1.5 text-gray-700 hover:bg-gray-100 transition-colors truncate';
            b.textContent = it.label;   // textContent なのでエスケープ不要
            b.addEventListener('click', () => { closeCellMenu(); it.act(); });
            el.appendChild(b);
        });
        el.classList.remove('hidden');
        const w = el.offsetWidth || 208, h = el.offsetHeight || 200;
        el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + 'px';
        el.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, y)) + 'px';
        const first = el.querySelector('button');
        if (first) setTimeout(() => { try { first.focus(); } catch (err) {} }, 0);
    }

    // 条件を足した問い合わせを組み立てて実行する。
    // 包めないときは黙って諦めず、画面上の絞り込みへ落として理由を伝える
    function runWithCondition(cond) {
        const sql = wrapWithCondition(lastResultSql, cond);
        if (!sql) {
            showToast(i18nT('この結果は SQL で絞り込めません（元が SELECT ではありません）。画面上の絞り込みを使ってください。'), true);
            return;
        }
        loadIntoEditor(sql);
        runQuery();
    }

    els.resArea.addEventListener('contextmenu', (e) => {
        const td = e.target.closest('td[data-r]');
        if (!td) return;
        e.preventDefault();
        const rows = filteredResultData();
        const row = rows[Number(td.dataset.r)];
        if (!row) return;
        const keys = Object.keys(row);
        const col = keys[Number(td.dataset.c)];
        openCellMenu(col, row[col], e.clientX, e.clientY);
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('#cellMenu')) closeCellMenu(); });
    luminaRegisterDismiss({
        name: 'cellMenu',
        priority: LUMINA_DISMISS_PRIORITY.popover,
        isOpen: () => { const el = document.getElementById('cellMenu'); return !!el && !el.classList.contains('hidden'); },
        close: closeCellMenu
    });

    // データセルのクリックで詳細モーダルを開く（長いテキストや JSON をそのまま読むため）。
    // ヘッダーのソートは別のリスナーが担当する
    // シングルクリックは詳細表示、ダブルクリックはセル編集。ダブルクリックの
    // 1 打目でモーダルが開いてしまわないよう、詳細表示は少し遅らせて出す
    els.resArea.addEventListener('click', (e) => {
        const td = e.target.closest('td');
        if (!td || td.dataset.r === undefined) return;
        // 保留中の詳細表示は、編集が始まっていても必ず取り消す。
        // 以前は activeEditor の early return が clearTimeout より前にあったため、
        // ダブルクリックの 1 打目で仕掛けたタイマーが生き残り、開いた編集欄の上に
        // 詳細モーダルが被さって入力が失われていた
        clearTimeout(cellClickTimer);
        if (activeEditor) return;   // 編集中は詳細を開かない
        const show = () => {
            // 遅延実行の間に編集が始まっている可能性があるのでもう一度見る
            if (activeEditor) return;
            const rows = filteredResultData();
            const row = rows[Number(td.dataset.r)];
            if (!row) return;
            const keys = Object.keys(row);
            const col = keys[Number(td.dataset.c)];
            openCellModal(col, row[col]);
        };
        // 編集可のときだけ待つ（ダブルクリックの1打目で詳細が開かないように）。
        // 読み取り専用ならダブルクリックの用途が無いので即座に開く
        if (editContext.editable) cellClickTimer = setTimeout(show, 220);
        else show();
    });

    // セル詳細モーダル: 型・長さ・生の値を出し、JSON ならワンクリックで整形できる
    function openCellModal(col, value) {
        const raw = value === null || value === undefined ? '' : String(value);
        document.getElementById('cellModalCol').textContent = col === undefined ? '' : col;
        document.getElementById('cellModalType').textContent = value === null ? 'null' : typeof value;
        document.getElementById('cellModalLen').textContent = String(raw.length);
        const pre = document.getElementById('cellModalValue');
        pre.textContent = value === null ? 'NULL' : raw;
        const prettyBtn = document.getElementById('cellModalPretty');
        let parsed;
        try { parsed = (raw.trim()[0] === '{' || raw.trim()[0] === '[') ? JSON.parse(raw) : undefined; } catch (err) { parsed = undefined; }
        prettyBtn.classList.toggle('hidden', parsed === undefined);
        prettyBtn.onclick = () => { pre.textContent = JSON.stringify(parsed, null, 2); };
        document.getElementById('cellModalCopy').onclick = () => {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(pre.textContent).then(() => showToast(i18nT('セルの値をコピーしました。'))).catch(() => {});
            }
        };
        openModal('cellModal');
    }

    // ============================================================================
    // 結果グリッドの直接編集
    // 単一表への単純な SELECT で、行を特定できる列（PK / UNIQUE）が結果に載っている
    // ときだけ有効。セルをダブルクリックすると入力欄になり、Enter で基底表へ
    // UPDATE を発行する。値は必ずプレースホルダでバインドする（SQL 組み立てを避ける）
    // ============================================================================
    // 「なぜ編集できないのか」を短い日本語にする。
    //
    // 理由の文言はエンジン（analyzeEditableSelect）が英語で返す。エンジンの
    // エラーは英語のままにする方針なので、UI 側でだけ言い換える。
    // 既定値も 'run a SELECT first' だったが、これは **SELECT を実行した直後にも出る**
    // ので明確な誤案内だった（JOIN の結果は単一の基底表へ対応付けられない、が真の理由）。
    // 対応表に無い理由は英語のまま出す（黙って消すより読めるほうがよい）
    const EDIT_REASON_JA = [
        [/not a simple SELECT/i,                  '複数表の結合や集約は、行を元の表に対応付けられません'],
        [/reads multiple base tables/i,           '複数の表を読んでいるため、更新先を決められません'],
        // `it uses JOIN` / `it uses GROUP BY` 等。構文名をそのまま見せたほうが、
        // なぜ編集できないのかが一目で判る
        [/it uses (.+)/i,                         '{0} を含む結果は、行を元の表に対応付けられません'],
        [/has no PRIMARY KEY or UNIQUE/i,         'この表に行を識別する主キー / UNIQUE がありません'],
        [/include (.+) in the result/i,           '{0} を結果に含めると編集できます'],
        [/is not a plain base-table column/i,     '計算列・別名列は直接更新できません'],
        [/there are no plain columns/i,           '素の列が無いため更新先を決められません'],
        [/not updatable|nested views/i,           'このビューは更新できません'],
        [/base table .* not found/i,              '元の表が見つかりません'],
        [/from the worker copy/i,                 'ワーカーの写しから返った結果です'],
        [/not from a single SELECT/i,             '複数の文をまとめて実行した結果です'],
        [/database is read-only/i,                '読み取り専用にしています（解除はコマンドから）'],
        [/it is a preview/i,                      '下見の結果です（元の文はまだ走っていません）'],
        [/comparison of two results/i,            '2 つの結果を突き合わせた表です'],
        [/is not from a SELECT/i,                 'SELECT の結果ではありません'],
    ];
    function editReasonText(reason) {
        const raw = String(reason || '');
        for (const [re, ja] of EDIT_REASON_JA) {
            const m = re.exec(raw);
            // 捕獲がある対応表は、拾った構文名を {0} に差し込む
            if (m) return m[1] !== undefined ? i18nT(ja, m[1]) : i18nT(ja);
        }
        return raw;
    }

    // reason を渡すと、その場に合った理由を出す。
    // 以前はどの場面でも 'the result is not from a SELECT' と言っていたので、
    // スクリプト実行やワーカー実行の結果にまで「SELECT ではない」と出ていた
    // 結果の帯（実行時間・件数・結果への操作）を、結果があるときだけ出す。
    // 実行前は値の無いラベルと、対象の無いボタンが並んでいた
    // 「選択」は 2 セル以上を囲んだときだけ意味を持つ。
    // 値を隠しても見出しは残っていたので、中身の無い柱が 1 本立ちっぱなしだった
    function syncSelectionMetric() {
        const v = document.getElementById('selectionStat');
        if (!v) return;
        const cell = v.closest('.metric-cell');
        if (!cell) return;
        const show = !v.classList.contains('hidden');
        cell.classList.toggle('hidden', !show);
        cell.classList.toggle('flex', show);
    }
    window.syncSelectionMetric = syncSelectionMetric;

    function setResultBarState(hasResult) {
        const bar = document.getElementById('resultBar');
        if (bar) bar.setAttribute('data-has-result', hasResult ? '1' : '0');
        if (!hasResult) setResultSource(null);
    }
    window.setResultBarState = setResultBarState;

    // いま画面に出ている結果が、どの文の答えなのかを言う。
    //
    // タブを 5 枚開き、履歴からいくつか試し、編集欄を書き換えたあとでは、
    // 結果の表とその表を出した文の対応が画面のどこにも書かれていなかった。
    // 編集欄の中身は「次に実行するもの」であって「いま出ている結果の元」ではない
    // （実行してから 1 文字でも打てば、その時点で別物になる）。
    // 帯の左端に 1 行へ畳んだ文を置き、全文は title で読めるようにする
    function setResultSource(sql) {
        const el = document.getElementById('resultSource');
        if (!el) return;
        // 先頭のコメント行は本体ではない。畳まずに出すと、初回のお手本のように
        // 1 行目がコメントの文では**説明文だけ**が「この結果の元」として並ぶ
        const body = String(sql || '').split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
        const one = (body.trim() === '' ? String(sql || '') : body).replace(/\s+/g, ' ').trim();
        if (one === '') { el.textContent = ''; el.title = ''; el.classList.add('hidden'); return; }
        el.textContent = one.length > 64 ? one.slice(0, 61) + '…' : one;
        el.title = i18nT('この結果を出した文') + '\n' + String(sql);
        el.classList.remove('hidden');
    }
    window.setResultSource = setResultSource;

    // 右にまだ列があることを示す。
    // 40 列の結果でも手掛かりは高さ 8px のスクロールバーだけで、
    // 端まで送ったのかどうかも判らなかった。
    // 端に影を出し、右端に着いたら消す（触れる環境ではバーが出ないこともある）
    function syncHScrollHint() {
        const c = els.resArea && els.resArea.parentElement ? els.resArea.parentElement : null;
        const box = document.getElementById('resultsContainer');
        if (!box) return;
        const more = box.scrollWidth - box.clientWidth - box.scrollLeft > 2;
        const back = box.scrollLeft > 2;
        box.setAttribute('data-hscroll', more ? (back ? 'both' : 'right') : (back ? 'left' : 'none'));
    }
    window.syncHScrollHint = syncHScrollHint;
    (function bindHScrollHint() {
        const box = document.getElementById('resultsContainer');
        if (box) box.addEventListener('scroll', syncHScrollHint, { passive: true });
        window.addEventListener('resize', syncHScrollHint);
    })();

    // 件数メトリクスの見出しを、文の種類に合わせて差し替える。
    // SELECT の「件数 10」と UPDATE の「件数 10」は別の数なのに、
    // 同じ見出しの同じ位置に同じ書体で出ていた
    // kind: 'rows'（取得した行）/ 'affected'（変えた行）/ 'filtered'（絞り込み後）
    let rowsMetricKind = 'rows';
    function setRowsMetricKind(kind) {
        const el = document.getElementById('metricRowsLabel');
        if (kind !== 'filtered') rowsMetricKind = kind;
        if (!el) return;
        el.textContent = kind === 'affected' ? i18nT('変えた行')
            : kind === 'filtered' ? i18nT('絞り込み後')
            : i18nT('取得した行');
    }
    window.setRowsMetricKind = setRowsMetricKind;

    // 新しい結果に切り替わるとき、前の結果について語っていたものを畳む。
    //
    //   ・セルの詳細（cellModal）は開いたままで、背後が別の表になっても
    //     「セルの値: name / Alice」と前の値を出し続けていた。
    //   ・選択の集計は「10 セル · 合計 15」のまま残り、
    //     1 セルしかない結果の隣に出ていた。
    // どちらも、画面が指している相手がもう居ない
    function dropStaleResultUi() {
        try { if (typeof closeModal === 'function') closeModal('cellModal'); } catch (e) { /* 無ければ何もしない */ }
        clearTimeout(cellClickTimer);
        if (typeof clearCellSelection === 'function') clearCellSelection();
        selAnchor = null;
    }
    window.luminaDropStaleResultUi = dropStaleResultUi;
    // 言語を切り替えたときに、結果の脚注（「5 / 5 件を表示」）だけを描き直す。
    // 表そのものは描き直さない（数万行の再描画は要らないし、選択も消えてしまう）。
    // 脚注は i18nT で組み立てるので、DOM 走査では原文が残っておらず拾えない
    window.luminaRerenderResultNote = () => {
        try { updateResultsNote(); } catch (e) { /* 結果が出ていない段階では何もしない */ }
    };

    // 起動の案内（「用意しています…」→「クエリを実行すると、ここに結果が出ます。」）は
    // 結果領域（data-i18n-skip）の中にあるので、DOM 走査が届かない。
    // 英語で開くと、まだ何も実行していない画面のまんなかにこの 1 文だけが
    // 日本語で残っていた——いちばん先に目へ入る場所なのに。
    // 起動の合図（js/main.js）と言語切り替え（i18nRerender）の両方から呼ぶ
    window.luminaSyncBootText = () => {
        const l = document.getElementById('bootLoadingText');
        if (l) l.textContent = i18nT('用意しています…');
        const r = document.getElementById('bootReady');
        if (r) r.textContent = i18nT('クエリを実行すると、ここに結果が出ます。');
    };

    // 数をセルに出すときの文字列。
    //
    //   ・`0.1 + 0.2` は 0.3 に丸めるのに `1/3.0` は 0.3333333333333333 のまま、
    //     という揃わなさがあった。倍精度で表せる桁（15 桁）で切って揃える。
    //   ・`12345678901234567890` は 12345678901234567000 になる。
    //     丸められたことを黙って出さず、印と説明を付ける。
    //   ・1e+21 / 1e-9 だけ指数表記で、同じ列の 0.3 と並ぶと形が違って見える。
    //     読める範囲は普通の小数で出す
    // 中身が JSON として読めるか。印を出すかどうかの判定にだけ使う
    function looksLikeJson(s) {
        const t = s.trim();
        if (t.length < 2 || t.length > 100000) return false;
        if (!((t[0] === '{' && t[t.length - 1] === '}') || (t[0] === '[' && t[t.length - 1] === ']'))) return false;
        try { JSON.parse(t); return true; } catch (e) { return false; }
    }

    function numberCellText(v) {
        if (!Number.isFinite(v)) return { text: String(v), mark: '', note: '' };
        if (Number.isInteger(v)) {
            // 桁が落ちたことを示す印は、実際に落ちたときだけ出す。
            //
            // `1e21` も安全な整数の範囲は超えるが、値そのものは正確で、
            // JS も指数表記で出す。印が要るのは
            // `12345678901234567890` → `12345678901234567000` のように
            // **10 進の桁が書き換わって出る**場合（= 固定表記の範囲）
            const fixedForm = Math.abs(v) < 1e21;
            if (!Number.isSafeInteger(v) && fixedForm) {
                return { text: String(v), mark: '<span class="text-amber-600 ml-0.5">~</span>',
                         note: i18nT('倍精度で表せる範囲を超えたため、丸めた値です。') };
            }
            // 桁区切りは**表示には入れない**（そのままコピーでき、編集も曖昧にならない）。
            // 読むときだけ要るので、5 桁以上の整数は区切った形を note に添える。
            // 1234567 が「百万か十万か」を数えずに判るだけで、読み違いがだいぶ減る
            const grouped = Math.abs(v) >= 10000 ? v.toLocaleString('en-US') : '';
            return { text: String(v), mark: '', note: grouped ? i18nT('区切ると {0}', grouped) : '' };
        }
        const abs = Math.abs(v);
        // 極端に大きい / 小さいものは指数のままのほうが読める
        // 桁数は指定しない（1e-9 を 1.000000e-09 と水増ししない）
        if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) return { text: v.toExponential(), mark: '', note: '' };
        // 15 桁の有効数字で切る（0.1+0.2 と 1/3 が同じ流儀になる）
        const s = Number(v.toPrecision(15)).toString();
        return { text: s, mark: '', note: (s !== String(v)) ? i18nT('表示は 15 桁で切っています（実際の値: {0}）', String(v)) : '' };
    }
    window.luminaNumberCellText = numberCellText;

    function setEditContext(sql, reason) {
        editContext = sql
            ? db.analyzeEditableSelect(sql)
            : { editable: false, reason: reason || 'the result is not from a single SELECT' };
        // 読み取り専用は、結果の形より先に効く。
        //
        // これを見ていなかったので、`SET read_only = ON` の状態でも
        // 「編集可: users」と出て、セルには編集の手掛かり（cursor / 説明）が付き、
        // ダブルクリックで入力欄が開いて Enter まで受け付けた——そして
        // エンジンに断られた結果は何も告げずに捨てられていた。
        // 錠の状態は、その結果が編集できるかどうかの**上位**に置く
        if (db.readOnly) {
            editContext = { editable: false, reason: 'the database is read-only' };
        }
        renderEditBadge();
        // 新しい結果セットでは行選択を解除する（行番号が別の行を指してしまうため）
        selectedRowIdx = null;
        setRowActionsEnabled();
    }

    function renderEditBadge() {
        const badge = document.getElementById('editBadge');
        const text = document.getElementById('editBadgeText');
        if (!badge || !text) return;
        // 結果そのものが無い（実行前・エラー）ときは、編集の可否を語る相手が居ない
        if (editContext.reason === 'no result') { badge.classList.add('hidden'); return; }
        badge.classList.remove('hidden');
        if (editContext.editable) {
            // 青は「主要操作の地色」と「数値セルの文字色」で既に 2 つの意味を
            // 持っている。状態を示すバッジまで青にすると、グリッドを眺めたときに
            // 型の表現と状態の表現が混ざるので、こちらは緑系に分ける
            badge.className = 'inline-flex items-center gap-1.5 ml-2 px-2 py-0.5 rounded border text-xs font-medium border-green-300 bg-green-50 text-green-800';
            text.textContent = i18nT('編集可: {0}', editContext.table);
            badge.title = i18nT('結果セルをダブルクリックすると {0} を直接更新します（キー: {1}）', editContext.table, editContext.keyCols.join(', '));
        } else {
            // 理由をバッジ本体に出す。以前は 'Read-only' の 3 語だけで、
            // なぜ編集できないのかは hover しないと読めなかった（タッチ環境では読めない）
            badge.className = 'inline-flex items-center gap-1.5 ml-2 px-2 py-0.5 rounded border text-xs font-medium border-gray-200 bg-gray-50 text-gray-600';
            // 語を分ける。「読み取り専用」は DB 全体の状態バッジが使っている語なので、
            // この結果が編集できないだけの話と同じ言葉にすると、
            // 画面に 2 つの「読み取り専用」が並んで別のことを指す
            const why = editReasonText(editContext.reason);
            text.textContent = why ? i18nT('直接編集不可 — {0}', why) : i18nT('直接編集不可');
            badge.title = i18nT('この結果はセルを直接編集できません: {0}', why);
        }
    }

    // 直前に 1 セル編集した内容（「元に戻す」用）。
    // ここに残すのは値と行の同定キーだけで、表そのものの写しは持たない
    let lastCellEdit = null;

    function undoLastCellEdit() {
        if (!lastCellEdit) return;
        const e = lastCellEdit;
        lastCellEdit = null;
        const sql = `UPDATE ${e.table} SET ${e.baseCol} = ? WHERE ${e.where}`;
        let res;
        try { res = LuminaDB.query(sql, [e.prev, ...e.keyVals]); } catch (err) { res = { error: err.message }; }
        if (res && res.error) { showToast(res.error, true); return; }
        // 画面の写しも戻す（再実行はしない — 並びや絞り込みを崩さないため）
        if (Array.isArray(currentResultData)) {
            for (const r of currentResultData) {
                const same = editContext.keyCols.every((k, i) => r[k] === e.keyVals[i]);
                if (same) { const outCol = Object.keys(editContext.colMap).find(k => editContext.colMap[k] === e.baseCol);
                            if (outCol) r[outCol] = e.prev; break; }
            }
        }
        renderDisplay(true);
        renderTree();
        triggerAutoSave();
        showToast(i18nT('{0}.{1} を元に戻しました。', e.table, e.baseCol));
    }

    // 編集中のセルはひとつだけ。多重に開かないよう参照を持つ
    let activeEditor = null;

    function closeCellEditor(restore) {
        if (!activeEditor) return;
        const { td, original } = activeEditor;
        activeEditor = null;
        if (restore) { td.textContent = original.text; td.classList.remove('bg-blue-50'); }
    }

    function beginCellEdit(td) {
        if (!editContext.editable || activeEditor) return;
        // 保留中のセル詳細表示を取り消す（編集欄の上にモーダルが被るのを防ぐ）
        clearTimeout(cellClickTimer);
        const rows = filteredResultData();
        const row = rows[Number(td.dataset.r)];
        if (!row) return;
        const keys = Object.keys(row);
        const col = keys[Number(td.dataset.c)];
        // キー列そのものの編集は行の同定を壊すので許さない（実クライアントも同様）
        if (editContext.keyCols.includes(col)) {
            // 詳細モーダルが後から重なってトーストを覆っていたので、こちらで畳む
            if (typeof closeModal === 'function') closeModal('cellModal');
            showToast(i18nT('キー列（{0}）は直接編集できません。行を見分ける鍵だからです。', col), true);
            return;
        }
        const baseCol = editContext.colMap[col];
        if (!baseCol) { showToast(i18nT('列 \'{0}\' は基底表の列ではないため編集できません。', col), true); return; }

        const original = { text: td.textContent, value: row[col] };
        const input = document.createElement('input');
        input.type = 'text';
        // 空欄は NULL。空文字を入れたいときは '' と打つ。
        //
        // グリッドは [NULL] と [empty] を別物として見せているのに、編集では
        // 「空にすると必ず NULL」で、空文字を作り分ける手が無かった。
        // 空文字のセルを開いたときは '' を入れておく（そのまま Enter すれば往復する）
        input.value = row[col] === null || row[col] === undefined ? ''
            : (row[col] === '' ? "''" : String(row[col]));
        input.title = i18nT("Enter で確定 · Esc で取り消し。空欄で NULL、'' で空文字になります。");
        input.setAttribute('aria-label', i18nT('{0} の値。{1}', col, input.title));
        // セルの幅に閉じ込めない。
        // 74px のセルに 338px ぶんの文字を入れると、書いている場所しか見えない。
        // 入っている量に合わせて右へ広げる（列幅は動かさず、編集中だけ重ねる）
        input.className = 'absolute z-40 bg-white border border-blue-400 rounded px-1 py-0.5 font-mono text-xs outline-none shadow-lg';
        td.textContent = '';
        td.classList.add('bg-blue-50');
        td.style.position = 'relative';
        td.appendChild(input);
        const fitEditor = () => {
            const cell = td.getBoundingClientRect().width;
            const room = Math.max(0, (els.resArea.getBoundingClientRect().right - td.getBoundingClientRect().left) - 8);
            // 中身の幅 + 余白。セル幅を下限、結果領域の右端までを上限にする
            const want = Math.min(Math.max(input.scrollWidth + 24, cell - 8), Math.max(cell - 8, room));
            input.style.width = Math.round(want) + 'px';
        };
        input.addEventListener('input', fitEditor);
        setTimeout(fitEditor, 0);
        // 確定と取り消しの言い方を、その場に出す（説明は NULL の話しかしていなかった）
        const tip = document.createElement('div');
        tip.className = 'absolute left-0 top-full mt-0.5 z-40 whitespace-nowrap rounded bg-gray-800 text-gray-100 text-[10px] px-1.5 py-0.5 shadow';
        tip.textContent = i18nT('Enter で確定 · Esc で取り消し');
        td.appendChild(tip);
        activeEditor = { td, original, row, col, baseCol };
        input.focus();
        input.select();

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitCellEdit(input.value); }
            else if (e.key === 'Escape') { e.preventDefault(); closeCellEditor(true); }
        });
        input.addEventListener('blur', () => { if (activeEditor) closeCellEditor(true); });
    }

    // 入力文字列を列の型に合わせた値へ寄せる。空欄は NULL 扱い
    function coerceCellInput(text, prev) {
        if (text === '') return null;
        // '' は空文字そのもの。これが無いと空文字を入力する手段が無い
        // （空欄は NULL に取られる）。値が本当に "''" だった場合は
        // 詳細モーダルからコピーして貼り直せば入る
        if (text === "''") return '';
        if (typeof prev === 'number' && text.trim() !== '' && !isNaN(text)) return Number(text);
        if (typeof prev === 'boolean') {
            const t = text.trim().toLowerCase();
            if (t === 'true' || t === '1') return true;
            if (t === 'false' || t === '0') return false;
        }
        return text;
    }

    function commitCellEdit(text) {
        if (!activeEditor) return;
        const { td, original, row, col, baseCol } = activeEditor;
        const newVal = coerceCellInput(text, original.value);
        activeEditor = null;
        td.classList.remove('bg-blue-50');
        if (newVal === original.value) { td.textContent = original.text; return; }

        // 値もキーもすべてプレースホルダでバインドする（文字列連結による SQL 組み立てを避ける）
        const keyBase = editContext.keyBase;
        const where = keyBase.map(c => `${c} = ?`).join(' AND ');
        const params = [newVal, ...editContext.keyCols.map(k => row[k])];
        const sql = `UPDATE ${editContext.table} SET ${baseCol} = ? WHERE ${where}`;
        let res;
        try { res = LuminaDB.query(sql, params); } catch (e) { res = { error: e.message }; }
        if (res && res.error) {
            td.textContent = original.text;
            showToast(res.error, true);
            logToConsole('error', sqlSummary(sql), res.error, sql);
            return;
        }
        row[col] = newVal;
        renderDisplay(true);
        renderTree();
        triggerAutoSave();
        // 直前の 1 セルは戻せるようにする。
        //
        // グリッドでいちばん起きやすい事故は「隣のセルを直してしまう」ことなのに、
        // ここだけ取り消しが無く、トーストは「更新しました」と言うだけだった。
        // 元の値と行の同定キーを覚えておき、押されたらそれで書き戻す
        lastCellEdit = {
            table: editContext.table, baseCol,
            where, keyVals: editContext.keyCols.map(k => row[k]),
            prev: original.value, next: newVal
        };
        showToast(i18nT('{0}.{1} を更新しました。', editContext.table, baseCol), false,
            { label: i18nT('元に戻す'), fn: undoLastCellEdit });
        logToConsole('query', sqlSummary(sql), i18nT('1 行処理 · セル編集'), sql);
    }

    els.resArea.addEventListener('dblclick', (e) => {
        const td = e.target.closest('td');
        if (td && td.dataset.r !== undefined) beginCellEdit(td);
    });

    // ============================================================================
    // 行の追加・削除（編集可能なグリッドのみ）
    // 対象行はセルのクリックで選ばれた行。実DBクライアントと同じく、
    // 削除はキー列で 1 行だけを狙い撃ちする
    // ============================================================================
    let selectedRowIdx = null;

    // 消す相手を指す印なので、はっきり見える濃さにする。
    // bg-blue-50/60 は白地との差がほぼ無く、どの行が対象かを目で追えなかった
    const ROW_SEL_CLASS = ['bg-blue-100', 'outline', 'outline-2', 'outline-blue-500', '-outline-offset-2'];

    function highlightSelectedRow() {
        els.resArea.querySelectorAll('#resultsTbody tr').forEach(tr => {
            tr.classList.remove('bg-blue-50/60', ...ROW_SEL_CLASS);
            tr.removeAttribute('aria-selected');
        });
        if (selectedRowIdx === null) return;
        const td = els.resArea.querySelector(`#resultsTbody td[data-r="${selectedRowIdx}"]`);
        if (td && td.parentElement) {
            td.parentElement.classList.add(...ROW_SEL_CLASS);
            td.parentElement.setAttribute('aria-selected', 'true');
        }
    }

    // 押せない操作の見せ方。
    //
    // `disabled` を立てると**押しても何も起きない**ので、理由を知る手段が
    // title だけになる。灰色のボタンにカーソルを載せて説明を読む人はまずいないし、
    // 触る機械にはそもそもホバーが無い。
    //
    // 代わりに、押せる形のまま残して `aria-disabled` で伝え、押されたら理由を言う。
    // 「押したのに何も起きない」より「押したら理由が出る」ほうが先へ進める
    // 名前は lumina 前置にする。素のスクリプトなのでトップレベルの宣言は
    // そのまま window へ乗り、埋め込んだ先と名前がぶつかり得る（lint #17）
    function luminaSetUnavailable(btn, why) {
        if (!btn) return;
        const off = !!why;
        btn.disabled = false;                       // 押せるままにする（理由を言うため）
        btn.setAttribute('aria-disabled', off ? 'true' : 'false');
        btn.classList.toggle('opacity-50', off);
        btn.dataset.why = off ? why : '';
    }
    // 押せない操作が押されたら理由を出し、そこで止める。
    // capture で受けて、後ろの本来の処理へ進ませない
    document.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('[aria-disabled="true"]') : null;
        if (!b || !b.dataset || !b.dataset.why) return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof showToast === 'function') showToast(b.dataset.why, true);
    }, true);

    function setRowActionsEnabled() {
        const add = document.getElementById('addRowBtn');
        const del = document.getElementById('delRowBtn');
        if (!add || !del) return;
        // 押せないときは、何をするかではなく**なぜ今は押せないか**を書く。
        // v1.50 で書き出しメニューだけ直したので、ここが取り残されていた
        const why = db.readOnly ? i18nT('読み取り専用にしているので、行は足せません。')
            : !editContext.editable ? i18nT('この結果は基底表の行に対応付けられないので、行は足せません。')
            : null;
        add.title = why || i18nT('基底表へ空の行を追加する');
        del.title = db.readOnly ? i18nT('読み取り専用にしているので、行は消せません。')
            : !editContext.editable ? i18nT('この結果は基底表の行に対応付けられないので、行は消せません。')
            : selectedRowIdx === null ? i18nT('先に行を選んでください（行番号かセルをクリック）。')
            : i18nT('選択中の行を基底表から削除する');
        // 理由はもう組み立ててあるので、それをそのまま押されたときの答えにする
        luminaSetUnavailable(add, editContext.editable ? null : add.title);
        luminaSetUnavailable(del, (!editContext.editable || selectedRowIdx === null) ? del.title : null);
    }

    els.resArea.addEventListener('click', (e) => {
        const td = e.target.closest('td');
        if (!td) return;
        // 行番号のセル（行の取っ手）か、データのセルか。
        // 取っ手には data-c が無いので、セル編集や範囲選択の対象にはしない
        const idx = td.dataset.rowhandle !== undefined ? td.dataset.rowhandle : td.dataset.r;
        if (idx === undefined) return;
        selectedRowIdx = Number(idx);
        highlightSelectedRow();
        setRowActionsEnabled();
    });

    document.getElementById('addRowBtn').addEventListener('click', () => {
        if (!editContext.editable) return;
        // 空行を1つ足す。既定値・AUTO_INCREMENT はエンジン側が埋める。
        //
        // ただし、鍵が自動で埋まらない表では必ず落ちる
        //   NOT NULL constraint failed: Column 'id' cannot be NULL.
        // 同梱の users がまさにそれで（主キー id、AUTO_INCREMENT なし）、
        // ボタンは有効なのに押すと生のエンジンエラーが出るだけだった。
        // 落ちると判っているなら、押す前にそう言って、代わりの一手を書く
        const res = LuminaDB.query(`INSERT INTO ${editContext.table} DEFAULT VALUES`);
        if (res && res.error) {
            const t = db.tables[editContext.table];
            const needsKey = t && t.primaryKey && t.autoIncrementCol !== t.primaryKey
                && !(t.defaults && t.defaults[t.primaryKey] !== undefined);
            if (needsKey) {
                const cols = Object.keys(t.cols);
                const stmt = `INSERT INTO ${editContext.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
                showToast(i18nT('{0} は「{1}」を自分で決める表なので、空の行は足せません。INSERT 文をエディタに用意しました。',
                    editContext.table, t.primaryKey), true, {
                    label: i18nT('エディタへ'),
                    fn: () => { loadIntoEditor(stmt); els.query.focus(); }
                });
                return;
            }
            showToast(res.error, true);
            return;
        }
        showToast(i18nT('{0} に行を追加しました。', editContext.table));
        logToConsole('query', `INSERT INTO ${editContext.table} DEFAULT VALUES`, i18nT('1 行処理 · 行追加'), `INSERT INTO ${editContext.table} DEFAULT VALUES`);
        renderTree();
        triggerAutoSave();
        runQuery();   // 追加行を含めて取り直す
    });

    document.getElementById('delRowBtn').addEventListener('click', () => {
        if (!editContext.editable || selectedRowIdx === null) return;
        const rows = filteredResultData();
        const row = rows[selectedRowIdx];
        if (!row) return;
        const where = editContext.keyBase.map(c => `${c} = ?`).join(' AND ');
        const params = editContext.keyCols.map(k => row[k]);
        const sql = `DELETE FROM ${editContext.table} WHERE ${where}`;
        let res;
        try { res = LuminaDB.query(sql, params); } catch (err) { res = { error: err.message }; }
        if (res && res.error) { showToast(res.error, true); logToConsole('error', sqlSummary(sql), res.error, sql); return; }
        selectedRowIdx = null;
        // 消した行の中身を控えて、その場で戻せるようにする。
        // セルの編集には「元に戻す」が付くのに、より重い行の削除には
        // 付いていなかった（逃げ道が、要らないほうにだけあった）
        const undoCols = Object.keys(row);
        const undoSql = `INSERT INTO ${editContext.table} (${undoCols.join(', ')})`
            + ` VALUES (${undoCols.map(() => '?').join(', ')})`;
        const undoVals = undoCols.map(c => row[c]);
        showToast(i18nT('{0} から 1 行削除しました。', editContext.table), false, {
            label: i18nT('元に戻す'),
            fn: () => {
                const back = LuminaDB.query(undoSql, undoVals);
                if (back && back.error) { showToast(i18nT('戻せませんでした: {0}', back.error), true); return; }
                showToast(i18nT('削除した行を戻しました。'));
                renderTree(); triggerAutoSave(); runQuery();
            }
        });
        logToConsole('query', sqlSummary(sql), i18nT('1 行処理 · 行削除'), sql);
        renderTree();
        triggerAutoSave();
        runQuery();
    });

    // 選んだ件数を覚える。隣の「上限」は覚えるのに、こちらだけ毎回 100 へ戻っていた。
    // 大きい表を扱う人は開くたびに選び直すことになる。
    // 値は 'all' か数字だけなので、暗号化した置き場を使うまでもない
    const DISP_LIMIT_KEY = 'luminadb_display_limit';
    try {
        const saved = localStorage.getItem(DISP_LIMIT_KEY);
        if (saved && [...els.dispLimit.options].some(o => o.value === saved)) els.dispLimit.value = saved;
    } catch (e) { /* 置き場が使えない環境では既定のまま */ }
    els.dispLimit.addEventListener('change', () => {
        try { localStorage.setItem(DISP_LIMIT_KEY, els.dispLimit.value); } catch (e) { /* 覚えられなくても効く */ }
        renderDisplay(true);
    });

    // 「件数」の表示を、いま画面が対象にしている行数へ合わせる。
    // 絞り込みで 15 件になっているのに件数は 5,000 のままで、
    // 脚注（15 / 15 件を表示）と画面の中で食い違っていた
    function refreshRowMetric() {
        if (!els.mRows || !currentResultData) return;
        const total = currentResultData.length;
        const shown = (typeof filteredResultData === 'function' ? filteredResultData() : currentResultData).length;
        els.mRows.textContent = shown === total
            ? total.toLocaleString()
            : i18nT('{0}（全 {1}）', shown.toLocaleString(), total.toLocaleString());
        // 見出しも合わせる。数だけ絞り込み後にすると
        // 「取得した行 6（全 10）」となり、見出しと数が別のことを言う
        setRowsMetricKind(shown === total ? rowsMetricKind : 'filtered');
    }

    // 絞り込み入力: 入力のたびに再描画する（元データは保持したまま表示だけ絞る）
    if (els.resFilter) {
        els.resFilter.addEventListener('input', () => {
            resultFilter = els.resFilter.value;
            clearRowSelection();   // 絞り込みで添字の指す行が変わるため
            renderDisplay(true);
            refreshRowMetric();
        });
        document.getElementById('resultFilterClear').addEventListener('click', () => {
            els.resFilter.value = ''; resultFilter = ''; clearRowSelection(); renderDisplay(true);
            refreshRowMetric(); els.resFilter.focus();
        });
    }

    document.getElementById('resultsContainer').addEventListener('scroll', function(e) {
        const { scrollTop, scrollHeight, clientHeight } = e.target;
        if (scrollTop + clientHeight >= scrollHeight - 50) {
            renderDisplay(false);
        }
    });

    // 検査（test-suite-v72）と他のモジュールから触るための入口。
    // SQL の組み立ては黙って間違えると気づけない種類の処理なので、
    // 画面越しではなく直接呼んで確かめられるようにしておく
    window.luminaWrapWithCondition = wrapWithCondition;
    window.luminaSqlValueLiteral = sqlValueLiteral;
    window.luminaQuoteIdent = quoteIdent;
    window.applyResultColWidths = applyResultColWidths;
    window.resetResultColWidths = resetResultColWidths;
    window.closeColStats = closeColStats;
    window.openColStats = openColStats;
    window.applyGridFilter = applyGridFilter;

    // ============================================================================
    // セルの範囲選択 — 表計算と同じ「囲んで、数えて、貼る」
    //
    //   これまで選べたのは行 1 つ（＋行削除の対象）とセル 1 つだけだった。
    //   「この 3 列だけ Excel へ持っていく」「この範囲の合計を見る」が
    //   できず、TSV コピーは常に全行が対象になっていた。
    //
    //   選択は **絞り込み後の行番号 × 列番号** で持つ。DOM の位置ではないので、
    //   無限スクロールで行が足されても選択が崩れない
    // ============================================================================
    // { r1, c1, r2, c2 } または null
    let cellSel = null;
    let selAnchor = null;      // ドラッグ・Shift 拡張の起点
    let selDragging = false;

    const selNorm = (s) => s && ({
        r1: Math.min(s.r1, s.r2), r2: Math.max(s.r1, s.r2),
        c1: Math.min(s.c1, s.c2), c2: Math.max(s.c1, s.c2)
    });

    function selCount(s) {
        const n = selNorm(s);
        return n ? (n.r2 - n.r1 + 1) * (n.c2 - n.c1 + 1) : 0;
    }

    // 選択されているセルへ印を付ける。行が後から足されるので、描くたびに当て直す
    function paintSelection() {
        const tbody = els.resArea.querySelector('#resultsTbody');
        if (!tbody) return;
        const n = selNorm(cellSel);
        tbody.querySelectorAll('td[data-r].cell-selected').forEach(td => td.classList.remove('cell-selected'));
        if (!n) return;
        tbody.querySelectorAll('td[data-r]').forEach(td => {
            const r = Number(td.dataset.r), c = Number(td.dataset.c);
            if (r >= n.r1 && r <= n.r2 && c >= n.c1 && c <= n.c2) td.classList.add('cell-selected');
        });
    }

    // 選択範囲の値（2 次元配列）。コピーと集計の両方がここを使う
    function selValues() {
        const n = selNorm(cellSel);
        if (!n) return [];
        const rows = filteredResultData() || [];
        const keys = rows.length ? Object.keys(rows[0]) : [];
        const out = [];
        for (let r = n.r1; r <= n.r2; r++) {
            const row = rows[r];
            if (!row) continue;
            const line = [];
            for (let c = n.c1; c <= n.c2; c++) line.push(row[keys[c]]);
            out.push(line);
        }
        return out;
    }

    // 「いま選んでいるもの」を数字で出す。表計算の人が最初に探す場所なので、
    // 実行時間・件数と同じ並びに置く
    function renderSelectionStat() {
        const el = document.getElementById('selectionStat');
        if (!el) return;
        const cells = selCount(cellSel);
        if (cells <= 1) { el.classList.add('hidden'); el.textContent = ''; syncSelectionMetric(); return; }
        const flat = selValues().flat();
        const nums = flat.filter(v => typeof v === 'number' && Number.isFinite(v));
        const parts = [i18nT('{0} セル', cells.toLocaleString())];
        if (nums.length) {
            const sum = nums.reduce((a, b) => a + b, 0);
            const avg = sum / nums.length;
            const round = (x) => Number(x.toFixed(Math.abs(x) < 10 ? 4 : 2)).toLocaleString();
            parts.push(i18nT('合計 {0}', round(sum)));
            parts.push(i18nT('平均 {0}', round(avg)));
            parts.push(i18nT('数値 {0}', nums.length.toLocaleString()));
        }
        el.textContent = parts.join(' · ');
        el.classList.remove('hidden');
        syncSelectionMetric();
        el.title = i18nT('選択範囲。Ctrl+C でコピーできます（TSV なので表計算へそのまま貼れます）。');
    }

    function setCellSelection(sel) {
        cellSel = sel;
        paintSelection();
        renderSelectionStat();
    }
    function clearCellSelection() { setCellSelection(null); }

    function selFromEvent(td) {
        return { r: Number(td.dataset.r), c: Number(td.dataset.c) };
    }

    els.resArea.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target.closest('.col-resizer') || e.target.closest('.col-menu-btn')) return;
        const td = e.target.closest('td[data-r]');
        if (!td || activeEditor) return;
        const { r, c } = selFromEvent(td);
        if (e.shiftKey && selAnchor) {
            setCellSelection({ r1: selAnchor.r, c1: selAnchor.c, r2: r, c2: c });
        } else {
            selAnchor = { r, c };
            setCellSelection({ r1: r, c1: c, r2: r, c2: c });
        }
        selDragging = true;
    });
    els.resArea.addEventListener('pointerover', (e) => {
        if (!selDragging || !selAnchor) return;
        const td = e.target.closest('td[data-r]');
        if (!td) return;
        const { r, c } = selFromEvent(td);
        setCellSelection({ r1: selAnchor.r, c1: selAnchor.c, r2: r, c2: c });
    });
    ['pointerup', 'pointercancel'].forEach(ev =>
        window.addEventListener(ev, () => { selDragging = false; }));

    // キーボードでも広げられる（Shift+矢印）。移動そのものは既存の矢印が担う
    els.resArea.addEventListener('keydown', (e) => {
        const td = e.target.closest && e.target.closest('td[data-r]');
        if (!td || !e.shiftKey) return;
        const dirs = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
        const d = dirs[e.key];
        if (!d) return;
        e.preventDefault();
        const { r, c } = selFromEvent(td);
        if (!selAnchor) selAnchor = { r, c };
        const cur = cellSel || { r1: r, c1: c, r2: r, c2: c };
        const nr = Math.max(0, cur.r2 + d[0]);
        const nc = Math.max(0, cur.c2 + d[1]);
        setCellSelection({ r1: selAnchor.r, c1: selAnchor.c, r2: nr, c2: nc });
        const next = els.resArea.querySelector(`td[data-r="${nr}"][data-c="${nc}"]`);
        if (next) { try { next.focus(); } catch (err) { /* 画面外なら移らないだけ */ } }
    });

    // Ctrl+C: 選択範囲を TSV で。表計算へそのまま貼れる形にする。
    // 選択が 1 セル以下のときは何もしない（ブラウザ既定のコピーに任せる）
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'c' || e.shiftKey || e.altKey) return;
        if (activeEditor) return;
        if (selCount(cellSel) <= 1) return;
        if (!els.resArea.contains(document.activeElement)) return;
        e.preventDefault();
        const text = selValues()
            .map(line => line.map(v => (v === null || v === undefined) ? '' : String(v).replace(/[\t\r\n]/g, ' ')).join('\t'))
            .join('\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text)
                .then(() => showToast(i18nT('{0} セルをコピーしました。', selCount(cellSel).toLocaleString())))
                .catch(() => showToast(i18nT('クリップボードへコピーできませんでした。'), true));
        }
    });

    window.luminaCellSelection = () => (cellSel ? selNorm(cellSel) : null);
    window.luminaSetCellSelection = setCellSelection;
    window.luminaSelValues = selValues;
    window.clearCellSelection = clearCellSelection;
    window.paintSelection = paintSelection;
