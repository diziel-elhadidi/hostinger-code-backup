'use strict';
// ============================================================================
// test/barrier-COMM-BASE-GUARD.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: «حارس تكرار العمولة — تنبيه موثّق بدل رفض · أساس العمولة لسه قرار محمد».
//   الفحص: نقلة نولونها جاي من عرض مورد قبله العميل ⇒ الحساب مايرفضش، وبيطلع تحذير موثّق
//   على النقلة + بديل العمولة لو أساسها سعر الوكيل + الفرق.
//   node test/barrier-COMM-BASE-GUARD.test.js
// ============================================================================
const B = require('./_barrier').boot('comm-base-guard');
const T = require('./_barrier').harness('COMM-BASE-GUARD');
const K = require('../compute');

B.D.setSetting('commission_pct', '0.07');
const client = B.ins('parties', { code: 'CD-C1', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
const supplier = B.ins('parties', { code: 'SP-C1', name: 'مورد', type: 'مورد', status: 'نشط' });
const truck = B.ins('trucks', { code: 'TR-C1', head_plate: 'س ص ١', type: 'تريلا', status: 'متاحة', supplier: 'SP-C1' });
const offer = B.ins('offers', { code: 'OF-C1', client: 'CD-C1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-30', tons: 20, qty_plan: 20, cargo: 'أسمنت' });
B.ins('supplier_quotes', { code: 'SQ-C1', offer: 'OF-C1', supplier: 'SP-C1', price: 8000, client_price: 12000, accepted_via: 'العميل', status: 'مقبول', trucks: 1 });
const op = B.ins('operations', { code: 'OP-C1', offer: 'OF-C1', truck: 'TR-C1', status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 600, s_rate: 400, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', commission_pct: 0.07, has_custody: 'لا' });

let c = null, threw = null;
try { c = K.computeAll(); } catch (e) { threw = e; }
T.ok(!threw, 'الحساب ماوقعش (مفيش رفض على أساس العمولة)', threw && threw.message);
const o = c && c.maps && c.maps.ops ? c.maps.ops.get('OP-C1') : null;
T.ok(!!o, 'النقلة ظهرت في الحساب', !!o);
if (o) {
  T.ok(!!o._comm_base_warn, 'فيه تحذير موثّق على النقلة (تنبيه مش رفض)', o._comm_base_warn);
  T.ok(typeof o._comm_base_alt === 'number' && o._comm_base_alt >= 0, 'ومعه بديل العمولة لو أساسها سعر الوكيل', o._comm_base_alt);
  T.ok(typeof o._comm_base_diff === 'number', 'والفرق بين الأساسين', o._comm_base_diff);
  T.ok(Number(o.commission_amt) > 0, 'العمولة محسوبة فعلًا (النقلة مكملة)', o.commission_amt);
}
T.done();
