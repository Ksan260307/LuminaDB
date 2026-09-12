    // ============================================================================
    // [Test Suite v76] - 外から来たファイルと、区切り文字
    //
    //   どちらも「入口の検査が足りていなかった」ところ。
    //
    //     A. 控えの復元 … 表名・列名を検査していなかった。細工した控えを渡すと
    //                     `x<img src=x onerror=...>` という名前の表が作れ、画面の
    //                     一覧が表名を innerHTML へ入れるので **その要素が実際に
    //                     DOM へ入った**（実行は CSP が止めた＝止めていたのが
    //                     CSP 1 枚だけ）。しかも一度入ると DROP TABLE が同じ
    //                     名前検査で弾くので消せなかった
    //     B. 読み込み側 … 既に汚れた保存領域を丸ごと読めなくしないため、
    //                     こちらは飛ばして名前を控える。黙って消さないこと
    //     C. 逃げ道の閉じ … 画面側も表名をエスケープする。入口で塞いだあとも
    //                     「よそが守ってくれている」に寄りかからない
    //     D. 区切り文字 … `;` の CSV（独・仏ロケールの Excel）・TSV・縦棒が
    //                     1 列に潰れていた。しかも潰れた 1 列を usable: true と
    //                     返すので、呼び手が確かめても緑に見える
    //     E. 騙されない … 引用符の中の区切り文字、見出しにだけ入っている区切り文字
    //
    //   DOM と LuminaDB の窓口に触るのでブラウザでのみ実行される。
    //   test-suite.js の tests 配列へ getV76Tests() のスプレッドで合流する
    // ============================================================================
    function getV76Tests() {
      const { T, t, q, eq, expect, oneOf: one, rowsOf: rows } = makeTestKit('V76');

      const rowsOfIds = (sql) => (q(sql).data || []).map(r => r.id);

      // 細工した控えを作る小道具。payload のキーがそのまま表名になる
      const backupWith = (extraName) => {
        const obj = JSON.parse(LuminaDB.backup());
        const first = Object.keys(obj.payload)[0];
        if (extraName !== null) obj.payload[extraName] = obj.payload[first];
        return obj;
      };

      let savedBackup = '';
      t('V76 fixture', () => {
        q('DROP TABLE IF EXISTS v76_g');
        q('CREATE TABLE v76_g (id INT PRIMARY KEY)');
        q('INSERT INTO v76_g VALUES (1),(2),(3),(4)');
        q('DROP TABLE IF EXISTS v76_t');
        q('CREATE TABLE v76_t (id INT PRIMARY KEY, name TEXT)');
        q("INSERT INTO v76_t VALUES (1,'a'),(2,'b')");
        savedBackup = LuminaDB.backup();
        return typeof savedBackup === 'string' && savedBackup.length > 0;
      });

      // ----------------------------------------------------------------
      // A. 控えの復元 — 名前を検査する
      // ----------------------------------------------------------------
      t('A 表名に使えない文字があれば復元を断る', () => {
        const r = LuminaDB.restoreBackup(JSON.stringify(backupWith('x<img src=x onerror=1>')));
        return !!r.error && r.errorCode === 'INVALID_BACKUP';
      });
      t('A 断ったとき、その名前をメッセージに出す', () => {
        const r = LuminaDB.restoreBackup(JSON.stringify(backupWith('x<img src=x>')));
        return typeof r.error === 'string' && r.error.indexOf('x<img src=x>') !== -1;
      });
      t('A 列名に使えない文字があれば断る', () => {
        const obj = JSON.parse(savedBackup);
        const t0 = obj.payload['v76_t'];
        t0.cols['bad<col>'] = t0.cols['id'];
        const r = LuminaDB.restoreBackup(JSON.stringify(obj));
        return !!r.error && r.error.indexOf('v76_t.bad<col>') !== -1;
      });
      t('A 空白だけの表名も断る', () => {
        const r = LuminaDB.restoreBackup(JSON.stringify(backupWith('has space')));
        return !!r.error;
      });
      t('A 数字で始まる表名も断る', () => {
        const r = LuminaDB.restoreBackup(JSON.stringify(backupWith('9abc')));
        return !!r.error;
      });
      t('A 日本語の表名も断る（識別子は英数字と _ だけ）', () => {
        const r = LuminaDB.restoreBackup(JSON.stringify(backupWith('売上')));
        return !!r.error;
      });
      t('A 断ったあと、いまの DB は無傷', () =>
        expect(q('SELECT COUNT(*) AS c FROM v76_t').data[0].c, 2));
      t('A まともな控えはそのまま通る', () => {
        const r = LuminaDB.restoreBackup(savedBackup);
        return !r.error && q('SELECT COUNT(*) AS c FROM v76_t').data[0].c === 2;
      });
      t('A __ で始まるキーは表ではないので検査しない', () => {
        const obj = JSON.parse(savedBackup);
        obj.payload['__views__'] = obj.payload['__views__'] || {};
        return !LuminaDB.restoreBackup(JSON.stringify(obj)).error;
      });

      // ----------------------------------------------------------------
      // B. 読み込み側は飛ばす（既に汚れた保存領域を全損にしない）
      //
      //   importFromIDB は **DB 全体を置き換える**。ここで素朴に呼ぶと、
      //   同じ画面を共有している後続のスイートの土台まで消える
      //   （最初に書いたときそうなって、19 件が巻き添えで落ちた）。
      //   前後で丸ごと退避する
      // ----------------------------------------------------------------
      let wholeDb = null;
      t('B 退避', () => { wholeDb = db.exportForIDB(); return !!wholeDb; });
      t('B strict でなければ、使えない名前の表だけ飛ばす', () => {
        const bad = Object.create(null);
        bad['ok_one'] = wholeDb['v76_t'];
        bad['bad<x>'] = wholeDb['v76_t'];
        db.importFromIDB(bad);
        const names = Object.keys(db.tables);
        return names.indexOf('ok_one') !== -1 && names.indexOf('bad<x>') === -1;
      });
      t('B 飛ばした名前を控えている', () =>
        eq(db.importSkippedNames, ['bad<x>']));
      t('B 戻すと控えは空になる', () => {
        db.importFromIDB(wholeDb);
        return eq(db.importSkippedNames, []);
      });
      t('B 退避したものが戻っている', () =>
        Object.keys(db.tables).indexOf('v76_t') !== -1);
      t('B 知らせる関数がある（黙って消さない）', () =>
        typeof window.luminaNoteSkippedTables === 'function');

      // ----------------------------------------------------------------
      // C. 画面側も閉じる — 入口を塞いだあとの二重の守り
      // ----------------------------------------------------------------
      t('C 表名に < が入っていても、一覧は要素を作らない', () => {
        db.tables['w<img src=x onerror=window.__v76=1>'] = db.tables['v76_t'];
        window.__v76 = 0;
        renderTree();
        const tree = document.getElementById('tableTree');
        const imgs = tree ? tree.querySelectorAll('img').length : -1;
        delete db.tables['w<img src=x onerror=window.__v76=1>'];
        renderTree();
        return imgs === 0 && window.__v76 === 0;
      });
      t('C 名前は文字として出る（消えない）', () => {
        db.tables['v<b>bold</b>'] = db.tables['v76_t'];
        renderTree();
        const tree = document.getElementById('tableTree');
        const shown = [...tree.querySelectorAll('.table-select-btn span')].map(s => s.textContent);
        const bolds = tree ? tree.querySelectorAll('b').length : -1;
        delete db.tables['v<b>bold</b>'];
        renderTree();
        return bolds === 0 && shown.some(s => s.indexOf('<b>bold</b>') !== -1);
      });

      // ----------------------------------------------------------------
      // D. 区切り文字の見当付け
      // ----------------------------------------------------------------
      const delim = (text) => LuminaDB.inspectCSVHeader(text).delimiter;
      const cols = (text) => LuminaDB.inspectCSVHeader(text).columns;

      t('D カンマ（en-US の Excel）', () =>
        delim('id,name,amount\r\n1,Alice,100\r\n2,Bob,200\r\n') === ',' );
      t('D セミコロン（独・仏ロケールの Excel）', () =>
        delim('id;name;amount\r\n1;Alice;100\r\n2;Bob;200\r\n') === ';');
      t('D セミコロンでも列は 3 つに割れる', () =>
        expect(cols('id;name;amount\r\n1;Alice;100\r\n2;Bob;200\r\n'), 3));
      t('D タブ（TSV / 表計算からの貼り付け）', () =>
        delim('id\tname\tamount\n1\tAlice\t100\n') === '\t');
      t('D 縦棒', () =>
        delim('id|name|amount\n1|Alice|100\n') === '|');
      t('D 1 列しかない CSV はカンマのまま', () =>
        delim('id\n1\n2\n') === ',');
      t('D 見出しだけでも決められる', () =>
        expect(cols('id;name;amount\n'), 3));
      t('D 末尾に改行が無くても決められる', () =>
        delim('id;name\n1;a') === ';');
      t('D 行がずれていても過半数が揃えば採る', () =>
        delim('id;name\n1;a\n2\n3;c\n') === ';');
      t('D セミコロンの CSV が importCSV でそのまま入る', () => {
        q('DROP TABLE IF EXISTS v76_csv');
        const r = LuminaDB.importCSV('id;name;amount\r\n1;Alice;100\r\n2;Bob;200\r\n', 'v76_csv', { create: true });
        if (r.error) return eq(r.error, '(no error)');
        const row = q('SELECT * FROM v76_csv WHERE id = 2').data[0];
        return row && row.name === 'Bob' && row.amount === 200;
      });
      t('D 小数点がカンマの国の CSV（; 区切り）', () => {
        const r = LuminaDB.inspectCSVHeader('id;price\r\n1;1,50\r\n2;2,75\r\n');
        return r.delimiter === ';' && r.columns === 2;
      });

      // ----------------------------------------------------------------
      // E. 騙されないこと
      // ----------------------------------------------------------------
      t('E 引用符の中のカンマでは割らない', () =>
        expect(cols('id,name\n1,"Smith, John"\n'), 2));
      t('E 本文の引用符の中にセミコロンがあってもカンマのまま', () =>
        delim('id,note\n1,"a;b;c"\n2,"d;e;f"\n') === ',');
      t('E 本文の引用符の中のタブでも騙されない', () =>
        delim('id,note\n1,"has\ttab"\n') === ',');
      t('E 見出しにだけ ; があり本文が 1 列なら、; は採らない', () =>
        delim('a;b\n1\n2\n3\n') === ',');
      t('E 見出しにだけ | があり本文が 1 列なら、| は採らない', () =>
        delim('a|b\n1\n2\n') === ',');

      // ----------------------------------------------------------------
      // F. 指定したときは指定に従い、外れていれば添える
      // ----------------------------------------------------------------
      t('F 指定した区切りが優先される', () => {
        const r = LuminaDB.inspectCSVHeader('id;name\n1;a\n', { delimiter: ',' });
        return r.delimiter === ',' && r.columns === 1;
      });
      t('F 1 列に潰れたら、別の候補を添える', () => {
        const r = LuminaDB.inspectCSVHeader('id;name\n1;a\n', { delimiter: ',' });
        return r.delimiterHint === ';';
      });
      t('F 正しく割れているときは添えない', () => {
        const r = LuminaDB.inspectCSVHeader('id,name\n1,a\n', { delimiter: ',' });
        return r.delimiterHint === null;
      });
      t('F 自動で決めたかどうかが判る', () => {
        const a = LuminaDB.inspectCSVHeader('id,name\n1,a\n');
        const b = LuminaDB.inspectCSVHeader('id,name\n1,a\n', { delimiter: ',' });
        return a.delimiterDetected === true && b.delimiterDetected === false;
      });
      t('F 画面側の判定も同じ 1 本を呼ぶ', () =>
        typeof LuminaDB._detectCsvDelimiter === 'function'
        && LuminaDB._detectCsvDelimiter('a;b;c\n1;2;3\n') === ';');
      t('F 空の CSV はこれまでどおりエラー', () =>
        !!LuminaDB.inspectCSVHeader('').error);


      // ----------------------------------------------------------------
      // G. LIMIT / OFFSET — 黙って読み替えない
      // ----------------------------------------------------------------
      t('G LIMIT の小数は切り捨てるが、黙ってはいない', () => {
        const r = q('SELECT id FROM v76_g LIMIT 2.5');
        return r.data.length === 2 && (r.warnings || []).some(w => w.Code === 'LIMIT_TRUNCATED');
      });
      t('G OFFSET の小数も同じ', () => {
        const r = q('SELECT id FROM v76_g OFFSET 1.5');
        return !r.error && (r.warnings || []).some(w => w.Code === 'OFFSET_TRUNCATED');
      });
      t('G 負の OFFSET は断る（負の LIMIT と揃える）', () => {
        const r = q('SELECT id FROM v76_g OFFSET -1');
        return !!r.error && /OFFSET must not be negative/.test(r.error);
      });
      t('G 負の LIMIT はこれまでどおり断る', () => {
        const r = q('SELECT id FROM v76_g LIMIT -1');
        return !!r.error && /LIMIT must not be negative/.test(r.error);
      });
      t('G LIMIT に式を書いたら LIMIT の話として断る', () => {
        const r = q('SELECT id FROM v76_g LIMIT 1+1');
        return !!r.error && /LIMIT takes a plain number/.test(r.error) && !/FROM clause/.test(r.error);
      });
      t('G LIMIT に文字列を書いたときも同じ', () => {
        const r = q("SELECT id FROM v76_g LIMIT '2'");
        return !!r.error && /LIMIT takes a plain number/.test(r.error);
      });
      t('G LIMIT ALL は通る', () => !q('SELECT id FROM v76_g LIMIT ALL').error);
      t('G 素の LIMIT / OFFSET は変わらない', () =>
        eq(rowsOfIds('SELECT id FROM v76_g ORDER BY id LIMIT 2 OFFSET 1'), [2, 3]));

      // ----------------------------------------------------------------
      // H. FROM 句の呼び名が重なっていないか
      // ----------------------------------------------------------------
      t('H 同じ別名を 2 回使ったら断る', () => {
        const r = q('SELECT * FROM v76_g a JOIN v76_g a ON 1 = 1');
        return !!r.error && /Not unique table\/alias/.test(r.error);
      });
      t('H 別名なしで同じ表を 2 回でも断る', () => {
        const r = q('SELECT * FROM v76_g JOIN v76_g ON 1 = 1');
        return !!r.error && /Not unique table\/alias/.test(r.error);
      });
      t('H 別名が違えば通る（列も両方見える）', () => {
        const r = q('SELECT a.id AS x, b.id AS y FROM v76_g a JOIN v76_g b ON a.id = b.id ORDER BY a.id');
        return !r.error && r.data.length === 4 && r.data[0].x === 1 && r.data[0].y === 1;
      });
      t('H 3 つ目が重なっても断る', () => {
        const r = q('SELECT * FROM v76_g a JOIN v76_g b ON 1=1 JOIN v76_g b ON 1=1');
        return !!r.error && /Not unique table\/alias/.test(r.error);
      });

      // ----------------------------------------------------------------
      // I. ワーカーはセッションも受け取る
      // ----------------------------------------------------------------
      t('I ワーカーへ渡す口がある', () => typeof LuminaDB.worker.sync === 'function');
      t('I 指紋にセッションが入っている（設定を変えたら写しを取り直す）', () => {
        const before = LuminaDB.worker._signature();
        q("SET @v76_probe = 'x'");
        const after = LuminaDB.worker._signature();
        q('SET @v76_probe = NULL');
        return before !== after;
      });


      // ----------------------------------------------------------------
      // J. 失敗の印（errorCode）— OTHER に寄せ集めない
      // ----------------------------------------------------------------
      const code = (sql) => (q(sql).errorCode || 'none');
      t('J 集約の入れ子は AGGREGATE', () => code('SELECT SUM(COUNT(*)) FROM v76_g') === 'AGGREGATE');
      t('J WHERE の中の集約も AGGREGATE', () => code('SELECT * FROM v76_g WHERE COUNT(*) > 1') === 'AGGREGATE');
      t('J 無い関数は ROUTINE_NOT_FOUND', () => code('SELECT v76_nosuchfn(1)') === 'ROUTINE_NOT_FOUND');
      t('J ORDER BY の位置外は LIMIT', () => code('SELECT id FROM v76_g ORDER BY 99') === 'LIMIT');
      t('J 負の LIMIT は LIMIT', () => code('SELECT id FROM v76_g LIMIT -1') === 'LIMIT');
      t('J 負の OFFSET も LIMIT', () => code('SELECT id FROM v76_g OFFSET -1') === 'LIMIT');
      t('J LIMIT の式も LIMIT', () => code('SELECT id FROM v76_g LIMIT 1+1') === 'LIMIT');
      t('J 別名の重なりは SYNTAX', () => code('SELECT * FROM v76_g a JOIN v76_g a ON 1=1') === 'SYNTAX');
      t('J 副問い合わせの列数違いは TYPE', () =>
        code('SELECT * FROM v76_g WHERE id IN (SELECT id, id FROM v76_g)') === 'TYPE');
      t('J 控えの拒否は INVALID_BACKUP', () => {
        const obj = JSON.parse(LuminaDB.backup());
        obj.payload['j<x>'] = obj.payload[Object.keys(obj.payload)[0]];
        return LuminaDB.restoreBackup(JSON.stringify(obj)).errorCode === 'INVALID_BACKUP';
      });

      // ----------------------------------------------------------------
      // K. GROUP BY に無い裸の列（MySQL 方式。DIVERGENCES に書いた）
      // ----------------------------------------------------------------
      t('K 群の先頭行の値が出る', () => {
        q('DROP TABLE IF EXISTS v76_k');
        q('CREATE TABLE v76_k (k TEXT, v INT)');
        q("INSERT INTO v76_k VALUES ('a',1),('a',2),('b',3)");
        const r = q('SELECT k, v FROM v76_k GROUP BY k ORDER BY k');
        return !r.error && r.data.length === 2 && r.data[0].v === 1 && r.data[1].v === 3;
      });
      t('K 集約と裸の列の混在も通る', () => {
        const r = q('SELECT k, COUNT(*) AS c FROM v76_k');
        return !r.error && r.data.length === 1;
      });
      t('K 群そのものは正しい', () => {
        const r = q('SELECT k, SUM(v) AS s FROM v76_k GROUP BY k ORDER BY k');
        return r.data[0].s === 3 && r.data[1].s === 3;
      });


      // ----------------------------------------------------------------
      // L. 文字と背景のコントラスト
      //
      //   この検査を書いた動機は、**測り方を間違えたこと**にある。
      //   luminaSetTheme() を呼んだ直後に測ると transition-colors が
      //   まだ動いていて、getComputedStyle は「途中の色」を返す。
      //   それで一度「Help が 1.96:1」という結論を出しかけた（実際は 7.56:1）。
      //   落ち着くのを待ってから測る、という手順ごと固定する。
      //
      //   閾値は WCAG 2.1 AA（通常の文字 4.5:1 / 大きい文字 3:1）
      // ----------------------------------------------------------------
      const cRelLum = (c) => {
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const cParse = (s2) => {
        const m = String(s2).match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
        return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
      };
      const cBgOf = (el) => {
        let n = el;
        while (n) {
          const c = cParse(getComputedStyle(n).backgroundColor);
          if (c && c[3] > 0.9) return c;
          n = n.parentElement;
        }
        return [255, 255, 255, 1];
      };
      const cRatio = (a, b) => {
        const A = cRelLum(a), B = cRelLum(b);
        return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
      };
      // 見えている文字だけを測る。色が動いている最中は測らない
      const cFailures = () => {
        const bad = [];
        const vw = innerWidth, vh = innerHeight;
        document.querySelectorAll('body *').forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.width < 4 || r.height < 4) return;
          if (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return;
          const own = [...el.childNodes].filter(x => x.nodeType === 3)
                        .map(x => x.textContent.trim()).join('').trim();
          if (!own) return;
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || +cs.opacity < 0.9) return;
          const fg = cParse(cs.color);
          if (!fg) return;
          const ratio = cRatio(fg, cBgOf(el));
          const size = parseFloat(cs.fontSize), bold = (+cs.fontWeight) >= 700;
          const need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
          if (ratio + 0.005 < need) {
            bad.push((el.id || (el.className || '').toString().split(' ')[0] || el.tagName)
              + ' ' + ratio.toFixed(2) + '<' + need + ' "' + own.slice(0, 16) + '"');
          }
        });
        return bad;
      };

      t('L 明るい配色で AA を割る文字が無い', () => {
        const failures = cFailures();
        return failures.length === 0 || eq(failures, [], '明るい配色のコントラスト');
      });
      t('L 比の計算が正しい（黒地に白は 21:1）', () =>
        Math.abs(cRatio([0, 0, 0], [255, 255, 255]) - 21) < 0.01);
      t('L 比の計算が正しい（同じ色は 1:1）', () =>
        Math.abs(cRatio([100, 100, 100], [100, 100, 100]) - 1) < 0.001);


      // ----------------------------------------------------------------
      // M. 訳が当たっているか
      //
      //   辞書に訳が入っていても、走査が届かなければ画面は日本語のまま出る。
      //   実際 data-i18n-skip の内側で **135 個の属性**がそうなっていて、
      //   うち 79 個は訳が辞書にあった。「訳が無い」のではなく
      //   「訳はあるのに当たっていない」——lint も i18n-prune も
      //   ソースと辞書しか見ないので、この形は見つけられない。
      //   当たっているかどうかは動かさないと判らないので、ここで見る
      // ----------------------------------------------------------------
      const JA_RE = /[぀-ヿ一-鿿]/;
      const I18N_ATTRS_T = ['title', 'placeholder', 'aria-label'];
      // 言語を切り替えたあと、日本語のまま残っている属性を集める
      const leftInJapanese = () => {
        const left = [];
        document.querySelectorAll('*').forEach(el => {
          I18N_ATTRS_T.forEach(a => {
            const v = el.getAttribute(a);
            if (v && JA_RE.test(v)) left.push({ el, a, v });
          });
        });
        return left;
      };
      // 両言語を併記しているもの（言語切り替えのボタン自身）は対象外
      const isBilingual = (v) => /\//.test(v) && /[A-Za-z]/.test(v) && JA_RE.test(v);

      let savedLang = null;
      t('M 退避', () => { savedLang = luminaGetLang(); return typeof savedLang === 'string'; });
      t('M 英語表示で、辞書に訳のある属性が日本語のまま残らない', () => {
        luminaSetLang('en');
        const stuck = leftInJapanese()
            .filter(x => !isBilingual(x.v))
            .filter(x => luminaI18nDict[luminaI18nKey(x.v)] !== undefined)
            .map(x => (x.el.id || x.el.tagName.toLowerCase()) + '/' + x.a + ': ' + x.v.slice(0, 30));
        luminaSetLang(savedLang);
        return stuck.length === 0 || eq(stuck, [], '訳があるのに当たっていない属性');
      });
      t('M 日本語へ戻すと元に戻る', () => {
        const before = leftInJapanese().length;
        luminaSetLang('en');
        luminaSetLang('ja');
        return leftInJapanese().length === before;
      });
      t('M data-i18n-skip の中の属性も走査に入っている', () => {
        const c = luminaI18nCollect(document.body);
        const inSkip = c.attrs.filter(x => x.el.closest('[data-i18n-skip]'));
        return inSkip.length > 0;
      });
      t('M data-i18n-skip の中の文字は走査に入らない', () => {
        const c = luminaI18nCollect(document.body);
        const skipped = c.texts.filter(n => n.parentElement && n.parentElement.closest('[data-i18n-skip]'));
        return skipped.length === 0;
      });

      // ----------------------------------------------------------------
      // N. 打ち間違いの助言 — 当てる先を間違えない
      //
      //   最初に書いたとき、残りかすの先頭語に助言を当てて
      //   `FROM users WEHRE id = 1` に「Did you mean 'ON'?」を出した。
      //   打ち間違えた語は別名として食われていて、残りかすは `id = 1` だった。
      //   **誤った助言は無いより悪い**ので、当てる先ごと固定する
      // ----------------------------------------------------------------
      const errOf = (sql) => (q(sql).error || '');
      t('N FORM は FROM を指す', () => /Did you mean 'FROM'/.test(errOf('SELECT * FORM v76_g')));
      t('N WEHRE は WHERE を指す', () => /Did you mean 'WHERE'/.test(errOf('SELECT * FROM v76_g WEHRE id = 1')));
      t('N GROPU は GROUP を指す', () => /Did you mean 'GROUP'/.test(errOf('SELECT id FROM v76_g GROPU BY id')));
      t('N ORDR は ORDER を指す', () => /Did you mean 'ORDER'/.test(errOf('SELECT id FROM v76_g ORDR BY id')));
      t('N HAVNG は HAVING を指す', () => /Did you mean 'HAVING'/.test(errOf('SELECT id FROM v76_g HAVNG id > 1')));
      t('N 頭のキーワードもこれまでどおり', () => /Did you mean 'SELECT'/.test(errOf('SELCT * FROM v76_g')));
      t('N まともな別名に助言は出ない', () => !q('SELECT * FROM v76_g u WHERE u.id = 1').error);
      t('N AS 付きの別名も出ない', () => !q('SELECT * FROM v76_g AS u').error);

      // ----------------------------------------------------------------
      // O. 結合で曖昧な列は左（維持すると決めた。DIVERGENCES に明記）
      // ----------------------------------------------------------------
      t('O 別の表どうしの曖昧な列は断る（他DBと同じ）', () => {
        q('DROP TABLE IF EXISTS v76_l'); q('DROP TABLE IF EXISTS v76_r');
        q('CREATE TABLE v76_l (id INT, tag TEXT)');
        q('CREATE TABLE v76_r (id INT, tag TEXT)');
        q("INSERT INTO v76_l VALUES (1,'left')");
        q("INSERT INTO v76_r VALUES (1,'right')");
        const r = q('SELECT tag FROM v76_l a JOIN v76_r b ON a.id = b.id');
        return !!r.error && /ambiguous/i.test(r.error);
      });
      t('O 同じ表の自己結合だけは左（維持すると決めた）', () => {
        const r = q('SELECT tag FROM v76_l a JOIN v76_l b ON a.id = b.id');
        return !r.error && r.data[0].tag === 'left';
      });
      t('O 修飾すれば右も取れる', () => {
        const r = q('SELECT b.tag AS t FROM v76_l a JOIN v76_r b ON a.id = b.id');
        return !r.error && r.data[0].t === 'right';
      });
      t('O SELECT * は両方返す（右は _1）', () => {
        const r = q('SELECT * FROM v76_l a JOIN v76_r b ON a.id = b.id');
        const k = Object.keys(r.data[0]);
        return k.indexOf('tag') !== -1 && k.indexOf('tag_1') !== -1;
      });


      // ----------------------------------------------------------------
      // P. LIMIT を走査そのものへ押し下げる
      //
      //   行オブジェクトを組む手前までは打ち切れていたが、**行ポインタを
      //   rowCount 個作るところ**は最後まで走っていた。5 万行で
      //   `SELECT * FROM t LIMIT 10` が 8.1ms、`COUNT(*)` が 8.3ms——
      //   10 行覗くのに全件数えるのと同じだけかかっていた（実測 0.2ms へ）。
      //
      //   ここは**間違えると黙って行が減る**ので、打ち切ってよい形と
      //   打ち切ってはいけない形の両方を固定する
      // ----------------------------------------------------------------
      t('P 打ち切り前の土台', () => {
        q('DROP TABLE IF EXISTS v76_p');
        q('CREATE TABLE v76_p (id INT, g INT, s TEXT)');
        const vals = [];
        for (let i2 = 0; i2 < 300; i2++) vals.push(`(${i2},${i2 % 7},'s${i2 % 10}')`);
        q('INSERT INTO v76_p (id,g,s) VALUES ' + vals.join(','));
        return one('SELECT COUNT(*) FROM v76_p') === 300;
      });
      // --- 打ち切ってよい形（値まで確かめる） ---
      t('P LIMIT の先頭が正しい', () =>
        eq(rows('SELECT id FROM v76_p LIMIT 3').map(r => r.id), [0, 1, 2]));
      t('P OFFSET 付きも正しい', () =>
        eq(rows('SELECT id FROM v76_p LIMIT 3 OFFSET 2').map(r => r.id), [2, 3, 4]));
      t('P 列を選んでも正しい', () =>
        eq(rows('SELECT id, s FROM v76_p LIMIT 2').map(r => r.s), ['s0', 's1']));
      t('P 行数を超える OFFSET は 0 件', () =>
        expect(rows('SELECT id FROM v76_p LIMIT 5 OFFSET 400').length, 0));
      t('P LIMIT が行数より大きければ全件', () =>
        expect(rows('SELECT id FROM v76_p LIMIT 9999').length, 300));
      t('P LIMIT 0 は 0 件', () =>
        expect(rows('SELECT id FROM v76_p LIMIT 0').length, 0));
      t('P LIMIT ALL は全件（打ち切らない）', () =>
        expect(rows('SELECT id FROM v76_p LIMIT ALL').length, 300));
      t('P LIMIT が無ければ全件', () =>
        expect(rows('SELECT id FROM v76_p').length, 300));
      // --- 打ち切ってはいけない形（先頭 k 行では答えが出ない） ---
      t('P ORDER BY があれば全件見てから絞る', () =>
        eq(rows('SELECT id FROM v76_p ORDER BY id DESC LIMIT 3').map(r => r.id), [299, 298, 297]));
      t('P WHERE があれば絞ってから数える', () =>
        eq(rows('SELECT id FROM v76_p WHERE g = 3 LIMIT 3').map(r => r.id), [3, 10, 17]));
      t('P DISTINCT は重複を落としてから', () =>
        expect(rows('SELECT DISTINCT s FROM v76_p LIMIT 50').length, 10));
      t('P GROUP BY は群を作ってから', () =>
        expect(rows('SELECT g, COUNT(*) AS c FROM v76_p GROUP BY g LIMIT 50').length, 7));
      t('P 集約は全件を見る', () =>
        expect(one('SELECT COUNT(*) AS c FROM v76_p LIMIT 1'), 300));
      t('P ウィンドウ関数は全件を見てから', () => {
        const r = rows('SELECT id, ROW_NUMBER() OVER (ORDER BY id DESC) AS rn FROM v76_p LIMIT 2');
        return r.length === 2 && r[0].rn === 300;
      });
      t('P HAVING も全件を見てから', () =>
        // 300 行を 7 群に分けると 43 が 6 群・42 が 1 群。> 42 で 6 群だけ残る
        expect(rows('SELECT g, COUNT(*) AS c FROM v76_p GROUP BY g HAVING COUNT(*) > 42 LIMIT 50').length, 6));
      t('P 結合があれば打ち切らない', () => {
        const r = rows('SELECT a.id AS x FROM v76_p a JOIN v76_p b ON a.id = b.id ORDER BY a.id DESC LIMIT 2');
        return r.length === 2 && r[0].x === 299;
      });
      t('P 関数を選んでいたら打ち切らない', () =>
        eq(rows('SELECT UPPER(s) AS u FROM v76_p LIMIT 2').map(r => r.u), ['S0', 'S1']));


      // ----------------------------------------------------------------
      // Q. 同じ引数式の集約は 1 回だけ走らせる
      //
      //   `SELECT SUM(f), AVG(f)` は f を 2 回走査し、
      //   LUMINA_EXACT_SUM（十進で正確に足す）を 2 回呼んでいた。
      //   20 万行で 1 個 x1.00 に対し 4 個で x2.65。
      //   **値を共有する**変更なので、共有してはいけない形を厚めに固定する
      // ----------------------------------------------------------------
      t('Q 土台', () => {
        q('DROP TABLE IF EXISTS v76_q');
        q('CREATE TABLE v76_q (g TEXT, a INT, b INT)');
        q("INSERT INTO v76_q VALUES ('x',1,10),('x',2,20),('x',3,30),('y',4,40),('y',NULL,50)");
        return one('SELECT COUNT(*) FROM v76_q') === 5;
      });
      t('Q SUM と AVG を並べても単独と同じ', () => {
        const both = rows('SELECT SUM(a) AS s, AVG(a) AS v FROM v76_q')[0];
        return both.s === one('SELECT SUM(a) FROM v76_q')
            && both.v === one('SELECT AVG(a) FROM v76_q');
      });
      t('Q 同じ式を 4 つ並べても値は同じ', () => {
        const r = rows('SELECT SUM(a) AS s1, AVG(a) AS v1, SUM(a) AS s2, AVG(a) AS v2 FROM v76_q')[0];
        return r.s1 === r.s2 && r.v1 === r.v2 && r.s1 === 10;
      });
      t('Q 別の式は混ざらない', () => {
        const r = rows('SELECT SUM(a) AS sa, SUM(b) AS sb FROM v76_q')[0];
        return r.sa === 10 && r.sb === 150;
      });
      t('Q DISTINCT 付きは共有しない', () => {
        q("INSERT INTO v76_q VALUES ('z',1,1)");
        const r = rows('SELECT SUM(a) AS s, SUM(DISTINCT a) AS sd FROM v76_q')[0];
        // a は 1,2,3,4,NULL,1 → 合計 11 / 重複を除くと 1,2,3,4 = 10
        return r.s === 11 && r.sd === 10;
      });
      t('Q FILTER 付きは共有しない', () => {
        const r = rows('SELECT SUM(a) AS s, SUM(a) FILTER (WHERE a > 2) AS sf FROM v76_q')[0];
        return r.s === 11 && r.sf === 7;
      });
      t('Q FILTER が 2 つでも混ざらない', () => {
        const r = rows('SELECT SUM(a) FILTER (WHERE a > 2) AS f1, SUM(a) FILTER (WHERE a < 3) AS f2 FROM v76_q')[0];
        return r.f1 === 7 && r.f2 === 4;
      });
      t('Q 群ごとに値が変わる（群をまたいで持ち越さない）', () => {
        const r = rows("SELECT g, SUM(a) AS s, AVG(a) AS v FROM v76_q WHERE g <> 'z' GROUP BY g ORDER BY g");
        return r.length === 2
            && r[0].g === 'x' && r[0].s === 6 && r[0].v === 2
            && r[1].g === 'y' && r[1].s === 4 && r[1].v === 4;
      });
      t('Q NULL しか無い群は NULL のまま', () => {
        q('DROP TABLE IF EXISTS v76_qn');
        q('CREATE TABLE v76_qn (a INT)');
        q('INSERT INTO v76_qn VALUES (NULL),(NULL)');
        const r = rows('SELECT SUM(a) AS s, AVG(a) AS v FROM v76_qn')[0];
        return r.s === null && r.v === null;
      });
      t('Q 空の表でも NULL のまま', () => {
        q('DELETE FROM v76_qn');
        const r = rows('SELECT SUM(a) AS s, AVG(a) AS v FROM v76_qn')[0];
        return r.s === null && r.v === null;
      });
      t('Q MIN / MAX と並べても正しい', () => {
        const r = rows('SELECT SUM(a) AS s, AVG(a) AS v, MIN(a) AS mn, MAX(a) AS mx FROM v76_q')[0];
        return r.s === 11 && r.mn === 1 && r.mx === 4;
      });
      t('Q 式を引数にしても共有は式ごと', () => {
        const r = rows('SELECT SUM(a * 2) AS d, SUM(a) AS s, AVG(a * 2) AS dv FROM v76_q')[0];
        return r.d === 22 && r.s === 11 && r.dv === 4.4;
      });

      q('DROP TABLE IF EXISTS v76_csv');
      q('DROP TABLE IF EXISTS v76_t');
      q('DROP TABLE IF EXISTS v76_g');
      q('DROP TABLE IF EXISTS v76_k');
      q('DROP TABLE IF EXISTS v76_l');
      q('DROP TABLE IF EXISTS v76_r');
      q('DROP TABLE IF EXISTS v76_p');
      q('DROP TABLE IF EXISTS v76_q');
      q('DROP TABLE IF EXISTS v76_qn');
      return T;
    }
