'use strict';
// ============================================================================
// test/fixtures/full-money-trip.js — «النقلة المالية الكاملة» في فيكستشر واحد
//
// الاستخدام:
//   const FX = require('./fixtures/full-money-trip').setup(H);   // H من _evharness
//   const t = FX.buildFullMoneyTrip({ tag: 'A', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
//   ... قياس ...
//   FX.cleanup(t);      // أو FX.cleanupAll() قبل H.done()
//
// الحالة اللي بيبنيها: عميل + مورد + مالك + وكيل + عربية + سواق + عرض معتمد بسعر
// (priceapprove.approve الحقيقي) + نقلة «مقفلة مالياً» + POD + عمولة غير صفرية + بوليصة
// + دفعة بوليصى + قيد سداد في الدفتر. كل الكتابة بـH.ins (SQL مباشر) وبعدها D.bump() مرة
// واحدة — درس الكاش: أي كتابة مباشرة من غير bump بتخلي computeAll يرجّع موديل قديم.
// ============================================================================
let H = null, D = null;
const made = [];

function setup(h) { H = h; D = h.D; return api; }

function buildFullMoneyTrip(opts) {
  if (!H) throw new Error('full-money-trip: نادي setup(H) الأول');
  opts = opts || {};
  const tag = String(opts.tag || 'F1');
  const approval = String(opts.approval || 'معتمد');
  const settled = opts.settled === undefined ? 'نعم' : opts.settled;
  const isTest = opts.is_test ? 1 : 0;
  const cur = String(opts.currency || 'EGP');
  const now = D.now();
  const day = '2026-12-20', day2 = '2026-12-21';

  const c = {
    client: 'CL-' + tag, supplier: 'SP-' + tag, owner: 'OW-' + tag, agent: 'AG-' + tag,
    truck: 'TR-' + tag, driver: 'DR-' + tag, offer: 'OF-' + tag, operation: 'OP-' + tag,
    bol: 'BOL-' + tag, ledger: 'LG-' + tag,
  };

  H.ins('parties', { code: c.client, type: 'عميل مباشر', name: 'عميل ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, credit_limit: 1000000, is_test: isTest, created_at: now });
  H.ins('parties', { code: c.supplier, type: 'مورد', name: 'مورد ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, is_test: isTest, created_at: now });
  H.ins('parties', { code: c.owner, type: 'مالك فرد', name: 'مالك ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, is_test: isTest, created_at: now });
  H.ins('parties', { code: c.agent, type: 'بروكر', name: 'وكيل ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, is_test: isTest, created_at: now });

  H.ins('trucks', { code: c.truck, head_plate: 'ط ' + tag, type: 'قلاب', status: 'نشط', supplier: c.supplier, owner1: c.owner, is_test: isTest, created_at: now });
  H.ins('drivers', { code: c.driver, name: 'سواق ' + tag, status: 'نشط', is_test: isTest, created_at: now });

  H.ins('offers', {
    code: c.offer, client: c.client, status: 'تم الاتفاق', approval: 'معتمد',
    price: 20000, currency: cur, trucks_needed: 1, market: 'نعم',
    from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد',
    agent_code: c.agent, agent_pct: 2, date: day, is_test: isTest, created_at: now,
  });

  // عرض معتمد بالسعر — بمسار المنتج نفسه (priceapprove.approve)
  const u = H.user('u_ppm_' + tag, 'acc_mgr', { is_test: 0 });
  const uRow = D.db.prepare('SELECT * FROM users WHERE id=?').get(u);
  const PA = require('../../priceapprove');
  PA.approve(c.offer, uRow, 'فيكستشر');

  H.ins('operations', {
    code: c.operation, offer: c.offer, truck: c.truck, driver: c.driver,
    supplier_snap: c.supplier, owner1_snap: c.owner,
    c_rate: 20000, s_rate: 15000, c_cur: cur, s_cur: cur, commission_pct: 2,
    status: 'مقفلة مالياً', approval: approval, settled: settled,
    start_date: day, delivery_date: day2, is_test: isTest, created_at: now,
  });

  // إثبات التسليم (POD) — بوابة استحقاق المورد
  H.ins('attachments', { entity: 'operations', ref_code: c.operation, kind: 'إثبات تسليم (POD)', name: 'pod.jpg', stored: 'x', size: 1, is_test: isTest, created_at: now });

  // بوليصة سارية + دفعة بوليصى مربوطة
  const bolId = H.ins('bols', { bol_no: c.bol, seal_no: 'S-' + tag, verify_code: 'V-' + tag, op_code: c.operation, status: 'valid', snapshot: '{}', issued_by: 'fixture', issued_at: now, is_test: isTest, created_at: now });
  H.ins('bol_payments', { bol_id: bolId, operation: c.operation, amount: 5000, fee: 0, cur: cur, status: 'مدفوعة', ref: 'PAY-' + tag, paid_at: now, created_by: 'fixture', is_test: isTest, created_at: now });

  // قيد سداد مربوط بالنقلة (سطر «سداد» في كشف المورد)
  H.ins('ledger', { code: c.ledger, date: day2, type: 'سداد لمورد', party: c.supplier, operation: c.operation, net: 5000, currency: cur, method: 'تحويل بنكي', review: 'معتمد', is_test: isTest, created_at: now });
  // قيد سداد على حساب المالك (كشف الشريك)
  H.ins('ledger', { code: c.ledger + '-OW', date: day2, type: 'سداد لمورد', party: c.owner, operation: c.operation, net: 3000, currency: cur, method: 'تحويل بنكي', review: 'معتمد', is_test: isTest, created_at: now });

  D.bump();   // درس الكاش: أي كتابة مباشرة لازم bump قبل أي computeAll

  const out = Object.assign({ tag: tag, opts: { approval, settled, is_test: isTest, currency: cur } }, c);
  made.push(out);
  return out;
}

function cleanup(t) {
  if (!t) return;
  const del = (tbl, col, val) => { try { D.db.prepare('DELETE FROM ' + tbl + ' WHERE ' + col + '=?').run(val); } catch (e) { } };
  del('ledger', 'code', t.ledger);
  del('bol_payments', 'operation', t.operation);
  del('bols', 'op_code', t.operation);
  del('attachments', 'ref_code', t.operation);
  del('offer_price_approvals', 'offer', t.offer);
  del('operations', 'code', t.operation);
  del('offers', 'code', t.offer);
  del('trucks', 'code', t.truck);
  del('drivers', 'code', t.driver);
  for (const p of [t.client, t.supplier, t.owner, t.agent]) del('parties', 'code', p);
  try { D.db.prepare("DELETE FROM users WHERE username LIKE 'u_ppm_%'").run(); } catch (e) { }
  D.bump();
}

function cleanupAll() { while (made.length) cleanup(made.pop()); }

const api = { buildFullMoneyTrip, cleanup, cleanupAll, setup };
module.exports = api;
