    // ============================================================================
    // [Tests manifest] - テストスイートを必要になってから読み込む
    //
    // 以前は 72 本すべてを LuminaDB.html の <script> で静的に読んでいた。
    // js/tests は 2.56MB / 38,594 行あり、製品コード（1.59MB）より大きいので、
    // 画面を開いた人全員がペイロードの 6 割をテストのために払っていた。
    //
    // ここでは並びだけを持ち、実際の読み込みは runtest / ?autotest=1 のときに行う。
    // 並び順は依存関係そのもの: test-helpers が先、test-suite.js が最後
    // （getVxxTests() を全部参照するため）。
    // ============================================================================
    const LUMINA_TEST_FILES = [
        'js/tests/test-helpers.js?v=45a840',
        'js/tests/test-suite-extra.js?v=810f81',
        'js/tests/test-suite-features.js?v=4ab48a',
        'js/tests/test-suite-fixes.js?v=120f11',
        'js/tests/test-suite-v2.js?v=8d2745',
        'js/tests/test-suite-v3.js?v=33b671',
        'js/tests/test-suite-v4.js?v=11b17e',
        'js/tests/test-suite-v5.js?v=9ce1ba',
        'js/tests/test-suite-v6.js?v=d51c84',
        'js/tests/test-suite-v7.js?v=6f1e02',
        'js/tests/test-suite-v8.js?v=4cbf2f',
        'js/tests/test-suite-v9.js?v=fdc391',
        'js/tests/test-suite-v10.js?v=e140b6',
        'js/tests/test-suite-v11.js?v=f6bdc1',
        'js/tests/test-suite-v12.js?v=875b04',
        'js/tests/test-suite-v13.js?v=c26bec',
        'js/tests/test-suite-v14.js?v=c327b6',
        'js/tests/test-suite-v15.js?v=1b4cb9',
        'js/tests/test-suite-v16.js?v=8554b6',
        'js/tests/test-suite-v17.js?v=bac796',
        'js/tests/test-suite-v18.js?v=2b79c0',
        'js/tests/test-suite-v19.js?v=a16af7',
        'js/tests/test-suite-v20.js?v=a497ed',
        'js/tests/test-suite-v21.js?v=dc6e82',
        'js/tests/test-suite-v22.js?v=adcba4',
        'js/tests/test-suite-v23.js?v=0bd69d',
        'js/tests/test-suite-v24.js?v=823569',
        'js/tests/test-suite-v25.js?v=c99e0d',
        'js/tests/test-suite-v26.js?v=6596df',
        'js/tests/test-suite-v27.js?v=d6a45b',
        'js/tests/test-suite-v28.js?v=02e094',
        'js/tests/test-suite-v29.js?v=38c92a',
        'js/tests/test-suite-v30.js?v=92595b',
        'js/tests/test-suite-v31.js?v=160e11',
        'js/tests/test-suite-v32.js?v=e4da61',
        'js/tests/test-suite-v33.js?v=039e27',
        'js/tests/test-suite-v34.js?v=f39fc6',
        'js/tests/test-suite-v35.js?v=5ea888',
        'js/tests/test-suite-v36.js?v=53b480',
        'js/tests/test-suite-v37.js?v=e04ceb',
        'js/tests/test-suite-v38.js?v=11bf21',
        'js/tests/test-suite-v39.js?v=b33144',
        'js/tests/test-suite-v40.js?v=f9aa88',
        'js/tests/test-suite-v41.js?v=1e1146',
        'js/tests/test-suite-v42.js?v=936f35',
        'js/tests/test-suite-v43.js?v=c6e7b3',
        'js/tests/test-suite-v44.js?v=a7228e',
        'js/tests/test-suite-v45.js?v=0f4b0e',
        'js/tests/test-suite-v46.js?v=c4fbe0',
        'js/tests/test-suite-v47.js?v=be0829',
        'js/tests/test-suite-v48.js?v=4b0367',
        'js/tests/test-suite-v49.js?v=45ad9c',
        'js/tests/test-suite-v50.js?v=6cc102',
        'js/tests/test-suite-v51.js?v=1cab60',
        'js/tests/test-suite-v52.js?v=7d8f4e',
        'js/tests/test-suite-v53.js?v=432109',
        'js/tests/test-suite-v54.js?v=7390ef',
        'js/tests/test-suite-v55.js?v=06d7cb',
        'js/tests/test-suite-v56.js?v=f07397',
        'js/tests/test-suite-v57.js?v=484298',
        'js/tests/test-suite-v58.js?v=c6bed8',
        'js/tests/test-suite-v59.js?v=d3dc90',
        'js/tests/test-suite-v60.js?v=e8d01e',
        'js/tests/test-suite-v61.js?v=89d9d6',
        'js/tests/test-suite-v62.js?v=7c3d4b',
        'js/tests/test-suite-v63.js?v=748a37',
        'js/tests/test-suite-v64.js?v=3279ea',
        'js/tests/test-suite-v65.js?v=9cdd97',
        'js/tests/test-suite-v66.js?v=976f73',
        'js/tests/test-suite-v67.js?v=05e406',
        'js/tests/test-suite-v68.js?v=e3b395',
        'js/tests/test-suite-v69.js?v=3baf0b',
        'js/tests/test-suite-v70.js?v=fdfc85',
        'js/tests/test-suite-v71.js?v=703574',
        'js/tests/test-suite-v72.js?v=a4f460',
        'js/tests/test-suite-v73.js?v=e7a6f2',
        'js/tests/test-suite-v74.js?v=a21092',
        'js/tests/test-suite-v75.js?v=d1b6c0',
        'js/tests/test-suite-v77.js?v=9c8a1b',
        'js/tests/test-suite-v78.js?v=cd534e',
        'js/tests/test-suite-v76.js?v=347fe8',
        'js/tests/test-suite.js?v=3c6672',
    ];

    // 冪等。二度呼んでも読み込みは 1 回で、同じ Promise を返す
    let __luminaTestsPromise = null;
    function loadTestSuites() {
        if (__luminaTestsPromise) return __luminaTestsPromise;
        __luminaTestsPromise = (async () => {
            // 英語の辞書は既定では読み込まない（起動を軽くするため遅延読み込み）。
            // テストは同期的に luminaSetLang('en') を呼ぶので、先に取り寄せておく
            if (typeof luminaLoadEnglishDict === 'function') {
                try { await luminaLoadEnglishDict(); } catch (e) { /* 無くても他のテストは回る */ }
            }
            for (const src of LUMINA_TEST_FILES) {
                await new Promise((resolve, reject) => {
                    const el = document.createElement('script');
                    el.src = src;
                    el.onload = resolve;
                    el.onerror = () => reject(new Error('Failed to load ' + src));
                    document.head.appendChild(el);
                });
            }
            if (typeof runTestSuite !== 'function') throw new Error('runTestSuite did not load');
            return true;
        })();
        return __luminaTestsPromise;
    }
