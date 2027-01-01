'use strict';
// UI-128: «ما دُفع فعلاً عند التفريغ» مابقاش يُسأل في فورم إنشاء الطلب — بيتسجل في خطوة التفريغ.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// UI-128 — نطاق الفحص: بلوك الدفع في فورم إنشاء الطلب (public/app.js:14048-14101) بس.
// السبب (١ يناير ٢٠٢٧): الفحص كان على الملف كله فلقط `fld('settle_amount'` في `quoteHere`
// (public/app.js:9096) — فورم عرض السعر، والحقل هناك مقصود بقرار UI-127 (public/app.js:9085:
// «حقول التشغيل والحسابات … مكانها هنا — مش فورم العميل»). ده كان فشل في نطاق التيست مش في المنتج.
const _a = app.indexOf('بلوك الدفع');
const _start = app.lastIndexOf('// =====', _a);
const _end = app.indexOf('// =====', _a);
const payBlock = (_start >= 0 && _end > _start) ? app.slice(_start, _end) : '';
const pp = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');

console.log('UI-128 — التصفية عند التفريغ خارج فورم الإنشاء');
t(payBlock.length > 500, 'UI-128: بلوك الدفع اتلقى في public/app.js (نطاق الفحص)', payBlock.length);
t(!/fld\('settle_amount'/.test(payBlock), 'فورم الإنشاء مابقاش بيسأل عن مبلغ التصفية عند التفريغ');
t(!/'settle_amount'/.test(payBlock), 'مفيش أي حقل settle_amount معروض في بلوك الدفع');
t(/data-moved-to'?: 'unload-step'/.test(payBlock), 'الحقل اتنقل معلَّم بـ«خطوة التفريغ» (مفيش ميزة اتشالت)');
t(!/تصفية عند التفريغ: ' \+ _sn/.test(app), 'الرقم مابقاش بيتكتب في ملاحظة استثناءات الطلب');
// عهدة التحميل في بلوك الدفع متعرّفة بمتغير `custodyIn` (public/app.js:14053) ومربوطة بالحقل custody_amount — الاتنين مقبولين
t(/custodyIn|custody_amount/.test(payBlock), 'عهدة التحميل لسه في مكانها (اللي مالوش علاقة بالبند ماتلمسش)');
t(/before_unload/.test(pp) && /paid_amount/.test(pp), 'خطوة التفريغ لسه بتسجل المدفوع فعلاً (قسط «قبل التفريغ» في خطة السداد)');
t(/paintPay/.test(app), 'حسابات الدفع لسه شغالة (الباقي عند التفريغ)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
