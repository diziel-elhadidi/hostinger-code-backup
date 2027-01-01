'use strict';
// test_UJ_CLIENT_01_ME_ROUTES_403 — عميل لسه بانتظار الاعتماد لازم يقدر يفتح «بياناتي/طلباتي» ويطلب نقل
// العيب: قرار ٢٩/١٢ (PENDING-BUT-CAN-ORDER) بيحوّل دور الحساب من 'applicant' لـ'portal' عشان يقدر
//   يدخل ويطلب، لكن حارس مسارات /api/me/* (onboard.js:520) فضل بيقبل 'applicant' بس ⇒ ٤٠٣ لكل عميل
//   جديد، وصفحة «أكمل بياناتك + ابعت طلبك» ميتة. kindOfUser (onboard.js:384) بيقبل الدورين، فالحارس شاذ.
const H = require('./_evharness').boot('ujc01me');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'شركة', name: 'شركة الطلبات', phone: '01055500010', email: 'me1@ex.com', password: 'pass123456', accept_terms: true } });
  ok(r.status === 200, '٠) تسجيل عميل شركة', { s: r.status, j: r.json });
  const u = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01055500010');
  ok(u && u.role === 'portal', '٠) دور الحساب بقى portal (قرار ٢٩/١٢)', u && { role: u.role });
  const s = H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
  ok(s && s.status === 'بانتظار المراجعة', '٠) التسجيل بانتظار المراجعة', s && { status: s.status });

  // تأكيد البريد بيحصل بكود؛ هنا بنحاكي نتيجته (email_verified=1) عشان نقيس مسارات ما بعد التحقق
  H.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(u.id);
  const ck = H.sess(u.id);

  // ١) صفحة «بياناتي» — كانت ٤٠٣
  const me = await H.call('GET', '/api/me/onboarding', { cookie: ck });
  ok(me.status === 200, '١) /api/me/onboarding بتفتح لعميل بانتظار الاعتماد', { s: me.status, j: me.json });
  ok(me.status === 200 && me.json && me.json.signup && me.json.signup.phone === '01055500010', '١) الصفحة بترجّع بيانات التسجيل', me.json && { phone: me.json.signup && me.json.signup.phone });

  // ٢) طلب نقل قبل الاعتماد — يُسجّل «بانتظار مراجعة المستندات»
  const o1 = await H.call('POST', '/api/me/requests', { cookie: ck, body: { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 10, trucks_needed: 1 } });
  ok(o1.status === 200, '٢) عميل بانتظار الاعتماد يقدر يبعت طلب نقل', { s: o1.status, j: o1.json });
  const reqs = H.db.prepare('SELECT * FROM signup_requests WHERE signup_id=?').all(s.id);
  ok(reqs.length === 1 && /مراجعة المستندات/.test(String(reqs[0].status || '')), '٢) الطلب اتسجل بحالة «بانتظار مراجعة المستندات»', reqs.map((x) => x.status));

  // ٣) سقف الطلبات قبل التفعيل (MAX_TRIAL=2) لسه شغال
  const o2 = await H.call('POST', '/api/me/requests', { cookie: ck, body: { from_place: 'الجيزة', to_place: 'أسوان', tons: 5 } });
  ok(o2.status === 200, '٣) الطلب التاني بيعدي', { s: o2.status });
  const o3 = await H.call('POST', '/api/me/requests', { cookie: ck, body: { from_place: 'طنطا', to_place: 'بورسعيد', tons: 5 } });
  ok(o3.status === 400 && /٢|2/.test(String((o3.json || {}).error || '')), '٣) الطلب التالت بيترفض بسقف الطلبات', { s: o3.status, j: o3.json });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
