    // ============================================================================
    // [Platform keys] - ショートカットの表記を、その機械の修飾キーに合わせる
    //
    // キーの受け側は 24 個ぜんぶ metaKey を見るようになっている（macOS で
    // Cmd + Enter は前から効く）。合っていなかったのは**表記のほう**で、
    // 「Ctrl +」の直書きが 146 か所、Cmd / ⌘ は 1 か所しか無かった。
    // つまり macOS の利用者は、効くはずのキーを Ctrl と案内され続けていた。
    //
    // 直し方はいくつかあるが、146 か所を書き換えて回るのは選ばない:
    //
    //   ・原文（日本語）は i18n の辞書のキーそのもの。そこへ機械ごとの分岐を
    //     持ち込むと、辞書が機械の数だけ要る
    //   ・新しい文言を足す人が、また Ctrl と書く
    //
    // 代わりに、**描き終わったあとに 1 度だけ表記を差し替える**。
    // 対象は <kbd> の中身と、title / aria-label の中の「Ctrl」だけ。
    // 言語を切り替えると i18n が原文を書き戻すので、i18nRerender の一覧に
    // この関数を載せて、そのたびに掛け直す。
    //
    // macOS 以外では何もしない（差し替えるものが無いので走査だけで終わる）
    // ============================================================================
    (function platformKeys() {
        // navigator.platform は非推奨だが、userAgentData.platform が無い環境
        // （Safari / Firefox）がまだ多いので両方見る
        function isMacLike() {
            try {
                const uaP = navigator.userAgentData && navigator.userAgentData.platform;
                if (typeof uaP === 'string' && uaP) return /mac/i.test(uaP);
                return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');
            } catch (e) { return false; }
        }

        const MAC = isMacLike();

        // 「Ctrl」「Ctrl +」を ⌘ へ。Alt は ⌥、Shift はそのまま（macOS でも Shift）。
        // 「+」の前後の空白は原文のまま残す（詰めると読みにくくなる）
        function swap(text) {
            return String(text)
                .replace(/\bCtrl\b/g, '⌘')
                .replace(/\bAlt\b/g, '⌥');
        }
        function needsSwap(text) { return /\bCtrl\b|\bAlt\b/.test(String(text || '')); }

        const ATTRS = ['title', 'aria-label'];

        // force は検査のための逃げ道。macOS 以外の機械でも差し替えの中身を確かめられる
        // ようにしておく（この関数は「その機械が macOS か」と「何をどう書き換えるか」の
        // 2 つを持っていて、後者だけを試したいことがある）
        function apply(root, force) {
            if (!MAC && !force) return 0;
            const scope = root || document.body;
            if (!scope) return 0;
            let n = 0;
            // <kbd> は「キーそのもの」を表す要素なので、中身を丸ごと差し替えてよい
            scope.querySelectorAll('kbd').forEach(el => {
                if (!needsSwap(el.textContent)) return;
                el.textContent = swap(el.textContent);
                n++;
            });
            // 説明の吹き出しと読み札。中の「Ctrl」だけを置き換える
            //（文全体を訳し直すわけではないので、i18n とは干渉しない）
            scope.querySelectorAll('[title], [aria-label]').forEach(el => {
                ATTRS.forEach(a => {
                    const v = el.getAttribute(a);
                    if (!v || !needsSwap(v)) return;
                    el.setAttribute(a, swap(v));
                    n++;
                });
            });
            return n;
        }

        // i18n が原文を書き戻したあとに掛け直せるよう、名前で呼べるようにしておく
        // （js/ui/i18n.js の i18nRerender の一覧に載っている）
        window.luminaApplyPlatformKeys = apply;
        window.luminaIsMacLike = () => MAC;

        if (MAC) {
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', () => apply());
            } else {
                apply();
            }
        }
    })();
