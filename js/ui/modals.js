    // ============================================================================
    // [Modals] - モーダルの開閉ワイヤリング
    // ============================================================================
    // 一覧は HTML から集める。
    //
    // 以前はここに 14 枚を手で並べていた。モーダルを 1 枚足した人が
    // この配列に書き足すのを忘れると、Esc で閉じない・フォーカスが閉じ込められない・
    // 背景が inert にならない、という状態のものが 1 枚だけ混ざる。
    // 「登録し忘れ」で壊れるなら、登録をやめて宣言から読む:
    //
    //   <div id="fooModal" role="dialog" aria-modal="true" data-autofocus="fooSearch">
    //   <button data-opens="fooModal">        ← 開くボタン（任意）
    //
    // data-autofocus は「開いた直後にフォーカスを置く要素の id」。
    // 検索欄を持つモーダルには必ず付ける（付けないと、打ち始めるまでに
    // 背後の 500 個超のボタンを Tab で通り抜けることになる）
    const modals = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].map(el => ({
        wrap: el.id,
        autoFocus: el.dataset.autofocus || null
    }));
    const modalById = Object.create(null);
    modals.forEach(m => { modalById[m.wrap] = m; });

    // ------------------------------------------------------------------
    // フォーカス管理
    //
    // 以前はクラスの付け外しだけで、フォーカスをまったく動かしていなかった。
    // そのため
    //   ・モーダルを開いてもフォーカスはエディタに残ったまま
    //   ・Tab で背後のサイドバー・ツールバーへ出て行ける（閉じ込めが無い）
    //   ・閉じてもどこへ戻るか決まっていない
    // となり、キーボードだけでは実質使えなかった。
    // 開いた元の要素を控えて、閉じたら必ずそこへ返す
    // ------------------------------------------------------------------
    const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]),'
        + ' select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    let focusReturnTo = null;

    function isOpen(el) { return !el.classList.contains('hidden'); }
    function openModalEls() { return modals.map(m => document.getElementById(m.wrap)).filter(isOpen); }

    // 開いた順。**「最前面」を document の並び順で決めてはいけない**。
    //
    // 以前ここは「一覧の配列の最後に出てくる開いているもの」を返していた。
    // その一覧が手書きだったあいだは、たまたま欲しい順になっていただけで、
    // HTML から集める形に変えた途端に意味が変わった
    // （cellModal が shortcutModal より後ろへ回り、
    //   ショートカット一覧を開いて Esc を押すと cellModal のほうが閉じた）。
    // 重ねて開いたときにどれが手前かは、開いた順でしか決まらない
    const openOrder = [];
    function noteOpened(id) {
        const i = openOrder.indexOf(id);
        if (i !== -1) openOrder.splice(i, 1);
        openOrder.push(id);
    }
    function noteClosed(id) {
        const i = openOrder.indexOf(id);
        if (i !== -1) openOrder.splice(i, 1);
    }
    // いちばん後に開いた（＝最前面の）モーダル。Esc とフォーカス閉じ込めの対象
    function topModal() {
        for (let i = openOrder.length - 1; i >= 0; i--) {
            const el = document.getElementById(openOrder[i]);
            if (el && isOpen(el)) return el;
            noteClosed(openOrder[i]);        // 直に隠されたものは記録から外す
        }
        // openModal を通さずに開かれたもの（外部コードやテストの後片付け）は
        // 開いた順が判らないので、document の並びで最後のものを手前とみなす
        const open = openModalEls();
        return open.length ? open[open.length - 1] : null;
    }
    function visibleFocusables(el) {
        return [...el.querySelectorAll(FOCUSABLE)].filter(n => n.offsetParent !== null || n === document.activeElement);
    }

    // ------------------------------------------------------------------
    // 重ねたときの前後関係。
    //
    // どのモーダルも `z-50` で、位置が同じなら**後に書いてあるほうが手前**になる。
    // つまり前後が「開いた順」ではなく「HTML の並び順」で決まっていた。
    // 設定（HTML の末尾）から データ画面 や キー操作 を開くと、開いたばかりの
    // ほうが設定の**裏**に出る——押した本人には何も起きていないように見える
    // （暗幕が 2 枚重なって暗くなるだけ）。Esc とフォーカスの閉じ込めは
    // openOrder を見ているので正しく最前面を指しており、**見た目だけがずれていた**。
    //
    // 開いた順に z-index を振り直す。閉じたら inline style を外して元へ戻す。
    // 実体は下の syncBackgroundInert の中（グローバルをこれ以上増やさないため。
    // 素のスクリプトなので、ここに関数を 1 つ足すとグローバルが 1 つ増える）
    // ------------------------------------------------------------------

    // ------------------------------------------------------------------
    // モーダルが開いている間、背後を触れなくする。
    //
    // aria-modal="true" は「これはモーダルだ」と宣言するだけで、
    // 背後を読ませない効力は無い。フォーカスの閉じ込め（下の Tab 処理）は
    // Tab キーしか止められないので、スクリーンリーダーのブラウズモードでは
    // 背後の 500 個超のボタン・表・結果セルをそのまま読み進められていた。
    //
    // inert を当てると、フォーカスもポインタも支援技術の走査も一度に止まる。
    // 対応していない環境のために aria-hidden も並べて置く
    // （フォーカスは上の閉じ込めが受け持つので、読み上げだけ塞げばよい）
    const BACKDROP_IDS = ['sidebar', 'sidebarBackdrop', 'consoleLauncher', 'consolePanel'];
    function backgroundEls() {
        const els = BACKDROP_IDS.map(id => document.getElementById(id)).filter(Boolean);
        const main = document.querySelector('main');
        if (main) els.push(main);
        return els;
    }
    // **状態から引き直す**。開閉のたびに立てたり倒したりはしない。
    //
    // 最初はそう書いていたが、モーダルを openModal / closeModal を通さずに
    // `el.classList.add('hidden')` で直に隠す箇所がある（テストの後片付けなど）。
    // その場合だけ inert が外れずに残り、以降ずっと本体を触れなくする
    // ——「1 か所でも作法を外すと全体が死ぬ」作りになっていた。
    // いま開いているモーダルがあるかどうかだけを見て、毎回そこから決める
    function syncBackgroundInert() {
        // 前後関係も同じ「状態から引き直す」扱いにする。ここは開閉の作法を
        // 通さず class を直に触られた場合でも（MutationObserver 経由で）走る。
        // z-index は style なので、class を見ている観測を蹴り返さない
        const stack = [];
        openOrder.forEach(id => {
            const el = document.getElementById(id);
            if (el && isOpen(el)) stack.push(el);
        });
        modals.forEach(m => {
            const el = document.getElementById(m.wrap);
            if (el && stack.indexOf(el) === -1) el.style.zIndex = '';
        });
        stack.forEach((el, i) => { el.style.zIndex = String(50 + i); });

        const on = openModalEls().length > 0;
        backgroundEls().forEach(el => {
            const has = el.hasAttribute('inert');
            if (on === has) return;
            if (on) { el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true'); }
            else { el.removeAttribute('inert'); el.removeAttribute('aria-hidden'); }
        });
    }
    // class を直に触られても追随する。開閉の作法に頼らないための保険。
    //
    // 一覧は宣言（role="dialog"）から集めているのに、**観測だけが読み込み時に
    // 居たものへ固定**されていた。後から DOM へ足したモーダルは、
    //   ・class を直に触っても背景の inert が同期されない
    //   ・modals / modalById にも載らないので Esc も閉じ込めも効かない
    // という、まさに「登録し忘れで 1 枚だけ挙動が違う」状態に戻る。
    // 足されたことに気づけるよう、body 全体も見る
    (function watchModalVisibility() {
        if (typeof MutationObserver !== 'function') return;
        const mo = new MutationObserver(syncBackgroundInert);
        const watch = (el) => {
            if (!el || el.__luminaModalWatched) return;
            el.__luminaModalWatched = true;
            mo.observe(el, { attributes: true, attributeFilter: ['class'] });
        };
        const register = (el) => {
            if (!el.id || modalById[el.id]) return;
            const m = { wrap: el.id, autoFocus: el.dataset.autofocus || null };
            modals.push(m);
            modalById[el.id] = m;
        };
        modals.forEach(m => watch(document.getElementById(m.wrap)));

        // 後から足された role="dialog" を拾う
        const added = new MutationObserver(records => {
            let found = false;
            for (const rec of records) {
                for (const node of rec.addedNodes) {
                    if (!node || node.nodeType !== 1) continue;
                    const list = node.matches && node.matches('[role="dialog"][aria-modal="true"]')
                        ? [node]
                        : [...(node.querySelectorAll ? node.querySelectorAll('[role="dialog"][aria-modal="true"]') : [])];
                    list.forEach(el => { register(el); watch(el); found = true; });
                }
            }
            if (found) syncBackgroundInert();
        });
        if (document.body) added.observe(document.body, { childList: true, subtree: true });
    })();

    // ------------------------------------------------------------------
    // いま手前にある画面の名前。ブラウザのタブ名に出す（js/ui/state.js が読む）
    // ------------------------------------------------------------------
    function luminaTopModalTitle() {
        const el = topModal();
        if (!el) return '';
        const id = el.getAttribute('aria-labelledby');
        const h = id ? document.getElementById(id) : null;
        return h ? (h.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) : '';
    }
    window.luminaTopModalTitle = luminaTopModalTitle;

    // ------------------------------------------------------------------
    // ブラウザの「戻る」で画面を閉じる
    //
    // 画面を開いているとき、戻るボタンを押すと**このページごと出て行っていた**。
    // 出て行っても中身は消えない（このブラウザへ保存してある）が、
    // 書きかけの文と開いていた場所は失う。**戻る＝1 つ前へ**という
    // いちばん強い習慣に、画面を閉じる動きを割り当てる。
    //
    // 履歴に積めない置かれ方（file:// など）では何もしない——
    // 積めなかったときに閉じる側だけ動かすと、閉じられない画面ができる
    // ------------------------------------------------------------------
    let luminaModalHistoryArmed = false;
    function luminaArmModalHistory() {
        if (luminaModalHistoryArmed) return;
        try {
            history.pushState({ luminaModal: true }, '');
            luminaModalHistoryArmed = true;
        } catch (e) { /* 積めない置かれ方では、Esc と ✕ だけで閉じる */ }
    }
    function luminaDisarmModalHistory() {
        if (!luminaModalHistoryArmed) return;
        luminaModalHistoryArmed = false;
        // 積んだぶんを自分で降ろす。降ろすと popstate が鳴るが、
        // 上で先に false にしてあるので閉じ直しにはならない
        try { if (history.state && history.state.luminaModal) history.back(); } catch (e) { /* noop */ }
    }
    window.addEventListener('popstate', () => {
        if (!luminaModalHistoryArmed) return;
        luminaModalHistoryArmed = false;
        // 重なって開いていても、戻るの 1 回で元の画面まで返す
        openModalEls().forEach(el => closeModal(el.id));
    });
    // 変数と同じ名前を window へ置かないこと。let の束縛が勝って、
    // 呼ぼうとすると「関数ではない」になる（実測でそうなった）
    window.luminaModalHistoryOn = () => luminaModalHistoryArmed;

    function openModal(id) {
        const el = document.getElementById(id);
        if (!el || isOpen(el)) return;
        // 最初の 1 枚を開くときだけ戻り先を控える（確認ダイアログの重ね開きで上書きしない）
        if (openModalEls().length === 0) {
            luminaArmModalHistory();
            focusReturnTo = document.activeElement;
            // 裏で開いたままのメニュー類を先に畳む。残っていると背景を inert に
            // した後も「開いている」ままで、Esc をそちらが受けてしまう
            if (typeof luminaDismissAbove === 'function') luminaDismissAbove(LUMINA_DISMISS_PRIORITY.modal);
        }
        el.classList.remove('hidden');
        noteOpened(id);
        syncBackgroundInert();
        const spec = modalById[id];
        const target = (spec && spec.autoFocus && document.getElementById(spec.autoFocus))
            || visibleFocusables(el)[0]
            || el;
        // 表示直後はレイアウトが確定していないことがあるので 1 タスク後に当てる。
        // requestAnimationFrame は**隠れたタブでは発火しない**ので使わない
        // （ヘッドレスの検査でモーダルのフォーカスが当たらなくなる）
        setTimeout(() => { try { target.focus(); } catch (e) { /* 消えていれば何もしない */ } }, 0);
        // 開いたことを中身の担当へ知らせる。
        //
        // 履歴の一覧は、置き場が読めた**起動時に一度だけ**描いていた。
        // そのため開くたびに起動時点の中身が出ており、そのセッションで
        // 実行したクエリは（保存はされているのに）一覧に出てこなかった
        // ——履歴の役目そのものが果たせていない状態だった。
        // 個別に呼び出しを足すと同じ抜けをまた作るので、開いたら必ず鳴る合図にする
        el.dispatchEvent(new CustomEvent('lumina:modalopen', { detail: { id }, bubbles: false }));
        if (typeof refreshDocumentTitle === 'function') refreshDocumentTitle();
    }
    function closeModal(id) {
        const el = document.getElementById(id);
        if (!el || !isOpen(el)) return;
        // 閉じる前に、中にフォーカスが残っていないかを見る（残ったまま display:none にすると
        // フォーカスが body へ落ちて、キーボード操作の現在地が判らなくなる）
        const hadFocus = el.contains(document.activeElement);
        el.classList.add('hidden');
        noteClosed(id);
        // inert を外してから戻す。付いたままだと focus() が効かない
        syncBackgroundInert();
        el.dispatchEvent(new CustomEvent('lumina:modalclose', { detail: { id }, bubbles: false }));
        if (openModalEls().length === 0) {
            if (hadFocus && focusReturnTo && document.contains(focusReturnTo)) {
                try { focusReturnTo.focus(); } catch (e) { /* 消えていれば何もしない */ }
            }
            focusReturnTo = null;
            luminaDisarmModalHistory();
        }
        if (typeof refreshDocumentTitle === 'function') refreshDocumentTitle();
    }
    // '?' でショートカット一覧、Esc で最前面のモーダルを閉じる。
    // 入力欄にフォーカスがあるときは '?' を打てなくなるので拾わない
    document.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName) || '';
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);
        if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            // 一覧は「設定」の「キー操作」の札（js/ui/settings.js）。
            // 読み込み順で settings.js が後なので、無ければ設定を開くだけにする
            if (typeof luminaOpenShortcutList === 'function') luminaOpenShortcutList();
            else openModal('settingsModal');
            return;
        }
        // Esc はここでは拾わない。dismiss.js が 1 か所で受けて、
        // 「いちばん手前の 1 つ」だけを閉じる（下の luminaRegisterDismiss を参照）
        // フォーカスの閉じ込め。モーダルの外へ Tab で出させない
        if (e.key === 'Tab') {
            const top = topModal();
            if (!top) return;
            const items = visibleFocusables(top);
            if (items.length === 0) { e.preventDefault(); return; }
            const first = items[0], last = items[items.length - 1];
            if (!top.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
    // Esc の受け口へ登録する。モーダルは「開いている中の最前面 1 枚」、
    // 引き出しはそれより後ろ（モーダルが開いていればそちらが先に閉じる）
    luminaRegisterDismiss({
        name: 'modal',
        priority: LUMINA_DISMISS_PRIORITY.modal,
        isOpen: () => !!topModal(),
        close: () => { const top = topModal(); if (top) closeModal(top.id); }
    });
    luminaRegisterDismiss({
        name: 'sidebarDrawer',
        priority: LUMINA_DISMISS_PRIORITY.drawer,
        isOpen: () => document.body.dataset.sidebar === 'open',
        close: () => closeSidebar()
    });

    // 閉じる（× と背景）はどのモーダルでも同じ形なので、宣言から結ぶ
    modals.forEach(m => {
       const modalEl = document.getElementById(m.wrap);
       if (!modalEl) return;
       modalEl.querySelectorAll('.closeModalBtn, .closeModalBg').forEach(el => {
         el.addEventListener('click', () => closeModal(m.wrap));
       });
    });
    // 開くボタンは data-opens="<モーダルの id>" で宣言する。
    // ここに一覧を持たないので、ボタンを足しても modals.js は触らなくてよい
    document.querySelectorAll('[data-opens]').forEach(btn => {
        btn.addEventListener('click', () => openModal(btn.dataset.opens));
    });

    // ------------------------------------------------------------------
    // 名前を尋ねる小さなダイアログ。window.prompt の置き換え。
    // 解決値は入力された文字列、キャンセルなら null
    // ------------------------------------------------------------------
    let askNameResolve = null;
    function askName(title, initial) {
        const t = document.getElementById('askNameTitle');
        const inp = document.getElementById('askNameInput');
        if (!t || !inp) return Promise.resolve(window.prompt(title, initial));   // 万一 DOM が無ければ従来どおり
        t.textContent = title;
        inp.value = initial || '';
        openModal('askNameModal');
        setTimeout(() => { try { inp.select(); } catch (e) { /* 消えていれば何もしない */ } }, 0);
        return new Promise((resolve) => { askNameResolve = resolve; });
    }
    window.luminaAskName = askName;
    (function initAskName() {
        const modal = document.getElementById('askNameModal');
        const inp = document.getElementById('askNameInput');
        const ok = document.getElementById('askNameOkBtn');
        if (!modal || !inp || !ok) return;
        const settle = (v) => { const r = askNameResolve; askNameResolve = null; closeModal('askNameModal'); if (r) r(v); };
        ok.addEventListener('click', () => settle(inp.value));
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); settle(inp.value); } });
        // 閉じる・キャンセル・Esc・背景クリックはどれも「やめる」
        modal.addEventListener('lumina:modalclose', () => { if (askNameResolve) settle(null); });
    })();

    // ------------------------------------------------------------------
    // サイドバーの引き出し（狭い画面のみ。CSS 側のメディアクエリと対で動く）
    // ------------------------------------------------------------------
    const sidebarEl = document.getElementById('sidebar');
    const sidebarToggle = document.getElementById('sidebarToggle');
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');
    // 狭い画面の引き出しは本文の上に被さる。
    // モーダルと同じく、開いているあいだ裏は触れない状態にする
    // （暗幕は出ていたのに Tab では裏の 56 個へ抜けられた）。
    // <main> だけを止める。サイドバーと切り替えボタンは触れたままにする
    function syncSidebarInert() {
        const open = document.body.dataset.sidebar === 'open' && window.innerWidth < 768;
        const main = document.querySelector('main');
        if (!main) return;
        if (open && openModalEls().length === 0) {
            main.setAttribute('inert', '');
        } else if (openModalEls().length === 0) {
            main.removeAttribute('inert');
        }
    }

    function openSidebar() {
        document.body.dataset.sidebar = 'open';
        if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', 'true');
        syncSidebarInert();
        const first = sidebarEl && sidebarEl.querySelector(FOCUSABLE);
        if (first) setTimeout(() => { try { first.focus(); } catch (e) {} }, 0);
    }
    function closeSidebar() {
        if (document.body.dataset.sidebar !== 'open') return;
        const hadFocus = sidebarEl && sidebarEl.contains(document.activeElement);
        delete document.body.dataset.sidebar;
        // inert を外してから戻す（付いたままだと focus() が効かない）
        syncSidebarInert();
        if (sidebarToggle) {
            sidebarToggle.setAttribute('aria-expanded', 'false');
            if (hadFocus) { try { sidebarToggle.focus(); } catch (e) {} }
        }
    }
    function toggleSidebar() {
        if (document.body.dataset.sidebar === 'open') closeSidebar(); else openSidebar();
    }
    if (sidebarToggle) sidebarToggle.addEventListener('click', toggleSidebar);
    if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeSidebar);
    // 表を選ぶ・データ画面を開くといった「用が済む」操作の後は自動で畳む。
    // 狭い画面では引き出しが本文を覆っているので、開いたままだと結果が見えない
    if (sidebarEl) sidebarEl.addEventListener('click', (e) => {
        if (document.body.dataset.sidebar !== 'open') return;
        if (e.target.closest('button, a')) closeSidebar();
    });
    // 画面が広がったら引き出しの状態は無意味になる（CSS 側で常時表示に戻る）
    window.addEventListener('resize', () => {
        if (window.innerWidth >= 768) closeSidebar();
        syncSidebarInert();
    });
    // Esc でも畳む（開いたまま本文を読もうとして詰まらないように）
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (openModalEls().length > 0) return;      // モーダルが手前なら、そちらが受ける
        if (document.body.dataset.sidebar === 'open') { e.preventDefault(); closeSidebar(); }
    });

    // ------------------------------------------------------------------
    // サイドバーの幅を変えるつまみ（広い画面のみ）。
    //
    // 幅は 256px 固定だった。表名は長いものほど右で切れるのに、
    // 広げる手段が無く、切れた名前を読むには右クリックメニューを開くか
    // エディタへ挿し込むしかなかった。逆に結果の表を広く見たいときも、
    // サイドバーを丸ごと畳む以外の手が無かった。
    //
    // 作りは #editorSplitter（入力欄の高さ）と同じ。
    // ドラッグ / 左右キーで動き、ダブルクリックで既定へ戻り、
    // 値は localStorage（luminadb_sidebar_width）に残る。
    // 狭い画面（<768px）ではサイドバーが引き出しになるので、つまみは CSS で隠す
    // ------------------------------------------------------------------
    (function initSidebarResize() {
        const splitter = document.getElementById('sidebarSplitter');
        const bar = document.getElementById('sidebar');
        if (!splitter || !bar) return;
        const KEY = 'luminadb_sidebar_width';
        const MIN = 180, MAX_RATIO = 0.5;
        // 上限は画面幅の半分。ここが無いと、掴んだまま右へ振り切ると
        // 本文（実行ボタンを含む）が幅 0 まで潰れて戻せなくなる
        const MAXW = () => Math.max(MIN, Math.round(window.innerWidth * MAX_RATIO));
        const clamp = (w) => Math.max(MIN, Math.min(MAXW(), Math.round(w)));
        const describe = (w) => {
            splitter.setAttribute('aria-valuemin', String(MIN));
            splitter.setAttribute('aria-valuemax', String(MAXW()));
            splitter.setAttribute('aria-valuenow', String(Math.round(w)));
            splitter.setAttribute('aria-valuetext', i18nT('サイドバーの幅 {0} ピクセル', Math.round(w)));
        };
        const apply = (w) => { bar.style.width = clamp(w) + 'px'; describe(clamp(w)); };
        const remember = () => {
            try { localStorage.setItem(KEY, String(parseInt(bar.style.width, 10) || MIN)); }
            catch (e) { /* 保存できなくても操作そのものは効いている */ }
        };
        splitter.setAttribute('aria-label', i18nT('表の一覧と本文の境界。左右キーで幅を変えられます'));
        splitter.setAttribute('title', i18nT('ドラッグ、または左右キーで表の一覧の幅を変える（ダブルクリックで既定へ戻す）'));
        describe(bar.getBoundingClientRect().width);
        try {
            const saved = parseInt(localStorage.getItem(KEY) || '', 10);
            if (!isNaN(saved)) apply(saved);
        } catch (e) { /* プライベートモード等では既定の幅のまま */ }

        let dragging = false;
        const onMove = (ev) => {
            if (!dragging) return;
            const x = ev.touches ? ev.touches[0].clientX : ev.clientX;
            apply(x - bar.getBoundingClientRect().left);
            ev.preventDefault();
        };
        const onUp = () => {
            if (!dragging) return;
            dragging = false;
            splitter.removeAttribute('data-dragging');
            document.body.style.userSelect = '';
            remember();
        };
        const onDown = (ev) => {
            dragging = true;
            splitter.setAttribute('data-dragging', '');
            document.body.style.userSelect = 'none';
            ev.preventDefault();
        };
        splitter.addEventListener('mousedown', onDown);
        splitter.addEventListener('touchstart', onDown, { passive: false });
        window.addEventListener('mousemove', onMove);
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('mouseup', onUp);
        window.addEventListener('touchend', onUp);
        // ダブルクリックで既定（w-72 = 288px）へ戻す
        splitter.addEventListener('dblclick', () => {
            bar.style.width = '';
            try { localStorage.removeItem(KEY); } catch (e) { /* 何もしない */ }
            describe(bar.getBoundingClientRect().width);
        });
        splitter.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            ev.preventDefault();
            apply(bar.getBoundingClientRect().width + (ev.key === 'ArrowRight' ? 16 : -16));
            remember();
        });
        // 画面が縮んだら上限も縮む。掴んでいなくても押し込み直す
        window.addEventListener('resize', () => {
            if (!bar.style.width) return;
            apply(parseInt(bar.style.width, 10) || MIN);
        });
    })();

    // データモーダルのタブ切り替え。タブのボタンを（モーダルを開かずに）押した場合でも
    // 対応するペインが表になるので、テストや外部からの呼び出しでも状態が揃う
    function showDataTab(paneId) {
        document.querySelectorAll('#dataModal .dataPane').forEach(p => {
            const on = p.id === paneId;
            p.classList.toggle('hidden', !on);
            p.classList.toggle('flex', on);
        });
        document.querySelectorAll('#dataModal .dataTabBtn').forEach(b => {
            const on = b.dataset.pane === paneId;
            b.classList.toggle('border-blue-600', on);
            b.classList.toggle('text-blue-700', on);
            b.classList.toggle('border-transparent', !on);
            b.classList.toggle('text-gray-500', !on);
        });
    }
    document.querySelectorAll('#dataModal .dataTabBtn').forEach(b => {
        b.addEventListener('click', () => showDataTab(b.dataset.pane));
    });

    // データモーダルを指定タブで開く（他所からの入口）。
    // 開くたびに保存状態の表示を作り直す（前回開いたときの数字が残らないように）
    function openDataModal(paneId) {
        if (paneId) showDataTab(paneId);
        if (typeof refreshStorageInfo === 'function') refreshStorageInfo();
        openModal('dataModal');
    }
    // サイドバーのボタンからは必ず先頭タブ（このブラウザ）で開く。
    // 前回どのタブを見ていたかで入口の見た目が変わらないようにする
    const openDataBtnEl = document.getElementById('openDataBtn');
    if (openDataBtnEl) openDataBtnEl.addEventListener('click', () => {
        showDataTab('dataPaneBrowser');
        if (typeof refreshStorageInfo === 'function') refreshStorageInfo();
    });
    // Ctrl+Shift+D で開く
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
            e.preventDefault();
            openDataModal('dataPaneBrowser');
        }
        // Ctrl+Shift+K: いまのクエリに名前を付けて残す。
        // 「保存」は Ctrl+S（このブラウザへ）と Ctrl+Shift+S（ファイルへ）が
        // 埋まっているので、Keep の K を当てている
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            if (typeof saveCurrentQuery === 'function') saveCurrentQuery();
        }
    });
