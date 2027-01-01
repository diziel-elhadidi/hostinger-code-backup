'use strict';
// ============================================================================
// test/DEF-090-owner-accept-gate.test.cjs — DEF-090 (٣١ ديسمبر ٢٠٢٦) · بند TRIP-03
//   البند: «قبول المالك للنقلة — الكود موجود بس مفيش إثبات» (opsaccept.js:179 +
//   assignmentgates need(o,'owner')).
//   الدليل: نقلة على عربية مالك (طرف تالت) في وضع «بانتظار موافقة المورد على السعر»:
//   الحالة بتبدأ pending_owner · المالك ب يوافق ⇒ owner_ok=نعم والحالة pending_driver ·
//   الموافقة التانية بترفض ٤٠٠ · مالك تاني على عربية مش عربيته بيترفض ٤٠٣ ·
//   والموافقة بتتسجل في سجل التدقيق.
// ============================================================================
const H = require('./_evharness').boot('def090-owner');
const OA = require('../opsaccept');

const SEED = () => {
  H.ins('parties', { code: 'OW-9', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'OW-8', name: 'مالك تاني', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-9', name: 'عميل النقلة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('trucks', { code: 'TK-9', plate: 'ط ت ٩٩٩', owner1: 'OW-9', status: 'نشط', approval: 'معتمد' });
  H.ins('drivers', { code: 'DR-9', name: 'سواق النقلة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-9', client: 'CL-9', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', created_at: H.D.now() });
  H.ins('operations', { code: 'OP-9', offer: 'OF-9', client: 'CL-9', truck: 'TK-9', driver: 'DR-9', status: 'جاري التنفيذ', from_place: 'القاهرة', to_place: 'أسيوط', price_mode: 'بانتظار موافقة المورد على السعر', client_ok: 'موافق', client_ok_at: H.D.now(), client_ok_by: 'CL-9' });
  H.D.bump && H.D.bump();
};
const row = () => H.D.getRow ? H.D.getRow('operations', 'OP-9') : H.D.db.prepare("SELECT * FROM operations WHERE code='OP-9'").get();

(async () => {
  SEED();
  H.ok(OA.stateOf(row()) === 'pending_owner', '١) النقلة بتبدأ «بانتظار موافقة المالك»', OA.stateOf(row()));

  let e1 = null, r1 = null;
  try { r1 = OA.decideOwner({ username: 'own1', name: 'مالك العربية' }, 'OW-9', 'OP-9', true, null); } catch (e) { e1 = e; }
  H.ok(!e1, '٢) موافقة المالك عدّت من غير خطأ', e1 && (e1.status + ' ' + e1.message));
  H.ok(String(row().owner_ok || '') === 'نعم', '٣) owner_ok بقى «نعم» على الصف', row().owner_ok);
  H.ok(!!row().owner_ok_at, '٤) وقت الموافقة متسجل', row().owner_ok_at);
  H.ok(r1 && r1.state === 'pending_driver', '٥) بعد موافقة المالك الحالة بقت «بانتظار قبول السواق»', r1 && r1.state);
  H.ok(OA.stateOf(row()) === 'pending_driver', '٦) stateOf بيقرا نفس الحالة', OA.stateOf(row()));

  let e2 = null;
  try { OA.decideOwner({ username: 'own1', name: 'مالك العربية' }, 'OW-9', 'OP-9', true, null); } catch (e) { e2 = e; }
  H.ok(!!e2 && e2.status === 400, '٧) موافقة تانية مرفوضة ٤٠٠ (مفيش اعتماد مكرر)', e2 ? e2.status + ' ' + e2.message : 'عدّت!');

  H.ins('operations', { code: 'OP-8', offer: 'OF-9', client: 'CL-9', truck: 'TK-9', driver: 'DR-9', status: 'جاري التنفيذ', price_mode: 'بانتظار موافقة المورد على السعر', client_ok: 'موافق', client_ok_at: H.D.now() });
  H.D.bump && H.D.bump();
  let e3 = null;
  try { OA.decideOwner({ username: 'own2', name: 'مالك تاني' }, 'OW-8', 'OP-8', true, null); } catch (e) { e3 = e; }
  H.ok(!!e3 && e3.status === 403, '٨) مالك مش صاحب العربية بيترفض ٤٠٣', e3 ? e3.status + ' ' + e3.message : 'عدّى!');

  const aud = H.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='op_owner_ok' AND code='OP-9'").get();
  H.ok(Number(aud && aud.c) >= 1, '٩) الموافقة متسجلة في سجل التدقيق (op_owner_ok)', aud && aud.c);

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
