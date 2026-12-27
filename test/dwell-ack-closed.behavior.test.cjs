'use strict';
// DWELL-ACK-CLOSED-BY-CODE-COMMENT — قرار محمد ٢٥ ديسمبر: تأكيد العميل لكل علامة عطلة اتلغى نهائيًا،
// والمسار `/api/portal/ops/<op>/dwell-ack` يفضل **٤١٠** برسالة وكود صريحين — مش ٢٠٠ ولا ٥٠٠.
// مفيش كوميت إصلاح للبند (قرار)، فالتيست ده بيقفل السلوك على القاعدة الحالية.
//   node test/dwell-ack-closed.behavior.test.cjs
const H = require('./_evharness').boot('dwellack');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const party = 'CD-DW1';
  try { H.ins('parties', { code: party, name: 'عميل عطلة', type: 'عميل', status: 'نشط' }); } catch (e) { }
  try { H.ins('offers', { code: 'OF-DW1', client: party, status: 'تم التسليم', date: '2026-12-18', from_place: 'أ', to_place: 'ب', price: 10000, currency: 'جنيه' }); } catch (e) { }
  H.ins('operations', { code: 'OP-DW1', offer: 'OF-DW1', status: 'تم التحميل', delivery_date: '2026-12-19', start_date: '2026-12-18' });
  const uid = H.user('dw_client', 'portal', { party });
  const ck = H.sess(uid);

  // ١) تأكيد العلامة = ٤١٠ بالكود الصريح (القرار)
  const r1 = await H.call('POST', '/api/portal/ops/OP-DW1/dwell-ack', { cookie: ck, body: { stage: 'load', ack: true } });
  const j1 = r1.json || {};
  ok(r1.status === 410, 'DWELL-ACK: تأكيد العميل لكل علامة = ٤١٠ (اتلغى نهائيًا)', { status: r1.status, body: String(r1.body || '').slice(0, 160) });
  ok(j1.code === 'DWELL_ACK_REMOVED', 'DWELL-ACK: الكود DWELL_ACK_REMOVED في الرد', j1.code);

  // ٢) مسار العطلة نفسه لسه شغال (٤١٠ على التأكيد مش تعطيل للمسار كله)
  const r2 = await H.call('GET', '/api/portal/ops/OP-DW1/dwell', { cookie: ck });
  ok(r2.status === 200, 'DWELL-ACK: GET العطلة لسه بيرد ٢٠٠ (المسار حي)', { status: r2.status });

  // ٣) مفيش صف تأكيد اتكتب
  let acked = 0;
  try { acked = H.db.prepare("SELECT count(*) c FROM sqlite_master WHERE name LIKE '%dwell_ack%'").get().c; } catch (e) { acked = 0; }
  ok(acked === 0, 'DWELL-ACK: مفيش جدول/صف تأكيد علامة على القاعدة', acked);

  try { H.server.close(); } catch (e) { }
  console.log('\n' + (fail ? '✗' : '✓') + ' DWELL-ACK: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
