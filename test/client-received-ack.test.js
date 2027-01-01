'use strict';
// ============================================================================
// test/client-received-ack.test.js (٢٨ ديسمبر ٢٠٢٦ — قرار محمد عبر main)
//   تأكيد الاستلام ≠ POD. الـPOD إثبات السواق، وتأكيد العميل إقرار منفصل:
//   يسجل client_received_at + مين أكّد + ملاحظة اختيارية، ويبعت إشعار للتشغيل.
//   **مفيش تغيير حالة نقلة، ومفيش أي أثر مالي** — ده محفوظ بالتيست نفسه (حالة + أرقام قبل/بعد).
//   node test/client-received-ack.test.js
// ============================================================================
const H = require('./_evharness').boot('client-received');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-RC', name: 'عميل استلام', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-RC', head_plate: 'ص ل م 1', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-RC', client: 'CL-RC', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-RC', offer: 'OF-RC', status: 'تم التسليم', truck: 'TRK-RC', driver: 'DR-RC', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 5000, c_road: 50 });
  H.D.bump();
  const opsId = H.user('rc_ops', 'operations', {});
  const ck = H.sess(H.user('rc_client', 'portal', { party: 'CL-RC', perms: JSON.stringify({ owner: true }) }));

  const before = D.db.prepare('SELECT status, c_rate, c_road, delivery_date, client_received_at FROM operations WHERE code=?').get('OP-RC');

  const r = await H.call('POST', '/api/portal/shipments/OP-RC/received', { cookie: ck, body: { note: 'وصلت سليمة' } });
  ok(r.status === 200, '١) الإقرار ٢٠٠', r.status + ' ' + r.body.slice(0, 160));
  const j = r.json || {};
  ok(!!j.client_received_at, '١) الرد فيه وقت الإقرار', j.client_received_at);
  ok(String(j.client_received_by || '').length > 0, '١) ومين أكّد', j.client_received_by);
  ok(j.client_received_note === 'وصلت سليمة', '١) والملاحظة زي ما هي', j.client_received_note);

  const after = D.db.prepare('SELECT status, c_rate, c_road, delivery_date, client_received_at FROM operations WHERE code=?').get('OP-RC');
  ok(!!after.client_received_at, '٢) الإقرار اتسجل على النقلة', after.client_received_at);

  // ٣) الحالة والفلوس مابتتغيرش — الشرط الأساسي في القرار
  ok(String(after.status) === String(before.status), '٣) حالة النقلة ماتغيرتش', before.status + ' → ' + after.status);
  ok(Number(after.c_rate) === Number(before.c_rate) && Number(after.c_road) === Number(before.c_road), '٣) بنود الفلوس زي ما هي', JSON.stringify({ before: [before.c_rate, before.c_road], after: [after.c_rate, after.c_road] }));
  ok(String(after.delivery_date) === String(before.delivery_date), '٣) تاريخ التسليم زي ما هو', after.delivery_date);

  // ٤) تدقيق + إشعار للتشغيل
  ok(!!D.db.prepare("SELECT 1 x FROM audit WHERE action='client_received' AND code='OP-RC'").get(), '٤) الإقرار اتسجل في التدقيق', 'audit');
  const n = D.db.prepare('SELECT * FROM notifications WHERE tag=?').all('recv-OP-RC');
  ok(n.length >= 1, '٤) إشعار للتشغيل اتسجل', n.length);
  ok(n.some((x) => Number(x.user_id) === Number(opsId)), '٤) الإشعار رايح لمستخدم التشغيل', n.map((x) => x.user_id));

  // ٥) الإقرار التاني مايمسحش الأول (COALESCE) — أول وقت هو المرجع
  const r2 = await H.call('POST', '/api/portal/shipments/OP-RC/received', { cookie: ck, body: {} });
  ok(r2.status === 200, '٥) إقرار تاني ٢٠٠', r2.status);
  const after2 = D.db.prepare('SELECT client_received_at FROM operations WHERE code=?').get('OP-RC');
  ok(String(after2.client_received_at) === String(after.client_received_at), '٥) وقت الإقرار الأول محفوظ', after2.client_received_at);

  // ٦) نقلة مش بتاعته ⇒ ٤٠٤
  H.ins('parties', { code: 'CL-RC2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const ck2 = H.sess(H.user('rc_client2', 'portal', { party: 'CL-RC2', perms: JSON.stringify({ owner: true }) }));
  const r3 = await H.call('POST', '/api/portal/shipments/OP-RC/received', { cookie: ck2, body: {} });
  ok(r3.status === 404, '٦) نقلة عميل تاني ٤٠٤', r3.status + ' ' + r3.body.slice(0, 120));

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('CRASH ' + (e && (e.message || e))); console.log(e && e.stack && e.stack.split('\n').slice(0, 4).join('\n')); process.exit(1); });
