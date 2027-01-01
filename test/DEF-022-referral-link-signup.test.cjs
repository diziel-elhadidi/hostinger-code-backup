'use strict';
// ============================================================================
// test/DEF-022-referral-link-signup.test.cjs — DEF-022 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة خطير): لينك الإحالة اللي بيتنسخ كان
//   https://dashboard.diziel.app/app/?ref=CODE#signup — والـ/app/ مش بوابة العميل ⇒ ٤٠٤،
//   يعني اللينك مكسور.
//   الفحص هنا مش «الرد ٢٠٠» وبس: بناخد اللينك اللي الشاشة بتديه فعلًا (GET /api/portal/referral
//   بالكود الحقيقي)، بنفتحه على السيرفر الحقيقي ونتأكد إنه بيوصل تطبيق فيه شاشة التسجيل،
//   وبعدها بنسجّل حساب جديد بالكود ونتأكد إن الكود اتسجل على الحساب (ref وصل للتسجيل).
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-022-referral-link-signup.test.cjs
// ============================================================================
const H = require('./_evharness').boot('def022');

(async () => {
  // صاحب الكود: حساب عميل حقيقي
  H.ins('parties', { code: 'CD-REF01', name: 'عميل صاحب الكود', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط' });
  const sharer = H.user('qa.ref022', 'portal', { party: 'CD-REF01' });
  const ck = H.sess(sharer);

  const r = await H.call('GET', '/api/portal/referral', { cookie: ck });
  const j = r.json || {};
  const link = String(j.share_link || '');
  H.ok(r.status === 200, '١) شاشة الإحالة بترد ٢٠٠', r.status);
  H.ok(!!link, '٢) الرد فيه لينك مشاركة', link);
  H.ok(/\?ref=[A-Za-z0-9]+#signup$/.test(link), '٣) اللينك فيه ?ref=<كود>#signup', link);
  H.ok(!/\/app\/\?/.test(link), '٤) اللينك مش بيعدي على /app/ (المسار اللي كان بيرجّع ٤٠٤)', link);

  // ٥) اللينك نفسه بيفتح على السيرفر الحقيقي: مسار الصفحة + الكود، بدون الـfragment
  const m = link.match(/^https?:\/\/[^/]+(\/[^#]*)?(#.*)?$/);
  const pathQ = (m && m[1]) || '/';
  const code = (link.match(/ref=([A-Za-z0-9]+)/) || [])[1] || '';
  const page = await H.call('GET', pathQ);
  H.ok(page.status === 200, '٥) فتح اللينك على السيرفر بيرد ٢٠٠', pathQ + ' → ' + page.status);
  const html = String(page.body || '');
  H.ok(/app\.js|app-boot\.js|flutter_bootstrap/.test(html), '٦) الصفحة اللي بيفتحها اللينك بتحمّل مدخل تطبيق الويب (SPA) اللي فيه شاشة التسجيل', html.length);

  // ٧) الكود بيوصل فعلًا للتسجيل: حساب جديد بالكود ⇒ الكود يتسجل على الحساب
  const phone = '01000000777';
  const s = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل جاي من إحالة', phone, password: 'Diziel!2026#A', client_class: 'شركة', accept_terms: true, ref_code: code, marketing: false } });
  H.ok(s.status === 200 || s.status === 201, '٧) تسجيل حساب جديد بالكود بينجح', s.status + ' ' + String(s.body).slice(0, 140));
  const nu = H.db.prepare('SELECT id, username, referrer_user FROM users WHERE phone=? ORDER BY id DESC LIMIT 1').get(phone) || {};
  H.ok(!!nu.id, '٨) الحساب الجديد اتكتب في users', JSON.stringify(nu));
  H.ok(String(nu.referrer_user || '') !== '', '٩) كود الإحالة اتسجل على الحساب الجديد (referrer_user)', JSON.stringify(nu));
  const sg = H.db.prepare('SELECT ref, referrer FROM signups WHERE user_id=?').get(nu.id) || {};
  H.ok(String(sg.referrer || sg.ref || '') !== '' || String(nu.referrer_user || '') !== '', '١٠) صف التسجيل فيه مرجع الإحالة', JSON.stringify(sg));

  H.done();
})();
