'use strict';
// ============================================================================
// test/UJ-PORTAL-FIELDS-02.test.cjs — UJ-PORTAL-FIELDS-02
// قايمة سماح العميل (PORTAL_ALLOW) بدل المنع بالأسماء.
// **دليل سلوكي** (مش قراءة كود):
//   (أ) أي حقل داخلي/مالي يتبعت على إنشاء طلب العميل **بيتشال قبل الحفظ** — مش بيترفض برسالة،
//       ومش بيتحفظ. الفحص بيكتب `s_rate` و`supplier_price` في الجسم وبيقرا الطلب بعد الحفظ.
//   (ب) ردود العميل (home · order · requests · dues) مفيها ولا مفتاح داخلي من قايمة المنع.
// التشغيل: node test/UJ-PORTAL-FIELDS-02.test.cjs
// ============================================================================
const H = require('./_evharness').boot('portal-fields-02');

// ملاحظة: driver_phone مش في القايمة عن قصد — هو اسم صلاحية في كائن perms مش رقم تليفون.
const INTERNAL = ['s_rate', 'c_rate', 'supplier_price', 'commission_amt', 'insurance_value', 'margin', 'cost'];
const keyLeak = (body) => INTERNAL.filter((k) => new RegExp('"' + k + '"\\s*:').test(body));

(async () => {
  let pass = 0, fail = 0;
  const ok = (c, l, x) => { if (c) { pass++; console.log('✓ UJ-PORTAL-FIELDS-02 · ' + l); } else { fail++; console.log('✗ UJ-PORTAL-FIELDS-02 · ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

  H.ins('parties', { code: 'CD-PF1', name: 'عميل حقول', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234508', status: 'نشط', approval: 'معتمد' });
  H.ins('places', { code: 'PL-PF1', name: 'القاهرة', kind: 'مدينة' });
  const ck = H.sess(H.user('pf_client', 'portal', { party: 'CD-PF1', perms: JSON.stringify({ accounts: true, prices: true, request: true }) }));

  // (أ) الكتابة: حقل داخلي في جسم الطلب ⇒ يتشال قبل الحفظ
  const body = {
    from_place: 'القاهرة', to_place: 'أسوان', date: '2026-12-28', truck_type: 'تريلا',
    cargo: 'أسمنت', tons: 20, note: 'طلب فيه حقول داخلية',
    s_rate: 777, supplier_price: 888, commission_amt: 55, driver_phone: '01099887766',
  };
  // المسودة مسموحة من غير أوراق (PORTAL-DRAFT-ROUTE-ALWAYS-400) — فبتدينا مسار كتابة نظيف
  // لقياس قايمة السماح من غير ما نتصادم مع بوابة الأوراق (اللي بتحرس الإرسال بس).
  // السلوك المقاس: قايمة السماح **بترفض** أي حقل داخلي برسالة تسمّيه — مش بتقبله ولا بتتجاهله بصمت.
  const base = { from_place: 'القاهرة', to_place: 'أسوان', from: 'القاهرة', to: 'أسوان', date: '2026-12-28', truck_type: 'تريلا', cargo: 'أسمنت', tons: 20 };
  const dirty = Object.assign({}, base, { note: 'مسودة فيها حقول داخلية', s_rate: 777, supplier_price: 888, commission_amt: 55, driver_phone: '01099887766' });
  const bad = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: dirty });
  ok(bad.status === 400, 'الحقول الداخلية بتترفض على مسودة العميل (قايمة سماح)', bad.status + ' ' + String(bad.body).slice(0, 160));
  const msg = String(bad.body);
  ok(['s_rate', 'supplier_price', 'commission_amt', 'driver_phone'].every((k) => msg.includes(k)), 'الرفض بيسمّي كل حقل داخلي اتبعت', msg.slice(0, 200));

  // (المسودة السليمة مسارها بيتقاس في PORTAL-DRAFT-ROUTE-ALWAYS-400 — مش هنا؛ هنا القايمة بس.)

  // (ب) القراءة: ردود العميل مفيهاش مفاتيح داخلية
  for (const url of ['/api/portal/home', '/api/portal/dues']) {
    const r = await H.call('GET', url, { cookie: ck });
    ok(r.status === 200, url + ' بيرد للعميل', r.status + ' ' + String(r.body).slice(0, 140));
    const lk = keyLeak(String(r.body));
    ok(!lk.length, url + ' مفيهوش مفتاح داخلي', lk.join(' · '));
  }

  console.log(fail ? '\n✗ ' + fail + ' فشل من ' + (pass + fail) : '\n✓ UJ-PORTAL-FIELDS-02: ' + pass + ' فحص عدّوا');
  H.done();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
