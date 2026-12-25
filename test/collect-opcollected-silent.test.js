'use strict';
// ============================================================================
// test/collect-opcollected-silent.test.js — COLLECT-OPCOLLECTED-SILENT
//   العيب: opCollected() في collect.js كان `catch (e) { }` — لو قراءة الدفتر فشلت بترجع خريطة فاضية،
//   فالتحصيل بيطلع صفر والأرقام بتنزل ناقصة في السكوت. ونفس الحكاية في قراءة فواتير النقلات (stderr وبس).
//   الحل: fail-closed زي باقي الملف — جدول ناقص = تخطي مسجّل، أي خطأ تاني = 409 + ملاحظة في procsafe.
//   node test/collect-opcollected-silent.test.js
// ============================================================================
const D0 = require('./_drill').mk('opcol');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const D = require('../db');
const C = require('../collect');

(async () => {
  try {
    C.ensure();
    // ١) خطأ حقيقي في قراءة الدفتر (عمود مش موجود) ⇒ لازم 409 مش أرقام ناقصة
    D.db.prepare('DROP TABLE IF EXISTS ledger').run();
    D.db.prepare('CREATE TABLE ledger (x INTEGER)').run();
    let threw = null;
    try { C.ops('2026-12'); } catch (e) { threw = e; }
    ok('١) قراءة دفتر فاشلة = خطأ ظاهر (مش تحصيل صفر)', !!threw, threw ? String(threw.message) : 'مرجعتش خطأ — الأرقام ناقصة في السكوت');
    ok('١) الخطأ 409 بكود COLLECT_UNAVAILABLE', !!threw && (threw.status === 409 || threw.statusCode === 409) && threw.code === 'COLLECT_UNAVAILABLE', threw && (threw.status + ' · ' + threw.code));
    ok('١) الخطأ بيقول مكانه', !!threw && /opCollected/.test(String(threw.where || '')), threw && threw.where);

    // ٢) جدول مش موجود خالص = تخطي مسجّل، مش انفجار
    D.db.prepare('DROP TABLE ledger').run();
    let threw2 = null, res = null;
    try { res = C.ops('2026-12'); } catch (e) { threw2 = e; }
    ok('٢) جدول ناقص مايكسرش الشاشة', !threw2, threw2 && String(threw2.message));
    const sk = C.skippedReads().map((x) => x.where);
    ok('٢) التخطي مسجّل في skippedReads', sk.indexOf('opCollected.ledger') >= 0, JSON.stringify(sk));
    ok('٢) ops رجعت نتيجة', !!res && typeof res === 'object', String(res).slice(0, 80));

    // ٣) الحالة السليمة: دفتر شغال ⇒ مفيش خطأ ومفيش تخطي جديد
    D.db.prepare('CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, type TEXT, net REAL, void TEXT, review TEXT, is_test INTEGER DEFAULT 0)').run();
    let threw3 = null;
    try { C.ops('2026-12'); } catch (e) { threw3 = e; }
    ok('٣) دفتر سليم = مفيش خطأ', !threw3, threw3 && String(threw3.message));

    console.log('collect-opcollected-silent: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
