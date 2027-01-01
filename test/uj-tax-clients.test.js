'use strict';
// test/uj-tax-clients.test.js — UJ-TAX-CLIENTS: «الضريبة لكل عميل».
// العقد الحقيقي (taxclients.js في فرع build/price-money، UJ-TX-07): GET /api/tax-clients
//   { currency, currencies[], from, to, party, count,
//     rows: [{ party, party_name, tax_no, national_id, documents, base, vat, net, wht_withheld, months[] }],
//     totals: { base, vat, net, wht_withheld, documents } }
//   الأدوار: accountant · admin · executive · fin_mgr · acc_mgr · reviewer — غيرهم 403 · فوق ٥٠٠٠٠ صف 413.
// الشاشة القديمة كانت على عقد تاني (/api/tax/clients بأسماء حقول مختلفة)، فاتكتبت من العقد المقروء.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const T = require(path.join(ROOT, 'public', 'taxclients-ui.js'));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const EN = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

// ١) الأدوار — نفس قايمة السيرفر بالحرف
ok(JSON.stringify(T.READ) === JSON.stringify(['accountant', 'admin', 'executive', 'fin_mgr', 'acc_mgr', 'reviewer']), 'الأدوار الستة زي taxclients.js', T.READ);
['accountant', 'admin', 'executive', 'fin_mgr', 'acc_mgr', 'reviewer'].forEach((r) => ok(T.canRead({ role: r }) === true, 'دور ' + r + ' بيدخل'));
['sales', 'operations', 'data', 'driver', ''].forEach((r) => ok(T.canRead({ role: r }) === false, 'دور ' + (r || '(فاضي)') + ' ممنوع'));

// ٢) المسار والفلترة
ok(T.apiPath({}) === 'tax-clients', 'بدون فلاتر: tax-clients', T.apiPath({}));
ok(T.apiPath({ cur: 'USD', from: '2026-01-01', to: '2026-03-31', party: 'PT-1' }) === 'tax-clients?cur=USD&from=2026-01-01&to=2026-03-31&party=PT-1', 'الفلاتر الأربعة بترتيبها', T.apiPath({ cur: 'USD', from: '2026-01-01', to: '2026-03-31', party: 'PT-1' }));
ok(T.apiPath({ cur: '', party: '  ' }) === 'tax-clients', 'الفلاتر الفاضية مش بتتبعت');
ok(T.url({ cur: 'USD' }, true) === '/api/tax-clients?format=csv&cur=USD', 'التصدير على نفس المسار بـformat=csv', T.url({ cur: 'USD' }, true));
ok(T.url({}, true) === '/api/tax-clients?format=csv', 'تصدير بدون فلاتر');

// ٣) الرقم الضريبي وإلا القومي وإلا شرطة
ok(T.taxIdOf({ tax_no: '123456789', national_id: '29001011234567' }) === '123456789', 'الرقم الضريبي أول');
ok(T.taxIdOf({ tax_no: '', national_id: '29001011234567' }) === '29001011234567', 'لو مفيش ضريبي بياخد القومي');
ok(T.taxIdOf({}) === '—', 'مفيش الاتنين = شرطة');
ok(T.taxIdKind({ national_id: 'x' }) === 'national' && T.taxIdKind({ tax_no: 'y' }) === 'tax', 'نوع الرقم معروف');

// ٤) الإجماليات من السيرفر — مفيش جمع في المتصفح
const d1 = { totals: { base: 1000, vat: 140, net: 1140, wht_withheld: 30, documents: 7 }, rows: [{ base: 1 }] };
const tot = T.totalsOf(d1);
ok(tot.base === 1000 && tot.vat === 140 && tot.net === 1140 && tot.wht_withheld === 30 && tot.documents === 7, 'totals بتتقرأ من السيرفر زي ما هي', tot);
ok(T.totalsOf({}).base === 0 && T.totalsOf(null).vat === 0, 'مفيش totals = أصفار مش حساب محلي');

// ٥) العملات من currencies
ok(JSON.stringify(T.currenciesOf({ currency: 'EGP', currencies: ['EGP', 'USD', 'EUR'] })) === JSON.stringify(['EGP', 'USD', 'EUR']), 'العملات من currencies بتاع السيرفر');
ok(JSON.stringify(T.currenciesOf({ currency: 'USD', currencies: ['EGP'] })) === JSON.stringify(['USD', 'EGP']), 'عملة الرد بتبقى في القايمة');

// ٦) الشهور والعدد
ok(T.monthsOf({ months: [{ period: '2026-01' }, { period: '2026-03' }, { period: '2026-02' }] }).map((m) => m.period).join(',') === '2026-03,2026-02,2026-01', 'التفصيل الشهري من الأحدث');
ok(T.rowCount({ count: 12, rows: [1, 2] }) === 12, 'العدد من count بتاع السيرفر');
ok(T.rowCount({ rows: [1, 2, 3] }) === 3, 'ولو count مش موجود بيعدّ الصفوف');

// ٧) الأخطاء: 413 بالنص المطلوب · 403 بنص السيرفر
ok(T.errText({ status: 413 }) === 'ضيّق الفترة أو اختار طرف أو عملة', '413 بالنص المطلوب بالحرف', T.errText({ status: 413 }));
const forbid = 'تقرير الضريبة لكل عميل للإدارة والحسابات فقط';
ok(T.errText({ status: 403, message: forbid }) === forbid, '403 بنص السيرفر زي ما هو');
ok(T.isForbidden({ status: 403 }) === true && T.isForbidden({ status: 413 }) === false, 'التمييز بين 403 و413');

// ٨) الشاشة على العقد الجديد
const box = APP.slice(APP.indexOf('async function pageTaxClients('), APP.indexOf('async function pageTaxClients(') + 6500);
ok(/api\(TC \? TC\.apiPath\(ui\)/.test(box), 'الشاشة بتنادي TC.apiPath (tax-clients)');
ok(!/'tax\/clients'/.test(box), 'مفيش نداء للراوت القديم tax/clients');
ok(/TC\.totalsOf\(d\)/.test(box), 'الإجماليات من totalsOf (totals بتاع السيرفر)');
ok(!/reduce\(/.test(box), 'مفيش جمع إجماليات في المتصفح (reduce)');
ok(/h\('tfoot', \{\}, totRow\)/.test(box), 'الإجماليات في <tfoot> مش صف عادي');
ok(/r\.wht_withheld/.test(box) && /m\.wht_withheld/.test(box), 'عمود خصم وتحصيل منفصل في الصف والشهر');
ok(/TC\.monthsOf\(r\)/.test(box), 'الصف بيتفتح على التفصيل الشهري');
ok(/TC\.url\(ui, true\)/.test(box), 'تصدير CSV على نفس المسار بـformat=csv');
ok(/e\.status === 413/.test(box) && /TC\.MAX_ROWS/.test(box), '413 معروض ومعاه سقف الصفوف');
ok(/TC\.canRead\(me\)/.test(box), 'الشاشة بتتحقق من الدور قبل النداء');
ok(/الضريبة لكل عميل/.test(box) && /الرقم الضريبي/.test(box) && /قبل الضريبة/.test(box) && /الصافي/.test(box), 'أعمدة الجدول بالعقد');

// ٩) التوصيل: راوت + قايمة + بطاقة التقارير + تحميل الموديول
ok(/k === 'taxclients'\) await pageTaxClients\(main\)/.test(APP), 'الراوت موصّل');
ok(/\['taxclients', 'الضريبة لكل عميل'(?:\]|,)/.test(APP), 'الشاشة في القايمة');   // ٢٦ ديسمبر: السطر بقى ٣ عناصر (وصف) بعد 130f361f — التيست كان بيدوّر على مصفوفة عنصرين بالحرف
ok(/'taxclients', 'الضريبة لكل عميل',/.test(APP), 'البطاقة في التقارير');
ok(HTML.indexOf('/taxclients-ui.js') > -1 && HTML.indexOf('/taxclients-ui.js') < HTML.indexOf('/app.js'), 'الموديول بيتحمّل قبل app.js');

// ١٠) الترجمة: كل نص جديد في الشاشة له مدخل إنجليزي
['الضريبة لكل عميل', 'التقرير ده للإدارة والحسابات فقط', 'طرف (كود أو اسم)', 'قبل الضريبة', 'خصم وتحصيل', 'خصم وتحصيل محصّل مننا',
  'عدد المستندات', 'طباعة', 'ضيّق الفترة أو اختار طرف أو عملة', 'التقرير أكبر من', 'عدد الأطراف في التقرير:', 'مفيش ضريبة مؤكدة على العملاء في الفترة دي.']
  .forEach((k) => ok(EN.indexOf('"' + k + '":"') > -1, 'ترجمة موجودة: ' + k));

// 404 = السيرفر المنشور مافهوش موديول taxclients.js — مش «مسار التطبيق غلط»
const t404 = T.errText({ status: 404, data: { error: 'مسار غير موجود' } });
ok(/^تعذر فتح تقرير الضريبة \(٤٠٤\)/.test(t404) && !/مسار غير موجود/.test(t404), '404 رسالة محايدة فيها الكود — مش تشخيص ولا نص السيرفر الجاف', t404);
ok(!/نسخة السيرفر|موديول|taxclients\.js/.test(t404), '404 مابتقولش سبب مش متأكدين منه للموظف', t404);
ok(T.errText({ status: 413 }) === T.TOO_BIG, '413 لسه بنصه المطلوب');

console.log('\nuj-tax-clients: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
