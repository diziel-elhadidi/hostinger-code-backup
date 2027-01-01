'use strict';
// ============================================================================
// test/DEF-091-driver-accept-gate.test.cjs — DEF-091 (٣١ ديسمبر ٢٠٢٦) · DRIVER-ACCEPT-NOT-IN-BUNDLE
//   البند: «قبول السائق (driver.js:96 → opsaccept.js:199) صفر في باندل الشريك».
//   الدليل على السيرفر: نقلة طرف تالت ⇒ بعد موافقة المالك السواق بيقبل من الحالة
//   pending_driver بس · سواق تاني بيترفض ٤٠٣ · قبول قبل موافقة المالك ٤٠٠ ·
//   الرفض من غير سبب ٤٠٠ · والرفض بسبب بيقفل النقلة rejected_driver · وكل قرار في سجل التدقيق.
// ============================================================================
const H = require('./_evharness').boot('def091-driver');
const OA = require('../opsaccept');
const WAIT = 'بانتظار موافقة المورد على السعر';

const seed = (op, extra) => {
  H.ins('operations', Object.assign({ code: op, offer: 'OF-9', client: 'CL-9', truck: 'TK-9', driver: 'DR-9', status: 'جاري التنفيذ', from_place: 'القاهرة', to_place: 'أسيوط', price_mode: WAIT, client_ok: 'موافق', client_ok_at: H.D.now() }, extra || {}));
  H.D.bump && H.D.bump();
};
const row = (op) => H.D.db.prepare('SELECT * FROM operations WHERE code=?').get(op);

(async () => {
  H.ins('parties', { code: 'OW-9', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-9', name: 'عميل النقلة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('trucks', { code: 'TK-9', plate: 'ط ت ٩٩٩', owner1: 'OW-9', status: 'نشط', approval: 'معتمد' });
  H.ins('drivers', { code: 'DR-9', name: 'سواق النقلة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-9', client: 'CL-9', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', created_at: H.D.now() });
  seed('OP-D1');

  // ١) قبل موافقة المالك: السواق ما يقدرش يقبل
  let e0 = null;
  try { OA.decideDriver({ username: 'drv1', name: 'سواق' }, 'DR-9', 'OP-D1', true, null); } catch (e) { e0 = e; }
  H.ok(!!e0 && e0.status === 400 && /انتظار موافقة المالك/.test(String(e0.message)), '١) قبول السواق قبل موافقة المالك مرفوض ٤٠٠ برسالة صريحة', e0 ? e0.status + ' ' + e0.message : 'عدّى!');

  // ٢) موافقة المالك أولاً
  let eO = null; try { OA.decideOwner({ username: 'own1', name: 'مالك' }, 'OW-9', 'OP-D1', true, null); } catch (e) { eO = e; }
  H.ok(!eO && OA.stateOf(row('OP-D1')) === 'pending_driver', '٢) بعد موافقة المالك النقلة بانتظار قبول السواق', eO ? eO.message : OA.stateOf(row('OP-D1')));

  // ٣) سواق مش بتاع النقلة
  let e1 = null;
  try { OA.decideDriver({ username: 'drv2', name: 'سواق تاني' }, 'DR-8', 'OP-D1', true, null); } catch (e) { e1 = e; }
  H.ok(!!e1 && e1.status === 403, '٣) سواق تاني بيترفض ٤٠٣ «هذه الرحلة ليست عليك»', e1 ? e1.status + ' ' + e1.message : 'عدّى!');

  // ٤) القبول الصح
  let r2 = null, e2 = null;
  try { r2 = OA.decideDriver({ username: 'drv1', name: 'سواق النقلة' }, 'DR-9', 'OP-D1', true, null); } catch (e) { e2 = e; }
  H.ok(!e2, '٤) قبول السواق عدّى من غير خطأ', e2 && (e2.status + ' ' + e2.message));
  H.ok(String(row('OP-D1').driver_ok || '') === 'نعم', '٥) driver_ok بقى «نعم» على الصف', row('OP-D1').driver_ok);
  H.ok(!!row('OP-D1').driver_ok_at, '٦) وقت القبول متسجل', row('OP-D1').driver_ok_at);
  H.ok(r2 && r2.state === 'accepted' && OA.stateOf(row('OP-D1')) === 'accepted', '٧) الحالة بقت «مقبولة» بعد قبول السواق', r2 && r2.state);
  const aud = H.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='op_driver_accept' AND code='OP-D1'").get();
  H.ok(Number(aud && aud.c) >= 1, '٨) القبول متسجل في سجل التدقيق (op_driver_accept)', aud && aud.c);

  // ٥) مسار الرفض
  seed('OP-D2');
  try { OA.decideOwner({ username: 'own1', name: 'مالك' }, 'OW-9', 'OP-D2', true, null); } catch (e) {}
  let e3 = null;
  try { OA.decideDriver({ username: 'drv1', name: 'سواق' }, 'DR-9', 'OP-D2', false, ''); } catch (e) { e3 = e; }
  H.ok(!!e3 && e3.status === 400 && /سبب الرفض/.test(String(e3.message)), '٩) رفض من غير سبب مرفوض ٤٠٠', e3 ? e3.status + ' ' + e3.message : 'عدّى!');
  let e4 = null;
  try { OA.decideDriver({ username: 'drv1', name: 'سواق' }, 'DR-9', 'OP-D2', false, 'العربية في الصيانة'); } catch (e) { e4 = e; }
  H.ok(!e4 && OA.stateOf(row('OP-D2')) === 'rejected_driver', '١٠) رفض بسبب بيقفل النقلة rejected_driver', e4 ? e4.message : OA.stateOf(row('OP-D2')));
  H.ok(/الصيانة/.test(String(row('OP-D2').cancel_reason || '')), '١١) سبب الرفض متخزن على النقلة', row('OP-D2').cancel_reason);

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
