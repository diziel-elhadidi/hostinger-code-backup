'use strict';
// ============================================================================
// UJ-TRANSFER-APPROVAL — «بند ٦: التحويلة تحتاج موافقة العميل على السعر الجديد» (إعادة إثبات)
//   الشيت: صف ٢٣٥ · الدور: عميل · الحالة السابقة: «مقفول — دليل قديم مش متحقق».
//
//   بنثبت على السيرفر الحقيقي:
//     ١) العميل يطلب تحويلة من بوابته، والطلب بيرجع له بالسعر القديم والجديد والفرق.
//     ٢) التحويلة مابتتنفذش قبل تأكيد العميل — التأكيد الناقص فيه «العميل»، والوجهة على النقلة زي ما هي.
//     ٣) العميل يأكد من بوابته ⇒ ok_client متسجل بالاسم والوقت، والطلب بيقفل التأكيدات الناقصة.
//     ٤) التأكيد التاني مايعملش حاجة (idempotent)، ونقلة عميل تاني ⇒ ٤٠٤.
//
// التشغيل: node test/uj-transfer-approval.test.js
// ============================================================================
const N = require('./_named')('UJ-TRANSFER-APPROVAL');
const H = require('./_evharness').boot('transfer-approval');

(async () => {
  H.ins('parties', { code: 'CD-TA', name: 'عميل تحويلة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('parties', { code: 'CD-TB', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('offers', { code: 'OF-TA', client: 'CD-TA', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', status: 'تم الاتفاق', date: '2026-12-20', tons: 20 });
  H.ins('operations', { code: 'OP-TA', offer: 'OF-TA', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 1000, tons: 20, c_cur: 'EGP', start_date: '2026-12-20', truck: 'T-1', driver: 'D-1', to_place: 'الإسكندرية' });

  // النقلة لازم تكون اتحركت: التحويلة بتبدأ بعد التحميل (MOVED) — بنسجل مرحلة التحرك زي ما المنتج بيسجلها
  const _st = require('../stages');
  H.D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role) VALUES(?,?,?,?,?,?)')
    .run('OP-TA', _st.NUM.LOAD, '2026-12-20T10:00:00Z', '2026-12-20T10:00:00Z', 'ops1', 'operations');

  const ck = 'c' + H.sess(H.user('transfer_a', 'portal', { party: 'CD-TA', perms: JSON.stringify({ owner: true, request: true, accounts: true }) }));
  const ckB = 'c' + H.sess(H.user('transfer_b', 'portal', { party: 'CD-TB', perms: JSON.stringify({ owner: true, request: true, accounts: true }) }));
  const post = (path, body, cookie) => H.call('POST', path, { cookie: cookie || ck, body, headers: { 'content-length': String(Buffer.byteLength(JSON.stringify(body || {}))) } });

  // ١) العميل يطلب تحويلة ويشوف السعر الجديد والفرق
  const rq = await post('/api/portal/shipments/OP-TA/diversion', { to_place: 'طنطا', km_added: 40, note: 'مصنع تاني' });
  N.ok(rq.status === 200, 'العميل يقدر يطلب تحويلة من بوابته', rq.status + ' ' + rq.body.slice(0, 200));
  const dv = (rq.json || {}).diversion || {};
  N.ok(!!dv.id, 'طلب التحويلة اتسجل برقم', JSON.stringify(dv).slice(0, 200));
  N.ok(String(dv.old_to || '') === 'الإسكندرية' && String(dv.new_to || '') === 'طنطا', 'العميل شايف الوجهة القديمة والجديدة', JSON.stringify({ o: dv.old_to, n: dv.new_to }));
  N.ok(!dv.ok_client, 'العميل لسه مأكدش', JSON.stringify(dv.ok_client || null));

  // ٢) مفيش تنفيذ قبل تأكيد العميل
  const _row = (dv.id ? H.D.db.prepare('SELECT ok_ops,ok_owner,ok_client,status FROM op_diversions WHERE id=?').get(dv.id) : null) || {};
  N.ok(!_row.ok_client, 'العميل لسه مأكدش على السعر الجديد', JSON.stringify(_row));
  N.ok(!(_row.ok_client && _row.ok_owner && _row.ok_ops), 'التحويلة مش مكتملة التأكيدات قبل تأكيد العميل', JSON.stringify(_row));
  const opBefore = H.D.db.prepare('SELECT to_place FROM offers WHERE code=?').get('OF-TA') || {};
  N.ok(String(opBefore.to_place || '') === 'الإسكندرية', 'وجهة النقلة مااتغيرتش قبل التأكيدات', opBefore.to_place);

  // ٢ب) التسعير بيتحط من المسعّر، والعميل بيشوف السعر الجديد قبل ما يأكد
  const TDm = N.req('tripdiversion');
  TDm.price(dv.id, { c_amount: 2500, s_amount: 1800, note: '٤٠ كم زيادة', u: { username: 'pricer1', role: 'accountant' } });
  const open = TDm.view(TDm.openOf('OP-TA')) || {};
  N.ok(Number(open.c_amount) === 2500, 'السعر الجديد ظاهر في الطلب اللي العميل بيشوفه قبل الموافقة', JSON.stringify({ c: open.c_amount }));
  N.ok(!open.ok_client, 'والسعر معروض قبل تأكيده', JSON.stringify(open.ok_client || null));

  // ٣) العميل يأكد
  const cf = await post('/api/portal/shipments/OP-TA/diversion/confirm', {});
  N.ok(cf.status === 200, 'تأكيد العميل من البوابة ٢٠٠', cf.status + ' ' + cf.body.slice(0, 200));
  const stamp = ((dv.id ? H.D.db.prepare('SELECT ok_client FROM op_diversions WHERE id=?').get(dv.id) : null) || {}).ok_client;
  N.ok(!!stamp && /@/.test(String(stamp)), 'تأكيد العميل متسجل بالاسم والوقت', stamp);
  N.ok(H.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='diversion_confirm_client'").get().c === 1, 'التأكيد مسجّل في التدقيق');

  // ٤) التأكيد التاني idempotent + عميل تاني ٤٠٤
  const cf2 = await post('/api/portal/shipments/OP-TA/diversion/confirm', {});
  const stamp2 = ((dv.id ? H.D.db.prepare('SELECT ok_client FROM op_diversions WHERE id=?').get(dv.id) : null) || {}).ok_client;
  N.ok(cf2.status === 200 && stamp2 === stamp, 'التأكيد التاني مابيغيّرش حاجة', JSON.stringify({ s: cf2.status, same: stamp2 === stamp }));
  const other = await post('/api/portal/shipments/OP-TA/diversion/confirm', {}, ckB);
  N.ok(other.status === 404, 'نقلة عميل تاني ⇒ ٤٠٤', other.status + ' ' + other.body.slice(0, 160));

  N.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
