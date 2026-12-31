'use strict';
// ============================================================================
// test/opcancel-route.test.js (٣١ ديسمبر ٢٠٢٦ — عمى «الفلوس وهي راجعة»)
//   opcancel.js مكانش ليه تيست غير نداء مباشر للـcheck (uj-vendor-web-cancel)
//   — وده مش دليل إن الراوت بيحترمه. اللي هنا بيضرب **راوت حفظ النقلة الحقيقي**
//   (PATCH /api/operations/:code) ويقيس: إلغاء بلا سبب · إلغاء نظيف · غير الإدارة ·
//   والإلغاء مبيلمسش دفتر ولا عهدة.
//   node test/opcancel-route.test.js
// ============================================================================
const H = require('./_evharness').boot('opcancel-route');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  try { D.setSetting('gl_approve_limit', 100000); } catch (e) { }
  H.ins('parties', { code: 'CL-CAN', name: 'عميل إلغاء', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-CAN', head_plate: 'ط ل غ 9', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-CAN', client: 'CL-CAN', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 2 });
  H.ins('operations', { code: 'OP-CAN1', offer: 'OF-CAN', status: 'في الطريق', start_date: today, approval: 'معتمد', c_rate: 10000, s_rate: 8000, c_cur: 'جنيه', s_cur: 'جنيه' });
  H.ins('operations', { code: 'OP-CAN2', offer: 'OF-CAN', status: 'في الطريق', start_date: today, approval: 'معتمد', c_rate: 9000, s_rate: 7000, c_cur: 'جنيه', s_cur: 'جنيه' });
  H.D.bump();

  const ops = H.sess(H.user('can_ops', 'admin', {}));
  const cli = H.sess(H.user('can_cli', 'portal', { party: 'CL-CAN', perms: JSON.stringify({ owner: true }) }));
  const CH = { 'x-app-area': 'ops' };

  const glBefore = D.db.prepare('SELECT COUNT(*) c FROM gl_entries').get().c;
  const ledBefore = D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c;
  const cusBefore = D.db.prepare('SELECT COUNT(*) c FROM custody').get().c;

  // ١) إلغاء بلا سبب ⇒ مرفوض برسالة السبب
  const r1 = await H.call('PUT', '/api/operations/OP-CAN1', { cookie: ops, headers: CH, body: { status: 'ملغاة' } });
  ok(r1.status >= 400 && r1.status < 500, '١) إلغاء بلا سبب ⇒ مرفوض', r1.status + ' ' + String(r1.body).slice(0, 160));
  ok(/cancel_reason|سبب الإلغاء/.test(String(r1.body)), '١) والرسالة بتطلب السبب', String(r1.body).slice(0, 140));
  const st1 = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-CAN1');
  ok(st1.status === 'في الطريق', '١) والنقلة ما اتلغتش', st1.status);

  // ٢) سبب قصير/فراغات ⇒ مرفوض
  const r2 = await H.call('PUT', '/api/operations/OP-CAN1', { cookie: ops, headers: CH, body: { status: 'ملغاة', cancel_reason: '   ' } });
  ok(r2.status >= 400 && r2.status < 500, '٢) سبب فراغات ⇒ مرفوض', r2.status);

  // ٣) غير الإدارة ميعملش إلغاء
  const r3 = await H.call('PUT', '/api/operations/OP-CAN1', { cookie: cli, headers: { 'x-app-area': 'client' }, body: { status: 'ملغاة', cancel_reason: 'العميل طلب' } });
  ok(r3.status >= 400 && r3.status < 500, '٣) العميل ميعملش إلغاء', r3.status + ' ' + String(r3.body).slice(0, 120));
  const st3 = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-CAN1');
  ok(st3.status === 'في الطريق', '٣) والنقلة لسه في الطريق', st3.status);

  // ٤) إلغاء نظيف بسبب ⇒ ٢٠٠ والحالة «ملغاة» والسبب متسجل
  const r4 = await H.call('PUT', '/api/operations/OP-CAN1', { cookie: ops, headers: CH, body: { status: 'ملغاة', cancel_reason: 'العميل ألغى الطلب قبل التحميل' } });
  ok(r4.status === 200, '٤) الإلغاء النظيف ٢٠٠', r4.status + ' ' + String(r4.body).slice(0, 200));
  const st4 = D.db.prepare('SELECT status, cancel_reason FROM operations WHERE code=?').get('OP-CAN1');
  ok(st4.status === 'ملغاة', '٤) الحالة «ملغاة»', st4.status);
  ok(/العميل ألغى/.test(String(st4.cancel_reason || '')), '٤) والسبب متسجل', st4.cancel_reason);

  // ٥) الإلغاء مبيلمسش دفتر ولا عهدة ولا سطور مالية
  ok(D.db.prepare('SELECT COUNT(*) c FROM gl_entries').get().c === glBefore, '٥) صفر قيود محاسبية من الإلغاء', 'gl_entries');
  ok(D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c === ledBefore, '٥) وصفر سطور في الدفتر', 'ledger');
  ok(D.db.prepare('SELECT COUNT(*) c FROM custody').get().c === cusBefore, '٥) وصفر عهد جديدة', 'custody');

  // ٦) النقلة التانية لسه شغالة — الإلغاء مبيعديش
  const st6 = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-CAN2');
  ok(st6.status === 'في الطريق', '٦) النقلة التانية ما اتأثرتش', st6.status);

  // ٧) إلغاء نقلة ملغاة أصلاً مبيعملش حاجة غريبة
  const r7 = await H.call('PUT', '/api/operations/OP-CAN1', { cookie: ops, headers: CH, body: { status: 'ملغاة', cancel_reason: 'إلغاء تاني' } });
  ok(r7.status < 500, '٧) إعادة الإلغاء مابتكسرش السيرفر', r7.status);

  console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
  H.done(fails ? 1 : 0, { pass: checks - fails });
})().catch((e) => { console.error('EXC', e && e.stack || e); H.done(1, { pass: 0 }); });
