'use strict';
// test/uj-cn-01-creditnotes.test.js — UJ-CN-01: شاشة «إشعارات الدائن».
// منطق (creditnotes-ui) + ربط الشاشة في app.js. بيفشل على القديم (مفيش شاشة ولا موديول).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'public', 'creditnotes-ui.js'));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const rows = [
  { code: 'CN-1', date: '2026-12-01', party: 'شركة النور', amount_before_tax: 1000, tax: 140, total: 1140, status: 'معتمدة', reason: 'خصم' },
  { code: 'CN-2', date: '2026-12-02', party: 'شركة النور', amount_before_tax: 500, tax: 70, total: 570, status: 'ملغاة', reason: 'غلط' }
];

// ١) الإجماليات بتستثني الملغى
const t = C.totals(rows);
ok(t.before_tax === 1000 && t.tax === 140 && t.total === 1140, 'الإجماليات بدون الملغى', t);
ok(t.count === 1 && t.voided === 1, 'عدد المعتمد والملغى', t);

// ٢) الملغى بيتعرف ويتعرض مشطوب (مش بيتشال)
ok(C.normalize(rows[1]).voided === true, 'الملغى معروف');
ok(C.isVoided({ status: 'voided' }) && C.isVoided({ status: 'ملغى' }) && !C.isVoided({ status: 'معتمدة' }), 'كل صيغ حالة الإلغاء');

// ٣) الصلاحيات
ok(C.canRead({ role: 'accountant' }) && C.canRead({ role: 'sales' }) && C.canRead({ role: 'reviewer' }) && C.canRead({ role: 'admin' }), 'القراءة للحسابات والمبيعات والمراجعة والإدارة');
ok(!C.canRead({ role: 'driver' }) && !C.canRead({ role: 'operations' }), 'غيرهم مايقراش');
ok(C.canWrite({ role: 'accountant' }) && C.canWrite({ role: 'admin' }) && !C.canWrite({ role: 'sales' }) && !C.canWrite({ role: 'reviewer' }), 'الإنشاء والإلغاء للحسابات والإدارة بس');

// ٤) الإنشاء: تحقق + جسم
ok(C.createErrors({ party: '', date: '', amount_before_tax: 0, tax_rate: 200, reason: '' }).length === 5, 'التحقق بيمسك الخمس حالات');
ok(C.createErrors({ party: 'أ', date: '2026-12-20', amount_before_tax: 100, tax_rate: 14, reason: 'تسوية' }).length === 0, 'نموذج سليم = صفر أخطاء');
const b = C.createBody({ party: ' النور ', date: '2026-12-20', amount_before_tax: '1500', tax_rate: '14', reason: ' تسوية ', invoice: 'INV-9' });
ok(b.party === 'النور' && b.amount_before_tax === 1500 && b.tax_rate === 14 && b.invoice === 'INV-9', 'جسم الإنشاء بيتنضف ويتحول لأرقام', b);
ok(C.createBody({ party: 'أ', date: 'd', amount_before_tax: 1, tax_rate: 14, reason: 'r' }).invoice === undefined, 'الفاتورة الأصلية اختيارية');

// ٥) الإلغاء بسبب إجباري
ok(C.voidReasonOk('') === false && C.voidReasonOk('غلط') === true, 'سبب الإلغاء إجباري');
ok(C.voidBody('  غلط في المبلغ ').reason === 'غلط في المبلغ', 'جسم الإلغاء');

// ٦) الاستعلام
ok(C.queryString({ party: 'النور', from: '2026-12-01', to: '' }) === 'party=' + encodeURIComponent('النور') + '&from=2026-12-01', 'كويري الفلاتر', C.queryString({ party: 'النور', from: '2026-12-01' }));

// ٧) الربط في app.js
ok(/async function pageCreditNotes\(main\)/.test(APP), 'الشاشة موجودة');
ok(/k === 'creditnotes'\) await pageCreditNotes\(main\)/.test(APP), 'الراوت موصول');
ok(/\['creditnotes', 'إشعارات الدائن'\]/.test(APP), 'البند في القايمة');
ok(/api\('credit-notes' \+ \(qs \? '\?' \+ qs : ''\)\)/.test(APP), 'بيقرا من /api/credit-notes');
ok(/api\('credit-notes', \{ method: 'POST'/.test(APP), 'الإنشاء POST /api/credit-notes');
ok(/credit-notes\/' \+ encodeURIComponent\(r\.code\) \+ '\/void'/.test(APP), 'الإلغاء POST /api/credit-notes/<code>/void');
ok(/canWrite && !r\.voided\) \? h\('button'/.test(APP), 'زرار الإلغاء مخفي لغير الحسابات/الإدارة ومش بيظهر على الملغى');
ok(/text-decoration:line-through/.test(APP) && /'ملغاة'/.test(APP), 'الملغى مشطوب بشارة «ملغاة»');
ok(/الإجماليات \(بدون الملغى\)/.test(APP), 'فوتر الإجماليات مكتوب فيه إنه بدون الملغى');
ok(HTML.indexOf('/creditnotes-ui.js') > -1 && HTML.indexOf('/creditnotes-ui.js') < HTML.indexOf('/app.js'), 'الصفحة بتحمّل الموديول قبل app.js');

console.log('\nuj-cn-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
