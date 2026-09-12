    // ============================================================================
    // [Dismiss] - Esc で「いちばん手前の 1 つ」だけを閉じる
    //
    //   Esc を拾う document 直付けのハンドラが 5 つあった:
    //     query-runner.js  書き出しメニュー
    //     results.js       列の要約 / セルのメニュー
    //     table-tree.js    ツリーのメニュー
    //     modals.js        モーダル / サイドバーの引き出し
    //
    //   キーイベントは全員に届くので、**1 回の Esc で開いていたものが全部閉じた**。
    //   モーダルを閉じたつもりで、裏に出していた列の要約とセルのメニューまで
    //   一緒に消える。閉じたいのは手前の 1 つだけなので、
    //   「いま開いているもの」を登録しておいて、優先度のいちばん高い 1 つを閉じる。
    //
    //   使い方:
    //     luminaRegisterDismiss({ name, priority, isOpen, close })
    //
    //   priority は「手前にあるほど大きい」。同じ値のものが複数開いていたら
    //   後から登録したほうを先に閉じる（後発ほど手前に出す作りなので）。
    //
    //   要素に直付けした Esc（検索バー・セルの編集）はここに登録しない。
    //   あちらは先に走って preventDefault() するので、その回はここが何もしない
    //   — その判定のために e.defaultPrevented を見ている。
    // ============================================================================
    const LUMINA_DISMISS = [];

    // 手前ほど大きい。値そのものより「並び」が意味を持つ
    const DISMISS_PRIORITY = {
        popover: 50,   // 書き出しメニュー / 列の要約 / セルとツリーのメニュー
        modal: 40,     // モーダル（14 枚。開いている中の最前面 1 枚）
        drawer: 10     // 狭い画面のサイドバー
    };

    function luminaRegisterDismiss(spec) {
        if (!spec || typeof spec.isOpen !== 'function' || typeof spec.close !== 'function') return;
        LUMINA_DISMISS.push({
            name: spec.name || '(no name)',
            priority: typeof spec.priority === 'number' ? spec.priority : DISMISS_PRIORITY.popover,
            isOpen: spec.isOpen,
            close: spec.close,
            seq: LUMINA_DISMISS.length
        });
    }

    // いま開いているものを、手前から順に返す
    function luminaOpenDismissables() {
        return LUMINA_DISMISS
            .filter(d => { try { return !!d.isOpen(); } catch (e) { return false; } })
            .sort((a, b) => (b.priority - a.priority) || (b.seq - a.seq));
    }

    // 指定の優先度より手前にあるものを閉じる。
    // モーダルを開くときに使う: 裏に残ったメニューが Esc を横取りしないように
    function luminaDismissAbove(priority) {
        luminaOpenDismissables().forEach(d => {
            if (d.priority > priority) { try { d.close(); } catch (e) { /* 消えていれば何もしない */ } }
        });
    }

    // Esc の受け口はここ 1 つだけ。
    // capture では拾わない（要素に直付けしたハンドラに先を譲るため）
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        // 要素側が既に処理していれば何もしない（検索バー・セルの編集）
        if (e.defaultPrevented) return;
        const open = luminaOpenDismissables();
        if (open.length === 0) return;
        e.preventDefault();
        try { open[0].close(); } catch (err) { /* 消えていれば何もしない */ }
    });

    window.luminaRegisterDismiss = luminaRegisterDismiss;
    window.luminaDismissAbove = luminaDismissAbove;
    window.luminaOpenDismissables = luminaOpenDismissables;
    window.LUMINA_DISMISS_PRIORITY = DISMISS_PRIORITY;
