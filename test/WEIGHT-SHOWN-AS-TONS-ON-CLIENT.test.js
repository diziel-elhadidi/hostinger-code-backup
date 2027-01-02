'use strict';
// ============================================================================
// WEIGHT-SHOWN-AS-TONS-ON-CLIENT (البند ٤٠٥٩) — كارت النقلة للعميل
// ----------------------------------------------------------------------------
// الشك: portal.js كان بيحسب `weight.total_kg = o.tons * 1000` لكل نقلة، و`o.tons`
//   هو «الحمولة المطلوبة (طن)» مش الكمية المتفق عليها. فالنقلة اللي حسابها بالعدد
//   (qty_plan = ٥٠٠ وحدة) كان العميل يشوف «الوزن الإجمالي ٢٠٠٠٠ كجم» — رقم مالوش وجود.
// القاعدة: الوحدة تتحسم من **صف مخزّن** (operations.calc / qty_plan)، مش ضرب في ١٠٠٠.
//   - calc = «بالوزن (طن)» ⇒ الوزن المخطط = qty_plan × ١٠٠٠ كجم.
//   - calc = «بالعدد» أو إيجار أو مقطوع ⇒ مفيش وزن بالكيلو (null) + الكمية بوحدتها (plan_qty/plan_unit).
//   - تذكرة ميزان ⇒ الوزن منها دايمًا (أعلى أولوية، زي ما هو).
//
// node test/WEIGHT-SHOWN-AS-TONS-ON-CLIENT.test.js
// ============================================================================
const H = require('./_evharness').boot('weighttons');
const D = H.D;
const now = D.now();
for (const [t, c, ty] of [['users', 'it_officer', 'TEXT'], ['tasks', 'verified_at', 'TEXT'], ['tasks', 'verified_by', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
}
const PT = require('./../portal');

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => {
  if (cond) { PASS++; console.log('✓ ' + label); }
  else { FAILS.push(label + ' :: ' + JSON.stringify(x === undefined ? null : x)); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
};

H.ins('parties', { code: 'CD-W', name: 'عميل الوزن', type: 'عميل', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
const CL_UID = H.user('cl_weight', 'portal', { party: 'CD-W' });
const CL = D.db.prepare('SELECT * FROM users WHERE id=?').get(CL_UID);

let seq = 0;
function mkTrip(opts) {
  const code = 'OP-W-' + (++seq);
  // compute بياخد عميل النقلة من **العرض** (operations.client مش هو المصدر) — لازم عرض معتمد مربوط بالعميل
  const ofc = 'OF-W-' + seq;
  H.ins('offers', { code: ofc, client: 'CD-W', status: 'تم الاتفاق', is_test: 0, created_at: now, cargo: 'بضائع عامة' });
  H.ins('operations', Object.assign({
    offer: ofc,
    code, client: 'CD-W', status: 'جاري التنفيذ', client_ok: 'موافق', from_place: 'القاهرة', to_place: 'أسيوط',
    start_date: now.slice(0, 10), is_test: 0, created_at: now, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد',
  }, opts));
  try { D.bump(); } catch (e) {}
  return code;
}
const card = (code) => {
  const s = PT.oneShipment(CL, code);
  if (process.env.DBG) console.error('SHIP=' + JSON.stringify(s && Object.keys(s)));
  return s && s.card;
};

(async () => {
  console.log('\n=== ١) الحساب بالعدد: مفيش وزن كيلو، والكمية بوحدتها ===');
  const c1 = mkTrip({ calc: 'بالعدد', qty_plan: 500, tons: 20, unit: 'قطعة' });
  if (process.env.DBG) { try { const x = PT.context(CL); console.error('CTX=' + JSON.stringify(x && { kind: x.kind, p: x.p && x.p.code })); } catch (e) { console.error('CTXERR=' + e.message); } }
  const k1 = card(c1);
  ok(k1 && k1.weight.total_kg === null, 'نقلة «بالعدد» ⇒ total_kg = null (مش ٢٠٠٠٠)', k1 && k1.weight);
  ok(k1 && k1.weight.plan_qty === 500, 'الكمية المتفق عليها ظاهرة = ٥٠٠', k1 && k1.weight.plan_qty);
  ok(k1 && k1.weight.plan_unit === 'وحدة', 'وحدة الكمية = «وحدة» (من CALC_UNIT)', k1 && k1.weight.plan_unit);

  console.log('\n=== ٢) الحساب بالوزن: الكمية المتفق عليها هي الوزن ===');
  const c2 = mkTrip({ calc: 'بالوزن (طن)', qty_plan: 20, tons: 20, unit: 'طن' });
  const k2 = card(c2);
  ok(k2 && k2.weight.total_kg === 20000, 'نقلة «بالوزن (طن)» بـ٢٠ طن ⇒ ٢٠٠٠٠ كجم', k2 && k2.weight);
  ok(k2 && k2.weight.source === 'plan', 'المصدر = plan (مفيش تذكرة ميزان)', k2 && k2.weight.source);

  console.log('\n=== ٣) تذكرة الميزان أعلى أولوية من أي خطة ===');
  const c3 = mkTrip({ calc: 'بالعدد', qty_plan: 500, tons: 20 });
  H.ins('weigh_tickets', { operation: c3, load_weight: 18500, unload_weight: 18400, weight_diff: -100, state: 'مؤكدة', load_at: now });
  try { D.bump(); } catch (e) {}
  const k3 = card(c3);
  ok(k3 && k3.weight.total_kg === 18500, 'تذكرة ميزان ١٨٥٠٠ ⇒ total_kg = ١٨٥٠٠ حتى لو الحساب بالعدد', k3 && k3.weight);

  console.log('\n=== ٤) إيجار يومي: مفيش وزن، والكمية بالأيام ===');
  const c4 = mkTrip({ calc: 'إيجار يومي', qty_plan: 3, tons: 20, unit: 'يوم' });
  const k4 = card(c4);
  ok(k4 && k4.weight.total_kg === null, 'إيجار يومي ⇒ total_kg = null', k4 && k4.weight);
  ok(k4 && k4.weight.plan_qty === 3 && k4.weight.plan_unit === 'يوم', 'الكمية ٣ «يوم»', k4 && k4.weight);

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log(FAILS.join('\n')); process.exitCode = 1; }
  H.done({ pass: PASS, fail: FAILS.length });
})();
