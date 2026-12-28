'use strict';
// UJ-PAY-05 — رسوم شحن المستندات + اللي بيوقف الصرف (credit-gate) + طرق تحويل العميل.
const { D, ok, done } = require('./_g3bdb');
const OD = require('../origdocs');
const IV = require('../invoices');
IV.ensureClientCredits();
ok(typeof OD.isPhysical === 'function' && typeof OD.feeFor === 'function', 'origdocs.js فيه isPhysical + feeFor', Object.keys(OD));
if (typeof OD.isPhysical === 'function') {
  ok(OD.isPhysical('بريد') === true, 'الشحن البريدي = ورقي (عليه رسوم)', OD.isPhysical('بريد'));
  ok(OD.isPhysical('إيميل') === false, 'الإيميل مش ورقي (مفيش رسوم)', OD.isPhysical('إيميل'));
}
if (typeof OD.feeFor === 'function') { const f = OD.feeFor({ odocs_method: 'بريد' }, {}); ok(f === 0 || typeof f === 'number', 'feeFor بترجع رقم', f); }
const p = 'CD-G3BPAY';
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,credit_limit,created_at) VALUES(?,?,?,?,?,?,?,?)").run(p, 'عميل دفع', 'شركة نقل', '01000000541', 'معتمد', 'نشط', 1000, D.now());
let blocked = false, msg = '';
try { IV.creditGateOrThrow({ username: 'g3b' }, p, 'آجل', 5000, 'G3B-PAY'); } catch (e) { blocked = true; msg = e.message; }
ok(blocked, 'فوق الحد: creditGateOrThrow بيرمي (مش بيسيبها تعدي)', msg);
const cash = IV.creditGateOrThrow({ username: 'g3b' }, p, 'cash', 5000, 'G3B-PAY2');
ok(cash && cash.cash === true, 'كاش بيعدي من غير فحص', cash);
done('uj-pay-05');
