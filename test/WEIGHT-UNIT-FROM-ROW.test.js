'use strict';
// ============================================================================
// WEIGHT-UNIT-FROM-ROW (البند ٤٠٥٩) — الوزن للعميل بوحدة مخزّنة على الصف
// ----------------------------------------------------------------------------
// العيب: العميل بيشوف وزن غلط.
//   • `clientStageRead` (portal.js) كان بياخد `operations.qty_plan` ويحطه في `weight_kg` زي ما هو —
//     وqty_plan بيتخزن بوحدة الحساب (طن/وحدة/يوم)، فـ٢٠ طن كانت تظهر «٢٠ كجم».
//   • كارت النقلة كان بيضرب ×١٠٠٠ بلا شرط (اتصلح في c3224068).
// القاعدة: الوحدة تتحسم من **صف مخزّن** (`operations.calc` ⇒ meta.CALC_UNIT)، مش من اسم الحقل.
// التيست بيمشي على مسار البورتال الحقيقي (GET /api/portal/shipment/<code>) بحساب عميل.
// node test/WEIGHT-UNIT-FROM-ROW.test.js
// ============================================================================
const H = require('./_evharness').boot('weight-unit-row');
const D = H.D;

let pass = 0, fail = 0;
const fmt = (v) => { try { return (v && typeof v === 'object') ? JSON.stringify(v) : String(v); } catch (e) { return '[?]'; } };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + fmt(x).slice(0, 260) : '')); } };
const today = new Date().toISOString().slice(0, 10);

// العميل على النقلة في الكومبيوت بييجي من العرض (offer.client) مش من عمود النقلة — فكل نقلة ليها عرض.
function seedOp(code, extra) {
  const off = 'ORD-' + code;
  H.ins('offers', { code: off, client: 'P-WT', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, created_at: new Date().toISOString(), is_test: 0 });
  H.ins('operations', Object.assign({ code, offer: off, client: 'P-WT', status: 'في الطريق', approval: 'معتمد', client_ok: 'موافق', start_date: today, is_test: 0 }, extra || {}));
  try { D.bump(); } catch (e) {}
}

(async () => {
  H.ins('parties', { code: 'P-WT', name: 'عميل الوزن', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, is_test: 0 });
  const tok = H.sess(H.user('portal_wt', 'portal', { party: 'P-WT' }));

  // ١) حساب بالوزن: ٢٠ طن ⇒ ٢٠٠٠٠ كجم
  seedOp('OP-WT-1', { calc: 'بالوزن (طن)', tons: 20, qty_plan: 20 });
  let r = await H.call('GET', '/api/portal/shipment/OP-WT-1', { cookie: tok });
  let j = r.json || {};
  ok(r.status === 200, '١) كارت النقلة بيتقرا من بورتال العميل', r.status);
  ok(j.stages_read && j.stages_read.receipt && j.stages_read.receipt.weight_kg === 20000, '١-ب) استلام البضاعة: ٢٠ طن ⇒ ٢٠٠٠٠ كجم (كان ٢٠)', j.stages_read && j.stages_read.receipt);
  ok(j.stages_read && j.stages_read.receipt && j.stages_read.receipt.qty === 20 && j.stages_read.receipt.qty_unit === 'طن', '١-ج) والكمية ظاهرة بوحدتها (٢٠ طن) مش ملبوسة كوزن', j.stages_read && j.stages_read.receipt && { q: j.stages_read.receipt.qty, u: j.stages_read.receipt.qty_unit });
  ok(j.card && j.card.weight && j.card.weight.total_kg === 20000, '١-د) كارت النقلة: الوزن الإجمالي ٢٠٠٠٠ كجم', j.card && j.card.weight);

  // ٢) حساب بالعدد: ٥٠٠ وحدة ⇒ مفيش وزن أصلًا (مش ٥٠٠ كجم)
  seedOp('OP-WT-2', { calc: 'بالعدد', qty_plan: 500 });
  r = await H.call('GET', '/api/portal/shipment/OP-WT-2', { cookie: tok });
  j = r.json || {};
  ok(j.stages_read && j.stages_read.receipt && j.stages_read.receipt.weight_kg === null, '٢) حساب بالعدد: مفيش وزن كيلو (كان ٥٠٠)', j.stages_read && j.stages_read.receipt);
  ok(j.stages_read && j.stages_read.receipt && j.stages_read.receipt.qty === 500 && j.stages_read.receipt.qty_unit === 'وحدة', '٢-ب) الكمية ٥٠٠ بوحدة «وحدة»', j.stages_read && j.stages_read.receipt && { q: j.stages_read.receipt.qty, u: j.stages_read.receipt.qty_unit });
  ok(j.card && j.card.weight && j.card.weight.total_kg === null, '٢-ج) كارت النقلة: مفيش وزن إجمالي مخترع', j.card && j.card.weight);

  // ٣) تذكرة ميزان: الوزن الفعلي بالكيلو هو الحاكم
  seedOp('OP-WT-3', { calc: 'بالوزن (طن)', tons: 20, qty_plan: 20 });
  H.ins('weigh_tickets', { operation: 'OP-WT-3', load_weight: 18500, unload_weight: 18400, weight_diff: 100, state: 'معتمدة', load_at: today });
  try { D.bump(); } catch (e) {}
  r = await H.call('GET', '/api/portal/shipment/OP-WT-3', { cookie: tok });
  j = r.json || {};
  ok(j.stages_read && j.stages_read.receipt && j.stages_read.receipt.weight_kg === 18500, '٣) تذكرة الميزان تغلب المخطط (١٨٥٠٠ كجم)', j.stages_read && j.stages_read.receipt);
  ok(j.card && j.card.weight && j.card.weight.total_kg === 18500 && j.card.weight.source === 'weigh_ticket', '٣-ب) ومصدر الوزن «weigh_ticket»', j.card && j.card.weight);

  // ٤) مفيش أي كمية ⇒ null مش صفر
  seedOp('OP-WT-4', { calc: 'بالوزن (طن)' });
  r = await H.call('GET', '/api/portal/shipment/OP-WT-4', { cookie: tok });
  j = r.json || {};
  ok(j.stages_read && j.stages_read.receipt && j.stages_read.receipt.weight_kg === null && j.card && j.card.weight && j.card.weight.total_kg === null, '٤) نقلة بلا كمية: الوزن null (مش صفر مضلل)', { r: j.stages_read && j.stages_read.receipt, c: j.card && j.card.weight });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e).toString().slice(0, 500)); process.exit(1); });
