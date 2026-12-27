'use strict';
// ============================================================================
// test/paysched-one-base-1-move.behavior.test.js — PAYSCHED-ONE-BASE (١/٥)
//   المسار: «المطلوب قبل التحرك… نصيب العربون وحده» (paygate.js:158-165، requiredMove).
//   العيب: كان بيحسب على client_price (١٠٬٠٠٠) بدل الأساس الواحد (إجمالي العميل شامل
//   الإداري ١٠٬٣٠٠) ⇒ البوابة بتطلب ١٠٠٠ بدل ١٠٣٠ قبل التحرك.
//   الحالة الأساسية: **عربية واحدة · c_rate=10000 · unit='عربية'** ⇒ 1030 / 6180 / 10300.
//   وسيناريو تاني (٣ عربيات) يثبت إن الأساس بيتضاعف صح.
//   التيست مش من قلم وكيل الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('psb1');
const D = H.D;
const K = require('../compute');
const PG = require('../paygate');
const PS = require('../paysched');
const FX = require('./fixtures/full-money-trip').setup(H);

// ---- حالة عربية واحدة: عرض ١٠٬٠٠٠ + إداري ٣٪ = ١٠٬٣٠٠ ----
function oneTruck(tag) {
  const now = D.now(), day = '2026-12-20';
  const c = { client: 'CL1-' + tag, supplier: 'SP1-' + tag, truck: 'TR1-' + tag, driver: 'DR1-' + tag, offer: 'OF1-' + tag, op: 'OP1-' + tag };
  H.ins('parties', { code: c.client, type: 'عميل مباشر', name: 'عميل ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, credit_limit: 1000000, created_at: now });
  H.ins('parties', { code: c.supplier, type: 'مورد', name: 'مورد ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, created_at: now });
  H.ins('trucks', { code: c.truck, head_plate: 'ط ' + tag, type: 'قلاب', status: 'نشط', supplier: c.supplier, created_at: now });
  H.ins('drivers', { code: c.driver, name: 'سواق ' + tag, status: 'نشط', created_at: now });
  H.ins('offers', { code: c.offer, client: c.client, status: 'تم الاتفاق', approval: 'معتمد', price: 10000, unit: 'عربية', basis: 'للنقلة', trucks_needed: 1, market: 'نعم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', date: day, created_at: now });
  const u = H.user('u_psb_' + tag, 'acc_mgr', { is_test: 0 });
  require('../priceapprove').approve(c.offer, D.db.prepare('SELECT * FROM users WHERE id=?').get(u), 'فيكستشر');
  H.ins('operations', { code: c.op, offer: c.offer, truck: c.truck, driver: c.driver, supplier_snap: c.supplier, c_rate: 10000, s_rate: 7500, c_cur: 'EGP', s_cur: 'EGP', unit: 'عربية', commission_pct: 0, status: 'مقفلة مالياً', approval: 'معتمد', settled: 'نعم', start_date: day, created_at: now });
  H.ins('attachments', { entity: 'operations', ref_code: c.op, kind: 'إثبات تسليم (POD)', name: 'pod.jpg', stored: 'x', size: 1, created_at: now });
  D.bump();
  return c;
}

const one = oneTruck('A');
const comp1 = K.computeAll();
const op1 = comp1.maps.ops.get(one.op);
const sch1 = PS.schedule(op1);
const parts1 = (sch1 && (sch1.parts || sch1.rows)) || [];

H.ok(!!op1, '١) النقلة (عربية واحدة) في المحسوب', !!op1);
H.ok(!!sch1 && +sch1.total === 10300, '٢) أساس جدول السداد = ١٠٬٣٠٠ (السعر + الإداري ٣٪)', sch1 && sch1.total);
H.ok(parts1.length === 3 && +parts1[0].amount === 1030, '٣) نصيب العربون = ١٠٣٠', parts1[0] && parts1[0].amount);

const mv = PG.requiredMove(comp1, one.op);
H.ok(+mv === 1030, '٤) ★ المطلوب قبل التحرك = ١٠٣٠ (مش ١٠٠٠)', mv);

const req = PG.required(comp1, one.op);
H.ok(+req === 6180, '٥) ★ المستحق عند التحميل = ٦١٨٠ (٦٠٪ من ١٠٬٣٠٠)', req);

H.ok(!!parts1[0] && Math.abs(+mv - (+parts1[0].amount || 0)) < 0.005, '٦) بوابة التحرك = نصيب العربون من الجدول (مفيش حسابين)', [mv, parts1[0] && parts1[0].amount]);

// ---- سيناريو ٣ عربيات: الأساس بيتضاعف صح ----
const three = FX.buildFullMoneyTrip({ tag: 'B', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
const comp2 = K.computeAll();
const sch2 = PS.schedule(comp2.maps.ops.get(three.operation));
H.ok(!!sch2 && +sch2.total === 61800, '٧) سيناريو ٣ عربيات: الأساس ٦١٨٠٠', sch2 && sch2.total);
H.ok(+PG.requiredMove(comp2, three.operation) === 6180, '٨) سيناريو ٣ عربيات: العربون ٦١٨٠ (١٠٪ من ٦١٨٠٠)', PG.requiredMove(comp2, three.operation));

FX.cleanupAll();
H.done('PAYSCHED-ONE-BASE-1');
