'use strict';
// ============================================================================
// test/paysched-one-base-3-schedule.behavior.test.js — PAYSCHED-ONE-BASE (٣/٥)
//   المسار: جدول السداد نفسه — paysched.schedule.
//   الأساس الواحد = إجمالي العميل شامل الإداري (١٠٬٣٠٠) ⇒ ١٠٣٠ / ٥١٥٠ / ٤١٢٠ والمجموع ١٠٬٣٠٠ بالظبط
//   (آخر بند بيمسك فرق التقريب). الأب كان بيحسب على ١٠٬٠٠٠ ⇒ ١٠٠٠ / ٥٠٠٠ / ٤٠٠٠.
//   التيست مش من قلم وكيل الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('psb3');
const D = H.D;
const K = require('../compute');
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
const comp = K.computeAll();
const op = comp.maps.ops.get(one.op);
const sch = PS.schedule(op);
const parts = (sch && (sch.parts || sch.rows)) || [];
const amt = (i) => +((parts[i] || {}).amount || 0);

H.ok(!!sch, '١) جدول السداد اتحسب', !!sch);
H.ok(!!sch && +sch.total === 10300, '٢) ★ إجمالي الجدول = ١٠٬٣٠٠ (السعر + الإداري)', sch && sch.total);
H.ok(parts.length === 3, '٣) الجدول ٣ بنود', parts.length);
H.ok(amt(0) === 1030, '٤) ★ بند العربون = ١٠٣٠', amt(0));
H.ok(amt(1) === 5150, '٥) ★ بند التحميل = ٥١٥٠', amt(1));
H.ok(amt(2) === 4120, '٦) ★ بند التفريغ = ٤١٢٠', amt(2));
H.ok(Math.abs(amt(0) + amt(1) + amt(2) - 10300) < 0.005, '٧) مجموع البنود = ١٠٬٣٠٠ بالظبط', amt(0) + amt(1) + amt(2));
H.ok(amt(0) !== 1000 && amt(1) !== 5000 && amt(2) !== 4000, '٨) مش ١٠٠٠/٥٠٠٠/٤٠٠٠ (الأساس القديم)', [amt(0), amt(1), amt(2)]);

// سيناريو ٣ عربيات: الأساس بيتضاعف (٦١٨٠٠ ⇒ ٦١٨٠/٣٠٩٠٠/٢٤٧٢٠)
const three = FX.buildFullMoneyTrip({ tag: 'B', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
const sch2 = PS.schedule(K.computeAll().maps.ops.get(three.operation));
const p2 = (sch2 && (sch2.parts || sch2.rows)) || [];
H.ok(!!sch2 && +sch2.total === 61800, '٩) سيناريو ٣ عربيات: الإجمالي ٦١٨٠٠', sch2 && sch2.total);
H.ok(+((p2[0] || {}).amount || 0) === 6180, '١٠) سيناريو ٣ عربيات: العربون ٦١٨٠', (p2[0] || {}).amount);

FX.cleanupAll();
H.done('PAYSCHED-ONE-BASE-3');
