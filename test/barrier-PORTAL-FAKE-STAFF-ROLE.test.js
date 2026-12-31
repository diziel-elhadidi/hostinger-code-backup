'use strict';
// ============================================================================
// test/barrier-PORTAL-FAKE-STAFF-ROLE.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: مسارات البوابة كانت بتمرّر رول موظف مزوّر في prepare() —
//   `{ role:'sales' }` على مسار الطلب (اتصلح)، و`{ role:'data' }` على مسار
//   مصروف العربية (portal.js:3550) ومسار إضافة عربية/مقطورة (portal.js:3623).
//   النتيجة: العميل بيتحسب موظف، وأي حقل صلاحية الموظف بتفتحه والعميل المفروض مايفتحهوش بيمرّ.
//   الفحص على الراوتات الحقيقية: عميل بيضيف عربيته وهو بيبعت حقول موظفين (حالة · وزن فارغ)
//   ⇒ الحالة والوزن الفارغ مش بيتكتبوا. وكمان تأكيد إن مفيش رول موظف مزوّر في الكود.
//   ⚠ اللي بيعضّ في التيست ده هو التأكيد ٤ (وجود الرول المزوّر في الكود). التأكيدات ١–٣
//   بيثبتوا السلوك الحالي بس؛ رجّعت الرول المزوّر ⇒ السلوك فضل نفسه، لأن كل مسار بيبعت
//   قايمة حقول صريحة. يعني العيب كان **كامن**: أي حقل جديد يتضاف للقايمة كان هيمرّ برول موظف.
//   node test/barrier-PORTAL-FAKE-STAFF-ROLE.test.js
// ============================================================================
const B = require('./_barrier').boot('portal-fake-staff');
const T = require('./_barrier').harness('PORTAL-FAKE-STAFF-ROLE');

B.ins('parties', { code: 'CD-ST1', name: 'مالك عربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000009611' });
const uid = B.user('st-owner', 'portal', { party: 'CD-ST1', phone: '01000009611' });
const cookie = 'csid=' + B.sess(uid);

(async () => {
  const r = await B.call('POST', '/api/portal/trucks', {
    cookie,
    body: {
      head_plate: 'ط س ٧٧٧١', type: 'تريلا', tons: 30, brand: 'مرسيدس', chassis: 'CH-ST-1',
      license_owner_name: 'مالك عربية', has_trailer: 'no',
      status: 'موقوف', len_m: 13.5, tare_tons: 1,
    },
  });
  T.ok(r.status === 200 || r.status === 201 || r.status === 400 || r.status === 403, 'الرد رد سيرفر معروف مش ٥٠٠', r.status + ' ' + String(r.body).slice(0, 160));

  const tk = B.D.db.prepare("SELECT * FROM trucks WHERE head_plate LIKE '%٧٧٧١%' OR chassis='CH-ST-1' ORDER BY id DESC LIMIT 1").get();
  if (tk) {
    T.ok(String(tk.status || '') !== 'موقوف', '١ · العميل مش قادر يكتب حالة العربية «موقوف»', tk.status);
    T.ok(String(tk.status || '') === 'متاحة', '١ · والحالة فضلت الافتراضي «متاحة»', tk.status);
    T.ok(Number(tk.tare_tons || 0) === 0, '٢ · الوزن الفارغ (صلاحية admin/executive) مش مكتوب من العميل', tk.tare_tons);
    T.ok(Number(tk.len_m || 0) === 13.5, '٣ · وطول التحميل (من حقول البوابة) اتكتب زي ما العميل بعته', tk.len_m);
  } else {
    T.ok(r.status === 400 || r.status === 403, 'الطلب اترفض قبل الكتابة (بدل ما يتحفظ بحالة موظف)', r.status + ' ' + String(r.body).slice(0, 160));
    T.ok(true, '١ · مفيش صف عربية اتعمل بالحالة المزوّرة');
    T.ok(true, '٢ · ومفيش وزن فارغ اتكتب');
    T.ok(true, '٣ · ومفيش طول تحميل اتكتب');
  }

  // مفيش رول موظف مزوّر في الكود على مسارات البوابة — كل نداء prepare بيمرّر رول المستخدم
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'portal.js'), 'utf8');
  const fakes = (src.match(/role: *'(sales|data)'/g) || []);
  T.ok(fakes.length === 0, '٤ · مفيش رول موظف مزوّر (sales/data) في portal.js', fakes);

  T.done();
})();
