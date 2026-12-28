// UJ-POD-CARGO-CHECK — قرار محمد 282423439 (٢٨ ديسمبر ٢٠٢٦)
// المستلَم مقابل المسلَّم (كمية/وزن/حالة) · الفرق يظهر · سبب الفرق إلزامي · POD قراءة مجمّعة من المراحل
const H = require('./_evharness').boot('ujv-pod-cargo-check');
const D = H.D, SG = require('../stages'), POD = require('../podreport');
const assert = require('assert');
let n = 0;
function trip(opts) {
  n += 1; const c = 'PC-' + n, f = 'PF-' + n;
  H.ins('parties', { code: 'CL-' + c, name: 'عميل ' + c, type: 'عميل', client_class: 'شركة', status: 'نشط' });
  H.ins('offers', { code: f, client: 'CL-' + c, client_name: 'عميل ' + c, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', from_place: 'أ', to_place: 'ب', tons: 20, price: 60381, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
  H.ins('operations', { code: c, offer: f, client: 'CL-' + c, status: 'تم التسليم', approval: 'معتمد', c_rate: 60381, qty: 1, calc: 'مقطوع', c_vat: 'نعم', declared_value: 250000 });
  if (D.bump) D.bump();
  SG.rec(c, 8, Object.assign({ user: 'tester', role: 'admin' }, opts.received));
  SG.rec(c, 9, { user: 'tester', role: 'admin', value_amount: opts.custody == null ? 15000 : opts.custody });
  return c;
}
// ١) استلام ومسلَّم متساويين ⇒ صفر فرق
let c = trip({ received: { qty: 20, weight_kg: 20000, cond: 'سليمة' } });
SG.rec(c, 13, { user: 'tester', role: 'admin', qty: 20, weight_kg: 20000, cond: 'سليمة' });
let d = SG.diffVsReceived(c, { qty: 20, weight_kg: 20000, cond: 'سليمة' });
assert.strictEqual(d.has_diff, false, 'متساويين = مفيش فرق');
assert.strictEqual(d.diff.qty, 0, 'فرق الكمية صفر');
assert.strictEqual(d.diff.weight_kg, 0, 'فرق الوزن صفر');
assert.strictEqual(d.diff.cond_changed, false, 'الحالة زي ما هي');
// ٢) ناقص ⇒ الفرق ظاهر بالرقم، ومن غير سبب التسليم يترفض
c = trip({ received: { qty: 20, weight_kg: 20000, cond: 'سليمة' } });
let err = null;
try { SG.rec(c, 13, { user: 'tester', role: 'admin', qty: 18, weight_kg: 18000, cond: 'سليمة' }); } catch (e) { err = e; }
assert.ok(err && err.status === 400 && /فرق/.test(err.message), 'تسليم بفرق من غير سبب يترفض — ' + (err && err.message));
assert.strictEqual(SG.has(c, 13), false, 'الحدث ما اتسجلش');
SG.rec(c, 13, { user: 'tester', role: 'admin', qty: 18, weight_kg: 18000, cond: 'سليمة', diff_note: 'نقص ٢ طن عند التحميل' });
d = SG.diffVsReceived(c, { qty: 18, weight_kg: 18000, cond: 'سليمة' });
assert.strictEqual(d.diff.qty, -2, 'فرق الكمية −٢ — الفعلي ' + d.diff.qty);
assert.strictEqual(d.diff.weight_kg, -2000, 'فرق الوزن −٢٠٠٠ — الفعلي ' + d.diff.weight_kg);
assert.strictEqual(d.has_diff, true, 'فيه فرق');
// ٣) حالة مختلفة ⇒ بتتحسب
c = trip({ received: { qty: 20, weight_kg: 20000, cond: 'سليمة' } });
SG.rec(c, 13, { user: 'tester', role: 'admin', qty: 20, weight_kg: 20000, cond: 'مبللة', diff_note: 'مطر في الطريق' });
d = SG.diffVsReceived(c, { qty: 20, weight_kg: 20000, cond: 'مبللة' });
assert.strictEqual(d.diff.cond_changed, true, 'الحالة اتغيرت (سليمة → مبللة)');
assert.strictEqual(d.diff.qty, 0, 'الكمية زي ما هي');
// ٤) POD فيه الاتنين والفرق + العهدة + المستحق + سبب الفرق
const pod = POD.build(c);
assert.ok(pod.cargo_check, 'POD فيه قسم الشحنة');
assert.strictEqual(pod.cargo_check.received.qty, 20, 'POD: كمية المستلَم');
assert.strictEqual(pod.cargo_check.delivered.qty, 20, 'POD: كمية المسلَّم');
assert.strictEqual(pod.cargo_check.delivered.cond, 'مبللة', 'POD: حالة المسلَّم');
assert.strictEqual(pod.cargo_check.has_diff, true, 'POD: فيه فرق');
assert.strictEqual(pod.cargo_check.diff.cond_changed, true, 'POD: فرق الحالة');
assert.strictEqual(pod.cargo_check.diff_note, 'مطر في الطريق', 'POD: سبب الفرق');
assert.strictEqual(pod.cargo_check.custody.amount, 15000, 'POD: العهدة');
assert.ok(pod.cargo_check.due > 0, 'POD: المستحق موجود');
console.log('UJ-POD-CARGO-CHECK PASS', JSON.stringify({ equal: 0, short_qty: -2, short_weight: -2000, cond_changed: true, pod: { received: 20, delivered: 20, cond: 'مبللة', custody: 15000, due: pod.cargo_check.due } }));
H.done();
