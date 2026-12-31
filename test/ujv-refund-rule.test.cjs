// UJ-REFUND-RULE (UJ-DEP-30) — ٢٨ ديسمبر ٢٠٢٦: قاعدة الاسترداد بتقرا المسجل على النقلة (cancel_fee) ومابتخترعش نسبة.
//   صفر رسوم ⇒ كامل · رسوم أقل من المدفوع ⇒ رصيد · رسوم ≥ المدفوع ⇒ مفيش استرداد.
const H = require('./_evharness').boot('ujv-refund-rule');
const D = H.D, RR = require('../refundrule'), assert = require('assert');
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٦:٠٢م): الغرامة بتستحق **بس لو العربية اتحركت**. الفيكستشر القديم مكانش
// بيحدد الحركة، فكان بيقع على «كامل». _moved:true = العربية اتحركت (في الواقع بتتقاس من op_stage_events).
const t = (code, fee, state, paid, moved) => ({ code, cancel_fee: fee, cancel_fee_state: state, _paid: paid, _moved: moved !== false });
const a = RR.ruleOf(t('OP-RF1', 0, 'لا رسوم', 5000));
// متحركتش ⇒ كامل مهما كانت الرسوم
const a2 = RR.ruleOf(t('OP-RF0', 3000, 'رسوم', 5000, false));
assert.strictEqual(a2.mode, 'full', 'متحركتش ⇒ استرداد كامل — الفعلي ' + a2.mode);
assert.strictEqual(a2.refund, 5000, 'الكامل ٥٠٠٠ رغم رسوم ٣٠٠٠ — الفعلي ' + a2.refund);
assert.strictEqual(a.mode, 'full', 'صفر رسوم ⇒ استرداد كامل — الفعلي ' + a.mode);
assert.strictEqual(a.refund, 5000, 'الكامل ٥٠٠٠ — الفعلي ' + a.refund);
const b = RR.ruleOf(t('OP-RF2', 1500, 'رسوم', 5000));
assert.strictEqual(b.mode, 'balance', 'رسوم أقل من المدفوع ⇒ رصيد — الفعلي ' + b.mode);
assert.strictEqual(b.refund, 3500, 'الرصيد ٣٥٠٠ — الفعلي ' + b.refund);
assert.strictEqual(b.fee_kept, 1500, 'الرسوم المحتجزة ١٥٠٠ — الفعلي ' + b.fee_kept);
const c = RR.ruleOf(t('OP-RF3', 5000, 'رسوم', 5000));
assert.strictEqual(c.mode, 'none', 'رسوم = المدفوع ⇒ مفيش استرداد — الفعلي ' + c.mode);
assert.strictEqual(c.refund, 0, 'الاسترداد ٠ — الفعلي ' + c.refund);
const d = RR.ruleOf(t('OP-RF4', 6000, 'رسوم', 5000));
assert.strictEqual(d.refund, 0, 'رسوم أكبر من المدفوع ⇒ صفر (مفيش استرداد سالب) — الفعلي ' + d.refund);
assert.strictEqual(d.fee_kept, 5000, 'المحتجز لا يتجاوز المدفوع — الفعلي ' + d.fee_kept);
console.log('UJ-REFUND-RULE PASS ' + JSON.stringify({ full: a.refund, balance: b.refund, none: c.refund, capped: d.refund }));
H.done(null, { pass: 11 });
