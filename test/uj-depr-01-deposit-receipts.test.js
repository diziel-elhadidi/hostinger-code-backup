'use strict';
// test/uj-depr-01-deposit-receipts.test.js — UJ-DEPR-01: شاشة «إيصالات الديبوزيت».
// العقد (فرع التسعير 182fe3b7): GET/POST /api/deposit-receipts · POST /api/deposit-receipts/<code>/void.
// الإيصال مستند مش حركة فلوس — الشاشة مابتكتبش على الدفتر.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'public', 'depositreceipts-ui.js'));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const rows = [
  { code: 'DR-1', party: 'شركة النور', operation: 'OP-1', collection: 5, amount: 1000, currency: 'EGP', method: 'كاش', received_at: '2026-12-20', status: 'صادرة', issued_by: 'ahmed' },
  { code: 'DR-2', party: 'شركة النور', amount: 500, currency: 'EGP', status: 'ملغاة', void_reason: 'مبلغ غلط' },
  { code: 'DR-3', party: 'السلام', amount: 300, currency: 'USD', collection: 9, status: 'صادرة' }
];

// ١) الإجمالي: الساري بس، مقسّم بالعملة
const t = D.totals(rows);
ok(t.by_currency.EGP === 1000 && t.by_currency.USD === 300, 'الإجمالي بدون الملغى ومقسّم بالعملة', t);
ok(t.count === 2 && t.voided === 1, 'عدد الساري والملغى', t);

// ٢) الملغى ظاهر ومش بيتحذف
const n2 = D.normalize(rows[1]);
ok(n2.voided === true && n2.void_reason === 'مبلغ غلط', 'الملغاة بتبان بسببها');
ok(/مابيتحذفش/.test(APP), 'الشاشة بتقول إن الإيصال مابيتحذفش');

// ٣) التابات
ok(/ui\.tab === 'unlinked'/.test(APP) && /غير مربوطة بحركة/.test(APP), 'تاب «غير مربوطة بحركة»');
ok(rows.map(D.normalize).filter((r) => !r.linked).length === 1, 'فلتر غير المربوطة شغال على البيانات', rows.map(D.normalize).filter((r) => !r.linked).map((r) => r.code));

// ٤) الصلاحيات
ok(D.canWrite({ role: 'accountant' }) && D.canWrite({ role: 'admin' }) && !D.canWrite({ role: 'sales' }), 'الإصدار/الإلغاء للحسابات والإدارة بس');
ok(D.canRead({ role: 'sales' }) && D.canRead({ role: 'reviewer' }) && !D.canRead({ role: 'driver' }), 'القراءة أوسع');

// ٥) اختيار الحركة: معتمدة + ملهاش إيصال
const ledger = [
  { id: 1, type: 'تحصيل من عميل', review: 'معتمد', net: 900, currency: 'EGP', party: 'أ', operation: 'OP-1' },
  { id: 2, type: 'تحصيل من عميل', review: 'معتمد', net: 900, deposit_receipt: 'DR-1' },
  { id: 3, type: 'تحصيل من عميل', review: 'معلق', net: 900 },
  { id: 4, type: 'تحصيل من عميل', review: 'معتمد', net: 900, void: 'نعم' },
  { id: 5, type: 'مصروف', review: 'معتمد', net: 900 }
];
const picks = D.pickable(ledger);
ok(picks.length === 1 && picks[0].id === '1', 'بس المعتمد اللي ملهوش إيصال ومش ملغى', picks.map((p) => p.id));

// ٦) المبلغ: لحد الصافي
ok(D.amountError(1200, 1000) === 'المبلغ أكبر من صافي التحصيل', 'المبلغ فوق الصافي مرفوض');
ok(D.amountError(1000, 1000) === null && D.amountError(999.99, 1000) === null, 'الصافي أو أقل مقبول');
// MSA-0101 (١ يناير ٢٠٢٧): «لازم» بقت «يجب أن يكون» في تحويل الفصحى — الرسالة نفسها اتغيّرت، والفحص هو رفض الصفر.
ok(D.amountError(0, 1000) === 'يجب أن يكون المبلغ أكبر من صفر', 'صفر مرفوض');

// ٧) جسم الإصدار والإلغاء
const ib = D.issueBody({ collection: '5', amount: '800', note: ' إيداع بنكي ', ref: 'R-1' });
ok(ib.collection === '5' && ib.amount === 800 && ib.note === 'إيداع بنكي' && ib.ref === 'R-1', 'جسم الإصدار', ib);
ok(D.voidReasonOk('') === false && D.voidReasonOk('غلط') === true, 'سبب الإلغاء إجباري');
ok(D.voidBody(' مبلغ غلط ').reason === 'مبلغ غلط', 'جسم الإلغاء');

// ٨) رسائل الحالات من العقد
ok(D.errText({ data: { code: 'DEPOSIT_RECEIPT_EXISTS' } }) === 'الحركة دي عليها إيصال بالفعل', '400: الحركة عليها إيصال');
ok(D.errText({ data: { code: 'AMOUNT_OVER_NET' } }) === 'المبلغ أكبر من صافي التحصيل', '400: المبلغ أكبر من الصافي');
ok(/صلاحية/.test(D.errText({ status: 403 })), '403');
ok(/مش موجود/.test(D.errText({ status: 404 })), '404');

// ٩) الربط
ok(/async function pageDepositReceipts\(main\)/.test(APP), 'الشاشة موجودة');
ok(/k === 'depositreceipts'\) await pageDepositReceipts\(main\)/.test(APP), 'الراوت موصول');
ok(/\['depositreceipts', 'إيصالات الديبوزيت'\]/.test(APP), 'البند في القايمة');
ok(/api\('deposit-receipts' \+ \(qs/.test(APP), 'بيقرا GET /api/deposit-receipts');
ok(/api\('deposit-receipts', \{ method: 'POST'/.test(APP), 'الإصدار POST /api/deposit-receipts');
ok(/deposit-receipts\/' \+ encodeURIComponent\(r\.code\) \+ '\/void'/.test(APP), 'الإلغاء POST /api/deposit-receipts/<code>/void');
ok(HTML.indexOf('/depositreceipts-ui.js') > -1 && HTML.indexOf('/depositreceipts-ui.js') < HTML.indexOf('/app.js'), 'الموديول بيتحمّل قبل app.js');

// ١٠) مستند مش حركة: مفيش أي كتابة على الدفتر من الشاشة
const pageSrc = APP.slice(APP.indexOf('async function pageDepositReceipts'), APP.indexOf('// ---------- إشعارات الدائن'));
ok(!/api\('ledger',\s*\{\s*method/.test(pageSrc), 'مفيش POST على /api/ledger من الشاشة');
ok(!/api\('ledger\/[^']*',\s*\{\s*method/.test(pageSrc), 'مفيش أي تعديل قيد');
ok(/api\('deposit-receipts\?pickable=1&limit=200'\)/.test(pageSrc), 'الاختيار من راوت pickable المخصص');
ok(!/api\('ledger\?limit=200/.test(pageSrc), 'مفيش قراءة للدفتر بـ limit=200 في الشاشة');

console.log('\nuj-depr-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
