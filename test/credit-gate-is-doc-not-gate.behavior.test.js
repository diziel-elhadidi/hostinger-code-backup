'use strict';
// ============================================================================
// test/credit-gate-is-doc-not-gate.behavior.test.js — CREDIT-GATE-IS-DOC-NOT-GATE
//   العيب: بوابة الائتمان كانت بوابة توثيق مش منع — عميل بلا حد ائتماني (NULL)
//   كان بياخد طلبات آجلة عادي، و`return;` في creditGate() كان بيقفل البوابة كلها.
//   اللي بيتقاس (قيمة): كود الرد + وجود صف العرض + نص السبب.
//   الهارنس: test/_api-fixture.js
//   node test/credit-gate-is-doc-not-gate.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('cgdoc');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const O = F.owner();
  // عميل بلا حد ائتماني مسجّل خالص (NULL) — الحالة اللي كانت بتعدي في السكوت
  F.ins('parties', { code: 'CL-NULL', name: 'عميل بلا حد', type: 'عميل مباشر', approval: 'معتمد', status: 'نشط', client_class: 'شركة', credit_days: 0 });
  F.party('CL-LIM', { name: 'عميل بحد', credit_limit: 5000000, credit_days: 30, client_class: 'شركة' });
  const count = () => F.count('offers');
  const mk = (client) => ({ client, from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد تسليح', tons: 20, unit: 'طن', trucks_needed: 1, price: 10000, deliver_by: '2026-12-30', weigh_tol: 0.003, pay_terms: 'آجل' });

  // ١) عميل بلا حد + بيع آجل ⇒ ممنوع، ومفيش صف
  const b1 = count();
  const r1 = await F.call('POST', '/api/offers', mk('CL-NULL'), O.ck);
  const body1 = String(r1.body || '');
  ok(r1.status === 400, 'عميل بلا حد ائتماني: البيع الآجل اترفض ٤٠٠', { status: r1.status, body: body1.slice(0, 200) });
  ok(/حد ائتماني|البيع بالأجل|ائتمان/.test(body1), 'الرفض بيقول السبب (حد ائتماني) مش رسالة عامة', body1.slice(0, 200));
  ok(count() === b1, 'مفيش صف عرض اتسجل للعميل بلا حد', count() + ' vs ' + b1);

  // ٢) نفس العميل بيع كاش ⇒ بيعدي (الكاش مش ائتمان — قرار محمد)
  const b2 = count();
  const cash = Object.assign(mk('CL-NULL'), { pay_terms: 'فوري' });
  const r2 = await F.call('POST', '/api/offers', cash, O.ck);
  ok(r2.status === 200 && count() === b2 + 1, 'نفس العميل بيع كاش: الطلب بيتسجل', { status: r2.status, body: String(r2.body).slice(0, 140) });

  // ٣) عميل بحد داخل الحد ⇒ بيعدي
  const b3 = count();
  const r3 = await F.call('POST', '/api/offers', mk('CL-LIM'), O.ck);
  ok(r3.status === 200 && count() === b3 + 1, 'عميل بحد داخل الحد: الطلب بيتسجل', { status: r3.status });

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
