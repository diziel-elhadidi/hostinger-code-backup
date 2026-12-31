'use strict';
// ============================================================================
// test/invoices-computedop-null.test.js — INVOICES-COMPUTEDOP-NULL
//   العيب: invoices.computedOp() كان بيعمل `catch (e) { return null; }` حول computeAll().
//   أي فشل في الحساب كان بيطلع «النقلة غير موجودة أو غير محسوبة» (404) — والسبب الحقيقي يختفي.
//   الحل: الخطأ بيطلع بصوت عالي، وnull بترجع بس لما النقلة فعلًا مش في الخريطة.
//   node test/invoices-computedop-null.test.js
// ============================================================================
const D0 = require('./_drill').mk('compop');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    require('../db');
    const INV = require('../invoices');
    const K = require('../compute');

    // ١) نقلة مش موجودة فعلًا ⇒ 404 «غير موجودة» (السلوك الصح)
    let e1 = null;
    try { INV.createFromOp({ opCode: 'OP-NOPE-1', dueDays: 0, user: 'u' }); } catch (e) { e1 = e; }
    ok('١) نقلة مش موجودة = 404 «غير موجودة»', !!e1 && e1.status === 404 && /غير موجودة/.test(String(e1.message)), e1 && (e1.status + ' · ' + e1.message));

    // ٢) فشل حقيقي في الحساب ⇒ الخطأ الحقيقي بيطلع، مش «غير موجودة»
    const orig = K.computeAll;
    K.computeAll = () => { throw new Error('computeAll فشل: عمود ناقص في ledger'); };
    let e2 = null;
    try { INV.createFromOp({ opCode: 'OP-ANY', dueDays: 0, user: 'u' }); } catch (e) { e2 = e; }
    K.computeAll = orig;
    ok('٢) فشل الحساب بيطلع بصوت عالي', !!e2, 'مرجعش خطأ');
    ok('٢) الرسالة فيها السبب الحقيقي مش «غير موجودة»', !!e2 && /computeAll/.test(String(e2.message)) && !/غير موجودة/.test(String(e2.message)), e2 && String(e2.message).slice(0, 120));

    // ٣) مسار المسودة نفس الحماية
    K.computeAll = () => { throw new Error('computeAll فشل تاني'); };
    let e3 = null;
    try { INV.createDraftFromOp ? INV.createDraftFromOp({ opCode: 'OP-ANY', user: 'u' }) : (() => { throw new Error('createDraftFromOp مش مصدَّرة'); })(); } catch (e) { e3 = e; }
    K.computeAll = orig;
    ok('٣) مسار المسودة كمان بيطلّع السبب', !!e3 && /computeAll/.test(String(e3.message)), e3 && String(e3.message).slice(0, 120));

    // ٤) الحالة السليمة لسه شغالة (مفيش انحدار)
    let e4 = null;
    try { INV.createFromOp({ opCode: 'OP-NOPE-2', dueDays: 0, user: 'u' }); } catch (e) { e4 = e; }
    ok('٤) الحالة السليمة لسه 404', !!e4 && e4.status === 404, e4 && (e4.status + ' · ' + e4.message));

    console.log('invoices-computedop-null: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
