'use strict';
// ============================================================================
// test/split-reference-49500.test.js — النقلة المرجعية بتاعة قرار محمد ٣١ ديسمبر ٢٠٢٦ (owner-net-80)
//   القرار بالنص (عبر main): «مالك ٨٠٪ من سعر المورد · تأمين ١٣٪ من سعر المورد · وكيل ٢٪ من سعر المورد
//   · إداري ٣٪ فوق سعر العميل · ديزل = الباقي» — ومفيش استثناء لما المورد معروف.
//   النقلة المرجعية اللي محمد قرر عليها بنفسه: مورد ٤٩٬٥٠٠ · عميل ٦١٬٥٠٠
//     ⇒ مالك ٣٩٬٦٠٠ · تأمين ٦٬٤٣٥ · وكيل ٩٩٠ · إداري ١٬٨٤٥ · ديزل ١٦٬٣٢٠
//   الفحص ده بيمشي على نقلة حقيقية في القاعدة ويقرا كشف التوزيع اللي بيتعرض للمستخدم (tripsplit.linesFor).
//   التشغيل: node test/split-reference-49500.test.js
// ============================================================================
const H = require('./_evharness').boot('ref49500' + Date.now());
const D = require('../db');
const K = require('../compute');
const TS = require('../tripsplit');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const row = (L, k) => (L.lines || []).find((r) => r.k === k) || null;

// نقلة حقيقية: ٣٠ طن · مورد ١٦٥٠ للطن = ٤٩٬٥٠٠ · عميل ٢٠٥٠ للطن = ٦١٬٥٠٠
const CODE = 'REF-49500';
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(CODE, 'تم التسليم', '2026-12-31', 2050, 1650, 30, 'جنيه', 'جنيه', 'بالطن', 30, 0, 'لا', 'مقاول');
D.bump();
const op = K.computeAll().maps.ops.get(CODE);
ok(!!op, '١) النقلة المرجعية اتحسبت', CODE);
ok(r2(op.s_rate * op.tons) === 49500, '٢) سعر المورد ٤٩٬٥٠٠ (١٦٥٠ × ٣٠)', r2(op.s_rate * op.tons));
ok(r2(op.client_price) === 61500, '٣) سعر العميل ٦١٬٥٠٠ (٢٠٥٠ × ٣٠ — مكتوب بإيد)', op.client_price);

const L = TS.linesFor(CODE, null, 0);
const c = L.calc;
ok(r2(row(L, 'truck_take').amount) === 39600, '٤) كشف التوزيع: نصيب المالك ٣٩٬٦٠٠ (٨٠٪ من سعر المورد)', row(L, 'truck_take').amount);
ok(r2(row(L, 'insurance_reserved').amount) === 6435, '٥) كشف التوزيع: تأمين محجوز ٦٬٤٣٥ (١٣٪)', row(L, 'insurance_reserved') && row(L, 'insurance_reserved').amount);
ok(r2(row(L, 'agent_commission').amount) === 990, '٦) كشف التوزيع: وكيل ٩٩٠ (٢٪)', row(L, 'agent_commission').amount);
ok(r2(row(L, 'admin_fee').amount) === 1845, '٧) كشف التوزيع: إداري ١٬٨٤٥ (٣٪ فوق سعر العميل)', row(L, 'admin_fee').amount);
ok(r2(row(L, 'diesel_margin').amount) === 16320, '٨) كشف التوزيع: نصيب ديزل ١٦٬٣٢٠ (الباقي)', row(L, 'diesel_margin').amount);
ok(r2(row(L, 'base').amount) === 61500, '٩) سطر سعر النقل = سعر العميل ٦١٬٥٠٠', row(L, 'base').amount);
ok(r2(row(L, 'client_account').amount) === 63345, '١٠) حساب العميل = ٦١٬٥٠٠ + إداري ١٬٨٤٥ = ٦٣٬٣٤٥', row(L, 'client_account').amount);
// الإقفال: المالك + التأمين + الوكيل + ديزل = حساب العميل بالقرش
ok(r2(row(L, 'truck_take').amount) + r2(row(L, 'insurance_reserved').amount) + r2(row(L, 'agent_commission').amount) + r2(row(L, 'diesel_margin').amount) === r2(row(L, 'client_account').amount),
  '١١) الإقفال: ٣٩٬٦٠٠ + ٦٬٤٣٥ + ٩٩٠ + ١٦٬٣٢٠ = ٦٣٬٣٤٥ بالقرش',
  r2(row(L, 'truck_take').amount) + r2(row(L, 'insurance_reserved').amount) + r2(row(L, 'agent_commission').amount) + r2(row(L, 'diesel_margin').amount));
ok(c && c.check === true, '١٢) قفل الحساب (check) ناجح', c && JSON.stringify(c.check));

console.log('\nSPLIT-REF-49500: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
