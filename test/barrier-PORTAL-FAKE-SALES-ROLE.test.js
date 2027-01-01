'use strict';
// ============================================================================
// test/barrier-PORTAL-FAKE-SALES-ROLE.test.js — إثبات حال (٣١ ديسمبر ٢٠٢٦)
//   ⚠ مش حاجز على العيب القديم: رجّعت الرول المزوّر ⇒ التيست فضل أخضر، لأن pick() بياخد
//   حقول القايمة بس فالسعر كان مقفول حتى مع الرول المزوّر. التيست ده بيثبت الحال الصح ويقفل
//   أي تراجع في القايمة، ومش بيثبت إن العيب القديم كان موجود.
//   العيب: «البوابة بتمرّر بدور sales وهمي — العميل بيكتب السعر والمسافة ونسبة السماح بنفسه».
//   الفحص على راوت إنشاء الطلب الحقيقي (POST /api/portal/requests) بحساب عميل حقيقي:
//     (١) العميل بيبعت price / unit_price / s_rate ⇒ الحقل مش بيتكتب (صفر)
//     (٢) العميل بيبعت distance_km ⇒ مش بيتكتب
//     (٣) العميل بيبعت advance_pct ⇒ بيتشال وبيتسجل الرفض في التدقيق
//     (٤) الرول اللي بيكتب = العميل نفسه، مفيش رول sales في التدقيق ولا على الطلب
//   node test/barrier-PORTAL-FAKE-SALES-ROLE.test.js
// ============================================================================
const B = require('./_barrier').boot('portal-fake-sales');
const T = require('./_barrier').harness('PORTAL-FAKE-SALES-ROLE');

B.ins('parties', { code: 'CD-FS1', name: 'عميل سعر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', phone: '01000009311' });
for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) B.ins('attachments', { entity: 'parties', ref_code: 'CD-FS1', kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد' });
const uid = B.user('fs-client', 'portal', { party: 'CD-FS1', phone: '01000009311' });
const cookie = 'csid=' + B.sess(uid);

(async () => {
  const r = await B.call('POST', '/api/portal/requests', {
    cookie,
    body: {
      price_accepted: true,
      from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.9,
      cargo: 'حديد', tons: 4, trucks_needed: 1, calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'uninsured', cargo_value: 500000,
      truck_type: 'جامبو', pay_method: 'كاش', deliver_by: '2027-01-05', unload_papers: 'واتساب',
      price: 99999, unit_price: 99999, distance_km: 500, advance_pct: 20,
    },
  });
  T.ok(r.status === 200 || r.status === 201, 'الطلب اتعمل للعميل', r.status + ' ' + String(r.body).slice(0, 160));

  const off = B.D.db.prepare("SELECT * FROM offers WHERE client='CD-FS1' ORDER BY id DESC LIMIT 1").get();
  T.ok(!!off, 'فيه صف offers للعميل', !!off);
  if (off) {
    const num = (k) => Number(off[k] || 0);
    T.ok(num('price') === 0, '١ · السعر اللي العميل بعته (99999) مش مكتوب', off.price);
    T.ok(num('unit_price') === 0, '١ · وسعر الوحدة مش مكتوب', off.unit_price);
    const cols = B.D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name);
    if (cols.includes('distance_km')) T.ok(num('distance_km') === 0, '٢ · المسافة اللي العميل بعتها مش مكتوبة', off.distance_km);
    else T.ok(true, '٢ · مفيش عمود مسافة على الطلب أصلًا');
    T.ok(off.client === 'CD-FS1', 'الطلب متسجل على العميل الصح', off.client);
  }

  // (٣) advance_pct اتشال واتسجل
  const rej = B.D.db.prepare("SELECT * FROM audit WHERE action='client_payfields_rejected' ORDER BY id DESC LIMIT 1").get();
  T.ok(!!rej, '٣ · محاولة كتابة نسبة المقدم اتسجلت في التدقيق', !!rej);

  // (٤) مفيش رول sales مزوّر
  const u2 = B.D.db.prepare('SELECT role FROM users WHERE id=?').get(uid);
  T.ok(u2.role === 'portal', '٤ · حساب العميل فضل role=portal', u2.role);
  const salesAudit = B.D.db.prepare("SELECT count(*) c FROM audit WHERE user='sales' AND (code=? OR code='CD-FS1')").get(String(off && off.code)).c;
  T.ok(salesAudit === 0, '٤ · مفيش تدقيق باسم sales على الطلب', salesAudit);
  const salesUser = B.D.db.prepare("SELECT count(*) c FROM users WHERE username='sales' AND role='sales'").get().c;
  T.ok(salesUser === 0, '٤ · ومفيش مستخدم sales اتعمل في القاعدة', salesUser);

  // (٥) حقول فلوس داخلية مش معروفة للبوابة ⇒ ٤٠٠ صريح ومفيش صف جديد
  const before = B.D.db.prepare("SELECT count(*) c FROM offers WHERE client='CD-FS1'").get().c;
  const r2 = await B.call('POST', '/api/portal/requests', {
    cookie,
    body: { from_place: 'الجيزة', to_place: 'أسوان', from_lat: 30.01, from_lng: 31.2, to_lat: 24.09, to_lng: 32.9, cargo: 'أسمنت', tons: 20, trucks_needed: 1, calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'uninsured', cargo_value: 200000, truck_type: 'جامبو', pay_method: 'كاش', deliver_by: '2027-01-06', unload_papers: 'واتساب', s_rate: 888, c_rate: 888, agreed_price: 888, km_loaded: 500 },
  });
  T.ok(r2.status === 400, '٥ · s_rate/c_rate/agreed_price/km_loaded ⇒ ٤٠٠ صريح', r2.status + ' ' + String(r2.body).slice(0, 140));
  const after = B.D.db.prepare("SELECT count(*) c FROM offers WHERE client='CD-FS1'").get().c;
  T.ok(after === before, '٥ · ومفيش طلب اتعمل بالجسم المرفوض', { before, after });

  T.done();
})();
