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

  // ===== المناقصات: 2065 UJ-TN-1 · 2064 UJ-TN-4 · 2069 UJ-TN-5 · 2066 UJ-TN-6 · 2070 UJ-TN-9 · 2061 UJ-TN-8 =====
  try {
    const cookie = H.sess(H.user('qa-tenders', 'admin'));
    // 2065 — تسجيل المناقصة كفرصة (كيان مستقل)
    const cr = await H.call('POST', '/api/tenders', { cookie, body: { code: 'TN-1', title: 'مناقصة نقل', issuer: 'شركة الطرق', deadline: '2027-01-15', status: 'جديدة' } });
    N.ok(cr.status === 200 || cr.status === 201, '2065 تسجيل مناقصة جديدة ⇒ ٢٠٠', cr.status + ' ' + String(cr.body).slice(0, 110));
    const T = String((cr.json || {}).code || '');
    N.ok(/^TN-/.test(T), '2065 السيرفر ولّد رقم المناقصة', T);
    const t1 = D.db.prepare('SELECT * FROM tenders WHERE code=?').get(T) || {};
    N.ok(t1.code === T && t1.status === 'جديدة', '2065 المناقصة اتسجلت ككيان بحالة «جديدة»', JSON.stringify({ c: t1.code, s: t1.status }));
    // 2064 — تسعيرها ومراجعتها
    const it = await H.call('POST', '/api/tenders/' + T + '/items', { cookie, body: { from_place: 'القاهرة', to_place: 'الإسكندرية', unit_price: 1000, cost_price: 800, trips: 2 } });
    N.ok(it.status === 200, '2064 إضافة بند تسعير ⇒ ٢٠٠', it.status + ' ' + String(it.body).slice(0, 110));
    const card = await H.call('GET', '/api/tenders/' + T + '/card', { cookie });
    N.ok(Number((card.json || {}).price_total) === 2000, '2064 إجمالي العرض = ١٠٠٠ × ٢ نقلة = ٢٠٠٠', JSON.stringify((card.json || {}).price_total));
    const rq = await H.call('POST', '/api/tenders/' + T + '/review', { cookie, body: { action: 'request' } });
    N.ok(rq.status === 200 && (rq.json || {}).status === 'قيد المراجعة', '2064 طلب مراجعة التسعير ⇒ «قيد المراجعة»', rq.status + ' ' + String(rq.body).slice(0, 100));
    const rv = await H.call('POST', '/api/tenders/' + T + '/review', { cookie, body: { action: 'approve' } });
    N.ok(rv.status === 200, '2064 اعتماد المراجعة ⇒ ٢٠٠', rv.status + ' ' + String(rv.body).slice(0, 100));
    // 2069 — تقديمها ومين قدّمها
    H.ins('tenders', { code: 'TN-2', title: 'مناقصة تانية', issuer: 'جهة تانية', deadline: '2027-02-01', status: 'جديدة' });
    const sb0 = await H.call('POST', '/api/tenders/TN-2/submit', { cookie, body: { by: 'محمد' } });
    N.ok(sb0.status === 400 && /بنود/.test(String(sb0.body)), '2069 تقديم من غير تسعير ⇒ ٤٠٠', sb0.status + ' ' + String(sb0.body).slice(0, 100));
    const sb = await H.call('POST', '/api/tenders/' + T + '/submit', { cookie, body: { by: 'محمد الصعيدي', ref: 'SUB-9' } });
    N.ok(sb.status === 200 && (sb.json || {}).submitted_by === 'محمد الصعيدي', '2069 التقديم بيسجل مين قدّم', sb.status + ' ' + String(sb.body).slice(0, 110));
    const t1b = D.db.prepare('SELECT status,submitted_at FROM tenders WHERE code=?').get(T) || {};
    N.ok(t1b.status === 'تم التقديم' && !!t1b.submitted_at, '2069 والحالة بقت «تم التقديم» بتاريخ', JSON.stringify(t1b));
    // 2066 — متابعة النتيجة
    const w0 = await H.call('POST', '/api/tenders/' + T + '/result', { cookie, body: { result: 'win' } });
    N.ok(w0.status === 400, '2066 فوز من غير قيمة ترسية ⇒ ٤٠٠', w0.status + ' ' + String(w0.body).slice(0, 100));
    const w = await H.call('POST', '/api/tenders/' + T + '/result', { cookie, body: { result: 'win', award_value: 5000 } });
    N.ok(w.status === 200 && (w.json || {}).status === 'فايزة', '2066 تسجيل الفوز ⇒ «فايزة»', w.status + ' ' + String(w.body).slice(0, 100));
    // 2070 — الخسارة وسببها
    const l0 = await H.call('POST', '/api/tenders/TN-2/result', { cookie, body: { result: 'lose' } });
    N.ok(l0.status === 400 && /سبب/.test(String(l0.body)), '2070 خسارة بلا سبب ⇒ ٤٠٠', l0.status + ' ' + String(l0.body).slice(0, 100));
    const l = await H.call('POST', '/api/tenders/TN-2/result', { cookie, body: { result: 'lose', lose_reason: 'السعر أعلى من المنافس', lost_to: 'شركة أخرى' } });
    N.ok(l.status === 200, '2070 خسارة بسبب ⇒ ٢٠٠', l.status + ' ' + String(l.body).slice(0, 100));
    const t2 = D.db.prepare("SELECT status,lose_reason,lost_to FROM tenders WHERE code='TN-2'").get() || {};
    N.ok(t2.status === 'خاسرة' && /السعر/.test(String(t2.lose_reason)) && t2.lost_to === 'شركة أخرى', '2070 الحالة «خاسرة» والسبب والفايز مسجلين', JSON.stringify(t2));
    // 2061 — التحويل لعقد ونقلات
    const cv0 = await H.call('POST', '/api/tenders/TN-2/convert', { cookie });
    N.ok(cv0.status === 400, '2061 تحويل مناقصة خاسرة ⇒ ٤٠٠', cv0.status + ' ' + String(cv0.body).slice(0, 100));
    H.ins('parties', { code: 'P-TN', name: 'شركة الطرق', type: 'عميل مباشر', status: 'نشط', reg_date: '2026-12-31' });
    D.db.prepare("UPDATE tenders SET issuer_party='P-TN' WHERE code=?").run(T);
    const cv = await H.call('POST', '/api/tenders/' + T + '/convert', { cookie });
    N.ok(cv.status === 200 && !!(cv.json || {}).contract, '2061 تحويل الفايزة ⇒ كود عقد مفتوح', cv.status + ' ' + String(cv.body).slice(0, 140));
    const oc = cv.json && cv.json.contract ? D.db.prepare('SELECT code FROM open_contracts WHERE code=?').get(cv.json.contract) : null;
    N.ok(!!oc, '2061 العقد موجود فعلًا في open_contracts', JSON.stringify(cv.json && cv.json.contract));
  } catch (e) { N.ok(false, 'المناقصات وقعت', String((e && e.message) || e)); }

  // ===== 2352 · UJ-PORTAL-35 — readBody ما تقراش الجسم مرتين =====
  // كل كتابة في /api/portal لازم ترد برد حقيقي (مش تعلّق) — ده كان عيب قراءة الجسم مرتين.
  try {
    H.ins('parties', { code: 'P-P35', name: 'عميل البوابة', type: 'عميل مباشر', status: 'نشط', reg_date: '2026-12-31' });
    const uid = H.user('qa-portal-2352', 'portal', { party: 'P-P35' });
    const cookie = H.sess(uid);
    const r = await H.call('POST', '/api/portal/notif-prefs', { cookie, body: { email: true, push: false, whatsapp: true } });
    N.ok(r.status !== 0 && !r.timeout, 'كتابة في /api/portal ماعلّقتش (مفيش timeout)', JSON.stringify({ s: r.status, t: r.timeout || false }));
    N.ok(r.status === 200 || r.status === 400 || r.status === 403, 'والسيرفر رد برد حقيقي مش تعليق', r.status + ' ' + String(r.body).slice(0, 110));
    if (r.status === 200) {
      const row = D.db.prepare('SELECT prefs FROM users WHERE id=?').get(uid) || {};
      N.ok(String(row.prefs || '').indexOf('push') >= 0 || String(row.prefs || '').indexOf('email') >= 0, 'والكتابة اثرت على صف المستخدم (الجسم اتقرا مرة واحدة صح)', String(row.prefs || '').slice(0, 90));
    }
    const r2 = await H.call('POST', '/api/portal/notif-prefs', { cookie, body: { email: false, push: true } });
    N.ok(r2.status !== 0 && !r2.timeout, 'كتابة تانية على نفس المسار ماعلّقتش كمان', JSON.stringify({ s: r2.status }));
  } catch (e) { N.ok(false, 'UJ-PORTAL-35 وقع', String((e && e.message) || e)); }

  // ===== 3113 · STALE-BACKUP-FILES-IN-PUBLIC-HTML =====
  // مفيش ملف نسخة احتياطية (.bak/.old/.orig/~/.copy/.save) جوّه اللي بيتنشر على الموقع.
  try {
    const fsx = require('node:fs');
    const bad = [];
    const walk = (dir, depth) => {
      if (depth > 4) return;
      let ents = []; try { ents = fsx.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      for (const en of ents) {
        if (en.name === 'node_modules' || en.name.startsWith('.')) continue;
        const fp = path.join(dir, en.name);
        if (en.isDirectory()) { walk(fp, depth + 1); continue; }
        if (/\.(bak|old|orig|copy|save|swp)$|~$|\.(js|html|css)\.\d+$/.test(en.name)) bad.push(fp.replace(ROOT + '/', ''));
      }
    };
    for (const d of ['public', 'public_html']) { const fp = path.join(ROOT, d); if (fsx.existsSync(fp)) walk(fp, 0); }
    N.ok(bad.length === 0, 'مفيش ملف نسخة احتياطية في المجلد المنشور', bad.slice(0, 5).join(' · '));
    N.ok(fsx.existsSync(path.join(ROOT, 'public')), 'مجلد النشر موجود واتفحص (مش فحص فاضي)', 'public');
  } catch (e) { N.ok(false, 'STALE-BACKUP-FILES وقع', String((e && e.message) || e)); }

  // ===== 2019 · UJ-DRV-1 — طلب السواق للربط بعربية =====
  // الطلب بيتسجل «بانتظار» · لوحة غلط ⇒ ٤٠٤ · طلب قائم ⇒ ٤٠٠ · عربية مشغولة بسواق تاني ⇒ ٤٠٠.
  try {
    H.ins('parties', { code: 'P-DRV1', name: 'مالك العربية', type: 'مالك', status: 'نشط', reg_date: '2026-12-31' });
    H.ins('trucks', { code: 'TR-DRV1', head_plate: 'د ر 1019', owner_party: 'P-DRV1', approval: 'معتمد', status: 'نشط' });
    H.ins('trucks', { code: 'TR-DRV2', head_plate: 'د ر 2019', owner_party: 'P-DRV1', approval: 'معتمد', status: 'نشط' });
    const uD = H.user('qa-drv-2019', 'driver', { phone: '01099002019', phone_verified: 1 });
    const uD2 = H.user('qa-drv-2019b', 'driver', { phone: '01099002020', phone_verified: 1 });
    H.ins('drivers', { code: 'DRV-2019', name: 'سواق طالب', user_id: uD, approval: 'معتمد', status: 'نشط' });
    H.ins('drivers', { code: 'DRV-2019B', name: 'سواق تاني', user_id: uD2, approval: 'معتمد', status: 'نشط' });
    const c1 = H.sess(uD), c2 = H.sess(uD2);
    const nf = await H.call('POST', '/api/driver/link', { cookie: c1, body: { truck: 'مش-موجودة-9999' } });
    N.ok(nf.status === 404, 'لوحة مش موجودة ⇒ ٤٠٤', nf.status + ' ' + String(nf.body).slice(0, 90));
    const r1 = await H.call('POST', '/api/driver/link', { cookie: c1, body: { truck: 'د ر 1019', note: 'عايز أشتغل عليها' } });
    N.ok(r1.status === 200 && (r1.json || {}).ok === true && !!(r1.json || {}).id, 'الطلب اتقبل وبيرجع رقمه', r1.status + ' ' + String(r1.body).slice(0, 110));
    const row = D.db.prepare("SELECT * FROM driver_links WHERE driver='DRV-2019'").get() || {};
    N.ok(row.status === 'pending' && String(row.truck) === 'TR-DRV1' && !!row.requested_by, 'صف الطلب في driver_links بحالة pending وباسم مقدّمه', JSON.stringify({ s: row.status, t: row.truck, by: row.requested_by }));
    const dup = await H.call('POST', '/api/driver/link', { cookie: c1, body: { truck: 'د ر 2019' } });
    N.ok(dup.status === 400 && /قائم|اسحب/.test(String(dup.body)), 'طلب تاني وعنده طلب قائم ⇒ ٤٠٠', dup.status + ' ' + String(dup.body).slice(0, 100));
    H.ins('driver_links', { driver: 'DRV-2019B', truck: 'TR-DRV2', status: 'active', requested_by: 'qa-drv-2019b', requested_at: D.now() });
    const uD3 = H.user('qa-drv-2019c', 'driver', { phone: '01099002021', phone_verified: 1 });
    H.ins('drivers', { code: 'DRV-2019C', name: 'سواق تالت', user_id: uD3, approval: 'معتمد', status: 'نشط' });
    const busy = await H.call('POST', '/api/driver/link', { cookie: H.sess(uD3), body: { truck: 'د ر 2019' } });
    N.ok(busy.status === 400 && /سائق آخر|مرتبطة/.test(String(busy.body)), 'عربية مرتبطة بسواق تاني ⇒ ٤٠٠', busy.status + ' ' + String(busy.body).slice(0, 100));
  } catch (e) { N.ok(false, 'UJ-DRV-1 وقع', String((e && e.message) || e)); }

  // ===== 2025 · UJ-AQD-3 — مستندات السواق المتقدم =====
  // صاحب الحساب بيرفع رخصة/بطاقة للسواق المتقدم · نوع غلط ⇒ ٤٠٠ · رفع تاني لنفس النوع بيستبدل مش بيكرر.
  try {
    H.ins('parties', { code: 'P-AQD', name: 'حساب مالك', type: 'مالك', status: 'نشط', reg_date: '2026-12-31' });
    const uO = H.user('qa-aqd-2025', 'portal', { party: 'P-AQD', phone: '01099002025', phone_verified: 1, perms: JSON.stringify({ owner: true, fleet: true }) });
    H.ins('drivers', { code: 'DRV-AQD', name: 'سواق متقدم', phone: '01099002026', user_id: uO, approval: 'بانتظار الموافقة', status: 'نشط' });
    const ck = H.sess(uO);
    const tiny = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF+7t1jAAAAAElFTkSuQmCC';   // PNG 1×1 حقيقي — الرفع بيتحقق من توقيع الملف
    const up1 = await H.call('POST', '/api/portal/driver/docs', { cookie: ck, body: { kind: 'رخصة قيادة', name: 'license.png', data: tiny } });
    N.ok(up1.status === 200 && !!(up1.json || {}).id, 'رفع رخصة القيادة ⇒ ٢٠٠ بمعرّف المستند', up1.status + ' ' + String(up1.body).slice(0, 110));
    const att = D.db.prepare("SELECT * FROM attachments WHERE entity='drivers' AND ref_code='DRV-AQD' AND kind='رخصة قيادة'").all() || [];
    N.ok(att.length === 1, 'المستند اتسجل على سجل السواق مرة واحدة', String(att.length));
    const badKind = await H.call('POST', '/api/portal/driver/docs', { cookie: ck, body: { kind: 'ورقة عشوائية', name: 'x.png', data: tiny } });
    N.ok(badKind.status === 400 && /اختار نوع المستند/.test(String(badKind.body)), 'نوع مستند مش معروف ⇒ ٤٠٠', badKind.status + ' ' + String(badKind.body).slice(0, 100));
    const up2 = await H.call('POST', '/api/portal/driver/docs', { cookie: ck, body: { kind: 'رخصة قيادة', name: 'license2.png', data: tiny } });
    N.ok(up2.status === 200 && (up2.json || {}).replaced != null, 'رفع تاني لنفس النوع ⇒ استبدال (replaced)', up2.status + ' ' + String(up2.body).slice(0, 110));
    const uN = H.user('qa-aqd-2025b', 'portal', { party: 'P-AQD', phone: '01099002027', phone_verified: 1, perms: JSON.stringify({ owner: false, fleet: false }) });
    H.ins('drivers', { code: 'DRV-AQD2', name: 'سواق تاني', phone: '01099002028', user_id: uN, approval: 'بانتظار الموافقة', status: 'نشط' });
    const noPerm = await H.call('POST', '/api/portal/driver/docs', { cookie: H.sess(uN), body: { kind: 'صورة', name: 'p.png', data: tiny } });
    N.ok(noPerm.status === 403, 'حساب بلا صلاحية مالك/أسطول ⇒ ٤٠٣', noPerm.status + ' ' + String(noPerm.body).slice(0, 90));
  } catch (e) { N.ok(false, 'UJ-AQD-3 وقع', String((e && e.message) || e)); }

  // ===== 3470 · BR-02 — ٤ مفاتيح pay_sched_* مقابل ٣ مراحل سداد =====
  // الادعاء: meta.js فيها ٤ مفاتيح pay_sched_* بينما BR-02 ١٠/٥٠/٤٠. الفحص بيقيس الجدول المطبّق فعلًا.
  try {
    const D2 = require('../db');
    const fresh = () => { try { delete require.cache[require.resolve('../paysched')]; } catch (e) {} return require('../paysched'); };
    const setS = (o) => { for (const k of Object.keys(o)) D2.db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, JSON.stringify(o[k])); D2.bump(); };
    const dflt = fresh().pcts();
    N.ok(JSON.stringify(dflt) === JSON.stringify([10, 50, 40]) && dflt[0] + dflt[1] + dflt[2] === 100,
      'الافتراضي المطبَّق ٣ مراحل ١٠/٥٠/٤٠ = BR-02', JSON.stringify(dflt));
    setS({ pay_sched_contract: 30 });
    const withContract = fresh().pcts();
    N.ok(JSON.stringify(withContract) === JSON.stringify([10, 50, 40]),
      'pay_sched_contract مش مرحلة رابعة: قيمته ٣٠ مش بتغيّر الجدول', JSON.stringify(withContract));
    setS({ pay_sched_deposit: 20, pay_sched_after_load: 40, pay_sched_before_unload: 40 });
    const custom = fresh().pcts();
    N.ok(JSON.stringify(custom) === JSON.stringify([20, 40, 40]), 'الجدول بيتحرك بإعدادات المالك (٢٠/٤٠/٤٠)', JSON.stringify(custom));
    setS({ pay_sched_deposit: 20, pay_sched_after_load: 50, pay_sched_before_unload: 40 });   // مجموعه ١١٠
    const badSum = fresh().pcts();
    N.ok(JSON.stringify(badSum) === JSON.stringify([10, 50, 40]), 'مجموع مش ١٠٠ ⇒ رجوع للأصل ١٠/٥٠/٤٠ مش تقسيم غلط', JSON.stringify(badSum));
    setS({ pay_sched_deposit: '', pay_sched_contract: 10, pay_sched_after_load: 50, pay_sched_before_unload: 40 });
    const legacy = fresh().pcts();
    N.ok(JSON.stringify(legacy) === JSON.stringify([10, 50, 40]), 'توافق خلفي: مفيش deposit ⇒ contract بديله، لسه ٣ مراحل', JSON.stringify(legacy));
  } catch (e) { N.ok(false, 'BR-02 (3470) وقع', String((e && e.message) || e)); }

  N.done();
})();
