    // ============================================================================
    // [i18n / English] - 日本語（原文）→ 英語の対応表
    //
    //   キーは画面に書かれている日本語そのもの（空白を 1 個に畳んだもの）。
    //   ・HTML から拾ったものは、文中のインライン要素（<span> / <code> / <kbd>）ごと
    //     1 つの単位になる。訳文でも同じ印を同じ位置に入れること。
    //   ・JS の t() から来るものは {0} {1} … が引数の差し込み位置。
    //     訳文でも同じ番号を使う（順番は入れ替えてよい）。
    //   ここに無い語は日本語のまま表示される（壊れるより読めるほうがよい）。
    //   抜けは test-suite-v64.js が検出する（英語表示で日本語が残っていないこと）。
    // ============================================================================
    Object.assign(LUMINA_I18N_EN, {


        // ---- 保存まわりのエラー（js/storage/idb.js / js/api/api.js）----
        // ここが訳されていなかったので、英語表示でも保存の失敗だけ日本語で出ていた
        '暗号化されたスナップショットの復号には Web Crypto API（セキュアコンテキスト）が必要です。':
            'Decrypting the saved snapshot needs the Web Crypto API (a secure context: https:// or localhost).',
        "保存データの復号に失敗しました（データ破損または鍵の不一致）。'Clear DB' で初期化できます。":
            "Could not decrypt the saved data (it is damaged, or the key does not match). Use 'Clear DB' to start over.",
        '保存を中止しました: 別のタブ/ウィンドウがデータベースを更新しています。ページを再読み込みして最新の状態を取得してください。':
            'Save cancelled: another tab or window has updated the database. Reload the page to pick up the latest state.',
        'ブラウザのストレージ上限に達したため保存できません。不要な表を削除するか、SQL として書き出してください。':
            "Cannot save: this browser's storage limit is full. Drop tables you no longer need, or export to SQL.",
        'バックアップの解析に失敗しました（JSON として読めません）。':
            'Could not parse the backup (it is not readable as JSON).',
        'LuminaDB のバックアップファイルではありません。':
            'This is not a LuminaDB backup file.',
        'Worker を起動できませんでした（{0}）。file:// では Worker を使えないので、ローカルサーバー経由で開いてください。':
            'Could not start the worker ({0}). Workers do not run under file:// — open the page through a local server.',
        'このブラウザでは保存データを暗号化しています（AES-GCM）。':
            'Saved data is encrypted in this browser (AES-GCM).',
        '暗号化せずに保存しています。https:// か localhost で開くと暗号化されます。':
            'Saving without encryption. Open the page over https:// or localhost to turn encryption on.',
        '暗号化': 'Encryption',
        'このブラウザの保存データ・履歴・保存済みクエリ・パラメータをすべて削除し、初期状態へ戻しました。':
            "Deleted this browser's saved data, history, saved queries, and parameters, and reset to the initial state.",


        // ---- 自動でワーカーへ回す / 表示行数の上限 ----
        '前回 {0} ms かかったので、画面を止めないようワーカーで実行します（中止できます）。':
            'This took {0} ms last time, so it is running on the worker to keep the page responsive (you can stop it).',
        '次に同じクエリを実行するときは、自動でワーカーへ回します（「実行 ▾」または Ctrl+Alt+Enter でいつでも手動実行できます）。':
            'The next run of this query goes to the worker automatically ("Run ▾" or Ctrl+Alt+Enter runs it there on demand).',


        // ---- エンジンのエラーへの補足（原文は英語のまま。読み方だけ添える）----
        '表の名前が違うか、まだ作られていません。左のツリーに一覧があります（SHOW TABLES でも出ます）。':
            'The table name is wrong, or it has not been created yet. The tree on the left lists them (so does SHOW TABLES).',
        '列名が違うか、その表には無い列です。表名をクリックすると列の一覧が出ます。':
            'The column name is wrong, or that table does not have it. Click a table name to see its columns.',
        '関数名が違います。ヘルプで似た名前を探せます。':
            'No function by that name. Search the help for something close.',
        'ウィンドウ関数は OVER (...) が要ります。例: ROW_NUMBER() OVER (ORDER BY id)':
            'A window function needs an OVER (...) clause, e.g. ROW_NUMBER() OVER (ORDER BY id).',
        '式の形が崩れています。括弧の閉じ忘れ・引用符の閉じ忘れ・演算子の右側が空、のどれかが多いです（エディタが括弧の対応を色で示します）。':
            'The expression does not parse. Usually an unclosed bracket, an unclosed quote, or an operator with nothing on its right (the editor colours matching brackets).',
        'その位置の綴りと区切りを見てください。赤い波線がある場合はそこが原因です。':
            'Check the spelling and the separators at that point. If there is a red underline, that is where it is.',
        '列の型と入れようとした値が合いません。CAST(値 AS 型) で揃えられます。':
            'The value does not match the column type. CAST(value AS type) lines them up.',
        '参照先に無い値を入れようとしています。先に参照先の行を作るか、参照先の値に合わせてください。':
            'The referenced row does not exist. Create it first, or use a value that is already there.',
        '既にある値と重なっています。値を変えるか、INSERT の代わりに UPSERT（ON CONFLICT）を使ってください。':
            'That value is already taken. Change it, or use an upsert (ON CONFLICT) instead of an insert.',
        'その列は空にできません。値を入れるか、既定値を決めてください。':
            'That column cannot be empty. Give it a value, or give the column a default.',
        '読み取り専用にしているので、書き込みは通りません。':
            'The database is in read-only mode, so writes are refused.',
        '相関サブクエリの中でエラーが起きています。内側だけを取り出して、単独で実行してみてください。':
            'The error came from inside a correlated subquery. Pull the inner query out and run it on its own.',


        // ---- 保存領域・読み取り専用（v1.46 で足した画面）----
        'SET read_only = OFF で解除できます': 'SET read_only = OFF turns it back off',
        '保存領域の保持を申請する': 'Ask to keep this storage',
        'ブラウザに「この保存領域を消さない」よう申請します': 'Asks the browser not to evict this storage',
        'このブラウザは使用量を教えてくれません。': 'This browser does not report storage usage.',
        '保存領域: {0} / {1} を使用（{2}%）。{3}': 'Storage: {0} of {1} used ({2}%). {3}',
        'この領域は保持されます。': 'This storage is kept.',
        '空き容量が減ると、ブラウザに消される場合があります。': 'The browser may evict it when space runs low.',
        'この保存領域は保持されるようになりました。': 'This storage will be kept from now on.',
        'ブラウザが保持を認めませんでした。大事なデータはファイルにも保存してください。':
            'The browser declined. Save anything important to a file as well.',
        '保持を申請できませんでした: {0}': 'Could not ask to keep the storage: {0}',
        '{0} 件取得しました{1}。': 'Returned {0} rows{1}.',
        '（{0} ms）': ' ({0} ms)',
        '完了しました。': 'Done.',
        '-- 解除するまで書き込みは全部断られる（戻すのは下の 1 行）\nSET read_only = ON':
            '-- every write is refused until this is turned off (the next example turns it off)\nSET read_only = ON',

        // ---- サイドバー / ツールバー ----
        'ヘルプ': 'Help',
        '使える SQL コマンドと関数を例文で探す': 'Find the SQL commands and functions by example',
        '保存・読み込み・書き出し・テストデータ (Ctrl+Shift+D)': 'Save, load, export, and test data (Ctrl+Shift+D)',
        'データ — 保存 / 読み込み / 入出力': 'Data — save / load / import / export',
        'このブラウザへ自動保存': 'Auto-saving to this browser',
        '開いているファイル': 'Open file',
        '外部キーの関係を図で見る': 'See foreign-key relationships as a diagram',
        'クリア': 'Clear',

        // ---- エディタ周り ----
        'SQL を整形 (Ctrl+Shift+F)': 'Format SQL (Ctrl+Shift+F)',
        '新しいタブ (Ctrl+Alt+T)': 'New tab (Ctrl+Alt+T)',
        '＋': '+',
        'ドラッグでエディタの高さを変更（ダブルクリックで既定へ戻す）': 'Drag to resize the editor (double-click to reset)',
        // 帯の右端に置く注記。英語は長くなるので折り返さない程度に詰める
        'Ctrl+Enter でカーソル位置の文だけ実行 · セルをダブルクリックで編集':
            'Ctrl+Enter: run one statement · double-click: edit cell',

        // ---- トランザクションバー / 結果ツールバー ----
        'トランザクション状態': 'Transaction state',
        'BEGIN — トランザクションを開始': 'BEGIN — start a transaction',
        'COMMIT — 変更を確定': 'COMMIT — make the changes permanent',
        'ROLLBACK — 変更を破棄': 'ROLLBACK — discard the changes',
        '結果セルをダブルクリックで直接編集できるかどうか': 'Whether double-clicking a result cell edits it in place',
        '1 文あたりの実行時間の上限。超えると中断してエラーになる':
            'Time limit per statement; going over aborts it with an error',
        '実行時間の上限': 'Time limit',
        'なし': 'None',
        '5 秒': '5s',
        '30 秒': '30s',
        '2 分': '2min',
        '結果を Markdown 表としてクリップボードへコピー': 'Copy the results to the clipboard as a Markdown table',
        '結果を TSV としてコピー（表計算ソフトへそのまま貼れる）': 'Copy the results as TSV (pastes straight into a spreadsheet)',
        '結果を INSERT 文としてクリップボードへコピー': 'Copy the results to the clipboard as INSERT statements',
        '基底表へ空の行を追加する': 'Add an empty row to the underlying table',
        '選択中の行を基底表から削除する': 'Delete the selected rows from the underlying table',
        'キーボードショートカット (?)': 'Keyboard shortcuts (?)',

        // ---- ヘルプ / 履歴 / プロファイル / ER ----
        'コマンドを検索 (例: JOIN, DATE, INSERT, JSON)': 'Search commands (e.g. JOIN, DATE, INSERT, JSON)',
        '一致するコマンドがありません。': 'No matching commands.',
        '履歴を検索': 'Search history',
        '履歴を削除': 'Clear history',
        '<span>列名クリックでその列の分布クエリをエディタへ</span> <span id="profileNote"></span>':
            '<span>Click a column name to put its distribution query in the editor</span> <span id="profileNote"></span>',
        '<span>実線＝外部キー（子 → 親）· 表クリックで SELECT をエディタへ</span> <span id="erNote"></span>':
            '<span>Solid line = foreign key (child → parent) · click a table to put a SELECT in the editor</span> <span id="erNote"></span>',
        'SVG をクリップボードへコピー': 'Copy the SVG to the clipboard',
        '例: sales_2026': 'e.g. sales_2026',
        'JSON 整形': 'Format JSON',

        // ---- コンソール ----
        'コンソールを開く (Ctrl+`)': 'Open the console (Ctrl+`)',
        'ログをコピー': 'Copy the log',
        '閉じる (Ctrl+`)': 'Close (Ctrl+`)',

        // ---- ショートカット一覧 ----
        'カーソル位置の文だけ実行': 'Run just the statement at the cursor',
        'エディタ全体を実行': 'Run the whole editor',
        'SQL を整形': 'Format SQL',
        '新しいエディタタブ': 'New editor tab',
        'エディタタブを閉じる': 'Close the editor tab',
        'n 枚目のエディタタブへ': 'Jump to the n-th editor tab',
        // 「〜」が日本語の文字なので、この <kbd> は innerHTML ごと 1 単位になる。
        // キーに class が入るのは承知のうえ（HTML 側の class を変えたら、ここも直す）
        '<kbd class="border border-gray-300 bg-gray-50 rounded px-1.5 py-0.5 text-xs font-mono">Alt + 1 〜 9</kbd>':
            '<kbd class="border border-gray-300 bg-gray-50 rounded px-1.5 py-0.5 text-xs font-mono">Alt + 1 – 9</kbd>',
        'データ画面（保存 / 読み込み / 入出力）': 'Data screen (save / load / import / export)',
        'このブラウザへ保存': 'Save to this browser',
        'ファイルへ保存（開いていれば上書き）': 'Save to a file (overwrites the open one)',
        // 「設定」の「キー操作」の札（v1.53 で #shortcutModal から移した一覧）
        '全部並べています。この一覧は ? キーでも開きます。':
            'Everything is listed here. The ? key opens this list too.',
        'クエリを実行する': 'Running a query',
        'SQL を書く': 'Writing SQL',
        '結果グリッド': 'Result grid',
        '保存と画面': 'Saving and panels',
        '入力欄の中を置換': 'Replace inside the editor',
        'この一覧を開く': 'Open this list',
        '実行ログの開閉': 'Show / hide the run log',
        '補完の選択 / 確定': 'Move through / accept a completion',
        'コマンドパレット（表・操作・保存済み・履歴・例文をまとめて探す）': 'Command palette (search tables, actions, saved queries, history and examples)',
        'このクエリに名前を付けて残す': 'Save this query under a name',
        '結果グリッド: セルを<b>クリック</b>で値の詳細、<b>ダブルクリック</b>で直接編集（単一表の SELECT で キー列が結果に含まれる場合のみ）、<b>右クリック</b>でその値による絞り込み。 列見出しのクリックで並び替え、<b>▾</b> で列の要約、右端を<b>ドラッグ</b>で列幅。 見出しにフォーカスがあれば <b>Alt+↓</b> で要約、<b>Shift+←→</b> で列幅（<b>Shift+Home</b> で戻す）。<br> エディタタブ: 名前は SQL から自動で付き、<b>ダブルクリック</b>で任意の名前に変更できる。内容はブラウザに保存される。<br> 保存済みクエリ: 左の一覧で<b>クリック</b>して読み込み、<b>ダブルクリック</b>で名前の変更。':
            'Result grid: <b>click</b> a cell to inspect the value, <b>double-click</b> to edit it in place (single-table SELECTs whose key columns are in the result), <b>right-click</b> to filter by that value. Click a column header to sort, <b>▾</b> for a column summary, <b>drag</b> its right edge to resize. With a header focused, <b>Alt+↓</b> opens the summary and <b>Shift+←→</b> resizes it (<b>Shift+Home</b> resets).<br> Editor tabs: names come from the SQL automatically; <b>double-click</b> to rename. Contents are kept in the browser.<br> Saved queries: <b>click</b> one in the list on the left to load it, <b>double-click</b> to rename.',

        // ---- データ画面: タブ ----
        'このブラウザ': 'This browser',
        'ファイル': 'File',
        '書き出し': 'Export',
        '読み込み': 'Import',
        'テストデータ': 'Test data',

        // ---- データ画面: このブラウザ ----
        '<span class="font-semibold">変更は 1 秒後にこのブラウザへ自動保存されます。</span> 下のボタンは、その保存を今すぐ行う / 保存した地点へ戻す / 消して作り直すためのものです。':
            '<span class="font-semibold">Changes auto-save to this browser one second later.</span> The buttons below run that save now, go back to the saved state, or wipe it and start over.',
        '保存先はこのブラウザのこのサイト（IndexedDB）だけです。<span class="font-medium">閲覧データを削除すると消え、他の端末やブラウザからは見えません</span>。 持ち出す・バックアップを取るなら <span class="font-medium">ファイル</span> タブか <span class="font-medium">書き出し</span> タブを使ってください。':
            'It is stored only in this browser, for this site (IndexedDB). <span class="font-medium">Clearing your browsing data deletes it, and no other device or browser can see it</span>. To take it with you or keep a backup, use the <span class="font-medium">File</span> tab or the <span class="font-medium">Export</span> tab.',
        '今すぐ保存 <span class="ml-1 font-mono text-[10px] bg-gray-100 border border-gray-300 rounded px-1 py-0.5 text-gray-600">Ctrl + S</span>':
            'Save now <span class="ml-1 font-mono text-[10px] bg-gray-100 border border-gray-300 rounded px-1 py-0.5 text-gray-600">Ctrl + S</span>',
        '現在の状態をこのブラウザへ書き込みます。<span class="font-medium">変更のあった表だけ</span>を書き直すので、 表が増えても待たされません。自動保存があるので普段は不要ですが、タブを閉じる直前など 確実に書いておきたいときに押してください。':
            'Writes the current state into this browser. Only <span class="font-medium">the tables that changed</span> are rewritten, so it stays fast as the database grows. Auto-save makes this unnecessary most of the time — press it when you want to be certain, such as just before closing the tab.',
        '保存': 'Save',
        '保存した状態を読み込む': 'Load the saved state',
        'このブラウザに保存済みの内容で、<span class="font-medium">今の内容を置き換えます</span>。 編集を捨てて最後に保存した地点へ戻したいとき、または別のタブが行った更新を取り込むときに使います。':
            '<span class="font-medium">Replaces what you have now</span> with what is saved in this browser. Use it to throw away edits and return to the last save, or to pick up an update made in another tab.',
        '読み込む': 'Load',
        '保存データを消して初期状態に戻す': 'Delete the saved data and start over',
        'このブラウザの保存データを削除し、サンプルデータだけの初期状態から作り直します。 <span class="font-medium">元に戻せません</span>。押すと確認画面が出ます。 残しておきたいものがあるなら、先に <span class="font-medium">ファイル</span> か <span class="font-medium">書き出し</span> で外へ出してください。':
            'Deletes this browser\'s saved data and rebuilds the database with nothing but the sample tables. <span class="font-medium">This cannot be undone</span>; you will be asked to confirm. If there is anything you want to keep, get it out first via <span class="font-medium">File</span> or <span class="font-medium">Export</span>.',
        '初期化': 'Reset',

        // ---- データ画面: ファイル ----
        'データベース全体を <code class="bg-white border border-gray-200 px-1 rounded">.luminadb</code> ファイルとしてディスクに置きます。 普通のアプリと同じ<span class="font-medium">「開く → 編集 → 上書き保存」</span>で、 別の端末へ持ち出す・世代のバックアップを取る・チームで共有するといった扱いができます。':
            'Keeps the whole database on disk as a <code class="bg-white border border-gray-200 px-1 rounded">.luminadb</code> file. You get the same <span class="font-medium">open → edit → save</span> cycle as any other app, so you can move it to another machine, keep dated backups, or share it with your team.',
        '中身は表・ビュー・トリガーなどを含む復元用のテキストです。SQL として読みたいだけなら <span class="font-medium">書き出し</span> タブの SQL ダンプを使ってください。':
            'The file is restore-oriented text covering tables, views, triggers and the rest. If you only want something readable as SQL, use the SQL dump on the <span class="font-medium">Export</span> tab.',
        'ファイルを開く': 'Open a file',
        '保存済みの <code class="bg-gray-100 px-1 rounded">.luminadb</code> を読み込み、 <span class="font-medium">今の内容を置き換えます</span>。以後この画面の「上書き保存」はそのファイルへ書きます。':
            'Loads a saved <code class="bg-gray-100 px-1 rounded">.luminadb</code> and <span class="font-medium">replaces what you have now</span>. From then on, "Save" on this screen writes back to that file.',
        '開く': 'Open',
        '上書き保存 <span class="ml-1 font-mono text-[10px] bg-gray-100 border border-gray-300 rounded px-1 py-0.5 text-gray-600">Ctrl + Shift + S</span>':
            'Save <span class="ml-1 font-mono text-[10px] bg-gray-100 border border-gray-300 rounded px-1 py-0.5 text-gray-600">Ctrl + Shift + S</span>',
        'いま開いているファイルへ書き戻します。<span class="font-medium">ファイルを開くか一度「名前を付けて保存」するまでは押せません</span> （どのファイルへ書くのかが決まらないため）。':
            'Writes back to the file you have open. <span class="font-medium">It stays disabled until you open a file or save one with a name</span> — until then there is no file to write to.',
        '上書き保存': 'Save',
        '名前を付けて保存': 'Save as',
        '保存先を選んで新しいファイルを作ります。日付を付けた世代バックアップを残すときにも使えます。':
            'Pick a location and create a new file. Handy for keeping dated backups too.',

        // ---- データ画面: 書き出し ----
        'SQL ダンプ (.sql)': 'SQL dump (.sql)',
        '全ての表の <code class="bg-gray-100 px-1 rounded">CREATE TABLE</code> と <code class="bg-gray-100 px-1 rounded">INSERT</code> を 1 つのテキストにします。 別のブラウザや別の DB へ移すとき、または変更をファイルとして残すときに使います。':
            'Puts the <code class="bg-gray-100 px-1 rounded">CREATE TABLE</code> and <code class="bg-gray-100 px-1 rounded">INSERT</code> statements for every table into a single text file. Use it to move to another browser or another database, or to keep a change as a file.',
        '書き出す': 'Export',
        '全ての表を <code class="bg-gray-100 px-1 rounded">{ 表名: [行, ...] }</code> の形で書き出します。 他のツールやスクリプトへ渡すとき向けです。結果セットだけが要るなら、結果ツールバーの <span class="font-medium">書き出し ▾</span> を使ってください。':
            'Exports every table as <code class="bg-gray-100 px-1 rounded">{ table: [row, ...] }</code>. Meant for handing data to another tool or script. If you only need the current result set, use <span class="font-medium">Export JSON</span> in the results toolbar.',

        // ---- データ画面: 読み込み ----
        '{0} 個のセルに制御文字（CHAR(0) など）が入っています。Excel はそこでセルを切ります。':
            '{0} cell(s) contain a control character (CHAR(0) and friends). Excel truncates the cell there.',
        'SQL ファイル (.sql)': 'SQL file (.sql)',
        'SQL ファイルを選ぶ': 'Choose a SQL file',
        // ---- v1.45: 一般の利用者向けの整理（画面の配分・結果の読み方・データの入口・迷子対策）----
        '⤢ 入力欄を畳む':
            '⤢ Fold the editor',
        '⤢ 入力欄を開く':
            '⤢ Unfold the editor',
        '入力欄を畳んで、結果の表を広く見る':
            'Fold the editor away to give the result table more room',
        '入力欄を元の高さへ戻す':
            'Put the editor back to its previous height',
        '{0} 件を表示{1}':
            'Showing {0} rows{1}',
        '{0} / {1} 件を表示{2} — 下へスクロールすると続きを読み込みます':
            'Showing {0} of {1} rows{2} — scroll down to load more',
        '{0} 件まで表示しました（全 {1} 件）{2} — 続きを見るには「画面に出す件数」を増やしてください':
            'Showing the first {0} rows ({1} in total){2} — raise "Rows on screen" to see more',
        '{0} には 1 行も入っていません。先にデータを入れてください。':
            '{0} has no rows at all. Put some data in first.',
        '{0} には {1} 行あります。条件（WHERE）を緩めてみてください。':
            '{0} has {1} rows. Try loosening the WHERE condition.',
        '📌 ピン留めした結果あり（{0} 行）· 比較':
            '📌 Pinned result ({0} rows) · Compare',
        '{0} — 押すといまの結果と比べます':
            '{0} — press to compare it with the current result',
        'ピン留めした結果':
            'the pinned result',
        '{0} の列の定義を開きます（型・NOT NULL・既定値）':
            'Opens the column definitions of {0} (type, NOT NULL, default)',
        'この列の型を変える':
            'Change this column type',
        '保存したクエリ':
            'Saved queries',
        'Tab で入れる':
            'Tab to insert',
        '↑↓ で選ぶ':
            '↑↓ to choose',
        'Esc で閉じる':
            'Esc to close',
        '{0} 文':
            '{0} statements',
        'セミコロンで区切られた文の数です。':
            'The number of statements separated by semicolons.',
        '⚠ 文法エラーがあります':
            '⚠ Syntax error',
        '✓ 文法は通ります':
            '✓ The syntax parses',
        '文法としては通ります（結果が正しいかどうかは別です）。':
            'The syntax parses. Whether the answer is right is another matter.',
        '実行せずに確認する (Ctrl+Shift+E) — この文が書き換える行を、書き換えずに一覧します':
            'Check without running (Ctrl+Shift+E) — lists the rows this statement would change, without changing them',
        '実行せずに確認する (Ctrl+Shift+E) — この文の読み方（実行計画）を出します':
            'Check without running (Ctrl+Shift+E) — shows how this statement would be read (the query plan)',
        'データを元に戻す':
            'Undo the data change',
        '表の中身を実行前へ戻しました。あと {0} 回戻せます（入力欄の文字は変わりません）。':
            'Rolled the table contents back to before the statement. {0} more steps available (the text in the editor is untouched).',
        '表の中身を実行前へ戻しました（入力欄の文字は変わりません）。':
            'Rolled the table contents back to before the statement (the text in the editor is untouched).',
        '直前の書き換えを取り消す（表の中身）':
            'Undo the last data change (table contents)',
        '値を差し替えて実行する書き方を見る（パラメータ）':
            'Show how to run the same query with different values (parameters)',
        '-- :name と書くと、実行のたびに値を差し替えられます':
            '-- Write :name to swap the value in on every run',
        '-- 下の帯に入力欄が出るので、そこへ入れてから実行してください':
            '-- A field appears in the bar below; fill it in, then run',
        '設定を開く':
            'Open settings',
        '{0} を取り込めませんでした: {1}':
            'Could not import {0}: {1}',
        '入れました: {0}':
            'Loaded: {0}',
        '見本データを入れました（{0}）。':
            'Loaded the sample data ({0}).',
        'Markdown 表 {0} 行':
            'Markdown table, {0} rows',
        '保存しています… {0} / {1} 列':
            'Saving… {0} of {1} columns',
        ' · {0} / {1} 文':
            ' · statement {0} of {1}',
        'ワーカーで実行中… {0} 秒{1}（「中止」で止められます）':
            'Running in the worker… {0}s{1} (press Stop to cancel)',
        '表示の設定を既定へ戻しました。':
            'Display settings are back to their defaults.',
        '今日':
            'today',
        'ファイルへの保存':
            'saved to a file',
        '{0} 日前':
            '{0} days ago',
        'まだバックアップを取っていません。このブラウザの中だけに入っているので、端末が変わると読めません。':
            'No backup yet. Everything lives inside this browser, so another machine cannot read it.',
        '最後のバックアップ: {0}（{1}）· {2}':
            'Last backup: {0} ({1}) · {2}',
        'この操作は取り消せません。バックアップはまだ一度も取っていません。':
            'This cannot be undone, and no backup has ever been made.',
        'この操作は取り消せません。最後のバックアップは {0}（{1}）です。':
            'This cannot be undone. The last backup is from {0} ({1}).',
        '大きい表: {0}。要らないものは DROP TABLE で消せます（消す前に「DB ファイル」でバックアップを取ってください）。':
            'Largest tables: {0}. Drop the ones you no longer need with DROP TABLE (take a backup from "DB file" first).',
        '{0}（{1} 行）':
            '{0} ({1} rows)',
        '結果の行の高さ':
            'Row height',
        '標準':
            'Normal',
        '詰める':
            'Tight',
        '「詰める」にすると、1 画面に入る行が 3 割ほど増えます。':
            '"Tight" fits about 30% more rows on screen.',
        '表示の設定を既定へ戻す':
            'Reset display settings',
        '表示言語・配色・行の高さ・実行ログの入口を、はじめの状態へ戻します':
            'Puts the language, colour scheme, row height and log entry point back to how they started',
        '表示':
            'Display',
        'キー操作':
            'Keys',
        'このブラウザへ今すぐ保存':
            'Save to this browser now',
        '入力欄の中を検索':
            'Search inside the editor',
        '前に実行した文を呼び戻す':
            'Bring back an earlier statement',
        '開いている画面を閉じる':
            'Close the open panel',
        '全部の一覧を開く':
            'Open the full list',
        'バックアップ（ファイル）':
            'Backup (file)',
        'まだバックアップを取っていません。':
            'No backup yet.',
        '結果へ移動':
            'Skip to results',
        '表の一覧へ移動':
            'Skip to the table list',
        '残す:':
            'Keep in:',
        '出し入れ:':
            'Move:',
        '見本・テストデータ':
            'Sample & test data',
        'この端末のブラウザの中へ自動保存する（既定）':
            'Saves into this browser automatically (the default)',
        '試すためのデータを用意する':
            'Get some data to try things with',
        '見本の業務データ':
            'Sample business data',
        '見本データを入れる':
            'Load the sample data',
        '受注（600 行）と入金（587 行）を作ります。日付・地域・商品名の入った、\n                実際にありそうな形です。入金の無い受注が 13 件、金額の合わない受注が 1 件\n                混ざっているので、「突き合わせて、合わないものを見つける」まで試せます。':
            'Creates orders (600 rows) and payments (587 rows) — real-looking data with dates, regions and product names. 13 orders have no payment and one has the wrong amount, so you can go all the way through "join them up and find what does not match".',
        'ファイルにする':
            'Make a file',
        'Excel・表計算ソフトで開く':
            'Open in Excel or a spreadsheet',
        'プログラムに渡す':
            'Hand to a program',
        'ブラウザで開くだけの 1 枚。SQL と表とグラフ入り':
            'One page you just open in a browser. SQL, table and chart included',
        'その場で貼る':
            'Paste straight away',
        '課題票・チャット・レビューへ':
            'Into a ticket, chat or review',
        '表計算のシートへそのまま貼る':
            'Straight into a spreadsheet',
        '別のデータベースへ移す':
            'Move to another database',
        'バックアップを取っていません。':
            'No backup taken.',
        '消す前にバックアップを取る':
            'Take a backup before erasing',
        '設定 — 表示・データ・キー操作':
            'Settings — display, data, keys',

        'アプリの見出し': 'Application title',
        '⚙ 設定': '⚙ Settings',
        '設定': 'Settings',
        '表示言語': 'Display language',
        '画面の文言だけが変わります。エンジンのエラーは元から英語です。':
            'Only the interface text changes. Engine errors are in English to begin with.',
        '配色': 'Colours',
        '自動': 'Auto',
        '明るい': 'Light',
        '暗い': 'Dark',
        '「自動」は、この機械の設定に合わせます。': '"Auto" follows the setting on this machine.',
        'データ': 'Data',
        '保存・読み込み・書き出し・テストデータ。左下の保存状態を押しても同じ画面が開きます。':
            'Save, load, export, sample data. The storage row at the lower left opens the same screen.',
        '実行ログ': 'Run log',
        '左下に出る小さな窓です。つまみを掴むと動かせます。':
            'The small window at the lower left. Grab its bar to move it.',
        '実行ログの入口を出す': 'Show the run-log button',
        '掴んで動かせます（ダブルクリックで元の場所へ）': 'Drag to move it (double-click to put it back)',
        '戻せる地点がもうありません。': 'There is no earlier point left to go back to.',
        'その他 ▾': 'More ▾',
        'ピン留め・比較・履歴・コマンド・キー操作': 'Pin, compare, history, commands, shortcuts',
        'バックグラウンドで実行する（画面が固まらない）': 'Run in the background (the page stays responsive)',
        '実行せずに確認する（実行計画・書き換わる行）': 'Check without running (query plan / affected rows)',
        '列一覧を開く': 'Open the column list',
        'ER 図を開く': 'Open the ER diagram',
        '保存先と、消える条件を見る': 'See where it is stored and when it disappears',
        '表ごと消しました。自動保存は 1 秒後です。': 'The whole table is gone. Auto-save runs in one second.',
        'この実行についての注意': 'About this run',
        'ほか {0} 件': '{0} more',
        '区切ると {0}': 'Grouped: {0}',
        '別スレッド（ワーカー）で実行する。画面が固まらず、途中で止められます。':
            'Run on another thread (a Worker). The page stays responsive and you can stop it.',
        // 「ER図」（空白なし）はサイドバーの狭いボタン、「ER 図」（空白あり）は
        // モーダルの見出し。辞書のキーは原文そのもの＝空白を畳んだ形なので、
        // 綴りを分けることで英語の訳も分けられる。
        // ボタンに 'ER diagram' を出すと、幅 288px のサイドバーで 1 行に収まらない
        // （収まらないと 4 つ目だけが 2 行目へこぼれる。それを直したのが v1.53）
        'ER図': 'ER',
        'ER 図': 'ER diagram',
        '列一覧': 'Columns',
        '外部キーの関係を図で見る（ER 図）': 'See the foreign-key relationships as a diagram (ER diagram)',
        // 実行のしかた（「実行 ▾」の中身）
        'ほかの実行のしかた': 'Other ways to run it',
        'ほかの実行のしかた（実行せずに確認する / バックグラウンドで実行する）':
            'Other ways to run it (check without running / run in the background)',
        '実行せずに確認する': 'Check without running',
        'SELECT は実行計画、UPDATE / DELETE は書き換わる行を出します（Ctrl+Shift+E）':
            'Shows the query plan for SELECT, or the rows that would change for UPDATE / DELETE (Ctrl+Shift+E)',
        'バックグラウンドで実行する': 'Run in the background',
        '重いクエリでも画面が固まらず、途中で止められます（Ctrl+Alt+Enter）':
            'The page stays responsive even on a heavy query, and you can stop it partway (Ctrl+Alt+Enter)',
        // 「その他 ▾」の中身。1 件ずつ、何が起きるかを添える
        'あとで次の結果と見比べるために取っておく': 'Keep it to compare against the next result',
        'ピン留めした結果と比較': 'Compare with the pinned result',
        '増えた行・減った行・変わった値を行単位で突き合わせる':
            'Match row by row: what was added, removed, or changed',
        '前に実行した文をもう一度読み込む': 'Load a statement you ran earlier',
        'コマンドを探す': 'Find a command',
        'この画面の操作を名前で引いて実行する（Ctrl + K）':
            'Look up an action on this screen by name and run it (Ctrl + K)',
        'キー操作の一覧を開く（?）': 'Open the list of keyboard shortcuts (?)',
        // サイドバーの幅を変えるつまみ
        '表の一覧と本文の境界。左右キーで幅を変えられます':
            'Boundary between the table list and the main area. Left and right arrows change the width',
        'ドラッグ、または左右キーで表の一覧の幅を変える（ダブルクリックで既定へ戻す）':
            'Drag, or use the left and right arrows, to change the width of the table list (double-click to reset)',
        'サイドバーの幅 {0} ピクセル': 'Table list is {0} pixels wide',
        '別スレッド（ワーカー）で実行 (Ctrl+Alt+Enter) — 画面が固まらず、途中で止められる':
            'Run on another thread (a Worker) (Ctrl+Alt+Enter) — the page stays responsive and you can stop it',
        'このページは、あなたのブラウザの中だけで動きます。データはどこにも送られません。まずはここから:':
            'This page runs entirely inside your browser. Nothing is sent anywhere. Start here:',
        '自分のデータを入れる': 'Load my own data',
        '見本で試す': 'Try the sample',
        '書き方を見る': 'See how to write it',
        'この案内を閉じる': 'Dismiss this note',
        'トランザクション…': 'Transaction…',
        '複数の文をまとめて確定／取り消しする（BEGIN・COMMIT・ROLLBACK）':
            'Commit or roll back several statements together (BEGIN / COMMIT / ROLLBACK)',
        'BEGIN — ここから先をひとまとめにする': 'BEGIN — group everything from here',
        'COMMIT — ひとまとめにしたぶんを確定する': 'COMMIT — keep what was grouped',
        'ROLLBACK — ひとまとめにしたぶんを取り消す': 'ROLLBACK — discard what was grouped',
        '-- 実行（Ctrl + Enter）で、下に結果が出ます。': '-- Run it (Ctrl + Enter) and the result appears below.',
        '-- 左の一覧から表をクリックすると、その表がここに入ります。': '-- Click a table on the left and it lands here.',
        '-- 見本: 注文に、誰が何を買ったかを結び付ける': '-- Sample: tie each order to who bought what',
        '英数字と _ だけ。日本語は使えません（列の見出しは日本語のままで大丈夫です）。':
            'Letters, digits and _ only — no Japanese. (Column headers may stay in Japanese.)',
        'ここに落として読み込む': 'Drop here to load',
        'CSV / TSV / SQL / バックアップのファイル（.lumina）': 'CSV / TSV / SQL / a backup file (.lumina)',
        'ここでなくても、画面のどこへでもファイルを落とせます。表計算からコピーして貼り付けても取り込めます。':
            'It does not have to be here — drop a file anywhere on the page. Copying from a spreadsheet and pasting works too.',
        '{0} はそのままでは読めません。表計算で「CSV（コンマ区切り）」として保存し直してから落としてください。':
            '{0} cannot be read as-is. Save it again from your spreadsheet as "CSV (comma delimited)" and drop that.',
        '{0} は読めません。CSV / TSV / SQL のファイルを落としてください。':
            '{0} cannot be read. Drop a CSV, TSV or SQL file.',
        '貼り付けたデータ': 'pasted data',
        '貼り付けた内容を取り込み画面で開きました。列名と型を確かめてから取り込んでください。':
            'The pasted content is open in the import screen. Check the column names and types before importing.',
        '直近の保存は全 {0} 表を書き直しました。': 'The last save rewrote all {0} tables.',
        '直近の保存は {0} 表中 {1} 表だけを書きました。': 'The last save wrote {1} of {0} tables.',
        '実行時のエラー文は英語です。表示言語の設定は画面の文言にだけ効きます（エラーには機械が読む errorCode が付きます）。':
            'Runtime error messages are in English. The language setting applies to the interface text only (errors carry a machine-readable errorCode).',
        '別のタブがこのデータベースを開いたままなので、保存領域を開けません。ほかのタブを閉じるか、読み込み直してください。':
            'Another tab still has this database open, so storage cannot be opened. Close the other tabs, or reload.',
        '別のタブが保存領域を新しくしました。このタブを読み込み直してください。':
            'Another tab upgraded the storage. Reload this tab.',
        '名前に使えない文字が入っている表を {0} 個読み飛ばしました（{1}{2}）。SQL から名指しできない表なので、そのまま消えます。':
            'Skipped {0} table(s) whose names are not usable identifiers ({1}{2}). SQL cannot address them, so they are gone.',
        'CSV ファイルを選ぶ': 'Choose a CSV file',
        'ファイル内の SQL を <code class="bg-gray-100 px-1 rounded">;</code> で区切って上から順に実行します。 書き出した SQL ダンプを戻すときに使います。<span class="font-medium">失敗した文はエラー内容ごと下に表示します</span>。':
            'Splits the file\'s SQL on <code class="bg-gray-100 px-1 rounded">;</code> and runs the statements in order. Use it to restore a SQL dump. <span class="font-medium">Any statement that fails is listed below with its error</span>.',
        'ファイルを選ぶ': 'Choose a file',
        '取り込み先': 'Destination',
        'CSV ファイル': 'CSV file',
        '新しい表の名前': 'New table name',
        '取り込む前に既存の行を削除する': 'Delete existing rows before importing',
        '取り込む': 'Import',

        // ---- データ画面: テストデータ ----
        'ダミー行の生成': 'Generate dummy rows',
        '選んだ表の列構成に合わせてダミー行を追加します。件数を増やして、 索引の効き方や描画の速さを試すのに使います（10 万行まで）。':
            'Adds dummy rows matching the chosen table\'s columns. Turn the count up to see how indexes and rendering hold out (up to 100,000 rows).',
        '対象の表': 'Table',
        '行数': 'Rows',
        '行を追加': 'Add rows',

        // ---- 確認・警告 ----
        'スタイルシート（css/tailwind.css）を読み込めませんでした。表示は簡素になりますが、SQL の実行と保存は問題なく動きます。':
            'The stylesheet (css/tailwind.css) could not be loaded. The look is plainer, but running SQL and saving work exactly as usual.',

        // ============================================================
        // JS が組み立てる文言（t() 由来）。{0} {1} は引数の差し込み位置
        // ============================================================

        // ---- 保存・読み込み（データ画面 / トースト）----
        'このブラウザへ保存中…': 'Saving to this browser…',
        '変更を検知しました。まもなくこのブラウザ（IndexedDB）へ書き込みます。Ctrl + S で今すぐ保存できます。':
            'A change was detected; it will be written to this browser (IndexedDB) shortly. Ctrl + S saves it right now.',
        '変更は 1 秒後にこのブラウザ（IndexedDB）へ自動保存されます。Ctrl + S で今すぐ保存できます。':
            'Changes auto-save to this browser (IndexedDB) one second later. Ctrl + S saves them right now.',
        '前回の保存: {0} 表中 {1} 表を書き込み（{2} 表は変更なしで省略）':
            'Last save: {1} of {0} tables written ({2} unchanged and skipped)',
        'このセッションではまだ手動保存していません（自動保存は動いています）':
            'No manual save yet this session (auto-save is running)',
        'いまのデータ: {0} 表 / {1} 行 — {2}': 'Right now: {0} tables / {1} rows — {2}',
        'IndexedDB にデータを保存しました。': 'Saved to IndexedDB.',
        '保存エラー: {0}': 'Save failed: {0}',
        'IndexedDB からデータを読み込みました。': 'Loaded from IndexedDB.',
        '保存されたデータがありません。': 'There is no saved data.',
        '読み込みエラー: {0}': 'Load failed: {0}',
        '保存しました。': 'Saved.',

        // ---- ファイル ----
        'このブラウザはファイルへの直接保存に未対応のため、ダウンロードしました。':
            'This browser cannot write files directly, so it was downloaded instead.',
        '{0} に保存しました（{1} 文字）。': 'Saved to {0} ({1} characters).',
        'ファイルに保存できませんでした: {0}': 'Could not save the file: {0}',
        '読み込めませんでした: {0}': 'Could not load it: {0}',
        '{0} を読み込みました。': 'Loaded {0}.',
        'ファイルを開けませんでした: {0}': 'Could not open the file: {0}',
        'ファイル: {0}': 'File: {0}',
        '開いているファイル: {0}': 'Open file: {0}',
        '開いているファイルはありません（「名前を付けて保存」または「開く」から始めます）':
            'No file is open (start from "Save as" or "Open")',
        'このブラウザ（または file:// で開いた場合）はファイルを直接読み書きできません。':
            'This browser (or opening the page over file://) cannot read and write files directly.',
        '「保存」はダウンロード、「開く」はファイル選択に切り替わります。上書き保存はできないため、毎回新しいファイルになります。':
            '"Save" becomes a download and "Open" becomes a file picker. There is no overwrite, so every save creates a new file.',

        // ---- 書き出し / 取り込み ----
        '{0} 表 / {1} 文字を luminadb_export.sql として保存しました。':
            'Saved {0} tables / {1} characters as luminadb_export.sql.',
        'SQL ダンプを書き出しました（{0} 表）。': 'Exported the SQL dump ({0} tables).',
        '書き出せる表がありません。': 'There are no tables to export.',
        '{0} 表を JSON として書き出しました。': 'Exported {0} tables as JSON.',
        '{0}: {1} 件の SQL 文をすべて実行しました。': '{0}: ran all {1} SQL statements.',
        '{0} 件の SQL 文を実行しました。': 'Ran {0} SQL statements.',
        '{0}: {1} / {2} 件成功、{3} 件失敗': '{0}: {1} of {2} succeeded, {3} failed',
        '… 他 {0} 件': '… and {0} more',
        '{0} 件の SQL 文が失敗しました（詳細はモーダル内）。': '{0} SQL statements failed (details are in the panel).',
        'SQL の取り込みに失敗しました: {0}': 'SQL import failed: {0}',
        'データ生成失敗: {0}': 'Could not generate data: {0}',
        '新しい表の名前を英数字とアンダースコアで入力してください（先頭は英字か _）。':
            'Use letters, digits and underscores for the new table name (starting with a letter or _).',
        '表 \'{0}\' はすでにあります。取り込み先から選ぶか、別の名前にしてください。':
            'Table \'{0}\' already exists. Pick it as the destination, or choose another name.',
        '表 \'{0}\' はすでに存在します。': 'Table \'{0}\' already exists.',
        '取り込みに失敗しました: {0}': 'Import failed: {0}',
        '{0} 行を {1} に取り込みました。': 'Imported {0} rows into {1}.',

        // ---- クリップボード ----
        'このブラウザではクリップボードを利用できません。': 'The clipboard is not available in this browser.',
        '{0} をコピーしました（{1} 文字）。': 'Copied {0} ({1} characters).',
        'クリップボードへのコピーに失敗しました。': 'Could not copy to the clipboard.',
        'Markdown 表': 'Markdown table',
        'TSV {0} 行': 'TSV, {0} rows',
        'INSERT 文 {0} 件': '{0} INSERT statements',
        'セルの値をコピーしました。': 'Copied the cell value.',
        'SVG をコピーしました。': 'Copied the SVG.',
        'コピーに失敗しました。': 'Copy failed.',
        'この環境ではコピーできません。': 'Copying is not available here.',
        '\'{0}\' をコピーしました。': 'Copied \'{0}\'.',

        // ---- コンソール ----
        'ログはまだありません。クエリを実行すると記録されます。': 'No log yet. Run a query and it will show up here.',
        'ログをコピーしました。': 'Copied the log.',
        'コンソールのクエリをエディタに読み込みました。': 'Loaded the console query into the editor.',
        'クリックでエディタへ読み込み': 'Click to load into the editor',

        // ---- 実行 ----
        'runtest — テストスイートを実行': 'runtest — run the test suite',
        'この環境では Worker を使えません。': 'Web Workers are not available in this environment.',
        'ワーカー実行は参照系の文だけです。書き込みは「実行」を使ってください。':
            'Background runs are read-only. Use Run for statements that write.',
        '実行を中止しました。': 'Run cancelled.',
        '{0} 件取得 · {1} ms（ワーカー）': '{0} rows · {1} ms (worker)',
        '実行中のクエリを止める': 'Stop the running query',
        'テストの読み込みに失敗しました: {0}': 'Could not load the test suites: {0}',
        'Script: {0}/{1} 文成功': 'Script: {0}/{1} statements succeeded',
        '{0} 件のエラー: {1}': '{0} errors: {1}',
        '最終結果 0 件': 'final result: 0 rows',
        '最終結果 {0} 件': 'final result: {0} rows',
        '／結果セット {0} 個': ' / {0} result sets',
        '{0} / {1} 文を実行しました（{2}{3}）。': 'Ran {0} of {1} statements ({2}{3}).',
        '{0} / {1} 文を実行しました。': 'Ran {0} of {1} statements.',
        '{0} 件取得 · {1} ms': '{0} rows · {1} ms',
        '{0} 行処理 · {1} ms': '{0} rows affected · {1} ms',
        '実行時間の上限を外しました。': 'Removed the execution time limit.',
        '実行時間の上限を {0} 秒にしました。': 'Set the execution time limit to {0} seconds.',


        // ---- v1.39: 見出し・主要ボタンの日本語化にともなう訳 ----
        // HTML に英語を直書きしていたため、**日本語表示のときだけ訳されず英語のまま**
        // 残っていた（見出しと CTA だけ英語という状態）。原文を日本語へ寄せ、
        // 英語はここで与える
        'クエリ入力欄': 'Query workspace',
        'スキーマとデータ': 'Schema and data',
        'SQL 補完候補': 'SQL suggestions',
        '表の一覧を開く': 'Open the table list',
        '表の編集:': 'Table editor:',
        '＋ 列を追加': '+ Add column',
        '生成される DDL': 'Generated DDL',
        'スキーマを保存': 'Save schema',
        '例文で使う表:': 'Table used in the examples:',
        'SVG をコピー': 'Copy SVG',
        '初期化の確認': 'Confirm reset',
        '初期化する': 'Reset data',
        'キャンセル': 'Cancel',
        'クエリ履歴': 'Query history',
        '列プロファイル:': 'Column profile:',
        'キーボードショートカット': 'Keyboard shortcuts',
        'セルの値:': 'Cell value:',
        '実行時間': 'Time',
        '件数': 'Rows',

        // ---- v1.39: 結果エリアの案内 ----
        'クエリを実行すると、ここに結果が出ます。': 'Run a query to see results here.',
        '該当する行はありません。': 'No rows returned.',
        '（全 {0} 件から絞り込み）': ' (filtered from {0})',
        '{0} / {1} 件を表示{2}': 'Showing {0} of {1} rows{2}',
        '{0} / {1} 文を実行しました（返す行はありません）。': 'Ran {0} of {1} statements (no rows returned).',
        // {2} には i18nPlural が組んだ「エラー 1 件」/「1 error」がそのまま入る。
        // 助数詞をテンプレート側に書くと英語で "(1 errors)" になる

        // ---- v1.39: 表が 1 つも無いとき ----
        '表がまだありません。': 'No tables yet.',
        'データを取り込む': 'Import data',

        // ---- v1.39: 編集可否バッジ（理由を画面に出す） ----
        '編集可: {0}': 'Editable: {0}',
        '読み取り専用': 'Read-only',
        '複数表の結合や集約は、行を元の表に対応付けられません':
            'joins and aggregates cannot be mapped back to a single base table',
        '複数の表を読んでいるため、更新先を決められません':
            'it reads more than one table, so there is no single update target',
        '{0} を含む結果は、行を元の表に対応付けられません':
            'results using {0} cannot be mapped back to rows in a base table',
        'この表に行を識別する主キー / UNIQUE がありません':
            'this table has no PRIMARY KEY or UNIQUE column to identify rows',
        '{0} を結果に含めると編集できます': 'include {0} in the result to edit rows',
        '計算列・別名列は直接更新できません': 'computed and aliased columns cannot be updated in place',
        '素の列が無いため更新先を決められません': 'there are no plain columns to update',
        'このビューは更新できません': 'this view is not updatable',
        '元の表が見つかりません': 'the underlying table was not found',
        'SELECT の結果ではありません': 'the result is not from a SELECT',

        // ---- v1.39: 実行中の表示 ----
        '実行中…': 'Running…',
        '{0} ms かかりました': 'took {0} ms',


        // ---- v1.39: スキーマ編集の破壊的変更の予告 ----
        '保存すると元に戻せません': 'Saving cannot be undone',
        '列 {0} を削除します（{1} 行分の値が失われます）。':
            'Column {0} will be dropped ({1} rows of values will be lost).',
        '列 {0} の型を変えます。変換できない値は失われます。':
            'Column {0} will change type. Values that cannot be converted will be lost.',
        '列名を変えます: {0}。この名前を使っているビュー・トリガーは追随しません。':
            'Columns will be renamed: {0}. Views and triggers that use these names will not follow.',
        'クリックまたは Enter で並べ替え': 'Click or press Enter to sort',
        'クリックまたは Enter で並べ替え · Alt+↓ で列の要約 · Shift+←→ で列幅（Shift+Home で戻す）':
            'Click or press Enter to sort · Alt+↓ for a column summary · Shift+←→ to resize (Shift+Home resets)',

        'バックグラウンドで実行（画面が固まらない・途中で止められる）':
            'Run on a worker (keeps the page responsive, can be cancelled)',



        // ---- v1.40: ツールバーの動詞も原文を日本語に揃えた ----
        '整形': 'Format',
        '実行計画': 'Explain',
        '中止': 'Cancel',
        '実行': 'Run',
        'CSV 書き出し': 'Export CSV',
        'JSON 書き出し': 'Export JSON',
        'Markdown コピー': 'Copy MD',
        'TSV コピー': 'Copy TSV',
        'INSERT コピー': 'Copy INSERT',
        '＋ 行': '+ Row',
        '－ 行': '− Row',
        '履歴': 'History',

        // ---- v1.40: セル詳細 / 列プロファイル / ER 図 ----
        '型:': 'Type:',
        '長さ:': 'Length:',
        'コピー': 'Copy',
        '閉じる': 'Close',
        '（{0} 行 × {1} 列）': '({0} rows × {1} columns)',
        '列': 'Column',
        '型': 'Type',
        'NULL': 'Nulls',
        '相異なり': 'Distinct',
        '最小': 'Min',
        '最大': 'Max',
        '平均': 'Avg',
        '長さ': 'Len',
        '多い値': 'Top values',
        '（{0} 表 / 外部キー {1} 本）': '({0} tables, {1} foreign keys)',
        '{0} 行': '{0} rows',

        // ---- v1.40: 処理中の表示と、編集内容の保護 ----
        '生成中…': 'Generating…',
        '書き出し中…': 'Exporting…',
        '保存中…': 'Saving…',
        '読み込み中…': 'Loading…',
        'エディタの内容を置き換えました（Ctrl+Z で戻せます）。':
            'Replaced the editor contents (Ctrl+Z undoes it).',
        '新しいタブで開きました。': 'Opened in a new tab.',
        '{0}（全 {1}）': '{0} of {1}',

        '絞り込み後の全行を書き出します（画面に出す件数の設定は影響しません）':
            'Exports every filtered row ("Rows to draw" does not apply)',

        'エディタタブ': 'Editor tabs',
        '{0}{1} — ダブルクリック（または F2）で名前を変更': '{0}{1} — double-click (or F2) to rename',

        '{0} の操作': 'Actions for {0}',

        '表': 'Tables',

        '書き出し ▾': 'Export ▾',
        '絞り込み後の全行が対象です（画面に出す件数の設定は影響しません）':
            'Covers every filtered row ("Rows to draw" does not apply)',

        'SQL を入力してから実行してください。表をクリックすると例が入ります。':
            'Type some SQL first. Clicking a table fills in an example.',

        'エラー {0} 件（クリックで開く）': '{0} errors (click to open)',
        '警告 {0} 件（クリックで開く）': '{0} warnings (click to open)',

        'WHERE を指定していません。{0} 行すべてが対象になりました。':
            'No WHERE clause: all {0} rows were affected.',
        '元に戻す': 'Undo',
        '{0} 退避が大きすぎるため取っていません。': '{0} The database is too large to snapshot, so this cannot be undone.',
        '元に戻せませんでした: {0}': 'Could not undo: {0}',

        'カテゴリへ移動': 'Jump to category',
        '{0} カテゴリ': '{0} categories',

        '列名が空の行があります。消したい列は削除ボタンを使ってください。':
            'A column name is empty. Use the delete button to remove a column.',
        '列名「{0}」は使えません。英数字とアンダースコアで入力してください（先頭は英字か _）。':
            'Column name "{0}" is not valid. Use letters, digits and underscores (starting with a letter or _).',
        '表には少なくとも 1 つの列が必要です。': 'A table needs at least one column.',
        '列名が重複しています。': 'Duplicate column names.',
        '列名': 'Column name',
        '英数字とアンダースコアで入力してください（先頭は英字か _）。':
            'Use letters, digits and underscores (starting with a letter or _).',

        'クエリ入力欄へ移動': 'Skip to the query editor',

        'このブラウザに保存したデータを完全に削除し、初期状態へ戻します。この操作は取り消せません。':
            'Permanently deletes the data saved in this browser and returns to the initial state. This cannot be undone.',

        // ---- 表示テーマ（明るい / 暗い / OS に従う） ----
        '自動（OS の設定に従う）': 'Auto (follow the OS setting)',
        '明るい配色': 'Light',
        '暗い配色': 'Dark',
        '表示テーマ: {0} — 押すと{1}へ': 'Theme: {0} — click to switch to {1}',

        // ---- コマンドパレット ----
        'コマンドパレット': 'Command palette',
        '表・操作・保存済み・履歴・例文をまとめて探す': 'Search tables, actions, saved queries, history and examples',
        '候補': 'Suggestions',
        '選ぶ': 'Select',
        '操作コマンドだけ': 'Actions only',
        '操作': 'Actions',
        '保存済み': 'Saved',
        '例文': 'Examples',
        '一致するものがありません。': 'Nothing matches.',
        '実行できませんでした: {0}': 'Could not run it: {0}',
        'クエリに名前を付けて残す': 'Save this query under a name',
        '共有リンクをコピー': 'Copy a share link',
        'ヘルプを開く': 'Open the help',
        'クエリ履歴を開く': 'Open the query history',
        'ファイルへ保存': 'Save to a file',
        '結果を表で見る': 'Show the result as a grid',
        '結果をグラフで見る': 'Show the result as a chart',
        '結果を CSV で書き出す': 'Export the result as CSV',
        '結果を Markdown でコピー': 'Copy the result as Markdown',
        '表示テーマを切り替える': 'Switch the theme',
        '表示テーマ: 自動（OS の設定に従う）': 'Theme: auto (follow the OS setting)',
        '表示テーマ: 明るい配色': 'Theme: light',
        '表示テーマ: 暗い配色': 'Theme: dark',
        '表示言語: 日本語': 'Language: Japanese',
        '表示言語: English': 'Language: English',
        '{0} 行 — 先頭 100 行を見る': '{0} rows — show the first 100',
        '{0} の列プロファイル': 'Column profile for {0}',
        '{0} のスキーマを編集': 'Edit the schema of {0}',
        '{0} の DDL': 'DDL for {0}',

        // ---- 保存済みクエリ ----
        '保存済みクエリ': 'Saved queries',
        '★ 保存': '★ Save',
        'このクエリに名前を付けて残す (Ctrl+Shift+K)': 'Save this query under a name (Ctrl+Shift+K)',
        '保存するクエリがありません。': 'There is no query to save.',
        '保存する名前': 'Name for this query',
        '「{0}」の名前を変えました（同じ SQL は二重に保存しません）。': 'Renamed it to "{0}" (the same SQL is never saved twice).',
        '「{0}」を保存しました。左の一覧から呼び出せます。': 'Saved "{0}". You can open it again from the list on the left.',
        '「{0}」を削除しました。': 'Deleted "{0}".',
        '「{0}」を実行': 'Run "{0}"',
        '「{0}」を削除': 'Delete "{0}"',

        // ---- 共有リンク ----
        '共有するクエリがありません。': 'There is no query to share.',
        'リンクが長すぎます（{0} 文字）。途中で折られる恐れがあるので、SQL ファイルとして渡してください。':
            'The link is too long ({0} characters). It may be broken across lines on the way, so send the SQL as a file instead.',
        '共有リンクをコピーしました（{0} 文字）。開くとエディタに入ります（自動では実行しません）。':
            'Share link copied ({0} characters). Opening it loads the SQL into the editor; it is never run automatically.',
        'クリップボードへコピーできませんでした。': 'Could not copy to the clipboard.',
        '共有リンクを読めませんでした（壊れているようです）。': 'Could not read the share link (it looks corrupted).',
        '共有リンクの SQL をエディタへ入れました。中身を確かめてから実行してください。':
            'The shared SQL is now in the editor. Read it before you run it.',
        '共有リンクから読み込み': 'Loaded from a share link',

        // ---- 結果のグラフ ----
        '結果の見せ方': 'Result view',
        'グリッド': 'Grid',
        'グラフ': 'Chart',
        '表で見る': 'Show as a grid',
        'グラフで見る（棒 / 折れ線 / 円）': 'Show as a chart (bar / line / pie)',
        'この結果はグラフにできません（数値の列がありません）。': 'This result cannot be charted (there is no numeric column).',
        '正の値が無いため円グラフにできません。': 'A pie chart needs positive values.',
        '{0} を横軸、{1} を縦軸にしたグラフ': 'Chart with {0} on the x axis and {1} on the y axis',
        '{0} 件のうち先頭 {1} 件を描いています（並べ替えや絞り込みで対象を変えられます）。':
            'Drawing the first {1} of {0} rows (sort or filter to change what is drawn).',
        '{0} 件を描いています。': 'Drawing {0} rows.',
        '種類': 'Type',
        '棒': 'Bar',
        '折れ線': 'Line',
        '円': 'Pie',
        '横軸': 'X axis',
        '横軸の列': 'Column for the x axis',
        '縦軸': 'Y axis',
        '数値の列がありません': 'No numeric column',
        // 「書き出し」はデータ画面のタブ名として上で訳してある（同じ語なので足さない）
        'グラフを SVG として書き出しました。': 'Exported the chart as SVG.',
        'グラフを PNG として書き出しました。': 'Exported the chart as PNG.',
        'PNG に変換できませんでした。': 'Could not convert it to PNG.',
        'PNG に変換できませんでした: {0}': 'Could not convert it to PNG: {0}',

        // ---- 結果グリッド: 列の要約 / 幅 / セルのメニュー ----
        '{0} の要約と絞り込み': 'Summary and filters for {0}',
        'ドラッグで列幅を変える（ダブルクリックで既定へ戻す）': 'Drag to resize the column (double-click to reset)',
        '(空文字)': '(empty)',
        '多い値（押すと絞り込み）': 'Most common values (click to filter)',
        '昇順': 'Ascending',
        '降順': 'Descending',
        'この値だけ見る（{0}）': 'Keep only this value ({0})',
        'この値を除く': 'Exclude this value',
        '画面だけで絞り込む': 'Filter on screen only',
        '{0} で並べ替え': 'Sort by {0}',
        '値をコピー': 'Copy the value',
        '条件をコピー（{0}）': 'Copy the condition ({0})',
        '条件をコピーしました。': 'Copied the condition.',
        '値の詳細': 'Value details',
        'この結果は SQL で絞り込めません（元が SELECT ではありません）。画面上の絞り込みを使ってください。':
            'This result cannot be narrowed with SQL (the query was not a SELECT). Use the on-screen filter instead.',

        // ---- エラーの位置 ----
        'エラー箇所へ移動': 'Go to the error',

        // ---- 列一覧 ----
        '全部の表と列を 1 枚で見る': 'See every table and column on one page',
        '表・列・型・説明で検索': 'Search by table, column, type or description',
        'NULL 率と相異なり数を数える（行数が多いと少し待ちます）': 'Count NULLs and distinct values (takes a moment on large tables)',
        'いま見えている内容を Markdown の表としてコピー': 'Copy what is on screen as a Markdown table',
        '表名をクリックすると、その表の先頭 100 行を見に行きます。': 'Click a table name to go and see its first 100 rows.',
        '（{0} 表 / {1} 列 — 全 {2} 列から絞り込み）': '({0} tables / {1} columns — filtered from {2})',
        '（{0} 表 / {1} 列）': '({0} tables / {1} columns)',
        '一致する列がありません。': 'No column matches.',
        '制約': 'Constraints',
        '参照先': 'References',
        '既定値': 'Default',
        '説明（COMMENT ON）': 'Description (COMMENT ON)',
        '統計も出す': 'Show statistics',
        '統計を隠す': 'Hide statistics',
        'NULL 率と相異なり数は、いま表に入っている値を数えたものです。':
            'NULL% and distinct counts are measured from the values currently in each table.',
        '「統計も出す」を押すと NULL 率と相異なり数を数えます（全 {0} 行）。':
            'Press "Show statistics" to count NULLs and distinct values ({0} rows in total).',
        '列一覧を Markdown としてコピーしました。': 'Copied the column list as Markdown.',

        // ---- CSV の取り込み（読む前に見せる） ----
        'CSV ファイル (.csv / .tsv)': 'CSV file (.csv / .tsv)',
        'CSV の取り込み': 'Import a CSV',
        '文字コード': 'Encoding',
        '自動判定': 'Detect automatically',
        'Shift_JIS（Excel の既定）': 'Shift_JIS (what Excel writes)',
        '区切り文字': 'Delimiter',
        'カンマ ,': 'Comma ,',
        'タブ': 'Tab',
        'セミコロン ;': 'Semicolon ;',
        '縦棒 |': 'Pipe |',
        '1 行目は見出し': 'First row is a header',
        'やめる': 'Cancel',
        'この内容で取り込む': 'Import with these settings',
        '新しい表を作る': 'Create a new table',
        '読めない文字が {0} 個あります。文字コードが合っていません（Excel の CSV なら Shift_JIS）。':
            'There are {0} unreadable characters — the encoding does not match (a CSV from Excel is usually Shift_JIS).',
        '列名に使えない見出しが {0} 件あるので別名を当てました。元の見出しは列の説明として残します。':
            '{0} headers cannot be used as column names, so substitutes were assigned. The original headers are kept as column descriptions.',
        '読み取れる列がありません。区切り文字を確かめてください。': 'No columns could be read. Check the delimiter.',
        '{0} 列目の列名': 'Name for column {0}',
        '{0} 列目の型': 'Type for column {0}',
        '{0} 行 / {1} 列。先頭 {2} 行を表示しています。列名と型はここで直せます。':
            '{0} rows / {1} columns. Showing the first {2} rows. Names and types can be edited here.',
        'ファイルを読めませんでした。': 'The file could not be read.',
        '{0} 列目の列名「{1}」が使えません。英数字とアンダースコアで入力してください。':
            'Column {0} is named "{1}", which cannot be used. Use letters, digits and underscores.',
        'CSV 取り込み: {0}': 'CSV import: {0}',
        '{0} 行 / {1} 列 · {2} · 区切り「{3}」{4}': '{0} rows / {1} columns · {2} · delimiter "{3}"{4}',
        '· 元の見出し {0} 件を説明として保存': ' · {0} original headers saved as descriptions',
        '取り込む前に<span class="font-medium">先頭 20 行を表示</span>します。文字コード（Excel の CSV は Shift_JIS）・区切り文字・ 列名・型をそこで確かめてから取り込めます。日本語の見出しには使える列名を自動で割り当て、元の見出しは列の説明として残します。':
            'The <span class="font-medium">first 20 rows are shown before anything is imported</span>, so you can check the encoding (a CSV from Excel is Shift_JIS), the delimiter, the column names and the types first. Headers that cannot be used as column names get usable substitutes, and the originals are kept as column descriptions.',

        // ---- 新しい表を作る ----
        '列と型を決めて新しい表を作る': 'Create a table by choosing its columns and types',
        '新しい表:': 'New table:',
        '表を作る': 'Create the table',
        '表を作成': 'Table created',
        '表名「{0}」は使えません。英数字とアンダースコアで入力してください（先頭は英字か _）。':
            'The table name "{0}" cannot be used. Use letters, digits and underscores (starting with a letter or _).',
        '列を決めて作るか、CSV / SQL を取り込むと、ここに一覧が出ます。':
            'Define some columns, or import a CSV / SQL file, and your tables appear here.',

        // ---- 下見（書き込む文を実行せずに確認する） ----
        '下見': 'Preview',
        '実行せずに確認する (Ctrl+Shift+E) — SELECT は実行計画、UPDATE / DELETE は書き換わる行':
            'Check without running (Ctrl+Shift+E) — a query plan for SELECT, the affected rows for UPDATE / DELETE',
        '実行せずに確認する（SELECT は実行計画、UPDATE / DELETE は書き換わる行）':
            'Check without running (query plan for SELECT, affected rows for UPDATE / DELETE)',
        '下見 — まだ実行していません': 'Preview — nothing has been run',
        'この {0} が対象にする行はありません。': 'This {0} would affect no rows.',
        'この {0} を実行すると、下の {1} 行が対象になります。': 'Running this {0} would affect the {1} rows below.',
        '下見: {0}': 'Preview: {0}',
        '{0} 行が対象（実行はしていません）': '{0} rows would be affected (nothing was run)',
        '複数の表にまたがる文は下見できません（対象を 1 つの表に絞れないため）。':
            'A statement spanning several tables cannot be previewed (the target cannot be narrowed to one table).',
        'この文は下見できません（対象になる行を数えられる形ではありません）。':
            'This statement cannot be previewed (there is no way to count the rows it would affect).',

        // ---- 結果グリッド: 行番号・範囲選択 ----
        '行番号': 'Row number',
        '選択範囲': 'Selected range',
        "空欄で NULL、'' で空文字になります。": "Leave it empty for NULL; type '' for an empty string.",
        '{0} の値。{1}': 'Value of {0}. {1}',
        '{0} セル': '{0} cells',
        '合計 {0}': 'Sum {0}',
        '平均 {0}': 'Mean {0}',
        '数値 {0}': 'Numeric {0}',
        '選択範囲。Ctrl+C でコピーできます（TSV なので表計算へそのまま貼れます）。':
            'The selected range. Ctrl+C copies it as TSV, ready to paste into a spreadsheet.',
        '{0} セルをコピーしました。': 'Copied {0} cells.',

        // ---- クエリのパラメータ ----
        'パラメータ': 'Parameters',
        'パラメータ {0} の値': 'Value for parameter {0}',
        '空欄は NULL。数値・TRUE / FALSE はそのまま、他は文字列として埋めます。':
            'Empty means NULL. Numbers and TRUE / FALSE go in as-is; anything else is treated as text.',
        '名前付き（:name）と番号（?）のプレースホルダは混ぜられません。':
            'Named (:name) and positional (?) placeholders cannot be mixed.',

        // ---- エディタ: 検索と置換 / 補完 ----
        'エディタ内を検索': 'Find in the editor',
        'エディタ内を置換': 'Replace in the editor',
        '前の一致 (Shift+Enter)': 'Previous match (Shift+Enter)',
        '次の一致 (Enter)': 'Next match (Enter)',
        '前の一致': 'Previous match',
        '次の一致': 'Next match',
        '置換欄の表示を切り替える': 'Show or hide the replace field',
        '閉じる (Esc)': 'Close (Esc)',
        '検索を閉じる': 'Close the search',
        '置き換える文字列': 'Replace with',
        '置換': 'Replace',
        'すべて置換': 'Replace all',
        '置換…': 'Replace…',
        '見つかりません': 'No matches',
        '{0} 件を置き換えました。': 'Replaced {0} occurrences.',
        '語': 'Keyword',

        // ---- 結果の比較 ----
        '比較': 'Compare',
        'ピン留めできる結果がありません。': 'There is no result to pin.',
        'この結果は比較できません（SELECT の結果ではありません）。':
            'This result cannot be compared (it is not the result of a SELECT).',
        'この結果をピン留めしました（{0} 行）。次の実行と比べられます。':
            'Pinned this result ({0} rows). You can compare it with the next one.',
        '列の並びが違うので比べられません（ピン留めした側: {0} / いまの側: {1}）。':
            'The columns do not line up, so they cannot be compared (pinned: {0} / current: {1}).',
        '先に結果をピン留めしてください。': 'Pin a result first.',
        '比べる相手の結果がありません。': 'There is no current result to compare against.',
        '差分はありません（{0} 行が一致）。': 'No differences ({0} rows match).',
        '結果の比較': 'Result comparison',
        '追加 {0} · 削除 {1} · 変更 {2} · 一致 {3}': 'Added {0} · removed {1} · changed {2} · unchanged {3}',
        'ピン留めした結果（{0}）との差分': 'Differences from the result pinned at {0}',
        '{0} を鍵にして突き合わせました。': 'Matched on {0}.',
        '鍵になる列が無いので、行まるごとの一致で見ています（変更は追加と削除に分かれます）。':
            'No column is unique on both sides, so whole rows are matched (a change shows up as an addition plus a removal).',
        'ピン留めしてある結果（{0} 行 / {1}）。もう一度押すと今の結果に置き換えます。':
            'A result is pinned ({0} rows, {1}). Press again to replace it with the current one.',
        'いまの結果をピン留めする（あとで次の結果と比べる）': 'Pin this result (to compare with the next one)',
        'いまの結果をピン留めする': 'Pin this result',
        'ピン留めした結果と比べる': 'Compare with the pinned result',
        'ピン留めした結果といまの結果を比べる': 'Compare the pinned result with the current one',
        '先に 📌 で結果をピン留めしてください': 'Use 📌 to pin a result first',

        // ---- 実行時間（遅いクエリ） ----
        '実行時間の記録': 'Query timings',
        '実行時間を見る（遅いクエリ）': 'Show query times (slow queries)',
        '遅いと見なす閾値': 'Treat as slow above',
        'ミリ秒': 'ms',
        '走査行': 'Rows scanned',
        '更新': 'Refresh',
        '記録を消す': 'Clear the log',
        'まだ何も実行していません。': 'Nothing has been run yet.',
        '遅かったクエリ': 'Slow queries',
        '{0} ミリ秒を超えたものが新しい順に並びます。': 'Anything over {0} ms, newest first.',
        '閾値を超えたクエリはまだありません。': 'No query has crossed the threshold yet.',
        '遅いクエリの閾値を {0} ミリ秒にしました。': 'Slow-query threshold set to {0} ms.',
        '遅いクエリの記録を消しました。': 'Cleared the slow-query log.',
        'SQL をクリックすると、その文をエディタへ戻します。': 'Click a statement to put it back in the editor.',

        // ---- レポート（1 枚の HTML） ----
        'レポート (HTML) 書き出し': 'Export a report (HTML)',
        'レポート (HTML) を書き出す': 'Export a report (HTML)',
        'SQL・結果の表・グラフを 1 枚の HTML にまとめて書き出します（外部への参照なし）':
            'Writes the SQL, the result table and the chart into one self-contained HTML file (no external references)',
        '書き出す結果がありません。': 'There is no result to export.',
        'LuminaDB の実行結果': 'LuminaDB query result',
        '{0} 行のうち先頭 {1} 行を載せています。全件は CSV で書き出してください。':
            'Showing the first {1} of {0} rows. Export to CSV for the complete set.',
        '{0} 行 / {1} 列': '{0} rows / {1} columns',
        'LuminaDB で書き出しました。この HTML は自己完結していて、外部への通信はありません。':
            'Exported from LuminaDB. This HTML is self-contained and makes no network requests.',
        'レポート（HTML）を書き出しました（{0} 行）。': 'Exported a report as HTML ({0} rows).',

        // ---- 集計（クロス集計） ----
        '集計': 'Pivot',
        'SQL を書かずにクロス集計する': 'Cross-tabulate without writing SQL',
        '集計を開く': 'Open the pivot',
        'CSV を取り込む': 'Import a CSV',
        '行・列・値を選ぶと SQL を組み立てます。<span class="font-medium">組み立てた SQL はエディタに入る</span>ので、 そこから手で書き足せます。列に広げる分類は、実際の値から作ります。':
            'Choose rows, columns and values and the SQL is written for you. <span class="font-medium">The generated SQL lands in the editor</span>, so you can keep building on it by hand. The columns come from the values actually in the table.',
        '組み立てた SQL': 'Generated SQL',
        'SQL をコピー': 'Copy the SQL',
        '実行する': 'Run it',
        '表を選んでください。': 'Choose a table.',
        '行にする列を 1 つ以上選んでください。': 'Choose at least one column for the rows.',
        '値にする列を選んでください（件数を数えるだけなら「件数」を選びます）。':
            'Choose the column to aggregate (pick "Count" if you only want row counts).',
        '列に展開する値がありません。': 'There are no values to spread across columns.',
        '{0} には {1} 種類の値があります（上限 {2}）。絞り込むか、行の側へ回してください。':
            '{0} has {1} distinct values (the limit is {2}). Narrow it down, or move it to the rows.',
        '絞り込み（WHERE。任意）': 'Filter (WHERE, optional)',
        '例: amount > 0': 'e.g. amount > 0',
        '行にする列（縦に並ぶ分類）': 'Rows (the categories going down)',
        '列にする分類（横に広がる。任意）': 'Columns (the categories going across, optional)',
        '（なし）': '(none)',
        '集計方法': 'Aggregate',
        '値にする列': 'Value column',
        '（選んでください）': '(choose one)',
        '相異なり数': 'Distinct count',
        'SQL をコピーしました。': 'Copied the SQL.',

        // ---- 結果グリッド ----
        '「{0}」に一致する行がありません（全 {1} 件）。': 'No rows match "{0}" (out of {1}).',
        '結果セルをダブルクリックすると {0} を直接更新します（キー: {1}）':
            'Double-click a result cell to update {0} directly (key: {1})',
        '直接編集できません: {0}': 'Cannot edit in place: {0}',
        '列 \'{0}\' は基底表の列ではないため編集できません。':
            'Column \'{0}\' is not a column of the underlying table, so it cannot be edited.',
        '{0}.{1} を更新しました。': 'Updated {0}.{1}.',
        '1 行処理 · セル編集': '1 row affected · cell edit',
        '{0} に行を追加しました。': 'Added a row to {0}.',
        '1 行処理 · 行追加': '1 row affected · row added',
        '{0} から 1 行削除しました。': 'Deleted 1 row from {0}.',
        '1 行処理 · 行削除': '1 row affected · row deleted',

        // ---- 表一覧 / メニュー ----
        'クリックで列名をエディタへ挿入': 'Click to insert the column name into the editor',
        '列を表示': 'Show columns',
        '「{0}」に一致する表・列はありません（全 {1} 表）。': 'No tables or columns match "{0}" (out of {1} tables).',
        '{0} / {1} 表を表示中': 'Showing {0} of {1} tables',
        'データを見る（先頭 100 行）': 'View data (first 100 rows)',
        '件数を数える': 'Count the rows',
        'DDL を表示': 'Show the DDL',
        '列の定義（DESCRIBE）': 'Column definitions (DESCRIBE)',
        '列プロファイル': 'Column profile',
        'スキーマを編集': 'Edit the schema',
        '表名をコピー': 'Copy the table name',
        '表を削除': 'Drop the table',

        // ---- スキーマ / プロファイル / ER ----
        'PRIMARY KEY に指定できる列は 1 つだけです。': 'Only one column can be the PRIMARY KEY.',
        'AUTO_INCREMENT に指定できる列は 1 つだけです。': 'Only one column can be AUTO_INCREMENT.',
        'Table \'{0}\' のスキーマを更新しました。': 'Updated the schema of \'{0}\'.',
        'エラー: {0}': 'Error: {0}',
        '空の表です': 'This table is empty',
        'この列の分布を出すクエリをエディタへ': 'Put a query for this column\'s distribution in the editor',
        'この列の非 NULL 値はすべて異なる': 'Every non-NULL value in this column is distinct',
        '表 \'{0}\' がありません。': 'There is no table \'{0}\'.',
        '外部キーはまだありません': 'There are no foreign keys yet',
        '表がありません。': 'There are no tables.',
        '図がありません。': 'There is no diagram.',

        // ---- エディタタブ / 履歴 ----
        'タブは最大 {0} 枚までです。': 'You can have at most {0} tabs.',
        'タブ名': 'Tab name',
        '履歴はまだありません。': 'No history yet.',
        '一致する履歴がありません。': 'No matching history.',
        '{0} 件ヒット': '{0} matches',

        // ---- 起動 ----
        '自動読み込みに失敗しました: {0}': 'Auto-load failed: {0}',

        // ============================================================
        // ヘルプ（コマンド名と SQL 例の中の日本語）
        // ============================================================
        '日付 + 日数': 'Date + days',
        '日付 - 日数': 'Date - days',
        '日付 - 日付（日数差）': 'Date - date (difference in days)',
        '日付列の演算': 'Arithmetic on date columns',
        'INTERVAL 版（従来どおり）': 'INTERVAL form (as before)',
        'ROWNUM で上位 n 件': 'Top n rows with ROWNUM',
        'ROWNUM を列として': 'ROWNUM as a column',
        '~ 正規表現': '~ regular expression',
        '~* 大小無視の正規表現': '~* case-insensitive regular expression',
        '!~ 否定': '!~ negation',
        'TRUNCATE 複数表': 'TRUNCATE several tables',
        'ADD COLUMN の生成列': 'A generated column via ADD COLUMN',
        'COLLATE NUMERIC (自然順)': 'COLLATE NUMERIC (natural order)',
        '予約語を列名に使う': 'Reserved words as column names',
        'バッククォートで参照する': 'Referring to them with backticks',
        'ダブルクォートは文字列': 'Double quotes make a string',
        'GROUPING SETS に ROLLUP': 'ROLLUP inside GROUPING SETS',
        'GROUPING SETS に CUBE': 'CUBE inside GROUPING SETS',
        '集合の組み合わせ': 'Combining the sets',
        'SQL ダンプは全オブジェクトを含む': 'The SQL dump covers every object',
        '算術も NULL を伝播する': 'Arithmetic propagates NULL too',
        '集計は NULL を数えない': 'Aggregates do not count NULL',
        '0 除算は NULL': 'Division by zero is NULL',
        'DATE は日付だけ': 'DATE keeps only the date',
        'DATETIME / TIMESTAMP は時刻も残す': 'DATETIME / TIMESTAMP keep the time as well',
        '日次の集計': 'Daily aggregation',
        '日付の比較は時刻で行う': 'Dates compare by their instant',
        'ウィンドウの既定フレーム': 'The default window frame',
        'パーティション全体を見る': 'Looking at the whole partition',
        'NULL 比較は UNKNOWN': 'Comparing with NULL gives UNKNOWN',
        '範囲条件は NULL 行を拾わない': 'Range conditions skip NULL rows',
        'NULL を調べるのは IS NULL': 'Use IS NULL to test for NULL',
        'NOT も 3 値論理': 'NOT is three-valued too',
        'NULL を含む NOT IN は真にならない': 'NOT IN with a NULL is never true',
        'NOT LIKE も NULL を除く': 'NOT LIKE drops NULL as well',
        'CHECK は UNKNOWN を通す': 'CHECK lets UNKNOWN through',
        'IS DISTINCT FROM で NULL 込みの比較': 'IS DISTINCT FROM compares including NULL',

        'SELECT * FROM {table} /* ブロックコメント */ LIMIT 3 -- 行コメント':
            'SELECT * FROM {table} /* block comment */ LIMIT 3 -- line comment',
        'SELECT SOUNDEX(\'Robert\'), SOUNDEX(\'Rupert\') -- 発音が近い名前は同じコードになる':
            'SELECT SOUNDEX(\'Robert\'), SOUNDEX(\'Rupert\') -- names that sound alike get the same code',
        'SELECT UNHEX(HEX(\'abc\')), OCTET_LENGTH(\'こんにちは\'), BIT_LENGTH(\'ab\')':
            'SELECT UNHEX(HEX(\'abc\')), OCTET_LENGTH(\'hello\'), BIT_LENGTH(\'ab\')',
        'SHOW SEQUENCES -- 削除: DROP SEQUENCE IF EXISTS order_seq':
            'SHOW SEQUENCES -- to remove one: DROP SEQUENCE IF EXISTS order_seq',
        'SHOW PREPARED -- 解放: DEALLOCATE PREPARE find_user':
            'SHOW PREPARED -- to release one: DEALLOCATE PREPARE find_user',
        'SELECT * FROM t1 JOIN t2 USING (id) -- 共通列すべてなら: t1 NATURAL JOIN t2':
            'SELECT * FROM t1 JOIN t2 USING (id) -- for every shared column: t1 NATURAL JOIN t2',
        'SELECT v FROM t1 INTERSECT ALL SELECT v FROM t2 -- 多重集合演算（重複を保持）':
            'SELECT v FROM t1 INTERSECT ALL SELECT v FROM t2 -- multiset operation (duplicates kept)',
        'SELECT (\'がぎ\' COLLATE NOACCENT = \'かき\') AS same':
            'SELECT (\'がぎ\' COLLATE NOACCENT = \'かき\') AS same',
        'SELECT id AS "row id", name AS "名前" FROM {table}':
            'SELECT id AS "row id", name AS "full name" FROM {table}',
        'SELECT HEX(\'あ\'), UNHEX(HEX(\'あ\'))': 'SELECT HEX(\'あ\'), UNHEX(HEX(\'あ\'))',
        'SELECT ORD(\'あ\') AS code, UNISTR(CONCAT(CHAR(92), \'0041\')) AS ch, CONTAINS(name, \'a\') AS has_a FROM {table}':
            'SELECT ORD(\'あ\') AS code, UNISTR(CONCAT(CHAR(92), \'0041\')) AS ch, CONTAINS(name, \'a\') AS has_a FROM {table}',
        'SELECT * FROM {table} WHERE age < 100     -- age が NULL の行は含まれない':
            'SELECT * FROM {table} WHERE age < 100     -- rows where age IS NULL are left out',
        'SELECT * FROM {table} WHERE age NOT IN (25, NULL)   -- 常に 0 件':
            'SELECT * FROM {table} WHERE age NOT IN (25, NULL)   -- always returns nothing',

        '-- 日付型の列にもそのまま効く\n-- SELECT nm, hire + 90 AS probation_end FROM emp':
            '-- works on DATE columns just the same\n-- SELECT nm, hire + 90 AS probation_end FROM emp',
        '-- 組織図をたどる\n-- SELECT nm, LEVEL FROM emp START WITH mgr IS NULL CONNECT BY PRIOR id = mgr':
            '-- walk an org chart\n-- SELECT nm, LEVEL FROM emp START WITH mgr IS NULL CONNECT BY PRIOR id = mgr',
        '-- 同じ親の子どもの並び順を決める\n-- ... CONNECT BY PRIOR id = mgr ORDER SIBLINGS BY nm':
            '-- order the children of the same parent\n-- ... CONNECT BY PRIOR id = mgr ORDER SIBLINGS BY nm',
        '-- データが循環していても止まる\n-- ... CONNECT BY NOCYCLE PRIOR id = mgr':
            '-- terminates even when the data loops\n-- ... CONNECT BY NOCYCLE PRIOR id = mgr',
        '-- ウィンドウ関数は選択項目そのものである必要があるので、加工は副問い合わせの外で行う\nSELECT name, ROUND(r * 100, 1) AS pct FROM (SELECT name, RATIO_TO_REPORT(age) OVER () AS r FROM {table}) q':
            '-- a window function has to be the select item itself, so do the arithmetic outside the subquery\nSELECT name, ROUND(r * 100, 1) AS pct FROM (SELECT name, RATIO_TO_REPORT(age) OVER () AS r FROM {table}) q',
        '-- 指定した表をすべて空にする\n-- TRUNCATE TABLE t1, t2':
            '-- empty every listed table\n-- TRUNCATE TABLE t1, t2',
        '-- 実際に書き込んだ行だけが返る\n-- INSERT INTO t (id, nm) VALUES (1, \'a\') ON CONFLICT (id) DO NOTHING RETURNING id':
            '-- only the rows actually written come back\n-- INSERT INTO t (id, nm) VALUES (1, \'a\') ON CONFLICT (id) DO NOTHING RETURNING id',
        '-- \'Apple\' も \'APPLE\' も一致する\n-- SELECT * FROM ci_names WHERE nm = \'APPLE\'':
            '-- matches both \'Apple\' and \'APPLE\'\n-- SELECT * FROM ci_names WHERE nm = \'APPLE\'',
        '-- 識別列に与えた値をそのまま使う\n-- INSERT INTO t (id, nm) OVERRIDING SYSTEM VALUE VALUES (99, \'a\')':
            '-- use the value given for the identity column as-is\n-- INSERT INTO t (id, nm) OVERRIDING SYSTEM VALUE VALUES (99, \'a\')',
        '-- 与えた値を捨てて自動採番させる\n-- INSERT INTO t (id, nm) OVERRIDING USER VALUE VALUES (99, \'b\')':
            '-- throw the given value away and let it auto-number\n-- INSERT INTO t (id, nm) OVERRIDING USER VALUE VALUES (99, \'b\')',
        '-- 循環するグラフでも上限エラーにならず、印を付けて止まる\n-- WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT g.b FROM g JOIN t ON g.a = t.n)\n--   CYCLE n SET is_cycle USING path\n-- SELECT n, is_cycle, path FROM t':
            '-- a cyclic graph stops with a marker instead of hitting the recursion cap\n-- WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT g.b FROM g JOIN t ON g.a = t.n)\n--   CYCLE n SET is_cycle USING path\n-- SELECT n, is_cycle, path FROM t',
        '-- バッククォートで囲むと予約語も識別子として使える\n-- CREATE TABLE t (`order` INTEGER, `select` TEXT)':
            '-- backticks let a reserved word be an identifier\n-- CREATE TABLE t (`order` INTEGER, `select` TEXT)',
        '-- MySQL 既定と同じ。識別子にはバッククォートを使う\nSELECT "plain text" AS s':
            '-- same as MySQL\'s default; use backticks for identifiers\nSELECT "plain text" AS s',
        '-- 表・データ・索引・ビュー・シーケンスに加えて\n-- トリガー・関数・プロシージャ・コメントも書き出される（Data → 書き出し）':
            '-- tables, data, indexes, views and sequences, plus\n-- triggers, functions, procedures and comments (Data → Export)',
        '-- どれか一つでも NULL なら結果は NULL（0 として扱わない）\nSELECT NULL + 10, 10 - NULL, NULL * 0':
            '-- if any operand is NULL the result is NULL (it is not treated as 0)\nSELECT NULL + 10, 10 - NULL, NULL * 0',
        '-- 式が NULL になった行は AVG の分母にも MIN の候補にも入らない\nSELECT AVG(price * stock), MIN(price * stock), COUNT(price * stock) FROM {table}':
            '-- rows where the expression is NULL count neither in AVG\'s divisor nor as a MIN candidate\nSELECT AVG(price * stock), MIN(price * stock), COUNT(price * stock) FROM {table}',
        '-- 時刻を切り捨てて 1 日にまとめる\n-- SELECT CAST(at AS DATE) AS d, COUNT(*) FROM events GROUP BY CAST(at AS DATE)':
            '-- drop the time to group by day\n-- SELECT CAST(at AS DATE) AS d, COUNT(*) FROM events GROUP BY CAST(at AS DATE)',
        '-- ORDER BY だけなら RANGE ... CURRENT ROW（同じ並び順の行はまとめて同じ値）\nSELECT age, SUM(age) OVER (ORDER BY age) FROM {table}':
            '-- ORDER BY alone means RANGE ... CURRENT ROW (ties share one value)\nSELECT age, SUM(age) OVER (ORDER BY age) FROM {table}',
        '-- 親が消えたら子を既定値へ戻す\n-- CREATE TABLE c (pid INT DEFAULT 9, FOREIGN KEY (pid) REFERENCES p(id) ON DELETE SET DEFAULT)':
            '-- when the parent goes, put the child back to its default\n-- CREATE TABLE c (pid INT DEFAULT 9, FOREIGN KEY (pid) REFERENCES p(id) ON DELETE SET DEFAULT)',
        '-- どちらかが NULL なら結果は真でも偽でもない（WHERE は通さない）\nSELECT NULL = NULL, 1 = NULL, 1 <> NULL':
            '-- with a NULL on either side the result is neither true nor false (WHERE drops it)\nSELECT NULL = NULL, 1 = NULL, 1 <> NULL',
        '-- NOT UNKNOWN は UNKNOWN。NULL の行は通らない\nSELECT * FROM {table} WHERE NOT (age = 25)':
            '-- NOT UNKNOWN is UNKNOWN, so NULL rows still do not pass\nSELECT * FROM {table} WHERE NOT (age = 25)',
        '-- b が NULL の行は CHECK 違反にならない（SQL 標準）\n-- CREATE TABLE t (a INT, b INT CHECK (b > 0));  INSERT INTO t (a) VALUES (1)':
            '-- a row with b NULL does not violate the CHECK (SQL standard)\n-- CREATE TABLE t (a INT, b INT CHECK (b > 0));  INSERT INTO t (a) VALUES (1)',
        '-- 同名の列は 2 つ目以降に _1, _2 … が付く（消えない）\nSELECT id, id, id FROM {table}':
            '-- duplicate column names get _1, _2 … instead of disappearing\nSELECT id, id, id FROM {table}',
        '-- 「組が一意」であって「各列が一意」ではない\nCREATE UNIQUE INDEX ux_pair ON {table} (id, name)':
            '-- the pair is unique, not each column on its own\nCREATE UNIQUE INDEX ux_pair ON {table} (id, name)',
        '-- 生成列・CHECK・索引名・列順すべて追随する\nALTER TABLE {table} RENAME COLUMN name TO nm':
            '-- generated columns, CHECKs, index names and column order all follow\nALTER TABLE {table} RENAME COLUMN name TO nm',
        '-- 期間は YYYYMM（または YYMM）\nSELECT PERIOD_ADD(202401, 3) AS moved, PERIOD_DIFF(202406, 202401) AS months':
            '-- a period is YYYYMM (or YYMM)\nSELECT PERIOD_ADD(202401, 3) AS moved, PERIOD_DIFF(202406, 202401) AS months',
        '-- \'UTC\' / \'JST\' / \'+09:00\' 形式（IANA 名は非対応）\nSELECT CONVERT_TZ(\'2026-01-01 12:00:00\', \'UTC\', \'+09:00\') AS jst':
            '-- \'UTC\' / \'JST\' / \'+09:00\' style names only (no IANA names)\nSELECT CONVERT_TZ(\'2026-01-01 12:00:00\', \'UTC\', \'+09:00\') AS jst',
        '-- MySQL と同じく NOW() と同義\nSELECT LOCALTIME AS a, LOCALTIMESTAMP AS b':
            '-- same as NOW(), following MySQL\nSELECT LOCALTIME AS a, LOCALTIMESTAMP AS b',
        '-- 同キーは配列へまとめる（MERGE_PATCH は上書き）\nSELECT JSON_MERGE_PRESERVE(\'{"a": 1}\', \'{"a": 2, "b": 3}\')':
            '-- shared keys become an array (MERGE_PATCH overwrites)\nSELECT JSON_MERGE_PRESERVE(\'{"a": 1}\', \'{"a": 2, "b": 3}\')',
        '-- 単一スキーマなので名前を記録するだけ\nCREATE DATABASE shop; USE shop; USE main; DROP DATABASE shop':
            '-- one schema only, so the name is merely recorded\nCREATE DATABASE shop; USE shop; USE main; DROP DATABASE shop',
        '-- 保存・書き出しの対象外（セッション限り）\nCREATE TEMPORARY VIEW v_session AS SELECT id FROM {table}':
            '-- never saved or exported (session only)\nCREATE TEMPORARY VIEW v_session AS SELECT id FROM {table}',
        '-- USING > は DESC、USING < は ASC\nSELECT id, age FROM {table} ORDER BY age USING >, id':
            '-- USING > means DESC, USING < means ASC\nSELECT id, age FROM {table} ORDER BY age USING >, id',

        '// JSコンソールから: LuminaDB.query(\'SELECT * FROM users WHERE id = ?\', [1])':
            '// from the JS console: LuminaDB.query(\'SELECT * FROM users WHERE id = ?\', [1])',
        '// LuminaDB.insert(\'users\', { id: 11, name: \'Ken\', age: 20 })  // 配列で複数行も可':
            '// LuminaDB.insert(\'users\', { id: 11, name: \'Ken\', age: 20 })  // an array inserts several rows',
        '// LuminaDB.transaction(api => { api.insert(\'t\', {...}); api.update(\'t\', {...}, {...}); })  // throwでROLLBACK':
            '// LuminaDB.transaction(api => { api.insert(\'t\', {...}); api.update(\'t\', {...}, {...}); })  // throw to ROLLBACK',
        '// await LuminaDB.worker.timeout(2000)   // ワーカー側の文単位タイムアウト':
            '// await LuminaDB.worker.timeout(2000)   // per-statement timeout on the worker',
        '// LuminaDB.schemaVersion()      // PRAGMA user_version と同じ値':
            '// LuminaDB.schemaVersion()      // the same value as PRAGMA user_version',
        '// LuminaDB.download(\'mydb.json\')          // ダウンロード\n// LuminaDB.restoreBackup(await file.text()) // 復元':
            '// LuminaDB.download(\'mydb.json\')          // download\n// LuminaDB.restoreBackup(await file.text()) // restore',
        '// LuminaDB.saveStats()   // { tables, written, skipped, removed } — 差分保存が効いているかの確認':
            '// LuminaDB.saveStats()   // { tables, written, skipped, removed } — is incremental saving working?',
        '// LuminaDB.autoReload(true)   // 他タブの保存を自動で読み直す':
            '// LuminaDB.autoReload(true)   // reload automatically when another tab saves',
        '// LuminaDB.cacheStats()   // { hits, misses, size, hitRate } — 同じ形のクエリの再コンパイルを省けているか':
            '// LuminaDB.cacheStats()   // { hits, misses, size, hitRate } — are same-shape queries avoiding recompilation?',
        '// const h = LuminaDB.onLeader(() => startBackgroundSync());\n// h.release();   // 別タブが自動的に昇格する':
            '// const h = LuminaDB.onLeader(() => startBackgroundSync());\n// h.release();   // another tab is promoted automatically',

        // --- v1.48 ---
        'SHOW PROFILE   -- SHOW PROFILE 10 で直近 10 本':
            'SHOW PROFILE   -- SHOW PROFILE 10 for the last ten',
        '読み取り専用（固定）':
            'Read-only (fixed)',
        'このページを組み込んだ側が固定しています。SQL からは解除できません。':
            'Fixed by the host application. SQL cannot turn it off.',
        '読み取り専用のあいだ、ワーカーでも書き込みは通りません。':
            'While read-only, writes are refused in the worker too.',
        'WHERE の無い UPDATE / DELETE が {0} 件ありました（コンソールに残しています）。':
            '{0} UPDATE/DELETE statements had no WHERE clause (kept in the console).',
        '{0} 行を CSV にしています…':
            'Building CSV from {0} rows…',
        '{0} 行を CSV へ書き出しました。':
            'Exported {0} rows to CSV.',
        '共有リンクをコピーしました（{0} 文字）。SQL に書いた値もリンクに含まれます — 配る相手を確かめてください。':
            'Share link copied ({0} characters). The values written in the SQL travel with it — check who you are sending it to.',
        '表・列を検索':
            'Search tables and columns',
        '結果を絞り込み':
            'Filter the results',
        '直近に実行したクエリ':
            'Recently executed queries',
        '新しい順に 10 本まで。':
            'Up to 10, newest first.',
        // --- v1.47 ---
        'CREATE TABLE IF NOT EXISTS ref_defaults (id INTEGER DEFAULT 1, memo TEXT DEFAULT \'-\');\nINSERT INTO ref_defaults DEFAULT VALUES -- 既定値だけで 1 行作る（{table} は id が NOT NULL なので通らない）':
            'CREATE TABLE IF NOT EXISTS ref_defaults (id INTEGER DEFAULT 1, memo TEXT DEFAULT \'-\');\nINSERT INTO ref_defaults DEFAULT VALUES -- one row from defaults alone ({table} will not take it: id is NOT NULL)',
        'CREATE TABLE IF NOT EXISTS ref_repl (id INTEGER PRIMARY KEY, name TEXT);\nREPLACE INTO ref_repl (id, name) VALUES (1, \'Replaced\') -- 消してから入れ直すので、参照されている行には使えない':
            'CREATE TABLE IF NOT EXISTS ref_repl (id INTEGER PRIMARY KEY, name TEXT);\nREPLACE INTO ref_repl (id, name) VALUES (1, \'Replaced\') -- deletes then inserts, so it cannot touch a referenced row',
        'CREATE TABLE IF NOT EXISTS ref_chg (id INTEGER, name TEXT);\nALTER TABLE ref_chg CHANGE COLUMN name full_name TEXT -- 名前と型を同時に変える（MySQL）':
            'CREATE TABLE IF NOT EXISTS ref_chg (id INTEGER, name TEXT);\nALTER TABLE ref_chg CHANGE COLUMN name full_name TEXT -- rename and retype in one step (MySQL)',
        'CREATE TABLE IF NOT EXISTS ref_rencol (id INTEGER, memo TEXT);\nALTER TABLE ref_rencol RENAME COLUMN id TO new_id -- この名前を使うビューやトリガーは追随しない':
            'CREATE TABLE IF NOT EXISTS ref_rencol (id INTEGER, memo TEXT);\nALTER TABLE ref_rencol RENAME COLUMN id TO new_id -- views and triggers using the old name do not follow',
        'CREATE TABLE IF NOT EXISTS ref_old (id INTEGER);\nRENAME TABLE ref_old TO ref_new -- 見本の表を消さないよう、使い捨ての表で試す':
            'CREATE TABLE IF NOT EXISTS ref_old (id INTEGER);\nRENAME TABLE ref_old TO ref_new -- on a throwaway table, so the sample tables survive',
        'CREATE TABLE IF NOT EXISTS ref_drop (id INTEGER, memo TEXT);\nALTER TABLE ref_drop DROP COLUMN memo -- 列の値は戻らない。見本の表では試さない':
            'CREATE TABLE IF NOT EXISTS ref_drop (id INTEGER, memo TEXT);\nALTER TABLE ref_drop DROP COLUMN memo -- the values are gone for good; not on the sample tables',
        'CREATE TABLE IF NOT EXISTS ref_trunc (id INTEGER);\nTRUNCATE TABLE ref_trunc -- 全行を消す。参照されている表は CASCADE が要る':
            'CREATE TABLE IF NOT EXISTS ref_trunc (id INTEGER);\nTRUNCATE TABLE ref_trunc -- empties the table; a referenced table needs CASCADE',
        'CREATE TABLE IF NOT EXISTS ref_type (name TEXT);\nALTER TABLE ref_type ALTER COLUMN name TYPE INTEGER USING LENGTH(name) -- 変換できない値は失われる':
            'CREATE TABLE IF NOT EXISTS ref_type (name TEXT);\nALTER TABLE ref_type ALTER COLUMN name TYPE INTEGER USING LENGTH(name) -- values that will not convert are lost',
        '-- 生成列・CHECK・索引名・列順すべて追随する\nCREATE TABLE IF NOT EXISTS ref_ren2 (id INTEGER, name TEXT);\nALTER TABLE ref_ren2 RENAME COLUMN name TO nm':
            '-- generated columns, CHECKs, index names and column order all follow\nCREATE TABLE IF NOT EXISTS ref_ren2 (id INTEGER, name TEXT);\nALTER TABLE ref_ren2 RENAME COLUMN name TO nm',
        '説明': 'Description',
        '例: 店舗名（日本語で書けます）': 'e.g. Store name (any language)',
        '列の説明': 'Column description',
        '合計': 'Total',
        '保存しています…（{0} 列）': 'Saving… ({0} columns)',
        'このブラウザ（IndexedDB）へ書き込んでいます。大きい表では少し時間が掛かります。':
            'Writing to this browser (IndexedDB). Large tables take a moment.',
        'トランザクション中（自動保存は止まっています）': 'In a transaction (auto-save is paused)',
        'COMMIT または ROLLBACK までは、このブラウザへ書き込みません。未コミットの状態を残さないためです。':
            'Nothing is written to this browser until COMMIT or ROLLBACK, so an uncommitted state is never persisted.',
        '先頭 {0} 行の標本です（全 {1} 行。全数を数えると画面が止まるため）':
            'Sampled from the first {0} rows (of {1}); counting them all would freeze the page',
        '全角の記号が混ざっています: {0}。SQL の記号は半角で書きます（文字列の中はそのままで構いません）。':
            'Full-width punctuation found: {0}. SQL punctuation must be half-width (inside string literals it is fine).',
        '半角に直す': 'Convert to half-width',
        '記号を半角に直しました。もう一度実行してください。': 'Punctuation converted. Run it again.',
        '文が 2 つ以上あります。画面の実行（Ctrl+Enter）はまとめて流せますが、JS API から 1 本ずつ渡すときは LuminaDB.exec(script) を使ってください。':
            'There is more than one statement. Ctrl+Enter runs them all, but from the JS API use LuminaDB.exec(script) rather than a single-statement call.',

        // ---- v1.49: 画面の言葉づかいを見直したぶん ----
        // 結果の帯
        '取得した行': 'Rows returned',
        '変えた行': 'Rows changed',
        '実行した文': 'Statement run',
        'この結果を出した文': 'The statement behind this result',
        '画面に出す件数': 'Rows to draw',
        '画面に描く件数の上限です。クエリには手を加えないので、取得した行数は変わりません。書き出し・コピーも常に絞り込み後の全行が対象です':
            'How many rows to draw. It does not touch the query, so the number of rows returned is unchanged, and export and copy always cover every filtered row.',
        '全件': 'All',
        'コマンド': 'Commands',
        '操作を名前で探して実行する (Ctrl + K)': 'Find a command by name and run it (Ctrl + K)',
        // 「クリア」が別々のものを指していたぶん
        '表・列の検索を消す': 'Clear the table and column search',
        '結果の絞り込みを消す': 'Clear the result filter',
        'コマンドの検索を消す': 'Clear the command search',
        '列一覧の検索を消す': 'Clear the column-list search',
        'エディタの内容を空にする': 'Empty the editor',
        'いまのエディタの内容を実行 (Ctrl + Enter)': 'Run what is in the editor (Ctrl + Enter)',
        '消す': 'Clear',
        // データ画面のタブ（置き場所と向きが混ざっていたぶん）
        'DB ファイル': 'DB file',
        'データベース全体を 1 つのファイルとして開く／上書き保存する':
            'Open and save the whole database as a single file',
        '他のツールで読める形へ出す': 'Write it out in a form other tools can read',
        '他のツールが作ったファイルを取り込む': 'Take in a file another tool produced',
        '保存先と、消える条件について': 'Where it is kept, and when it disappears',
        '中身について': 'What is inside',
        '現在の状態をこのブラウザへ書き込みます。自動保存があるので普段は不要です。':
            'Writes the current state to this browser. Auto-save covers this most of the time.',
        '保存先はこのブラウザのこのサイト（IndexedDB）だけです。<span class=\"font-medium\">閲覧データを削除すると消え、他の端末やブラウザからは見えません</span>。 持ち出す・バックアップを取るなら <span class=\"font-medium\">DB ファイル</span> タブか <span class=\"font-medium\">書き出し</span> タブを使ってください。':
            'It is kept only in this browser, for this site (IndexedDB). <span class=\"font-medium\">Clearing your browsing data deletes it, and no other device or browser can see it</span>. To carry it elsewhere or keep a backup, use the <span class=\"font-medium\">DB file</span> or <span class=\"font-medium\">Export</span> tab.',
        '表・ビュー・トリガーなどを含む復元用のテキストです。SQL として読みたいだけなら <span class=\"font-medium\">書き出し</span> タブの SQL ダンプを使ってください。':
            'It is restore text covering tables, views, triggers and the rest. If you only want readable SQL, use the SQL dump on the <span class=\"font-medium\">Export</span> tab.',
        // CSV 取り込み
        'ファイルを選ぶ…': 'Choose a file…',
        '先に CSV ファイルを選んでください。': 'Choose a CSV file first.',
        'CSV ファイルを選ぶと、ここに中身と列の割り当てが出ます。':
            'Choose a CSV file and its contents and column mapping appear here.',
        ' · 元の見出し {0} 件を説明として保存': ' · kept {0} original headings as column descriptions',
        // コンソールの印
        '未読のエラー {0} 件': '{0} unread errors',
        '未読の警告 {0} 件': '{0} unread warnings',
        'ログ {0} 行': '{0} log lines',
        // サイドバーの列と表
        '下見の結果です（元の文はまだ走っていません）': 'This is a preview; the statement itself has not run',
        '2 つの結果を突き合わせた表です': 'This is a comparison of two results',
        // ---- v1.50: 二巡目の UI/UX で足した文言 ----
        // 結果の帯・メトリクス
        '絞り込み後': 'After filter',
        'この文はエラーで終わりました。書き出せる表がありません。':
            'The statement ended in an error, so there is no table to export.',
        '返ってきた行が 0 件です。': 'It returned no rows.',
        'この文は表を返しません（実行の結末だけです）。': 'This statement returns no table — only an outcome.',
        '対象になる行がありません。': 'No rows are affected.',
        '差分の表は書き出しの対象外です。': 'A comparison table cannot be exported.',
        '書き出せる表がありません。SELECT を実行すると押せるようになります。':
            'There is no table to export. Run a SELECT and this becomes available.',
        '実行できませんでした': 'It did not run',
        '📌 この結果をピン留め': '📌 Pin this result',
        '📌 ピン留め済み': '📌 Pinned',
        // 入力欄まわり
        '入力欄と結果の境界。上下キーで高さを変えられます':
            'Boundary between the editor and the results. Up and down arrows change the height',
        'ドラッグ、または上下キーで入力欄の高さを変える（ダブルクリックで既定へ戻す）':
            'Drag, or use the up and down arrows, to change the editor height (double-click resets it)',
        '入力欄の高さ {0} ピクセル': 'Editor height {0} pixels',
        // 名前を尋ねるダイアログ
        '決定': 'OK',
        // 起動と保存
        '用意しています…': 'Getting ready…',
        '前回の続きを読み込みました': 'Loaded where you left off',
        '{0} 表 · {1} 行': '{0} tables · {1} rows',
        'このブラウザへ自動保存 · {0}': 'Auto-saved to this browser · {0}',
        // 初期化の確認
        '表 {0} 個 · 行 {1} 件': '{0} tables · {1} rows',
        'ビュー {0} 個': '{0} views',
        '保存済みクエリ {0} 本 · 履歴 {1} 本': '{0} saved queries · {1} history entries',
        // コンソール
        'ログ {0} 行を消しました。': 'Cleared {0} log lines.',
        // 読み取り専用
        '読み取り専用にする（書き込みを断る）': 'Make it read-only (refuse writes)',
        '読み取り専用を解除する': 'Lift read-only',
        '読み取り専用にしました。書き込む文は断ります。': 'Now read-only. Statements that write are refused.',
        '読み取り専用を解除しました。': 'Read-only lifted.',
        '切り替えられませんでした: {0}': 'Could not switch: {0}',
        // 表の作成
        '列が 1 つもありません。「＋ 列を追加」で少なくとも 1 つ足してください。':
            'There are no columns. Add at least one with "+ Add column".',
        '列 {0} の位置。上下キーで前後へ動かせます': 'Position of column {0}. Up and down arrows move it',
        'ドラッグ、または上下キーで並べ替え': 'Drag, or use the up and down arrows, to reorder',
        // 実行経路
        '読む対象が {0} 行あるので、画面を止めないようワーカーで実行します（中止できます）。':
            'It reads {0} rows, so it runs in the worker to keep the page responsive (you can stop it).',
        // 見出しの説明（並べ替えができないとき）
        'Alt+↓ で列の要約 · Shift+←→ で列幅（Shift+Home で戻す）':
            'Alt+Down for the column summary · Shift+Left/Right to resize (Shift+Home resets)',
        // ---- v1.51: 三巡目の UI/UX で足した文言 ----
        // 画面の道具
        '新しいタブ': 'New tab',
        '「{0}」を閉じる': 'Close “{0}”',
        '自動確定（AUTOCOMMIT）': 'Auto-commit',
        'トランザクション中 · {0} 件の変更': 'In a transaction · {0} changes',
        'トランザクションを開始しました。COMMIT するまで、このブラウザへは書き込みません。':
            'Transaction started. Nothing is written to this browser until COMMIT.',
        'トランザクションを確定しました。': 'Transaction committed.',
        'トランザクションを取り消しました。開始時点へ戻しています。':
            'Transaction rolled back. Restored to where it began.',
        'クリックでエディタへ読み込み · 「実行」でそのまま実行':
            'Click to load into the editor · “Run” runs it as it is',
        // ER 図
        '全体を見る': 'Fit',
        '図全体が見えるように縮める': 'Shrink it until the whole diagram fits',
        '拡大': 'Zoom in',
        '縮小': 'Zoom out',
        // ショートカット一覧
        '編集を取り消す / やり直す': 'Undo / redo an edit',
        '行頭 / 行末へ': 'To the start / end of the row',
        '表の先頭 / 末尾へ': 'To the first / last cell',
        '20 行ずつ移動': 'Move 20 rows at a time',
        '見えている範囲を全選択': 'Select everything drawn',
        // 結果の脚注
        '{0} / {1} 件を表示{2} — 画面に並べるのは {3} 行までです。全件は CSV / レポートで書き出してください':
            'Showing {0} of {1}{2} — at most {3} rows are drawn; export to CSV or a report for all of them',
        // 行の操作
        'クリックでこの行を選ぶ': 'Click to select this row',
        '{0} は「{1}」を自分で決める表なので、空の行は足せません。INSERT 文をエディタに用意しました。':
            '{0} needs you to supply “{1}”, so an empty row cannot be added. An INSERT statement is ready in the editor.',
        'エディタへ': 'To the editor',
        '削除した行を戻しました。': 'Put the deleted row back.',
        '戻せませんでした: {0}': 'Could not undo it: {0}',
        'キー列（{0}）は直接編集できません。行を見分ける鍵だからです。':
            'The key column ({0}) cannot be edited here — it is what identifies the row.',
        "{0} の値。{1}": '{0} value. {1}',
        "Enter で確定 · Esc で取り消し。空欄で NULL、'' で空文字になります。":
            "Enter commits · Esc cancels. Leave it blank for NULL, or type '' for an empty string.",
        'Enter で確定 · Esc で取り消し': 'Enter commits · Esc cancels',
        // ダミー行
        '{0} 行のデータを {1} に追加しました（{2} → {3} 行）。':
            'Added {0} rows to {1} ({2} → {3} rows).',
        '足したダミー行を取り消しました。': 'Removed the dummy rows that were added.',
        // 別のタブ
        '別のタブがこのブラウザのデータを更新しました（v{0}）。いま画面に出ているのは古い写しです。':
            'Another tab updated this browser’s data (v{0}). What you see here is an older copy.',
        '最新を読み込む': 'Load the latest',
        'このまま続ける': 'Carry on anyway',
        '読み込まずに続けます。この先の書き込みは、別のタブの変更を含まない状態の上に積まれます。':
            'Continue without loading. Anything you write from here sits on a state that does not include the other tab’s changes.',
        '別のタブの更新をまだ取り込んでいません。このまま書くと、2 つのタブの内容が分かれます。':
            'The other tab’s update has not been taken in. Writing now makes the two tabs diverge.',
        'このまま実行': 'Run it anyway',
        // 表の一覧
        '表を削除する SQL を用意': 'Draft the SQL that drops this table',
        'DROP 文をエディタへ入れました。実行するまで {0} は消えません。':
            'A DROP statement is in the editor. {0} is not gone until you run it.',
        // コンソール
        '古い {0} 行は上限（{1} 行）を超えたため捨てました。':
            'The oldest {0} lines were dropped for exceeding the {1}-line limit.',
        'この種別のログはありません。': 'No log lines of this kind.',
        'ログの種別で絞り込む': 'Filter the log by kind',
        'すべて': 'All',
        'エラー': 'Errors',
        '警告': 'Warnings',
        'クエリ': 'Queries',
        // パラメータ
        'パラメータ {0} が空のままです（NULL として比較されるので、条件に合う行はありません）。':
            'Parameter {0} is still empty, so it compares as NULL and nothing can match.',
        // エラーの助言
        'この文に FROM がありません。どの表から読むのかを FROM で指定してください（例: SELECT {0} FROM 表名）。':
            'This statement has no FROM. Say which table to read from (e.g. SELECT {0} FROM your_table).',
        // 辞書・プロファイル
        '列 {0}（{1}）— この列の分布を出すクエリをエディタへ':
            'Column {0} ({1}) — put a query for this column’s distribution in the editor',
        '索引': 'Index',
        // ---- v1.52: 四巡目の UI/UX で足した文言 ----
        // 画面の骨組み
        'スキーマの一覧': 'Schema list',
        '結果': 'Results',
        '＋ 表': '+ Table',
        // 読み取り専用
        '読み取り専用にしています（解除はコマンドから）': 'The database is read-only (lift it from the command palette)',
        '読み取り専用にしているので、行は足せません。': 'The database is read-only, so no rows can be added.',
        '読み取り専用にしているので、行は消せません。': 'The database is read-only, so no rows can be removed.',
        'この結果は基底表の行に対応付けられないので、行は足せません。':
            'This result cannot be mapped back to rows in a table, so no rows can be added.',
        'この結果は基底表の行に対応付けられないので、行は消せません。':
            'This result cannot be mapped back to rows in a table, so no rows can be removed.',
        '先に行を選んでください（行番号かセルをクリック）。': 'Select a row first (click its number or a cell).',
        // トランザクション
        'すでにトランザクション中です。': 'A transaction is already open.',
        '確定する変更がありません。先に Begin でトランザクションを開始してください。':
            'There is nothing to commit. Start a transaction with Begin first.',
        '破棄する変更がありません。先に Begin でトランザクションを開始してください。':
            'There is nothing to roll back. Start a transaction with Begin first.',
        // ワーカー
        // スクリプト
        'タブで結果とエラーを切り替えられます。': 'The tabs switch between the results and the errors.',
        '成功した {0} 文はすでに反映されています。': 'The {0} statements that succeeded are already applied.',
        '実行前へ戻す': 'Back to before the run',
        // 表の一覧
        'ビュー': 'Views',
        'トリガー': 'Triggers',
        'シーケンス': 'Sequences',
        'プロシージャ': 'Procedures',
        '関数': 'Functions',
        'プリペアド文': 'Prepared statements',
        '未採番': 'not yet drawn',
        // ER 図
        '{0}（ビュー）— クリックで中身を新しいタブに開く': '{0} (view) — click to open its contents in a new tab',
        // 数の見せ方
        '倍精度で表せる範囲を超えたため、丸めた値です。':
            'Beyond what a double can hold exactly, so this is a rounded value.',
        '表示は 15 桁で切っています（実際の値: {0}）': 'Shown to 15 digits (actual value: {0})',
        'JSON らしい値です。クリックすると整形して読めます。': 'Looks like JSON. Click to read it formatted.',
        // 実行時間
        '{0} ms': '{0} ms',
        '{0} 秒': '{0}s',
        '{0} 分 {1} 秒': '{0}m {1}s',
        // レポート
        '{0} の結果 — {1}': '{0} results — {1}',
        // 絞り込み
        '大文字と小文字を区別する': 'Match case',
        // コンソール
        '情報': 'Info',
        '成功': 'Success',
        '主キー': 'Primary key',
        '外部キー': 'Foreign key',
        '一意': 'Unique',
        'NULL 不可': 'Not null',
        '自動採番': 'Auto-increment',
        '生成列': 'Generated',
        '列 {0}（{1}、{2}）— クリックで列名をエディタへ挿入':
            'Column {0} ({1}, {2}) — click to insert the column name into the editor',
        '列 {0}（{1}）— クリックで列名をエディタへ挿入':
            'Column {0} ({1}) — click to insert the column name into the editor',
        '{0}（{1} 行）— クリックで中身を新しいタブに開く':
            '{0} ({1} rows) — click to open its contents in a new tab',
        // 結果グリッドの直接編集
        'ダブルクリック（または F2）で編集': 'Double-click (or F2) to edit',
        '直接編集不可': 'Not directly editable',
        '直接編集不可 — {0}': 'Not directly editable — {0}',
        'この結果はセルを直接編集できません: {0}': 'Cells in this result cannot be edited directly: {0}',
        '{0}.{1} を元に戻しました。': 'Reverted {0}.{1}.',
        "空欄で NULL、'' で空文字になります。": "Leave it blank for NULL, or type '' for an empty string.",
        '同じ名前があったので「{0}」として保存しました。': 'That name was taken, so it was saved as \'{0}\'.',
        "表 '{0}' はすでにあります。": "Table '{0}' already exists.",
        "表 '{0}' を作りました。": "Created table '{0}'.",
        // 時間切れの助言。まず試すべき手を先に置く
        '時間の上限に達しました。WHERE で絞る / LIMIT を付ける / 対象の列に索引を作る / 「実行 ▾」からバックグラウンドで実行する、のいずれかを試してください。どうしても最後まで走らせたいときだけ SET statement_timeout = 0 で上限を外せます（外すと止める手段がありません）。':
            'The statement hit its time limit. Try narrowing it with WHERE, adding a LIMIT, indexing the column it filters on, or running it in the background from "Run ▾". Only if it truly has to run to the end, lift the limit with SET statement_timeout = 0 — after which nothing can stop it.'
    });
