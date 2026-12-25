'use strict';
// CREDIT-GATE-OFFER-ACCEPT — قرار محمد ٢٥ ديسمبر ٨:٢٩م (بيلغي أمر ٠٤٦ في النقطة دي):
//   بوابة حد الائتمان شغالة على **قبول العرض**.
//     الحد صفر + آجل  ⇒ ممنوع (والعرض بيترفض ٤٠٢ من offers-accept)
//     الحد صفر + كاش  ⇒ بيعدي
//     فوق الحد        ⇒ ممنوع
//     داخل الحد       ⇒ بيعدي
//   node test/credit-gate-offer-accept-402.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('crgate-');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

// compute مزيّف: عملاء بحدود مختلفة (بدل ما نبني نقلات كاملة)
const cmpPath = require.resolve('../compute');
const realCmp = require.cache[cmpPath];
const parties = [
  { code: 'C-ZERO', name: 'عميل بلا حد', credit_limit: 0, balance: 0, open_wo_value: 0 },
  { code: 'C-LIM', name: 'عميل بحد', credit_limit: 10000, balance: 0, open_wo_value: 0 },
  { code: 'C-FULL', name: 'عميل وصل حده', credit_limit: 5000, balance: 5000, open_wo_value: 0 },
];
require.cache[cmpPath] = { id: cmpPath, filename: cmpPath, loaded: true, exports: {
  computeAll: () => ({ R: { parties: parties, offers: [], operations: [] } }),
} };

const CG = require('../credit-gate');
const ins = D.db.prepare("INSERT OR REPLACE INTO offers(code,client,price,trucks_needed,pay_terms,status,currency) VALUES(?,?,?,?,?,?,?)");
ins.run('OF-ZERO-CREDIT', 'C-ZERO', 10000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');
ins.run('OF-ZERO-CASH', 'C-ZERO', 10000, 1, 'كاش', 'جديد', 'EGP');
ins.run('OF-LIM-IN', 'C-LIM', 8000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');
ins.run('OF-LIM-OVER', 'C-FULL', 1000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');

// ١) حد صفر + آجل ⇒ ممنوع
let r = CG.check('OF-ZERO-CREDIT');
ok('حد صفر + آجل: ممنوع', r && r.blocked === true && r.ok === false, JSON.stringify(r && { blocked: r.blocked, code: r.code, over: r.over }));
ok('حد صفر + آجل: السبب مقروء (حد صفر)', /صفر/.test(String(r.msg || '')), String(r.msg || '').slice(0, 120));
ok('حد صفر + آجل: الكود CREDIT_OVER_LIMIT', r.code === 'CREDIT_OVER_LIMIT', r.code);

// ٢) حد صفر + كاش ⇒ بيعدي
r = CG.check('OF-ZERO-CASH');
ok('حد صفر + كاش: بيعدي', r && r.ok === true && r.blocked === false && r.over === false, JSON.stringify(r && { ok: r.ok, blocked: r.blocked, terms: r.terms }));
ok('حد صفر + كاش: مصنّف كاش', r.terms === 'cash', String(r.terms));

// ٣) داخل الحد ⇒ بيعدي
r = CG.check('OF-LIM-IN');
ok('داخل الحد (٨٠٠٠ من ١٠٠٠٠): بيعدي', r && r.ok === true && r.blocked === false && r.over === false, JSON.stringify(r && { ok: r.ok, over: r.over, after: r.after, limit: r.limit }));

// ٤) فوق الحد ⇒ ممنوع
r = CG.check('OF-LIM-OVER');
ok('فوق الحد (٦٠٠٠ على ٥٠٠٠): ممنوع', r && r.blocked === true && r.ok === false, JSON.stringify(r && { blocked: r.blocked, after: r.after, limit: r.limit }));

// ٥) وضع warn: بيسجّل ويعدّي (التشغيل التدريجي لسه موجود)
process.env.CREDIT_GATE_MODE = 'warn';
r = CG.check('OF-LIM-OVER');
ok('وضع warn: over=true بس ممنوع=false', r && r.over === true && r.blocked === false && r.ok === true && r.mode === 'warn', JSON.stringify(r && { over: r.over, blocked: r.blocked, mode: r.mode }));
delete process.env.CREDIT_GATE_MODE;

// ٦) عرض مش موجود / عميل مش معروف: مفيش قبول في السكوت
r = CG.check('OF-NOT-THERE');
ok('عرض مش موجود: مفيش قبول في السكوت', r && r.ok === false && r.code === 'OFFER_NOT_FOUND', JSON.stringify(r && r.code));
ins.run('OF-NO-CLIENT', 'C-GHOST', 5000, 1, 'كاش', 'جديد', 'EGP');
r = CG.check('OF-NO-CLIENT');
ok('عميل مش في الحسابات: مفيش قبول في السكوت', r && r.ok === false && r.code === 'CREDIT_UNKNOWN_CLIENT', JSON.stringify(r && r.code));

// ٧) التوصيل في offers-accept: ٤٠٢ على المنع (فحص نصي — النداء الحقيقي في التيست اللي بعده)
const fs = require('node:fs');
const src = fs.readFileSync(require.resolve('../offers-accept'), 'utf8');
ok('offers-accept بيرمي 402 على المنع', /e402\.status = 402/.test(src));
ok('offers-accept بيمنع القبول لو الحساب مش قادر يتقيّم', /e409\.status = 409/.test(src));
ok('مفيش قبول بسبب مكتوب بعد كده', !/offers_accept_credit_override/.test(src));

if (realCmp) require.cache[cmpPath] = realCmp; else delete require.cache[cmpPath];
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
