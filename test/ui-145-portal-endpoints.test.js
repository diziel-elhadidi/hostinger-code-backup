'use strict';
// ============================================================================
// بند UI-145 — أربعة مسارات بوابة بيرجّعوا 404 في فحص البرود:
//   /api/portal/bols/:no/decision · /api/portal/pay/start
//   /api/portal/shipments/:code/diversion · /api/portal/shipments/:code/diversion/confirm
//   node test/ui-145-portal-endpoints.test.js
//   التست ده بيقفل لكل مسار: إنه **موجود** (بيرد برسالة عمل، مش 404 بتاع الراوتر)
//   وإنه **مقصور على صاحب الشحنة/البوليصة** (عميل تاني بياخد 403/404).
//   النداءات كلها على السيرفر الحقيقي في نفس العملية — مش فحص HTTP خارجي.
// ============================================================================
const H = require('./_evharness').boot('ui145');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

H.ins('parties', { code: 'CL-U145A', name: 'عميل البند', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('parties', { code: 'CL-U145B', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uA = H.user('u145.clientA', 'portal', { party: 'CL-U145A', perms: JSON.stringify({ accounts: true, owner: true, request: true }) });
const uB = H.user('u145.clientB', 'portal', { party: 'CL-U145B', perms: JSON.stringify({ accounts: true, owner: true, request: true }) });
const ckA = H.sess(uA), ckB = H.sess(uB);

const mk = (suffix, client, opStatus) => {
  const of = 'OF-U145-' + suffix, op = 'OP-U145-' + suffix, bol = 'BOL-U145-' + suffix;
  H.ins('offers', { code: of, client, status: 'في الطريق', approval: 'معتمد' });
  H.ins('operations', { code: op, offer: of, status: opStatus || 'في الطريق', client, approval: 'معتمد' });
  H.ins('bols', { bol_no: bol, seal_no: 'S-' + suffix, verify_code: 'V-' + suffix, version: 1, op_code: op, status: 'valid', issued_by: 'ops1', issued_at: '2026-12-29T10:00:00Z', snapshot: JSON.stringify({ money: { client_prevat: 5000 } }) });
  return { of, op, bol };
};
const A = mk('A', 'CL-U145A');
const B = mk('B', 'CL-U145B');

const isRoute404 = (r) => r.status === 404 && !/[\u0600-\u06FF]/.test(String(r.body || ''));

(async () => {
  // ---------- ١) قرار البوليصة ----------
  const d1 = await H.call('POST', '/api/portal/bols/' + A.bol + '/decision', { cookie: ckA, body: { ok: true } });
  eq(d1.status, 200, 'bols/:no/decision — صاحب البوليصة يوافق ⇒ ٢٠٠', d1.status + ' ' + d1.body);
  ok(/"decision":"approved"/.test(String(d1.body)), 'الرد decision=approved');
  ok(!!H.D.db.prepare('SELECT 1 FROM bol_decisions WHERE bol_no=? AND version=1').get(A.bol), 'القرار اتسجل في bol_decisions');
  const d2 = await H.call('POST', '/api/portal/bols/' + B.bol + '/decision', { cookie: ckA, body: { ok: true } });
  eq(d2.status, 403, 'bols/:no/decision — بوليصة عميل تاني ⇒ ٤٠٣', d2.status + ' ' + d2.body);
  ok(!isRoute404(d1), 'المسار مش 404 بتاع الراوتر');

  // ---------- ٢) بدء الدفع ----------
  const p1 = await H.call('POST', '/api/portal/pay/start', { cookie: ckA, body: { bol_no: B.bol, amount: 100 } });
  ok(!isRoute404(p1), 'pay/start — المسار موجود (مش 404 بتاع الراوتر)', p1.status + ' ' + p1.body);
  ok(p1.status === 400 && /[\u0600-\u06FF]/.test(String(p1.body)), 'pay/start — بوليصة عميل تاني ⇒ رفض برسالة عمل (٤٠٠)', p1.status + ' ' + p1.body);
  const p2 = await H.call('POST', '/api/portal/pay/start', { cookie: ckA, body: { bol_no: A.bol } });
  ok(p2.status === 400 && !isRoute404(p2), 'pay/start — بوليصة صاحبها من غير مبلغ ⇒ ٤٠٠ برسالة، مش 404', p2.status + ' ' + p2.body);
  const p3 = await H.call('POST', '/api/portal/pay/start', { cookie: ckB, body: { bol_no: A.bol, amount: 100 } });
  ok(p3.status === 400, 'pay/start — عميل تاني على بوليصة غيره ⇒ رفض', p3.status + ' ' + p3.body);

  // ---------- ٣) طلب التحويلة ----------
  const v1 = await H.call('POST', '/api/portal/shipments/' + B.op + '/diversion', { cookie: ckA, body: { to_place: 'الإسكندرية' } });
  eq(v1.status, 404, 'shipments/:code/diversion — رحلة عميل تاني ⇒ ٤٠٤ عمل (الرحلة غير موجودة)', v1.status + ' ' + v1.body);
  ok(/[\u0600-\u06FF]/.test(String(v1.body)), 'الرد برسالة عربية، يعني المسار موجود');
  const v2 = await H.call('POST', '/api/portal/shipments/' + A.op + '/diversion', { cookie: ckA, body: { to_place: 'الإسكندرية' } });
  ok(!isRoute404(v2), 'shipments/:code/diversion — رحلة صاحبها: المسار رد (مش 404 بتاع الراوتر)', v2.status + ' ' + v2.body);
  ok([200, 400, 409].includes(v2.status), 'الرد واحد من ٢٠٠/٤٠٠/٤٠٩ حسب حالة الرحلة', v2.status + ' ' + v2.body);

  // ---------- ٤) تأكيد التحويلة ----------
  const c1 = await H.call('POST', '/api/portal/shipments/' + A.op + '/diversion/confirm', { cookie: ckA, body: {} });
  ok(!isRoute404(c1), 'diversion/confirm — المسار موجود (مش 404 بتاع الراوتر)', c1.status + ' ' + c1.body);
  ok([200, 400, 404, 409].includes(c1.status), 'الرد واحد من ٢٠٠/٤٠٠/٤٠٤/٤٠٩ حسب وجود طلب مفتوح', c1.status + ' ' + c1.body);
  if (v2.status === 200) {
    const c2 = await H.call('POST', '/api/portal/shipments/' + A.op + '/diversion/confirm', { cookie: ckA, body: {} });
    ok(c2.status === 200 || c2.status === 409, 'تأكيد العميل على طلب التحويلة المفتوح بيرد ٢٠٠/٤٠٩', c2.status + ' ' + c2.body);
  } else {
    ok(c1.status === 400, 'مفيش طلب تحويلة مفتوح ⇒ ٤٠٠ برسالة عمل', c1.status + ' ' + c1.body);
  }
  const c3 = await H.call('POST', '/api/portal/shipments/' + B.op + '/diversion/confirm', { cookie: ckA, body: {} });
  ok([400, 404].includes(c3.status), 'diversion/confirm — رحلة عميل تاني ⇒ رفض (٤٠٤ الرحلة غير موجودة)', c3.status + ' ' + c3.body);

  // ---------- ٥) GET على المسارات: 404 مقصود (المسارات POST بس) ----------
  //   ده يفسّر فحص البرود اللي عمل GET/OPTIONS وطلع 404 — مش دليل إن المسار ناقص.
  for (const u of ['/api/portal/bols/' + A.bol + '/decision', '/api/portal/pay/start', '/api/portal/shipments/' + A.op + '/diversion', '/api/portal/shipments/' + A.op + '/diversion/confirm']) {
    const g = await H.call('GET', u, { cookie: ckA });
    ok(g.status === 404 || g.status === 405, 'GET ' + u + ' ⇒ ٤٠٤/٤٠٥ (المسار POST بس)', g.status + ' ' + g.body);
  }

  console.log(fails ? 'UI-145-PORTAL-ENDPOINTS: ' + fails + ' فاشل' : 'UI-145-PORTAL-ENDPOINTS: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
