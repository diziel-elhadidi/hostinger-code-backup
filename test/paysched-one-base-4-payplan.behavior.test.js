'use strict';
// ============================================================================
// test/paysched-one-base-4-payplan.behavior.test.js — PAYSCHED-ONE-BASE (٤/٥)
//   المسار: خطة السداد على النقلة — payplan.planFor.
//   الإصلاح: الأساس من compute (إجمالي العميل شامل الإداري) ⇒ 1030/5150/4120 ومجموع 10300،
//   ومن غير أساس ⇒ 409 برسالة بدل جدول أصفار.
//   الأب: 0/0/0 (أصفار) على نفس النقلة. التيست مش من قلم وكيل الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('psb4');
const D = H.D;
const K = require('../compute');
const PP = require('../payplan');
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
K.computeAll();
let plan = null, err = null;
try { plan = PP.planFor(one.op); } catch (e) { err = e; }
H.ok(!err && Array.isArray(plan) && plan.length === 3, '١) الخطة اتولدت بـ٣ دفعات', err ? err.message : (plan && plan.length));
const amt = (i) => +((plan || [])[i] || {}).amount || 0;
H.ok(amt(0) === 1030, '٢) ★ دفعة العربون = ١٠٣٠', amt(0));
H.ok(amt(1) === 5150, '٣) ★ دفعة عند الوصول = ٥١٥٠', amt(1));
H.ok(amt(2) === 4120, '٤) ★ دفعة قبل التفريغ = ٤١٢٠', amt(2));
H.ok(Math.abs(amt(0) + amt(1) + amt(2) - 10300) < 0.005, '٥) مجموع الخطة = ١٠٬٣٠٠', amt(0) + amt(1) + amt(2));
H.ok(amt(0) > 0 && amt(1) > 0 && amt(2) > 0, '٦) مفيش دفعة بصفر', [amt(0), amt(1), amt(2)]);

H.ins('offers', { code: 'OF-NOBASE', client: 'CL1-A', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', date: '2026-12-20', created_at: D.now() });
H.ins('operations', { code: 'OP-NOBASE', offer: 'OF-NOBASE', truck: 'TR1-A', driver: 'DR1-A', supplier_snap: 'SP1-A', status: 'مقفلة مالياً', approval: 'معتمد', settled: 'نعم', start_date: '2026-12-20', created_at: D.now() });
D.bump(); K.computeAll();
let e2 = null, p2 = null;
try { p2 = PP.planFor('OP-NOBASE'); } catch (e) { e2 = e; }
H.ok(!!e2 && (e2.status === 409 || /أساس/.test(String(e2.message))), '٧) نقلة من غير أساس ⇒ ٤٠٩ برسالة', e2 ? [e2.status, String(e2.message).slice(0, 60)] : (p2 && p2.length));

FX.cleanupAll();
H.done('PAYSCHED-ONE-BASE-4');
