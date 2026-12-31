// MONEY-MODEL-103-BASE — الأساس المشترك B (قرار محمد ١ يناير ٢٠٢٧).
// قبل: التأمين والوكيل من سعر العربية، والإداري من سعر العميل النهائي ⇒ الأنصبة غلط.
// بعد: B = العميل ÷ (1+الإداري)، والأنصبة ٨٠/١٣/٢/٨ من B، ومجموعهم = سعر العميل.
const H = require('./_evharness').boot('MONEY-MODEL-103-BASE');
const assert = require('assert');
const M = require('../moneyrule');

const r = M.split(103000, 80000, { cfg: { markup: 0.25, admin: 0.03, agent: 0.02, ins_reserve: 0.13, diesel: 0.08, vat: 0 }, hasAgent: true });
assert.strictEqual(r.ok, true, 'التقسيم رجع');
assert.strictEqual(r.truck, 80000, 'المالك ٨٠٬٠٠٠ — الفعلي ' + r.truck);
assert.strictEqual(r.insurance_reserve, 13000, 'التأمين ١٣٬٠٠٠ — الفعلي ' + r.insurance_reserve);
assert.strictEqual(r.agent, 2000, 'الوكيل ٢٬٠٠٠ — الفعلي ' + r.agent);
assert.strictEqual(r.diesel, 8000, 'ديزل ٨٬٠٠٠ — الفعلي ' + r.diesel);
assert.strictEqual(r.admin, 3000, 'الإداري ٣٬٠٠٠ (معلومة، مش بند خامس) — الفعلي ' + r.admin);
assert.strictEqual(r.truck + r.insurance_reserve + r.agent + r.diesel, 103000, 'مجموع الأنصبة = سعر العميل ١٠٣٬٠٠٠');
console.log('MONEY-MODEL-103-BASE PASS');
