    // ============================================================================
    // [First run] - 初めて開いた人に、次の一手だけを出す
    //
    // 初回の画面には**操作が 55 個**同時に出ていて（実測）、そのどれから
    // 始めればよいかを言う文が 1 つも無かった。`Help` は**コマンドの一覧**で
    // あって使い方ではない。
    //
    // 表が空のときの案内（「表を作る / データを取り込む」）はよくできているのに、
    // 初回は見本データが入っているので**誰も見ない**——いちばん案内が要る人が、
    // いちばん案内に辿り着けない形になっていた。
    //
    // ここでは短い帯を 1 本だけ出す。
    //   ・この道具がどこで動くのか（送られない、という最大の特徴）
    //   ・自分のデータを入れる / 見本で試す / 使い方 の 3 つだけ
    //   ・閉じたら二度と出さない（localStorage に印を置く）
    //
    // **手順の案内を積み上げない**。初回に読ませる文が増えるほど、読まれない。
    // ============================================================================
    (function initFirstRun() {
        const SEEN_KEY = 'lumina_first_run_seen';

        function alreadySeen() {
            try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; }
        }
        function markSeen() {
            try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* 保存できなくても閉じられる */ }
        }

        function dismiss(strip) {
            if (!strip) return;
            strip.classList.add('hidden');
            markSeen();
        }

        function build() {
            const strip = document.getElementById('firstRunStrip');
            if (!strip) return;
            if (alreadySeen()) { strip.classList.add('hidden'); return; }
            strip.classList.remove('hidden');

            const openData = strip.querySelector('#firstRunImport');
            const trySample = strip.querySelector('#firstRunSample');
            const openHelp = strip.querySelector('#firstRunHelp');
            const close = strip.querySelector('#firstRunClose');

            if (openData) openData.addEventListener('click', () => {
                dismiss(strip);
                if (typeof openModal === 'function') openModal('dataModal');
                // 「読み込み」タブを開いた状態で見せる。データを入れに来た人に
                // 保存の説明を読ませない
                const tab = document.getElementById('openImportBtn');
                if (tab) tab.click();
            });

            if (trySample) trySample.addEventListener('click', () => {
                dismiss(strip);
                // 見本データで「2 つの表を突き合わせる」を 1 回やって見せる。
                // 初回のエディタは簡単な 1 文にしてあるので、その次の一歩がこれ
                const sql = [
                    i18nT('-- 見本: 注文に、誰が何を買ったかを結び付ける'),
                    'SELECT u.name AS customer, p.name AS product, o.amount AS qty',
                    'FROM orders o',
                    '  JOIN users u    ON u.id = o.user_id',
                    '  JOIN products p ON p.id = o.product_id',
                    'ORDER BY o.order_id',
                    'LIMIT 10;'
                ].join('\n');
                if (typeof loadIntoEditor === 'function') loadIntoEditor(sql);
                if (typeof runQuery === 'function') runQuery();
            });

            if (openHelp) openHelp.addEventListener('click', () => {
                dismiss(strip);
                if (typeof openModal === 'function') openModal('helpModal');
            });

            if (close) close.addEventListener('click', () => dismiss(strip));
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', build);
        } else {
            build();
        }

        // 検査から呼べるように（印を消して出し直せる）
        window.luminaResetFirstRun = () => {
            try { localStorage.removeItem(SEEN_KEY); } catch (e) { /* 消せなくても続ける */ }
            const strip = document.getElementById('firstRunStrip');
            if (strip) strip.classList.remove('hidden');
        };
        window.luminaFirstRunSeen = alreadySeen;
    })();
