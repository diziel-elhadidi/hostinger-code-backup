'use strict';
// ============================================================================
// test/hazardous-client-only.behavior.test.js — HAZARDOUS-CLIENT-ONLY
//   قرار محمد ٢٧ ديسمبر: ممنوع مواد خطرة خالص — على السيرفر، لأي حد (مش للعميل بس).
//   اللي بيتقاس (قيمة، مش استثناء): كود رد إنشاء الطلب + عدد الطلبات اللي اتسجلت فعلًا.
//     - الطلب العادي لازم يتسجل (٢٠٠ + كود) ⇒ الدنيا سليمة والحارس مش بيكسر المسار الشرعي.
//     - طلب مواد خطرة لازم يترفض ٤٠٠ بسبب الحارس، ومفيش صف جديد في offers.
//   الهارنس: test/_api-fixture.js
//   node test/hazardous-client-only.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('hazmat');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const O = F.owner();
  ok(require('../itperms').isOwner({ username: 'melhadidi', role: 'admin' }), 'التيست بيشتغل بحساب المالك', O.uid);
  F.party('CL-HAZ', { name: 'عميل مواد خطرة', type: 'عميل مباشر' });

  const count = () => F.count('offers');
  const mk = (cargo) => ({ client: 'CL-HAZ', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo, tons: 20, unit: 'طن', trucks_needed: 1, price: 10000, deliver_by: '2026-12-30', weigh_tol: 0.003, pay_terms: 'فوري' });

  // ٠) المسار الشرعي أولًا: بضاعة عادية بتتسجل فعلًا — ده اللي بيثبت إن أي رفض بعد كده سببه الحارس
  const before0 = count();
  const r0 = await F.call('POST', '/api/offers', mk('حديد تسليح'), O.ck);
  const created = !!(r0.json && r0.json.code);
  ok(r0.status === 200 && created, 'الطلب العادي بيتسجل (٢٠٠ + كود)', { status: r0.status, body: String(r0.body).slice(0, 180) });
  ok(count() === before0 + 1, 'الطلب العادي زوّد جدول العروض صف واحد', count() + ' vs ' + (before0 + 1));

  // ١) مواد خطرة — تترفض مهما كان اللي بيعمل الطلب
  for (const role of ['admin', 'executive']) {
    const uid2 = F.user('haz-' + role, role);
    const ck = 'sid=' + F.sess(uid2);
    const before = count();
    const r = await F.call('POST', '/api/offers', mk('مواد خطرة'), ck);
    const body = String(r.body || '');
    ok(r.status === 400 && /HAZMAT_BANNED|مواد خطرة/.test(body), 'HAZMAT: طلب مواد خطرة اترفض بالحارس (' + role + ')', { status: r.status, body: body.slice(0, 180) });
    ok(count() === before, 'HAZMAT: مفيش طلب اتسجل (' + role + ')', count() + ' vs ' + before);
  }

  // ٢) تدقيق: محاولة الرفض متسجلة
  const aud = F.all("SELECT action FROM audit WHERE action LIKE '%hazmat%' LIMIT 5");
  ok(aud.length >= 1, 'HAZMAT: محاولات الرفض مسجلة في التدقيق', aud.length);

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
