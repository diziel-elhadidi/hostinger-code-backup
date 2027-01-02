'use strict';
// ============================================================================
// UJ-OPS-11 — العطلة والميزان: الأرقام بالحرف
// ----------------------------------------------------------------------------
// البند أرقام فلوس، فالمطلوب تيست بيحسب الرقم نفسه مش «بيرجع ٢٠٠»:
//   بلوك = ceil(الزيادة ÷ block_hours) — أي زيادة موجبة بتفتح بلوك كامل.
//   المبلغ = البلوكات × سعر البلوك (والبراد سعره لوحده)، والسماح المجاني افتراضيًا صفر.
//   الخصم ماينزلش تحت الصفر، والفاتورة مابتاخدش المبلغ غير بعد اعتماد الأدمن وبالمبلغ المعتمد.
// الأرقام هنا محسوبة من إعدادات القاعدة نفسها (cfg) — مش أرقام مكتوبة بالإيد في التيست.
//
// node test/UJ-OPS-11-DWELL-NUMBERS.test.js
// ============================================================================
const H = require('./_evharness').boot('dwell11');
const D = H.D;
const DW = require('../dwell');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b) => Number(a) === Number(b);
const T0 = Date.parse('2027-01-02T06:00:00+02:00');
const at = (h) => new Date(T0 + h * 3600000).toISOString();

const C = DW.cfg();
console.log('cfg: block_hours=' + C.block_hours + ' block_fee=' + C.block_fee + ' reefer=' + C.block_fee_reefer + ' free_load=' + C.free_load);

function mk(hoursParked, opts) {
  const o = Object.assign({ code: 'OP-DW-1', status: 'جاري التنفيذ', truck: 'TRK-DW' }, opts || {});
  o.dwell_json = JSON.stringify({ marks: { load_arrived: { at: at(0), by: 'drv1', role: 'driver' }, load_done: { at: at(hoursParked), by: 'drv1', role: 'driver' } } });
  return o;
}

console.log('\n=== ١) البلوكات = ceil(الزيادة ÷ طول البلوك)');
const BH = C.block_hours;
const m1 = DW.compute(mk(BH));           // بالظبط بلوك واحد
ok(eq(m1.blocks.load, 1), 'وقفة = طول البلوك بالحرف ⇒ بلوك واحد', m1.blocks);
const m2 = DW.compute(mk(BH + 0.5));     // بلوك وزيادة نص ساعة
ok(eq(m2.blocks.load, 2), 'وقفة = بلوك + نص ساعة ⇒ بلوكين (مش بلوك ونص)', m2.blocks);
const m3 = DW.compute(mk(0.5));          // أقل من بلوك
ok(eq(m3.blocks.load, 1), 'وقفة نص ساعة ⇒ بلوك واحد', m3.blocks);
const m4 = DW.compute(mk(0));            // صفر
ok(eq(m4.blocks.load, 0), 'وقفة صفر ⇒ صفر بلوكات', m4.blocks);

console.log('\n=== ٢) المبلغ = البلوكات × سعر البلوك');
ok(eq(m1.fee_before_discount, 1 * C.block_fee), 'بلوك واحد = سعر البلوك بالحرف', { got: m1.fee_before_discount, want: C.block_fee });
ok(eq(m2.fee_before_discount, 2 * C.block_fee), 'بلوكين = ٢ × سعر البلوك', { got: m2.fee_before_discount, want: 2 * C.block_fee });
ok(eq(m1.fee_egp, m1.fee_before_discount), 'من غير خصم: المبلغ النهائي = المبلغ قبل الخصم', { got: m1.fee_egp, want: m1.fee_before_discount });

console.log('\n=== ٣) البراد ليه سعره');
const mr = DW.compute(mk(BH, { truck_type: 'براد' }));
ok(eq(mr.fee_before_discount, 1 * C.block_fee_reefer), 'البراد = سعر بلوك البراد', { got: mr.fee_before_discount, want: C.block_fee_reefer });

console.log('\n=== ٤) الفاتورة مابتاخدش المبلغ غير بعد الاعتماد وبالمعتمد');
const o1 = mk(BH);
ok(DW.feeInvoiceLine(o1) === null, 'من غير اعتماد ⇒ مفيش بند فاتورة', DW.feeInvoiceLine(o1));
const o2 = Object.assign(mk(BH), { dwell_fee_review: DW.FEE_OK, dwell_fee_approved_egp: 300 });
const line = DW.feeInvoiceLine(o2);
ok(!!line && eq(line.amount, 300) && eq(line.line_total, 300), 'بعد الاعتماد ⇒ الفاتورة بالمبلغ المعتمد (٣٠٠) مش بالمحسوب', line);
ok(!!line && eq(line.unit_price * line.qty, line.line_total) || (line.qty === 0), 'سطر الفاتورة متسق: الوحدة × الكمية = الإجمالي', line);

console.log('\n=== ٥) العطلة الحية: النهاية = دلوقتي مش صفر');
const live = DW.compute({ code: 'OP-DW-2', status: 'جاري التنفيذ', dwell_json: JSON.stringify({ marks: { load_arrived: { at: at(-3) } } }) });
ok(live.live.load === true, 'العربية واقفة من غير «خلص» ⇒ عطلة حية', live.live);
ok(Number(live.hours.load) > 0, 'الزيادة الحية موجبة (مش صفر)', live.hours);

console.log('\n=== ٦) المقفولة من غير «خلص» مالهاش عطلة حية');
const closed = DW.compute({ code: 'OP-DW-3', status: 'تم التسليم', dwell_json: JSON.stringify({ marks: { load_arrived: { at: at(-30) } } }) });
ok(closed.live.load === false, 'نقلة مقفولة ⇒ مفيش عطلة حية', closed.live);

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
