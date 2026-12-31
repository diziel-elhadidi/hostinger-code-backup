'use strict';
// UI-128: «ما دُفع فعلاً عند التفريغ» مابقاش يُسأل في فورم إنشاء الطلب — بيتسجل في خطوة التفريغ.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const pp = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');

console.log('UI-128 — التصفية عند التفريغ خارج فورم الإنشاء');
// UI-127 (بعد UI-128): حقول التشغيل اتنقلت لفورم التشغيل quoteHere «بنفس المفاتيح» — فالبند بيتحقق
//   من فورم طلب العميل (startRequest) مش من الملف كله، وإلا كان هيعتبر النقل عطل.
const REQ_FORM = (() => { const i = app.indexOf('function startRequest()'); const j = app.indexOf('function portalRequests(', i); return app.slice(i, j > i ? j : i + 40000); })();
t(!!REQ_FORM && REQ_FORM.length > 500, 'فورم طلب العميل موجود (نطاق الفحص)', REQ_FORM.length);
t(!/fld\('settle_amount'/.test(REQ_FORM), 'فورم الإنشاء مابقاش بيسأل عن مبلغ التصفية عند التفريغ');
t(!/(fld\('settle_amount'|num\('settle_amount'|input[^)]{0,80}settle_amount)/.test(REQ_FORM), 'مفيش أي حقل settle_amount معروض في شاشة الإنشاء (المفتاح في قايمة الحمولة مسموح)');
t(/data-moved-to'?: 'unload-step'/.test(app), 'الحقل اتنقل معلَّم بـ«خطوة التفريغ» (مفيش ميزة اتشالت)');
t(!/تصفية عند التفريغ: ' \+ _sn/.test(app), 'الرقم مابقاش بيتكتب في ملاحظة استثناءات الطلب');
t(/custody_amount/.test(app), 'عهدة التحميل لسه في مكانها (اللي مالوش علاقة بالبند ماتلمسش)');
t(/before_unload/.test(pp) && /paid_amount/.test(pp), 'خطوة التفريغ لسه بتسجل المدفوع فعلاً (قسط «قبل التفريغ» في خطة السداد)');
t(/paintPay/.test(app), 'حسابات الدفع لسه شغالة (الباقي عند التفريغ)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
