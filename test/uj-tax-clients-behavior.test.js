'use strict';
// UJ-TAX-CLIENTS — سلوك منطق شاشة «الضريبة لكل عميل»: العقد والفلترة والإجماليات من السيرفر والأخطاء.
//   node test/uj-tax-clients-behavior.test.js
const path = require('node:path');
const T = require(path.join(__dirname, '..', 'public', 'taxclients-ui.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) الأدوار: نفس قايمة السيرفر بالحرف
ok(JSON.stringify(T.READ) === JSON.stringify(['accountant', 'admin', 'executive', 'fin_mgr', 'acc_mgr', 'reviewer']), 'الأدوار الستة زي taxclients.js', T.READ);
['accountant', 'admin', 'executive', 'fin_mgr', 'acc_mgr', 'reviewer'].forEach((r) => ok(T.canRead({ role: r }) === true, 'دور ' + r + ' بيدخل'));
['sales', 'operations', 'data', 'driver', ''].forEach((r) => ok(T.canRead({ role: r }) === false, 'دور ' + (r || '(فاضي)') + ' ممنوع'));

// ٢) المسار والفلترة: ترتيب ثابت، والفاضي مش بيتبعت
ok(T.apiPath({}) === 'tax-clients', 'بدون فلاتر', T.apiPath({}));
ok(T.apiPath({ party: ' PT-1 ', to: '2026-03-31', from: '2026-01-01', cur: 'USD' }) === 'tax-clients?cur=USD&from=2026-01-01&to=2026-03-31&party=PT-1', 'الفلاتر بترتيبها وبلا مسافات', T.apiPath({ party: ' PT-1 ', to: '2026-03-31', from: '2026-01-01', cur: 'USD' }));
ok(T.apiPath({ cur: '', party: '  ' }) === 'tax-clients', 'الفاضي مش بيتبعت');
ok(T.url({ cur: 'USD' }, true) === '/api/tax-clients?format=csv&cur=USD', 'CSV على نفس المسار', T.url({ cur: 'USD' }, true));

// ٣) الرقم الضريبي وإلا القومي وإلا شرطة
ok(T.taxIdOf({ tax_no: '123', national_id: '456' }) === '123', 'الضريبي أول');
ok(T.taxIdOf({ national_id: '456' }) === '456', 'وبعده القومي');
ok(T.taxIdOf({}) === '—', 'مفيش = شرطة');
ok(T.taxIdKind({ national_id: 'x' }) === 'national' && T.taxIdKind({ tax_no: 'y' }) === 'tax', 'النوع معروف');

// ٤) الإجماليات من السيرفر — مفيش جمع في المتصفح
const tot = T.totalsOf({ totals: { base: 1000, vat: 140, net: 1140, wht_withheld: 30, documents: 7 }, rows: [{ base: 999999 }] });
ok(tot.base === 1000 && tot.vat === 140 && tot.net === 1140 && tot.wht_withheld === 30 && tot.documents === 7, 'totals بتتقرأ من السيرفر زي ما هي', tot);
ok(T.totalsOf({}).base === 0 && T.totalsOf(null).vat === 0, 'مفيش totals = أصفار');

// ٥) الشهور من الأحدث، والعدد من السيرفر
ok(T.monthsOf({ months: [{ period: '2026-01' }, { period: '2026-03' }, { period: '2026-02' }] }).map((m) => m.period).join(',') === '2026-03,2026-02,2026-01', 'التفصيل الشهري من الأحدث');
ok(T.rowCount({ count: 12, rows: [1, 2] }) === 12, 'العدد من count');
ok(T.rowCount({ rows: [1, 2, 3] }) === 3, 'ولو مفيش count بيعدّ');

// ٦) الأخطاء: 413 بالنص، و403 بنص السيرفر
ok(T.errText({ status: 413 }) === 'ضيّق الفترة أو اختار طرف أو عملة', '413 بالنص المطلوب', T.errText({ status: 413 }));
ok(T.errText({ status: 403, message: 'نص السيرفر' }) === 'نص السيرفر', '403 بنص السيرفر');
ok(T.isForbidden({ status: 403 }) === true && T.isForbidden({ status: 413 }) === false, 'التمييز بين 403 و413');

// ٧) العملات
ok(JSON.stringify(T.currenciesOf({ currency: 'EGP', currencies: ['EGP', 'USD'] })) === JSON.stringify(['EGP', 'USD']), 'العملات من السيرفر');
ok(JSON.stringify(T.currenciesOf({ currency: 'USD', currencies: ['EGP'] })) === JSON.stringify(['USD', 'EGP']), 'عملة الرد بتبقى في القايمة');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
