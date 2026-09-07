    // ============================================================================
    // [Schema Editor] - テーブル定義の編集モーダル（列名・型・並び順に加え
    //   PRIMARY KEY / NOT NULL / UNIQUE / AUTO_INCREMENT / DEFAULT を編集）
    // ============================================================================
    let editingSchema = { tableName: '', cols: [] };

    // 属性/本文へ埋め込むテキストのHTMLエスケープ
    // 逃がし方は js/ui/state.js の escapeHtml 1 か所へ寄せる（' も落とす）
    const escapeHtmlSchema = (s) => escapeHtml(s);

    // DEFAULT 値（JS値）→ SQLリテラル表記。生成DDLへそのまま埋め込める形にする。
    // engine-ddl の _parseDefaultLiteral と逆変換の関係にある（往復で同値になる）
    function defaultValueToText(v) {
        if (v && typeof v === 'object' && v.__currentTimestamp === true) return 'CURRENT_TIMESTAMP';
        if (v === null) return 'NULL';
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (typeof v === 'number') return String(v);
        return `'${String(v).replace(/'/g, "''")}'`;
    }

    // DEFAULT 入力欄のテキスト → JS値。engine-ddl の _parseDefaultLiteral と同じ規則。
    // これにより「エディタ保存」と「生成DDLの CREATE TABLE 実行」が同一の defaults を作る。
    function parseDefaultText(raw) {
        raw = String(raw).trim();
        if (/^(?:current_timestamp|now\(\))$/i.test(raw)) return { __currentTimestamp: true };
        if (raw.length >= 2 && raw[0] === "'" && raw[raw.length - 1] === "'") return raw.slice(1, -1).replace(/''/g, "'");
        if (raw.length >= 2 && raw[0] === '"' && raw[raw.length - 1] === '"') return raw.slice(1, -1);
        if (/^null$/i.test(raw)) return null;
        if (/^true$/i.test(raw)) return true;
        if (/^false$/i.test(raw)) return false;
        if (raw !== '' && !isNaN(raw)) return Number(raw);
        return raw;
    }

    // 既存表の編集と、新しい表の作成で同じ画面を使う。
    // 違うのは「表名が決まっているか」と「保存が ALTER か CREATE か」の 2 点だけなので、
    // もう 1 枚作らずにここで切り替える
    function setSchemaMode(isNew, tName) {
        editingSchema.isNew = !!isNew;
        const verb = document.getElementById('schemaModalVerb');
        const nameEl = document.getElementById('schemaTableName');
        const inputEl = document.getElementById('schemaNewTableName');
        const saveBtn = document.getElementById('execSchemaSaveBtn');
        if (verb) verb.textContent = isNew ? i18nT('新しい表:') : i18nT('表の編集:');
        if (nameEl) { nameEl.textContent = isNew ? '' : tName; nameEl.classList.toggle('hidden', !!isNew); }
        if (inputEl) {
            inputEl.classList.toggle('hidden', !isNew);
            if (isNew) inputEl.value = tName || '';
        }
        if (saveBtn) saveBtn.textContent = isNew ? i18nT('表を作る') : i18nT('スキーマを保存');
        const addBtn = document.getElementById('schemaAddColBtn');
        if (addBtn) addBtn.textContent = i18nT('＋ 列を追加');
    }

    // 表がまだ 1 つも無いとき、CSV 以外に最初の表を作る道が SQL しか無かった。
    // 列の追加・型・主キーは同じ画面で決められるので、入口だけを足す
    function openNewTableEditor(suggestedName) {
        editingSchema.tableName = String(suggestedName || 'new_table');
        editingSchema.cols = [
            { oldName: null, newName: 'id', type: 'INTEGER', isNew: true, isDeleted: false, pk: true, notNull: false, unique: false, autoInc: true, defaultText: '', comment: '' },
            { oldName: null, newName: 'name', type: 'TEXT', isNew: true, isDeleted: false, pk: false, notNull: false, unique: false, autoInc: false, defaultText: '', comment: '' }
        ];
        setSchemaMode(true, editingSchema.tableName);
        document.getElementById('schemaErrorMsg').classList.add('hidden');
        renderSchemaEditor();
        openModal('schemaModal');
        const inputEl = document.getElementById('schemaNewTableName');
        if (inputEl) setTimeout(() => { try { inputEl.focus(); inputEl.select(); } catch (e) {} }, 0);
    }

    function openSchemaEditor(tName) {
        const t = db.tables[tName];
        if(!t) return;
        setSchemaMode(false, tName);
        editingSchema.tableName = tName;
        editingSchema.cols = t.getColumnNames().map(c => ({
            oldName: c,
            newName: c,
            type: t.colTypes[c] || 'ANY',
            isNew: false,
            isDeleted: false,
            pk: t.primaryKey === c,
            notNull: (t.notNullCols || []).includes(c),
            unique: (t.uniqueCols || []).includes(c),
            autoInc: t.autoIncrementCol === c,
            defaultText: (t.defaults && c in t.defaults) ? defaultValueToText(t.defaults[c]) : '',
            // 列の説明（COMMENT ON COLUMN）。日本語の見出しはここに入っている
            comment: (db.comments && db.comments['column:' + tName.toLowerCase() + '.' + c.toLowerCase()]) || ''
        }));
        document.getElementById('schemaErrorMsg').classList.add('hidden');
        renderSchemaEditor();
        openModal('schemaModal');
    }

    // 列の説明を書き戻す。識別子に日本語が使えないので、日本語で読みたい名前は
    // ここ（COMMENT ON COLUMN）に置く。結果グリッドが見出しの下に出す
    function applyColumnComments(tableName, cols) {
        cols.filter(c => !c.isDeleted && String(c.newName || '').trim() !== '').forEach(c => {
            const text = String(c.comment || '').trim();
            const target = `${tableName}.${c.newName.trim()}`;
            const sql = text === ''
                ? `COMMENT ON COLUMN ${target} IS NULL`
                : `COMMENT ON COLUMN ${target} IS '${text.replace(/'/g, "''")}'`;
            db.executeQuery(sql);
        });
    }

    function renderSchemaEditor() {
        const listEl = document.getElementById('schemaColumnList');
        // 言語切り替えからも呼ばれる。まだ何も開いていなければ何もしない
        if (!listEl || !editingSchema || !Array.isArray(editingSchema.cols) || editingSchema.cols.length === 0) return;
        listEl.innerHTML = '';

        editingSchema.cols.forEach((col, idx) => {
            if(col.isDeleted) return;

            const row = document.createElement('div');
            row.className = "group p-2 bg-white hover:bg-gray-50 rounded cursor-move border border-transparent hover:border-gray-200 transition-colors";
            row.draggable = true;
            const opt = (v) => `<option value="${v}" ${col.type === v ? 'selected' : ''}>${v}</option>`;
            row.innerHTML = `
                <div class="flex items-center gap-2">
                    <button type="button" class="col-grip text-gray-500 cursor-grab active:cursor-grabbing w-6 h-6 grid place-items-center rounded hover:bg-gray-200" data-idx="${idx}"
                            aria-label="${escapeHtmlSchema(i18nT('列 {0} の位置。上下キーで前後へ動かせます', col.newName || String(idx + 1)))}"
                            title="${escapeHtmlSchema(i18nT('ドラッグ、または上下キーで並べ替え'))}">
                       <svg class="w-4 h-4 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8h16M4 16h16"></path></svg>
                    </button>
                    <input type="text" class="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none col-name-input shadow-sm transition-all" data-idx="${idx}" value="${escapeHtmlSchema(col.newName)}" placeholder="${escapeHtmlSchema(i18nT('列名'))}" aria-label="${escapeHtmlSchema(i18nT('列名'))}" required pattern="[a-zA-Z_][a-zA-Z0-9_]*" maxlength="64" title="${escapeHtmlSchema(i18nT('英数字とアンダースコアで入力してください（先頭は英字か _）。'))}">
                    <select class="border border-gray-300 rounded px-2 py-1.5 text-sm outline-none col-type-select focus:border-blue-500 shadow-sm" data-idx="${idx}">
                        ${['ANY','INTEGER','FLOAT','TEXT','BOOLEAN','DATE'].map(opt).join('')}
                    </select>
                    <button class="text-gray-500 hover:text-red-500 hover:bg-red-50 p-1.5 rounded transition-colors col-del-btn opacity-50 group-hover:opacity-100" data-idx="${idx}" title="Delete Column">
                       <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                    </button>
                </div>
                <div class="flex items-center gap-3 flex-wrap mt-1.5 pl-8 text-[11px] text-gray-500">
                    <label class="flex items-center gap-1 cursor-pointer select-none" title="PRIMARY KEY"><input type="checkbox" class="col-pk accent-blue-600" data-idx="${idx}" ${col.pk ? 'checked' : ''}><span class="font-semibold">PK</span></label>
                    <label class="flex items-center gap-1 cursor-pointer select-none" title="NOT NULL"><input type="checkbox" class="col-nn accent-blue-600" data-idx="${idx}" ${col.notNull ? 'checked' : ''}>NOT NULL</label>
                    <label class="flex items-center gap-1 cursor-pointer select-none" title="UNIQUE"><input type="checkbox" class="col-uq accent-blue-600" data-idx="${idx}" ${col.unique ? 'checked' : ''}>UNIQUE</label>
                    <label class="flex items-center gap-1 cursor-pointer select-none" title="AUTO_INCREMENT"><input type="checkbox" class="col-ai accent-blue-600" data-idx="${idx}" ${col.autoInc ? 'checked' : ''}>AUTO_INC</label>
                    <span class="flex items-center gap-1">DEFAULT<input type="text" class="col-def w-28 border border-gray-300 rounded px-1.5 py-0.5 text-[11px] focus:border-blue-500 outline-none" data-idx="${idx}" value="${escapeHtmlSchema(col.defaultText || '')}" placeholder="—"></span>
                    <span class="flex items-center gap-1 grow">${escapeHtmlSchema(i18nT('説明'))}<input type="text" class="col-cmt grow min-w-[8rem] border border-gray-300 rounded px-1.5 py-0.5 text-[11px] focus:border-blue-500 outline-none" data-idx="${idx}" value="${escapeHtmlSchema(col.comment || '')}" placeholder="${escapeHtmlSchema(i18nT('例: 店舗名（日本語で書けます）'))}" aria-label="${escapeHtmlSchema(i18nT('列の説明'))}"></span>
                </div>
            `;

            // つまみに乗ったまま上下キーで動かす（ドラッグの代わり）。
            // 動かしたあとも同じ列のつまみへフォーカスを戻す
            row.querySelector('.col-grip').addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const dir = e.key === 'ArrowDown' ? 1 : -1;
                const list = editingSchema.cols;
                const to = idx + dir;
                if (to < 0 || to >= list.length) return;
                const [moved] = list.splice(idx, 1);
                list.splice(to, 0, moved);
                renderSchemaEditor();
                updateSchemaPreview();
                const next = document.querySelectorAll('#schemaColumnList .col-grip')[to];
                if (next) { try { next.focus(); } catch (err) { /* 消えていれば何もしない */ } }
            });

            row.addEventListener('dragstart', (e) => {
                // フォーム部品からのドラッグ開始は無視（列の並べ替えはハンドル/行余白から）
                if (e.target.closest('input, select, button')) { e.preventDefault(); return; }
                e.dataTransfer.setData('text/plain', idx);
                e.dataTransfer.effectAllowed = 'move';
                setTimeout(() => row.classList.add('opacity-40', 'bg-blue-50'), 0);
            });
            row.addEventListener('dragend', (e) => {
                row.classList.remove('opacity-40', 'bg-blue-50');
            });
            row.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                row.classList.add('border-blue-400', 'bg-blue-50');
            });
            row.addEventListener('dragleave', (e) => {
                row.classList.remove('border-blue-400', 'bg-blue-50');
            });
            row.addEventListener('drop', (e) => {
                e.preventDefault();
                row.classList.remove('border-blue-400', 'bg-blue-50');
                const fromIdx = parseInt(e.dataTransfer.getData('text/plain'));
                const toIdx = parseInt(idx);
                if (fromIdx !== toIdx && !isNaN(fromIdx)) {
                    const movedItem = editingSchema.cols.splice(fromIdx, 1)[0];
                    editingSchema.cols.splice(toIdx, 0, movedItem);
                    renderSchemaEditor();
                }
            });

            listEl.appendChild(row);
        });

        listEl.querySelectorAll('.col-name-input').forEach(input => {
            input.addEventListener('input', (e) => {
                const idx = e.target.dataset.idx;
                editingSchema.cols[idx].newName = e.target.value.trim();
                updateSchemaPreview();
            });
        });

        listEl.querySelectorAll('.col-type-select').forEach(sel => {
            sel.addEventListener('change', (e) => {
                const idx = e.target.dataset.idx;
                editingSchema.cols[idx].type = e.target.value;
                updateSchemaPreview();
            });
        });

        listEl.querySelectorAll('.col-del-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = e.currentTarget.dataset.idx;
                editingSchema.cols[idx].isDeleted = true;
                renderSchemaEditor();
            });
        });

        // 制約チェックボックス。PK / AUTO_INCREMENT は単一カラム制限（他を解除して再描画）
        listEl.querySelectorAll('.col-pk').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const idx = +e.target.dataset.idx;
                editingSchema.cols[idx].pk = e.target.checked;
                if (e.target.checked) editingSchema.cols.forEach((c, i) => { if (i !== idx) c.pk = false; });
                renderSchemaEditor();
            });
        });
        listEl.querySelectorAll('.col-ai').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const idx = +e.target.dataset.idx;
                editingSchema.cols[idx].autoInc = e.target.checked;
                if (e.target.checked) editingSchema.cols.forEach((c, i) => { if (i !== idx) c.autoInc = false; });
                renderSchemaEditor();
            });
        });
        listEl.querySelectorAll('.col-nn').forEach(cb => {
            cb.addEventListener('change', (e) => {
                editingSchema.cols[+e.target.dataset.idx].notNull = e.target.checked;
                updateSchemaPreview();
            });
        });
        listEl.querySelectorAll('.col-uq').forEach(cb => {
            cb.addEventListener('change', (e) => {
                editingSchema.cols[+e.target.dataset.idx].unique = e.target.checked;
                updateSchemaPreview();
            });
        });
        listEl.querySelectorAll('.col-def').forEach(inp => {
            inp.addEventListener('input', (e) => {
                editingSchema.cols[+e.target.dataset.idx].defaultText = e.target.value;
                updateSchemaPreview();
            });
        });
        // 列の説明。識別子には日本語が使えないので、日本語で読みたい名前はここに置く
        // （CSV の取り込みも、元の見出しをここへ保存している）。
        // 結果グリッドは見出しの下にこれを出す
        listEl.querySelectorAll('.col-cmt').forEach(inp => {
            inp.addEventListener('input', (e) => {
                editingSchema.cols[+e.target.dataset.idx].comment = e.target.value;
            });
        });

        updateSchemaPreview();
    }

    document.getElementById('schemaAddColBtn').addEventListener('click', () => {
        editingSchema.cols.push({ oldName: null, newName: `new_col_${editingSchema.cols.length+1}`, type: 'ANY', isNew: true, isDeleted: false, pk: false, notNull: false, unique: false, autoInc: false, defaultText: '' });
        renderSchemaEditor();
    });

    // 1カラム定義を CREATE TABLE の列定義DDLへ変換する。
    // engine-ddl の列レベル修飾パーサ（PRIMARY KEY/UNIQUE/NOT NULL/AUTO_INCREMENT/DEFAULT）が
    // そのまま解釈できる形にする（PK列は UNIQUE を重ねない = CREATE TABLE の正規化に一致）
    function colToDDL(c) {
        let s = c.newName;
        if (c.type && c.type !== 'ANY') s += ' ' + c.type;
        if (c.pk) s += ' PRIMARY KEY';
        if (c.autoInc) s += ' AUTO_INCREMENT';
        if (c.notNull) s += ' NOT NULL';
        if (c.unique && !c.pk) s += ' UNIQUE';
        if (c.defaultText && c.defaultText.trim() !== '') s += ' DEFAULT ' + c.defaultText.trim();
        return s;
    }

    function updateSchemaPreview() {
        const activeCols = editingSchema.cols.filter(c => !c.isDeleted && c.newName !== '');
        const previewEl = document.getElementById('schemaPreviewText');

        // 列が 1 つも無いと `CREATE TABLE t ( );` になる。これは通らない SQL なので、
        // 「生成される DDL」として見せるのは嘘になる（押せば断られるが、
        // 押すまでは作れる形に見えている）。作れない理由をそこへ書く
        if (activeCols.length === 0) {
            if (previewEl) {
                previewEl.textContent = '';
                const p = document.createElement('span');
                p.className = 'text-amber-300';
                p.textContent = i18nT('列が 1 つもありません。「＋ 列を追加」で少なくとも 1 つ足してください。');
                previewEl.appendChild(p);
            }
            const dangerEmpty = document.getElementById('schemaDangerMsg');
            if (dangerEmpty) { dangerEmpty.classList.add('hidden'); dangerEmpty.textContent = ''; }
            return;
        }

        const sql = `CREATE TABLE ${editingSchema.tableName} (\n  ${activeCols.map(colToDDL).join(',\n  ')}\n);`;

        let html = escapeHtmlSchema(sql);
        html = html.replace(/\b(CREATE TABLE)\b/g, '<span class="text-pink-400 font-bold">$1</span>');
        html = html.replace(/\b(PRIMARY KEY|NOT NULL|UNIQUE|AUTO_INCREMENT|DEFAULT)\b/g, '<span class="text-purple-300 font-semibold">$1</span>');
        const tn = editingSchema.tableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (tn) html = html.replace(new RegExp(`(\\(\\s*|\\s)(${tn})\\b`, 'g'), `$1<span class="text-blue-300 font-bold">$2</span>`);

        previewEl.innerHTML = html;
        updateSchemaDanger();
    }

    // 「この保存で何が失われるか」を先に出す。
    // 列の削除と型変換は元に戻せない（保存失敗時のロールバックは効くが、
    // 成功したうえで値が落ちる分は取り返せない）
    function updateSchemaDanger() {
        const el = document.getElementById('schemaDangerMsg');
        if (!el) return;
        const t = db.tables[editingSchema.tableName];
        const rows = t ? t.rowCount : 0;
        const warn = [];

        // 名前を空にした行も「削除」として数える。
        // 以前は oldName !== newName を先に見ていたため、空欄は
        // 「列名を変えます: id → 。」という**改名の予告**になっていた。
        // 実際には列ごと消えるので、いちばん危ない操作にいちばん誤った説明が
        // 付いていたことになる（保存は止めるようにしたが、予告も直しておく）
        const dropped = editingSchema.cols.filter(c => !c.isNew && c.oldName
            && (c.isDeleted || c.newName.trim() === ''));
        if (dropped.length > 0) {
            warn.push(i18nT('列 {0} を削除します（{1} 行分の値が失われます）。',
                dropped.map(c => `「${c.oldName}」`).join('、'), rows.toLocaleString()));
        }
        const retyped = editingSchema.cols.filter(c =>
            !c.isNew && !c.isDeleted && c.newName.trim() !== '' && t &&
            (t.colTypes[c.newName.toLowerCase()] || 'ANY') !== c.type);
        if (retyped.length > 0) {
            warn.push(i18nT('列 {0} の型を変えます。変換できない値は失われます。',
                retyped.map(c => `「${c.newName}」`).join('、')));
        }
        // 改名は「新しい名前がある」ものだけ（空欄は上の削除で数えている）
        const renamed = editingSchema.cols.filter(c => !c.isNew && !c.isDeleted && c.oldName
            && c.newName.trim() !== '' && c.oldName !== c.newName);
        if (renamed.length > 0) {
            warn.push(i18nT('列名を変えます: {0}。この名前を使っているビュー・トリガーは追随しません。',
                renamed.map(c => `${c.oldName} → ${c.newName}`).join('、')));
        }

        if (warn.length === 0) { el.classList.add('hidden'); el.textContent = ''; return; }
        el.classList.remove('hidden');
        // XSS対策: 列名はユーザー入力由来なのでエスケープしてから組み立てる
        el.innerHTML = `<div class="font-semibold mb-1">${escapeHtmlSchema(i18nT('保存すると元に戻せません'))}</div>`
            + warn.map(w => `<div class="text-xs leading-relaxed">・${escapeHtmlSchema(w)}</div>`).join('');
    }

    // 新規作成のときは名前欄の入力をそのまま表名として持つ（プレビューの DDL も追随する）
    (function initNewTableName() {
        const el = document.getElementById('schemaNewTableName');
        if (!el) return;
        el.addEventListener('input', () => {
            editingSchema.tableName = el.value.trim();
            updateSchemaPreview();
        });
    })();

    document.getElementById('execSchemaSaveBtn').addEventListener('click', () => {
        if (editingSchema.isNew) { createTableFromEditor(); return; }
        const tName = editingSchema.tableName;
        const t = db.tables[tName];
        if(!t) return;

        const errorEl = document.getElementById('schemaErrorMsg');
        errorEl.classList.add('hidden');
        errorEl.textContent = '';

        const fail = (msg) => {
            errorEl.textContent = msg;
            errorEl.classList.remove('hidden');
            // 直すべき欄へ連れて行く（エラーだけ出して放置しない）
            const bad = document.querySelector('#schemaColumnList input.col-name-input');
            if (bad) { try { bad.focus(); } catch (e) { /* 消えていれば何もしない */ } }
        };

        // 名前を空にしたまま保存しようとしたら止める。
        //
        // 以前は「空の名前 = その列を保存対象から外す」という扱いだったため、
        // 名前欄を消しただけで**その列が黙って落ちていた**。実測では users の
        // 主キー id が 10 行分の値ごと消え、モーダルは成功したかのように閉じた。
        // 消したいなら削除の操作があるので、空欄は明確な入力ミスとして扱う
        const blank = editingSchema.cols.filter(c => !c.isDeleted && c.newName.trim() === '');
        if (blank.length > 0) {
            return fail(i18nT('列名が空の行があります。消したい列は削除ボタンを使ってください。'));
        }

        // 識別子として使える名前かを確かめる。
        // CSV 取り込みの表名は同じ判定で弾いているのに、ここだけ素通りで、
        // `1abc スペース` のような名前が通って、あとから
        // 「PRIMARY KEY constraint failed」という無関係なエラーになっていた
        const badName = editingSchema.cols
            .filter(c => !c.isDeleted)
            .find(c => !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c.newName.trim()));
        if (badName) {
            return fail(i18nT('列名「{0}」は使えません。英数字とアンダースコアで入力してください（先頭は英字か _）。', badName.newName));
        }

        const activeCols = editingSchema.cols.filter(c => !c.isDeleted && c.newName !== '');
        if(activeCols.length === 0) {
            return fail(i18nT('表には少なくとも 1 つの列が必要です。'));
        }

        const names = activeCols.map(c => c.newName.toLowerCase());
        if(new Set(names).size !== names.length) {
            return fail(i18nT('列名が重複しています。'));
        }

        // バックアップ（ロールバック用）。cloneFull は列データに加え型・制約
        // （NOT NULL / DEFAULT / AUTO_INCREMENT / CHECK / 複合キー / FK / インデックス）まで
        // 完全複製するため、保存失敗時に元のスキーマを漏れなく差し戻せる
        const backupTableObj = t.cloneFull();

        try {
            editingSchema.cols.filter(c => !c.isNew && c.isDeleted).forEach(c => t.dropColumn(c.oldName));
            editingSchema.cols.filter(c => !c.isNew && !c.isDeleted && c.oldName !== c.newName).forEach(c => t.renameColumn(c.oldName, c.newName));

            editingSchema.cols.filter(c => !c.isDeleted && c.newName !== '' && !c.isNew).forEach(c => {
                if (t.colTypes[c.newName.toLowerCase()] !== c.type) {
                    t.changeColumnType(c.newName, c.type);
                }
            });

            editingSchema.cols.filter(c => c.isNew && !c.isDeleted && c.newName !== '').forEach(c => {
                t.addColumn(c.newName, c.type);
                const colName = c.newName.toLowerCase();
                const colData = t.cols[colName];
                const hasDef = c.defaultText && c.defaultText.trim() !== '';
                let defVal = hasDef ? parseDefaultText(c.defaultText) : null;
                // 新規列に DEFAULT があれば既存行へバックフィル（ADD COLUMN ... DEFAULT 相当）
                if (defVal && typeof defVal === 'object' && defVal.__currentTimestamp) {
                    defVal = new Date().toISOString().replace('T', ' ').slice(0, 19);
                }
                for (let i = 0; i < t.rowCount; i++) {
                    if (hasDef && defVal !== null) t.setValue(colName, i, defVal);
                    else colData.meta[i] = 0;
                }
            });

            // ドラッグ＆ドロップなどで変更された列の順序を反映
            const finalColNames = activeCols.map(c => c.newName);
            t.reorderColumns(finalColNames);

            // --- 制約の適用（engine-ddl の CREATE TABLE / ADD 制約と同じ正規化・検証） ---
            const lc = s => s.toLowerCase();
            const pks = activeCols.filter(c => c.pk);
            if (pks.length > 1) throw new Error(i18nT('PRIMARY KEY に指定できる列は 1 つだけです。'));
            const pkCol = pks.length === 1 ? lc(pks[0].newName) : null;

            const ais = activeCols.filter(c => c.autoInc);
            if (ais.length > 1) throw new Error(i18nT('AUTO_INCREMENT に指定できる列は 1 つだけです。'));
            const aiCol = ais.length === 1 ? lc(ais[0].newName) : null;

            // CREATE TABLE と同様に PK 列は uniqueCols から除外する
            const uniqueSet = activeCols.filter(c => c.unique && !c.pk).map(c => lc(c.newName));
            const notNullSet = activeCols.filter(c => c.notNull).map(c => lc(c.newName));
            const newDefaults = Object.create(null);
            activeCols.forEach(c => {
                if (c.defaultText && c.defaultText.trim() !== '') newDefaults[lc(c.newName)] = parseDefaultText(c.defaultText);
            });

            // 既存データ検証（ADD PRIMARY KEY / ADD UNIQUE / SET NOT NULL と同一規則）
            if (pkCol) {
                const seen = new Set();
                for (let i = 0; i < t.rowCount; i++) {
                    const v = t.getValue(pkCol, i);
                    if (v === null || v === undefined) throw new Error(`PRIMARY KEY constraint failed: NULL not allowed in column '${pkCol}'.`);
                    if (seen.has(v)) throw new Error(`PRIMARY KEY constraint failed: Duplicate value '${v}' in column '${pkCol}'.`);
                    seen.add(v);
                }
            }
            uniqueSet.forEach(col => {
                const seen = new Set();
                for (let i = 0; i < t.rowCount; i++) {
                    const v = t.getValue(col, i);
                    if (v === null || v === undefined) continue;
                    if (seen.has(v)) throw new Error(`UNIQUE constraint failed: Duplicate value '${v}' in column '${col}'.`);
                    seen.add(v);
                }
            });
            notNullSet.forEach(col => {
                for (let i = 0; i < t.rowCount; i++) {
                    const v = t.getValue(col, i);
                    if (v === null || v === undefined) throw new Error(`NOT NULL constraint failed: Column '${col}' contains NULL values.`);
                }
            });

            t.primaryKey = pkCol;
            t.uniqueCols = uniqueSet;
            t.notNullCols = notNullSet;
            t.autoIncrementCol = aiCol;
            t.defaults = newDefaults;

            t.rebuildIndices();
            // 制約チェック高速化のため PK / UNIQUE 列へインデックスを張る（CREATE TABLE と同じ）
            [...(pkCol ? [pkCol] : []), ...uniqueSet].forEach(c => { if (!t.indices[c]) t.createIndex(c); });

            applyColumnComments(tName, editingSchema.cols);

            renderTree();
            closeModal('schemaModal');
            showToast(i18nT('Table \'{0}\' のスキーマを更新しました。', tName));
            triggerAutoSave();
        } catch (e) {
            // ロールバック
            backupTableObj.rebuildIndices();
            db.tables[tName] = backupTableObj;

            errorEl.textContent = i18nT('エラー: {0}', e.message);
            errorEl.classList.remove('hidden');
        }
    });

    // ------------------------------------------------------------------
    // 新しい表を作る
    //
    // 既存表の編集は「差分を ALTER で当てる」処理だが、こちらは
    // プレビューに出ている CREATE TABLE をそのまま実行するだけで足りる。
    // 画面に出ている DDL と、実際に走る DDL を別々に組み立てないこと
    // （食い違うと「見たものと違うものができた」になる）
    // ------------------------------------------------------------------
    function createTableFromEditor() {
        const errorEl = document.getElementById('schemaErrorMsg');
        errorEl.classList.add('hidden');
        errorEl.textContent = '';
        const fail = (msg, focusEl) => {
            errorEl.textContent = msg;
            errorEl.classList.remove('hidden');
            const el = focusEl || document.getElementById('schemaNewTableName');
            if (el) { try { el.focus(); } catch (e) { /* 消えていれば何もしない */ } }
            return null;
        };

        const name = String(editingSchema.tableName || '').trim();
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
            return fail(i18nT('表名「{0}」は使えません。英数字とアンダースコアで入力してください（先頭は英字か _）。', name));
        }
        if (db.tables[name.toLowerCase()] || db.views[name.toLowerCase()]) {
            return fail(i18nT('表 \'{0}\' はすでにあります。', name));
        }
        const active = editingSchema.cols.filter(c => !c.isDeleted);
        if (active.length === 0) return fail(i18nT('表には少なくとも 1 つの列が必要です。'));
        const blank = active.find(c => c.newName.trim() === '');
        if (blank) return fail(i18nT('列名が空の行があります。消したい列は削除ボタンを使ってください。'));
        const badName = active.find(c => !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c.newName.trim()));
        if (badName) {
            return fail(i18nT('列名「{0}」は使えません。英数字とアンダースコアで入力してください（先頭は英字か _）。', badName.newName));
        }
        const lower = active.map(c => c.newName.trim().toLowerCase());
        if (new Set(lower).size !== lower.length) return fail(i18nT('列名が重複しています。'));

        const sql = `CREATE TABLE ${name} (${active.map(colToDDL).join(', ')})`;
        const res = db.executeQuery(sql);
        if (res.error) return fail(i18nT('エラー: {0}', res.error));

        applyColumnComments(name, active);

        renderTree();
        closeModal('schemaModal');
        triggerAutoSave();
        showToast(i18nT('表 \'{0}\' を作りました。', name));
        logToConsole('query', sqlSummary(sql), i18nT('表を作成'), sql);
        // 作った直後に何もない画面へ戻さない。すぐ INSERT を書き足せる形にする
        if (typeof isTesting === 'undefined' || !isTesting) {
            loadIntoEditor(`SELECT * FROM ${name}`);
            runQuery();
        }
        return res;
    }

    window.openNewTableEditor = openNewTableEditor;
    window.openSchemaEditor = openSchemaEditor;
    window.luminaCreateTableFromEditor = createTableFromEditor;

    (function initNewTableButton() {
        const btn = document.getElementById('newTableBtn');
        if (btn) btn.addEventListener('click', () => openNewTableEditor('new_table'));
    })();
