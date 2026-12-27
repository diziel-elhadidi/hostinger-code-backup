'use strict';
// ============================================================================
// EMPTY-INVOICE-NO-LEDGER — مفيش فاتورة على سعر لسه مش معتمد
//   العيب: الفاتورة الصادرة حدث محاسبي (بتتقيد في الدفتر)، وكانت بتطلع على سعر
//   النقلة وهو لسه بانتظار الموافقة الإدارية — فالدفتر بيعترف بمستحق غير معتمد.
//   القياس سلوكي: نتيجة إصدار الفاتورة + وجود قيد في الدفتر بعدها.
//   الإصلاح: 1ac37152 · الأب: 1ac37152^
//   node test/empty-invoice-no-ledger.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('emptyinv-');
const D = require('../db');
const INV = require('../invoices');
let pass = 0, fail = 0;
const CODE = 'EMPTY-INVOICE-NO-LEDGER';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); } };
(async () => {
  try {
    D.db.prepare("INSERT OR REPLACE INTO parties (code,name,type,phone,status,approval) VALUES ('CL-EI1','عميل الفاتورة','عميل','01000007001','نشط','معتمد')").run();
    D.db.prepare("INSERT OR REPLACE INTO offers (code, client, status, from_place, to_place, pay_terms) VALUES ('OF-EI1','CL-EI1','تم الاتفاق','القاهرة','الجيزة','كاش')").run();
    const mkOp = (code, appr) => D.db.prepare("INSERT OR REPLACE INTO operations (code, offer, status, approval, start_date, c_cur, agreed_price, c_rate, tons) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(code, 'OF-EI1', 'تم التسليم', appr, '2026-12-10', 'EGP', 1000, 1000, 10);
    mkOp('OP-EI-PEND', 'بانتظار الموافقة');
    mkOp('OP-EI-OK', 'معتمد');
    const ledgerBefore = D.db.prepare('SELECT count(*) c FROM ledger').get().c;
    let err = null, inv = null;
    try { inv = INV.createFromOp({ opCode: 'OP-EI-PEND', dueDays: 15, user: 'qa', notes: '' }); } catch (e) { err = e; }
    ok('فاتورة على سعر غير معتمد بتترفض', !!err, inv && ('اتعملت فاتورة: ' + JSON.stringify(inv).slice(0, 80)));
    ok('والرفض بيقول السبب (سعر مش معتمد)', !!err && /معتمد/.test(String(err.message)), err && err.message);
    const ledgerAfter = D.db.prepare('SELECT count(*) c FROM ledger').get().c;
    ok('ومفيش قيد اتسجل في الدفتر', ledgerAfter === ledgerBefore, { before: ledgerBefore, after: ledgerAfter });
    let inv2 = null, err2 = null;
    try { inv2 = INV.createFromOp({ opCode: 'OP-EI-OK', dueDays: 15, user: 'qa', notes: '' }); } catch (e) { err2 = e; }
    ok('وفاتورة على سعر معتمد بتعدّي بوابة السعر (بترفض لسبب تاني)', !!inv2 || !!(err2 && !/معتمد/.test(String(err2.message))), err2 && err2.message);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
