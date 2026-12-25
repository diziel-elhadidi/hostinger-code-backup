'use strict';
// UJ-CN-01 — سلوك منطق شاشة «إشعارات الدائن»: أسماء الحقول البديلة، الإجماليات بدون الملغى، التحقق، الصلاحيات.
//   node test/uj-cn-01-creditnotes-behavior.test.js
const path = require('node:path');
const C = require(path.join(__dirname, '..', 'public', 'creditnotes-ui.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) الأسماء البديلة للحقول (العقد لسه بينتشر، الشاشة لازم تقرا أي اسم)
const n1 = C.normalize({ number: 'CN-9', issued_at: '2026-12-01', client_name: 'النور', subtotal: 1000, vat: 140, grand_total: 1140, state: 'voided' });
ok(n1.code === 'CN-9' && n1.party === 'النور', 'كود واسم الطرف من الأسماء البديلة', n1);
ok(n1.before_tax === 1000 && n1.tax === 140 && n1.total === 1140, 'المبالغ من subtotal/vat/grand_total', n1);
ok(n1.voided === true, 'الحالة voided بتتعرف');

// ٢) الإجماليات: الملغى مستثنى، والـtotal بيرجع لمجموع (قبل الضريبة + الضريبة)، والتقريب لقرشين
const rows = [
  { code: 'CN-1', amount_before_tax: 1000, tax: 140, total: 1140, status: 'معتمدة' },
  { code: 'CN-2', amount_before_tax: 0.1, tax: 0.2, status: 'صادرة' },
  { code: 'CN-3', amount_before_tax: 500, tax: 70, total: 570, status: 'ملغاة' },
  { code: 'CN-4', subtotal: 0.2, vat: 0.1, status: 'void' },
];
const t = C.totals(rows);
ok(t.count === 2 && t.voided === 2, 'اتنين ساريين واتنين ملغيين', t);
ok(t.before_tax === 1000.1 && t.tax === 140.2, 'الجمع بالقرشين (١٠٠٠٫١ و١٤٠٫٢)', t);
ok(t.total === 1140.3, 'الـtotal بيرجع لمجموع قبل الضريبة + الضريبة لما مش موجود', t);

// ٣) التحقق: خمس حالات + نموذج سليم
ok(C.createErrors({}).length === 4, 'نموذج فاضي = ٤ أخطاء (الضريبة صفر مسموحة)', C.createErrors({}));
ok(C.createErrors({ party: '', date: '', amount_before_tax: 0, tax_rate: 200, reason: '' }).length === 5, 'مع نسبة ٢٠٠ = ٥ أخطاء', C.createErrors({ party: '', date: '', amount_before_tax: 0, tax_rate: 200, reason: '' }));
ok(C.createErrors({ party: 'أ', date: '2026-12-20', amount_before_tax: 1, tax_rate: 14, reason: 'تسوية' }).length === 0, 'نموذج سليم = صفر');
ok(C.createErrors({ party: 'أ', date: 'd', amount_before_tax: 1, tax_rate: 101, reason: 'r' }).length === 1, 'نسبة ١٠١ مرفوضة');
const body = C.createBody({ party: '  النور  ', date: ' 2026-12-20 ', amount_before_tax: '1500.5', tax_rate: '14', reason: ' تسوية ' });
ok(body.party === 'النور' && body.date === '2026-12-20' && body.amount_before_tax === 1500.5 && body.tax_rate === 14, 'الجسم بيتنضف ويتحول لرقم', body);
ok(!('invoice' in body), 'الفاتورة الأصلية اختيارية ومابتتبعتش فاضية');

// ٤) الكويري: الفاضي بيتشال والباقي متشفّر
ok(C.queryString({ party: ' ', from: '2026-12-01', to: '' }) === 'from=2026-12-01', 'الفاضي مش بيتبعت', C.queryString({ party: ' ', from: '2026-12-01', to: '' }));
ok(C.queryString({ party: 'شركة النور' }) === 'party=' + encodeURIComponent('شركة النور'), 'الاسم بيتشفّر');
ok(C.queryString({}) === '', 'بدون فلاتر = سلسلة فاضية');

// ٥) الصلاحيات: الكتابة أضيق من القراءة
ok(C.canWrite({ role: 'accountant' }) && C.canWrite({ role: 'admin' }) && !C.canWrite({ role: 'sales' }) && !C.canWrite({ role: 'reviewer' }), 'الكتابة للحسابات والإدارة بس');
ok(C.canRead({ role: 'sales' }) && C.canRead({ role: 'reviewer' }) && !C.canRead({ role: 'driver' }) && !C.canRead({ role: 'operations' }), 'القراءة أوسع وممنوعة على السواق والتشغيل');
ok(C.voidReasonOk('اب') === false && C.voidReasonOk('اتعمل بالغلط') === true, 'سبب الإلغاء ٣ حروف على الأقل');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
