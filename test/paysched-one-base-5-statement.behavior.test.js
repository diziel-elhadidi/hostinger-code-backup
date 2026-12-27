'use strict';
// ============================================================================
// test/paysched-one-base-5-statement.behavior.test.js — PAYSCHED-ONE-BASE (٥/٥)
//   المسار: كشف العميل والدفع أونلاين — بول.js buildSnapshot (money.client_prevat) ثم
//   easykash.milestoneDue بنفس اللي clientDuesFor بيعمله (portal.js:419-432: total من
//   snapshot.money.client_prevat، والمستحق = milestoneDue(total, paid)).
//   الإصلاح: العميل بيشوف ١٠٬٣٠٠ ومستحقاته ١٠٣٠ / ٦١٨٠ — الأب ١٠٬٠٠٠ و١٠٠٠ / ٦٠٠٠.
//   التيست مش من قلم وكيل الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('psb5');
const D = H.D;
const K = require('../compute');
const BOL = require('../bol');
const EK = require('../easykash');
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

const snap = BOL.buildSnapshot(op, {});
H.ok(!!snap && !!snap.money, '١) لقطة البوليصة اتبنت', !!snap);
const prevat = snap && snap.money ? +snap.money.client_prevat : null;
H.ok(prevat === 10300, '٢) ★ إجمالي العميل قبل الضريبة في البوليصة = ١٠٬٣٠٠ (شامل الإداري)', prevat);

const total = prevat;
const due = (m) => +EK.milestoneDue({ total, paidTotal: 0, milestone: m });
H.ok(due('deposit') === 1030, '٣) ★ العربون اللي العميل بيشوفه = ١٠٣٠', due('deposit'));
H.ok(due('half') === 6180, '٤) ★ التحميل التراكمي = ٦١٨٠', due('half'));
H.ok(due('balance') === 10300, '٥) ★ الباقي التراكمي = ١٠٬٣٠٠', due('balance'));
H.ok(due('deposit') !== 1000 && due('half') !== 6000, '٦) مش ١٠٠٠/٦٠٠٠ (الأساس القديم)', [due('deposit'), due('half')]);

// سيناريو ٣ عربيات: ٦١٨٠٠ ⇒ ٦١٨٠ / ٣٧٠٨٠
const three = FX.buildFullMoneyTrip({ tag: 'B', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
const snap2 = BOL.buildSnapshot(K.computeAll().maps.ops.get(three.operation), {});
const prevat2 = snap2 && snap2.money ? +snap2.money.client_prevat : null;
H.ok(prevat2 === 61800, '٧) سيناريو ٣ عربيات: إجمالي العميل ٦١٨٠٠', prevat2);
H.ok(+EK.milestoneDue({ total: prevat2, paidTotal: 0, milestone: 'deposit' }) === 6180, '٨) سيناريو ٣ عربيات: العربون ٦١٨٠', prevat2 && EK.milestoneDue({ total: prevat2, paidTotal: 0, milestone: 'deposit' }));

FX.cleanupAll();
H.done('PAYSCHED-ONE-BASE-5');
