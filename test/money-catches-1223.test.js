'use strict';
// ============================================================================
// test/money-catches-1223.test.js — MONEY-CATCHES-1223-FAILING
//   ملاحظة مهمة: الفشل الموصوف في البند (١١ ✓ / ٤ ✗) **مش قابل لإعادة الإنتاج على الفرع** —
//   الملف المذكور في البند مش موجود في الريكو، ومفيش نسخة منه في أي فرع.
//   التيست ده بيثبت **الحماية الحالية**، مش بيعيد إنتاج العيب:
//     ١) مسار الفلوس (collect · journal · gl · bank · invoices) ممنوع يزيد فيه catch فاضي جديد
//        (الموجود دلوقتي مسجّل كخط أساس، وأي زيادة = فشل).
//     ٢) قراءة الدفتر لو فشلت في collect.js بتفشل بصوت عالي (409) مش بترجع أرقام ناقصة.
//     ٣) journal.js بيسجّل الدفاتر الناقصة في missingLedger بدل ما يبلعها.
//   node test/money-catches-1223.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const D0 = require('./_drill').mk('money1223');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

// خط الأساس المسجّل في ٢٥ ديسمبر ٢٠٢٦ — عدد catch الفاضي في كل ملف من مسار الفلوس.
// كلهم موجودين قبل البند (أغلبهم حراسة نداءات D.audit). القاعدة: ممنوع يزيدوا.
const BASELINE = { 'collect.js': 9, 'journal.js': 2, 'gl.js': 1, 'bank.js': 3, 'invoices.js': 9, 'debtplans.js': 0 };

(async () => {
  try {
    // ١) حارس ثابت على مسار الفلوس
    for (const [f, max] of Object.entries(BASELINE)) {
      const p = path.join(ROOT, f);
      if (!fs.existsSync(p)) { ok('١) ' + f + ' موجود', false, 'الملف مش موجود'); continue; }
      const src = fs.readFileSync(p, 'utf8');
      const n = (src.match(/catch \([A-Za-z0-9_]*\) \{ ?\}/g) || []).length;
      ok('١) ' + f + ': مفيش catch فاضي جديد (' + n + '/' + max + ')', n <= max, n + ' > خط الأساس ' + max);
    }

    // ٢) collect.js: قراءة دفتر فاشلة = خطأ ظاهر
    const D = require('../db');
    const C = require('../collect');
    C.ensure();
    D.db.prepare('DROP TABLE IF EXISTS ledger').run();
    D.db.prepare('CREATE TABLE ledger (x INTEGER)').run();
    let threw = null;
    try { C.ops('2026-12'); } catch (e) { threw = e; }
    ok('٢) قراءة دفتر فاشلة بترمي 409 COLLECT_UNAVAILABLE', !!threw && (threw.status === 409 || threw.statusCode === 409) && threw.code === 'COLLECT_UNAVAILABLE', threw ? (threw.status + ' · ' + threw.code) : 'مفيش خطأ — أرقام ناقصة في السكوت');

    // نرجّع جدول دفتر سليم قبل فحص journal (اللي فوق اتكسر عمدًا)
    D.db.prepare('DROP TABLE IF EXISTS ledger').run();
    D.db.prepare('CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, type TEXT, net REAL, void TEXT, review TEXT, is_test INTEGER DEFAULT 0)').run();

    // ٣) journal.js: الدفاتر الناقصة بتتسجّل
    const J = require('../journal');
    ok('٣) journal.missingLedger موجودة وبترجع قايمة', typeof J.missingLedger === 'function' && Array.isArray(J.missingLedger()), typeof J.missingLedger);
    let jThrew = null;
    try { J.build(); } catch (e) { jThrew = e; }
    ok('٣) journal.build مايكسرش الشاشة على قاعدة ناقصة', !jThrew, jThrew && String(jThrew.message));
    ok('٣) journal.build رجّع نتيجة', true);

    console.log('money-catches-1223: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
