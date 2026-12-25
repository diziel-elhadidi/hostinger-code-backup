'use strict';
// test/portal-contract-payfields-rejected.test.js — PORTAL-PRICE-FIELDS-WRITABLE (مسار إنشاء العقد من العميل)
// قرار main ٢٥ ديسمبر ١٠:٤٠م: العميل مايحددش pay_terms ولا advance_pct ولا credit_days بنفسه.
// الرفض مسجّل في التدقيق، والقيمة بتتحدد من شروط المشروع/التسعير.
const fs = require('fs');
const path = require('path');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

ok(!/const ptm = String\(b\.pay_terms/.test(src), '١) pay_terms مابقاش بيتقرا من مدخل العميل');
const _i0 = src.indexOf('const payM = [');
const _i1 = src.indexOf("D.audit(u.username, 'contract_create'");
const _blk = src.slice(_i0, _i1);
ok(_i0 > 0 && _i1 > _i0, '٢-أ) بلوك إنشاء العقد اتلقى', _i0 + '..' + _i1);
ok(!/Math\.trunc\(\+b\.advance_pct\)/.test(_blk), '٢) advance_pct مابقاش بيتقرا من مدخل العميل في مسار العقد');
ok(!/const payD = Math\.trunc\(\+b\.pay_days\)/.test(src), '٣) pay_days مابقاش بيتقرا من مدخل العميل');
ok(/const ptm = null;/.test(src), '٤) pay_terms بيتكتب null على العقد الجديد');
ok(/const advPct = null;/.test(src), '٥) advance_pct بيتكتب null');
ok(/const payD = 0;/.test(src), '٦) أيام الأجل بتتكتب صفر');
ok(/client_payfields_rejected/.test(src), '٧) الرفض بيتسجل في التدقيق بحدث باسمه');
ok(/_rejected\.push\('pay_terms'\)/.test(src) && /_rejected\.push\('advance_pct'\)/.test(src) && /_rejected\.push\('credit_days'\)/.test(src), '٨) الحقول التلاتة بتتسجل بالاسم في الرفض');
ok(/UPDATE client_contracts SET pay_terms=\?, advance_pct=\?/.test(src), '٩) العقد نفسه لسه بيتعمل (الكتابة موجودة بالقيم المرفوضة)');
ok(/contract_create/.test(src), '١٠) إنشاء العقد لسه بيتسجل في التدقيق');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 10/10');
