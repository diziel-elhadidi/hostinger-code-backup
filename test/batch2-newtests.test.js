'use strict';
// ============================================================================
// test/batch2-newtests.test.js — الدفعة الأولى من الـ٣٠ صف اللي مفيش لهم أي أثر في test/.
//   كل قسم = صف واحد بكوده، والفحص على المخرج اللي المستخدم بيشوفه.
//   مقاس على برود df069f5140 (٣١ ديسمبر ٢٠٢٦).
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('BATCH2-NEWTESTS');
const H = require('./_evharness').boot('batch2new');
const D = H.D;

(async () => {
  // ===== 1038 · UJ-PRV-1 — سياسة الخصوصية =====
  // الصفحة العامة بتفتح، فيها محتوى السياسة بالعربي، ونسخة /ar كمان.
  try {
    const r = await H.call('GET', '/privacy');
    N.ok(r.status === 200, '/privacy بتفتح ٢٠٠', r.status);
    const body = String(r.body || '');
    N.ok(/الخصوصية/.test(body), 'الصفحة فيها عنوان سياسة الخصوصية', body.slice(0, 80));
    N.ok(/بيانات/.test(body) && /حقوق/.test(body), 'الصفحة بتشرح البيانات والحقوق', body.length);
    const ar = await H.call('GET', '/privacy/ar');
    N.ok(ar.status === 200, '/privacy/ar بتفتح ٢٠٠', ar.status);
  } catch (e) { N.ok(false, 'UJ-PRV-1 وقع', String((e && e.message) || e)); }

  // ===== 3305 · UJ-I18N-6 — المستندات المطبوعة عربي =====
  // طباعة الفاتورة بتطلع HTML عربي RTL بعناوين عربية، مش إنجليزي.
  try {
    const cookie = H.sess(H.user('qa-print-3305', 'admin'));
    H.ins('invoices', { invoice_no: 'INV-P1', party_code: 'P-P1', party_name: 'عميل طباعة', issue_date: '2026-12-31', due_date: '2027-01-10', currency: 'جنيه', subtotal: 1000, vat_rate: 14, vat_amount: 140, total: 1140, status: 'صادرة', created_at: D.now() });
    H.ins('invoice_lines', { invoice_no: 'INV-P1', line_no: 1, description: 'قيمة النقل', qty: 1, unit_price: 1000, amount: 1000, line_total: 1000 });
    const r = await H.call('GET', '/api/invoices/INV-P1/print', { cookie });
    N.ok(r.status === 200, 'طباعة الفاتورة بتفتح ٢٠٠', r.status + ' ' + String(r.body).slice(0, 100));
    const html = String(r.body || '');
    N.ok(/dir="rtl"|dir='rtl'|direction:\s*rtl/.test(html), 'المستند من اليمين للشمال', html.slice(0, 60));
    N.ok(/فاتورة/.test(html), 'عنوان المستند بالعربي (فاتورة)', '');
    N.ok(/الإجمالي|إجمالي/.test(html), 'الإجمالي بالعربي', '');
    N.ok(/ضريبة/.test(html), 'الضريبة بالعربي', '');
    N.ok(!/Total|Invoice No/.test(html), 'مفيش عناوين إنجليزي بديلة في المستند', '');
  } catch (e) { N.ok(false, 'UJ-I18N-6 وقع', String((e && e.message) || e)); }

  // ===== 2359 · ENTRY-01 — الموقع العام =====
  // الجذر بيفتح صفحة الموقع العامة (مش لوحة ولا ٤٠٤) وبتحمل اسم الشركة والخدمة.
  try {
    const r = await H.call('GET', '/');
    N.ok(r.status === 200, 'الجذر / بيفتح ٢٠٠', r.status);
    const html = String(r.body || '');
    N.ok(/ديزل|Diziel/.test(html), 'الصفحة فيها اسم الشركة', html.length);
    N.ok(/نقل|شحن/.test(html), 'وفيها الخدمة (نقل/شحن)', '');
    N.ok(!/تسجيل الدخول للوحة|لوحة التحكم/.test(html.slice(0, 400)), 'الجذر مش لوحة تحكم داخلية', '');
    const man = await H.call('GET', '/manifest.json');
    N.ok(man.status === 200 || man.status === 404, 'manifest مش بيكسر الجذر', man.status);
  } catch (e) { N.ok(false, 'ENTRY-01 وقع', String((e && e.message) || e)); }

  // ===== 2543 · UJ-ORG-12 — دور السواق =====
  // السواق: خرطة وطلبات؟ لأ — مفيش فلوس ولا عربيات ولا أسعار ولا عروض، والخريطة بس.
  try {
    const PR = require(path.join(ROOT, 'partyroles'));
    const d = PR.permsFor('driver', {});
    N.ok(d.accounts === false, 'السواق مش بيشوف الحسابات والأسعار', String(d.accounts));
    N.ok(d.fleet === false && d.quote === false && d.offers === false, 'ومش بيضيف عربية ولا بيسعّر ولا بيشوف العروض', JSON.stringify({ f: d.fleet, q: d.quote, o: d.offers }));
    N.ok(d.request === false, 'ومش بيطلب شحنة باسم الحساب', String(d.request));
    N.ok(d.map === true, 'وبيشوف الخريطة', String(d.map));
    N.ok(d.role === 'driver', 'الدور متسجل driver', String(d.role));
    const unknown = PR.permsFor('no-such-role', {});
    N.ok(!unknown.accounts && !unknown.fleet && !unknown.request, 'دور مش معروف ⇒ صفر صلاحية (مش كل حاجة)', JSON.stringify(unknown).slice(0, 90));
  } catch (e) { N.ok(false, 'UJ-ORG-12 وقع', String((e && e.message) || e)); }

  // ===== 2532 · UJ-ORG-10 — أدوار الوكيل =====
  // الوكيل بيسعّر ويضيف عربيات وبيعتمد الشحنة، ومش بيعتمد العربية بنفسه.
  try {
    const PR = require(path.join(ROOT, 'partyroles'));
    const a = PR.permsFor('agent', {});
    N.ok(a.quote === true, 'الوكيل بيسعّر (quote)', String(a.quote));
    N.ok(a.fleet === false && a.offers === false && a.accounts === false, 'والعربيات والعروض والحسابات منح صريح — مش افتراضي للوكيل', JSON.stringify({ f: a.fleet, o: a.offers, a: a.accounts }));
    const g = PR.permsFor('agent', { fleet: true, offers: true, accounts: true });
    N.ok(g.fleet === true && g.offers === true && g.accounts === true, 'بالمنح الصريح ⇒ عربيات وعروض وحسابات', JSON.stringify({ f: g.fleet, o: g.offers, a: g.accounts }));
    N.ok(a.approve_shipment === true && a.approve_truck === false, 'بيعتمد الشحنة ومش بيعتمد العربية بنفسه', JSON.stringify({ s: a.approve_shipment, t: a.approve_truck }));
    N.ok(a.finance_read === true, 'وبيشوف المراجعة المالية', String(a.finance_read));
  } catch (e) { N.ok(false, 'UJ-ORG-10 وقع', String((e && e.message) || e)); }

  // ===== 2534 · UJ-ORG-11 — أدوار المالك والوكيل =====
  // المالك: يطلب شحنة ويعتمدها ويشوف الفلوس — ومش بيعتمد العربية بنفسه.
  try {
    const PR = require(path.join(ROOT, 'partyroles'));
    const o = PR.permsFor('owner', {});
    N.ok(o.request === true, 'المالك بيطلب شحنة من حسابه (UJ-OWNER-14)', String(o.request));
    N.ok(o.approve_shipment === true && o.approve_truck === false, 'بيعتمد الشحنة ومش بيعتمد العربية', JSON.stringify({ s: o.approve_shipment, t: o.approve_truck }));
    N.ok(o.fuel_wallet === true && o.accountant === true, 'وبيشوف محفظة السولار والحسابات', JSON.stringify({ w: o.fuel_wallet, a: o.accountant }));
    N.ok(o.owner === true, 'وعلم owner متسجل (بيتحكم في نطاق الفلوس)', String(o.owner));
    const sup = PR.permsFor('supplier', {});
    N.ok(sup.approve_truck === false && sup.offers === false, 'المورد مش بصلاحيات العميل (لا اعتماد عربية ولا عروض)', JSON.stringify({ t: sup.approve_truck, o: sup.offers }));
    N.ok(sup.fleet === false && PR.permsFor('supplier', { fleet: true }).fleet === true, 'الأسطول منح صريح للمورد (بدون منح = ممنوع، بالمنح = مسموح)', JSON.stringify({ none: sup.fleet, granted: PR.permsFor('supplier', { fleet: true }).fleet }));
  } catch (e) { N.ok(false, 'UJ-ORG-11 وقع', String((e && e.message) || e)); }

  // ===== 2538 · UJ-ORG-13 — مصفوفة مين يشوف إيه =====
  // العميل: بيطلب ويعتمد عربية ويعرض عروض — ومفيش أسطول ولا فلوس ولا اعتماد شحنة.
  try {
    const PR = require(path.join(ROOT, 'partyroles'));
    const c = PR.permsFor('client', {});
    N.ok(c.request === true && c.approve_truck === true, 'العميل بيطلب ويعتمد عربية', JSON.stringify({ r: c.request, t: c.approve_truck }));
    N.ok(c.offers === false && PR.permsFor('client', { offers: true }).offers === true, 'العروض منح صريح للعميل (بدون منح = ممنوع)', JSON.stringify({ none: c.offers }));
    N.ok(c.fleet === false && c.accountant === false && c.approve_shipment === false, 'ومفيش أسطول ولا حسابات ولا اعتماد شحنة', JSON.stringify({ f: c.fleet, a: c.accountant, s: c.approve_shipment }));
    N.ok(c.accounts === true, 'وبيشوف كشفه هو (accounts بالملكية)', String(c.accounts));
    const mem = PR.permsFor('client', { member: true });
    N.ok(mem.accounts === false, 'الموظف (member) مش بياخد كشف الحساب من غير منح', String(mem.accounts));
    N.ok(PR.permsFor('client', { member: true, accounts: true }).accounts === true, 'وبالمنح الصريح للموظف ⇒ بيشوفه', '');
  } catch (e) { N.ok(false, 'UJ-ORG-13 وقع', String((e && e.message) || e)); }

  N.done();
})();
