'use strict';
// ============================================================================
// بند CLIENT-APP-BOL-DECISION (2679) — قرار العميل على البوليصة من التطبيق
//   node test/client/CLIENT-APP-BOL-DECISION.test.cjs
//   البند متنفذ في portal.js:1863 (POST /api/portal/bols/:no/decision)؛ التست ده
//   بيقفل: الموافقة · الاعتراض بسبب مكتوب · منع القرار على بوليصة مش بتاعته أو ملغاة
//   · وقرار واحد لكل إصدار (تعديل مش تكرار).
// ============================================================================
const H = require('../_evharness').boot('boldec');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

H.ins('parties', { code: 'CL-BD1', name: 'عميل بوليصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('parties', { code: 'CL-OTHER', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uid = H.user('bol.client1', 'portal', { party: 'CL-BD1', perms: JSON.stringify({ accounts: true, owner: true, request: true }) });
const ck = H.sess(uid);

const mkBol = (bolNo, client, status) => {
  const of = 'OF-' + bolNo, op = 'OP-' + bolNo;
  H.ins('offers', { code: of, client, status: 'في الطريق' });
  H.ins('operations', { code: op, offer: of, status: 'في الطريق', client });
  return H.ins('bols', { bol_no: bolNo, seal_no: 'S-' + bolNo, verify_code: 'V-' + bolNo, version: 1, op_code: op, status: status || 'valid', issued_by: 'ops1', issued_at: '2026-12-20T10:00:00Z', snapshot: JSON.stringify({ money: { client_prevat: 5000 } }) });
};
mkBol('BOL-D1', 'CL-BD1');
mkBol('BOL-D2', 'CL-OTHER');
mkBol('BOL-D3', 'CL-BD1', 'canceled');

const decide = (bolNo, body, cookie) => H.call('POST', '/api/portal/bols/' + bolNo + '/decision', { cookie: cookie || ck, body: body || {} });

(async () => {
  // ---- ١) الموافقة ----
  const ap = await decide('BOL-D1', { ok: true });
  eq(ap.status, 200, 'الموافقة نجحت', ap.status + ' ' + String(ap.body).slice(0, 120));
  ok(/"decision":"approved"/.test(String(ap.body)), 'الرد decision=approved', String(ap.body).slice(0, 120));
  const row1 = H.D.db.prepare('SELECT * FROM bol_decisions WHERE bol_no=? AND version=1').get('BOL-D1');
  ok(!!row1, 'القرار اتسجل في bol_decisions');
  eq(row1 && row1.decision, 'approved', 'القرار المحفوظ approved');
  eq(row1 && row1.party, 'CL-BD1', 'القرار مربوط بالطرف من الجلسة');

  // ---- ٢) الاعتراض بسبب قصير مرفوض ----
  const short = await decide('BOL-D1', { ok: false, reason: 'غلط' });
  eq(short.status, 400, 'سبب قصير ⇒ ٤٠٠');
  ok(/10/.test(String(short.body)), 'الرسالة بتقول الحد الأدنى', String(short.body).slice(0, 140));

  // ---- ٣) الاعتراض بسبب مكتوب ----
  const obj = await decide('BOL-D1', { ok: false, reason: 'الوزن المكتوب مش مطابق للبوليصة الورقية' });
  eq(obj.status, 200, 'الاعتراض اتحفظ', obj.status + ' ' + String(obj.body).slice(0, 120));
  ok(/"decision":"objected"/.test(String(obj.body)), 'الرد decision=objected');
  const row2 = H.D.db.prepare('SELECT * FROM bol_decisions WHERE bol_no=? AND version=1').get('BOL-D1');
  eq(row2.decision, 'objected', 'القرار اتحدّث لـobjected');
  ok(String(row2.reason || '').includes('الوزن'), 'السبب اتخزن', String(row2.reason || '').slice(0, 60));

  // ---- ٤) قرار واحد لكل إصدار (تعديل مش تكرار) ----
  await decide('BOL-D1', { ok: true });
  const cnt = H.D.db.prepare('SELECT COUNT(*) c FROM bol_decisions WHERE bol_no=? AND version=1').get('BOL-D1').c;
  eq(cnt, 1, 'صف واحد لكل (بوليصة، إصدار)');
  eq(H.D.db.prepare('SELECT decision FROM bol_decisions WHERE bol_no=? AND version=1').get('BOL-D1').decision, 'approved', 'القرار رجع approved بعد الموافقة التانية');

  // ---- ٥) بوليصة مش بتاعته ----
  const foreign = await decide('BOL-D2', { ok: true });
  eq(foreign.status, 403, 'بوليصة عميل تاني ⇒ ٤٠٣', foreign.status + ' ' + String(foreign.body).slice(0, 100));

  // ---- ٦) بوليصة غير موجودة ----
  const missing = await decide('BOL-NOPE', { ok: true });
  eq(missing.status, 404, 'بوليصة غير موجودة ⇒ ٤٠٤');

  // ---- ٧) بوليصة ملغاة: مفيش قرار ----
  const cancelled = await decide('BOL-D3', { ok: true });
  ok(cancelled.status === 410 || cancelled.status === 400, 'بوليصة ملغاة ⇒ رفض (410/400)', cancelled.status + ' ' + String(cancelled.body).slice(0, 100));
  eq(H.D.db.prepare('SELECT COUNT(*) c FROM bol_decisions WHERE bol_no=?').get('BOL-D3').c, 0, 'مفيش قرار اتسجل على الملغاة');

  H.done();
  process.exit(fails ? 1 : 0);
})();
