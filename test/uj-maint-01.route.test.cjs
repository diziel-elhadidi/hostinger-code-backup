'use strict';
// UJ-MAINT-01 — شاشة صيانة العربية بالكيلومترات بترد من السيرفر (كانت بتقع).
//   العيب (449376c9): مسار truck-maint كان بيستخدم res غير معرّف ⇒ كل نداء بيرمي ويكون ٥٠٠.
//   الإصلاح: 07b10146 (ctx.res).
//   القياس من الراوت الحقيقي GET /api/truck-maint و POST تسجيل صيانة.
//   node test/uj-maint-01.route.test.cjs
const N = require('./_named')('UJ-MAINT-01');
const H = require('./_evharness').boot('maint');

(async () => {
  const ck = H.sess(H.user('ops1', 'operations'));
  const r = await H.call('GET', '/api/truck-maint', { cookie: ck });
  const j = r.json || {};
  N.ok(r.status === 200 && Array.isArray(j.due) && !!j.intervals, 'قراءة شاشة الصيانة بترد ٢٠٠ بسبب/فترات', 'status=' + r.status + ' · ' + String(r.body || '').slice(0, 180));

  const truck = (typeof H.D.insert === 'function') ? (() => { const t = H.D.insert('trucks', { head_plate: 'MNT-1', type: 'تريلا', status: 'متاحة' }, 'test'); return (typeof t === 'string' ? t : t && t.code); })() : null;
  const w = await H.call('POST', '/api/truck-maint', { cookie: ck, body: { truck, kind: 'زيت وفلاتر', at_km: 100000, at_date: '2026-12-20' } });
  N.ok(w.status === 200 && w.json && w.json.ok === true && w.json.row, 'تسجيل صيانة من الراوت بيرد ٢٠٠ وبيرجع الصف', 'status=' + w.status + ' · ' + String(w.body || '').slice(0, 180));
  N.ok(!!(w.json && w.json.row && w.json.row.next_km), 'الصيانة بتحسب الكيلومتر الجاي', w.json && JSON.stringify(w.json.row));

  try { H.server.close(); } catch (e) { }
  N.done();
})();
