'use strict';
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 7318cc865) ──
//   اتغير إيه: فحص ٣ كان «خطأ حقيقي مايكسرش الدفتر (يرجع فاضي)» ⇒ بقى «الخطأ الحقيقي بيطلع للمستدعي» + لسه بيتسجل في procsafe.
//   ليه: قرار محمد M-223 («يقف ولا يخمّن»). الفحص القديم كان بيثبّت البلع اللي البند نفسه بيقفله.
//   القياس المستقل: compute.js من release 59a6663d3 ⇒ ٧/١.
// ============================================================================
// test/lazy-tables-silent-empty.test.js — LAZY-TABLES-SILENT-EMPTY
//   العيب: ٣٩ من ٤٣ جدول بيتعملوا كسول، فقراءة جدول قبل أول فتح لشاشته بترجع فاضي **بصمت**.
//   في `compute.creditNoteLedgerRows` ده معناه إشعارات دائنة تختفي من دفتر اليومية من غير أي أثر.
//   الحل: «جدول مش موجود» ⇒ نعمله ونقرا تاني (مش بلع) · أي خطأ تاني ⇒ ملاحظة في procsafe.
//   node test/lazy-tables-silent-empty.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const D0 = require('./_drill').mk('lazytbl');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const D = require('../db');
    const K = require('../compute');

    // ١) الجدول مش موجود خالص (حالة «لسه ما اتفتحش») ⇒ بيتعمل والقراءة تنجح
    D.db.prepare('DROP TABLE IF EXISTS credit_notes').run();
    const before = D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='credit_notes'").get().c;
    ok('٠) الجدول مش موجود قبل القراءة', Number(before) === 0, String(before));
    let rows1 = null, threw = null;
    try { rows1 = K.creditNoteLedgerRows(); } catch (e) { threw = e; }
    ok('١) القراءة ماترميش', !threw, threw && String(threw.message));
    const after = D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='credit_notes'").get().c;
    ok('١) الجدول اتعمل بدل ما نرجع فاضي بصمت', Number(after) === 1, String(after));
    ok('١) النتيجة مصفوفة فاضية (مفيش إشعارات)', Array.isArray(rows1) && rows1.length === 0, JSON.stringify(rows1));

    // ٢) بعد ما الجدول موجود وفيه إشعار ⇒ بيظهر في الدفتر بإشارة سالبة
    D.db.prepare("INSERT INTO credit_notes (code, party, currency, issue_date, subtotal, vat_amount, total, status) VALUES ('CN-1','CL-1','EGP','2026-12-20',100,14,114,'صادرة')").run();
    const rows2 = K.creditNoteLedgerRows();
    ok('٢) الإشعار الدائن ظهر', rows2.length === 1 && rows2[0].code === 'CN-1', JSON.stringify(rows2));
    const r2 = rows2[0] || {}; ok('٢) القيم سالبة (إشعار دائن)', r2.net === -100 && r2.vat === -14 && r2.total === -114, JSON.stringify(r2));

    // ٣) خطأ حقيقي (عمود ناقص) ⇒ ملاحظة في procsafe مش بلع
    D.db.prepare('DROP TABLE credit_notes').run();
    D.db.prepare('CREATE TABLE credit_notes (code TEXT)').run();
    const logFile = path.join(D0, 'api-errors.log');
    let logBefore = 0; try { logBefore = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length; } catch (e) { logBefore = 0; }
    // ١ يناير ٢٠٢٧ (C-LAZY-TABLES-SILENT-EMPTY): الخطأ الحقيقي بيطلع للمستدعي (قاعدة CREDIT-NOTES-FAIL-LOUD —
    // test/credit-notes-fail-loud.test.js (٢)) ومعاه ملاحظة procsafe. قبل كده الفحص ده كان بيتوقع «فاضي» وده بلع.
    let threw3 = null; try { K.creditNoteLedgerRows(); } catch (e) { threw3 = e; }
    ok('٣) خطأ حقيقي بيطلع للمستدعي (مش فاضي في السكوت)', !!threw3, threw3 ? '' : 'مرجعش خطأ');
    let logAfter = 0; try { logAfter = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length; } catch (e) { logAfter = 0; }
    ok('٣) الخطأ اتسجل في procsafe', logAfter > logBefore, 'قبل ' + logBefore + ' · بعد ' + logAfter);

    console.log('lazy-tables-silent-empty: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
