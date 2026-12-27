'use strict';
// ============================================================================
// test/paysched-one-base-2-load.behavior.test.js — PAYSCHED-ONE-BASE (٢/٥)
//   المسار: «المستحق عند التحميل» — paygate.required (paygate.js:76-82): بيجمع نصيب
//   العربون + نصيب التحميل (p[0]+p[1]) على الأساس الواحد (إجمالي العميل شامل الإداري).
//   الحالة الأساسية: عربية واحدة · c_rate=10000 · unit='عربية' ⇒ أساس ١٠٬٣٠٠ والمستحق ٦١٨٠.
//   الأب كان بيطلب ٦٠٠٠ (٦٠٪ من ١٠٬٠٠٠). التيست مش من قلم وكيل الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('psb2');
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
const comp = K.computeAll();
const sch = PS.schedule(comp.maps.ops.get(one.op));
const parts = (sch && (sch.parts || sch.rows)) || [];
const p0 = parts[0] || {}, p1 = parts[1] || {};

H.ok(parts.length === 3, '١) جدول السداد ٣ بنود', parts.length);
H.ok(!!sch && +sch.total === 10300, '٢) الأساس ١٠٬٣٠٠', sch && sch.total);
const req = PG.required(comp, one.op);
H.ok(+req === 6180, '٣) ★ المستحق عند التحميل = ٦١٨٠ (٦٠٪ من ١٠٬٣٠٠)', req);
H.ok(!!p0.amount && !!p1.amount && Math.abs((+p0.amount) + (+p1.amount) - (+req || 0)) < 0.005, '٤) المستحق = عربون + تحميل من نفس الجدول', [(+p0.amount || 0) + (+p1.amount || 0), req]);
H.ok(+req !== 6000, '٥) مش ٦٠٠٠ (٦٠٪ من السعر من غير الإداري)', req);
H.ok(Math.abs(+req - (+PG.requiredMove(comp, one.op) + (+p1.amount || 0))) < 0.005, '٦) المستحق = بوابة التحرك + نصيب التحميل', [req, PG.requiredMove(comp, one.op)]);

// سيناريو ٣ عربيات: ٦٠٪ من ٦١٨٠٠ = ٣٧٠٨٠
const three = FX.buildFullMoneyTrip({ tag: 'B', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
const comp2 = K.computeAll();
H.ok(+PG.required(comp2, three.operation) === 37080, '٧) سيناريو ٣ عربيات: المستحق ٣٧٠٨٠', PG.required(comp2, three.operation));

FX.cleanupAll();
H.done('PAYSCHED-ONE-BASE-2');
