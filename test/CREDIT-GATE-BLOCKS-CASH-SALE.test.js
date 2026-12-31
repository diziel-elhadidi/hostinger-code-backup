'use strict';
// CREDIT-GATE-BLOCKS-CASH-SALE — بند: «بوابة الحد الائتماني بتمنع بيع نقدي (كاش) — العميل اللي مش محتاج
// حد ائتماني بيتقفل عليه التسعير». المطلوب: الكاش يعدّي حتى لو حد العميل صفر، والآجل هو اللي يتقفل.
const N = require('./_named')('CREDIT-GATE-BLOCKS-CASH-SALE');
const H = require('./_evharness').boot('creditcash');
const CG = require('../credit-gate');
(() => {
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  const p = 'CL-CASH-1';
  try { d.prepare("INSERT INTO parties(code,name,type,client_class,credit_limit,is_test) VALUES(?,'عميل كاش','عميل مباشر','شركة',0,0)").run(p); } finally { d.close(); }
  const cash = CG.evaluate(p, 5000, { payTerms: 'كاش' });
  N.ok(cash !== null, 'البوابة بترد قرار على عميل جديد مالوش فواتير (مش null)', JSON.stringify(cash));
  N.ok(cash && cash.ok === true, 'عميل حدّه صفر: طلب كاش بيعدّي', JSON.stringify(cash));
  const credit = CG.evaluate(p, 5000, { payTerms: 'آجل ٣٠ يوم' });
  N.ok(credit !== null, 'البوابة بترد قرار على طلب الآجل كمان (مش null)', JSON.stringify(credit));
  N.done();
})();
