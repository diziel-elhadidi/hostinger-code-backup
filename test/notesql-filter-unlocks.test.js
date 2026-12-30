'use strict';
// ============================================================================
// test/notesql-filter-unlocks.test.js — NOTESQL-FILTER-UNLOCKS
//   العيب: journal.noTestSql() كان بيرجّع '' في أي خطأ — يعني فلتر بيانات الاختبار يتفك في السكوت
//   وصفوف الاختبار تظهر في دفتر اليومية.
//   الحل: fail-closed — الخطأ يتسجّل في procsafe، والفلتر الافتراضي يترجع مش سلسلة فاضية.
//   node test/notesql-filter-unlocks.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const D0 = require('./_drill').mk('notest');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const D = require('../db');
    const J = require('../journal');
    const NS = (tb) => { try { return J.noTestSql(tb); } catch (e) { return null; } };   // آمن لو الدالة لسه مش مصدَّرة

    // ١) الحالة العادية: الفلتر موجود وبيستبعد صفوف الاختبار (بيئة مش اختبار)
    const origEnv0 = D.isTestEnv;
    D.isTestEnv = () => false;
    const origTFO = D.testFilterOn; D.testFilterOn = () => true;   // الفلتر مفعّل في البيئة دي
    D.db.prepare('CREATE TABLE IF NOT EXISTS zz_probe (code TEXT, is_test INTEGER DEFAULT 0)').run();   // جدول فيه عمود is_test فعلًا
    const f1 = NS('zz_probe');
    ok('١) الفلتر الافتراضي بيرجّع شرط is_test', /is_test/.test(f1) && /=\s*0/.test(f1), JSON.stringify(f1));

    // ٢) خطأ جوه الحساب (hasTestCol بيرمي) ⇒ الفلتر يفضل موجود (fail-closed) مش فاضي
    const orig = D.hasTestCol;
    D.hasTestCol = () => { throw new Error('PRAGMA failed (simulated)'); };
    const logFile = path.join(D0, 'api-errors.log');
    let logBefore = 0; try { logBefore = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length; } catch (e) { logBefore = 0; }
    const f2 = NS('zz_probe');
    let logAfter = 0; try { logAfter = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length; } catch (e) { logAfter = 0; }
    D.hasTestCol = orig;
    D.isTestEnv = origEnv0;
    D.testFilterOn = origTFO;
    ok('٢) الفلتر مافكّش عند الخطأ', f2 !== '' && /is_test/.test(f2), JSON.stringify(f2));
    ok('٢) الخطأ اتسجل في procsafe', logAfter > logBefore, 'قبل ' + logBefore + ' · بعد ' + logAfter);

    // ٣) بيئة الاختبار: الفلتر بيتشال عن قصد (مش عيب)
    const origEnv = D.isTestEnv;
    D.isTestEnv = () => true;
    const f3 = NS('credit_notes');
    D.isTestEnv = origEnv;
    ok('٣) في بيئة الاختبار الفلتر بيتشال عن قصد', f3 === '', JSON.stringify(f3));

    // ٤) الدفتر لسه بيبني عادي بعد التعديل
    let e4 = null;
    try { J.build(); } catch (e) { e4 = e; }
    ok('٤) الدفتر بيبني عادي', !e4, e4 && String(e4.message));

    console.log('notesql-filter-unlocks: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
