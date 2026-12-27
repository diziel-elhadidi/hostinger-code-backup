'use strict';
// ============================================================================
// COMM-BASE-GUARD — العمولة على سعر النقلة نفسه (٨٠ · ١٨ · ٢)
//   القاعدة (قرار محمد ٢٥ ديسمبر): سعر العميل ١٠٠٠ = ٨٠٠ لصاحب العربية + ١٨٠ عمولة
//   ديزل + ٢٠ للوكيل. الإداري ٣٪ بيتضاف **فوق** سعر العميل مش بيتخصم منه، والرسوم
//   اللي بتعدّي على العميل (إيزي كاش · بوليصة ورقية) مش عليها عمولة.
//   القياس سلوكي: أرقام التقسيم نفسها — الأساس والأنصبة والفاتورة.
//   الإصلاح: b503fe08 · الأب: b503fe08^
//   (الشيت كان مربوط بـ176722d8 — وده كوميت تأمين المالك، مش بتاع البند)
//   node test/comm-base-guard.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('commbase-');
const PL = require('../pricelayer');
let pass = 0, fail = 0;
const CODE = 'COMM-BASE-GUARD';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
try {
  const r = PL.splitPrice(1000, 'single', 800, 0, null);
  ok('التقسيم بيرجع نتيجة صالحة', !!(r && r.ok === true), r && (r.message || r.code));
  ok('أساس العمولة = سعر المورد (٨٠٠) مش سعر العميل', r && r.comm_base === 800, r && { comm_base: r.comm_base });
  ok('نصيب العربية ٨٠٠', r && r.cost_budget === 800, r && { cost_budget: r.cost_budget });
  ok('نصيب ديزل ٢١٠ = الباقي بعد العربية والوكيل + الإداري فوق', r && r.dizel_take === 210, r && { dizel_take: r.dizel_take });
  ok('حصة الوكيل ٢٠ (٢٪)', r && r.agent === 20, r && { agent: r.agent });
  ok('الإداري ٣٠ (٣٪ فوق السعر مش منه)', r && r.admin === 30, r && { admin: r.admin });
  ok('الفاتورة = السعر + الإداري', r && r.invoice === 1030, r && { invoice: r.invoice });
  ok('العربية + ديزل + الوكيل = الفاتورة (١٠٣٠)', !!(r && (r.cost_budget + r.dizel_take + r.agent) === 1030), r && { sum: r.cost_budget + r.dizel_take + r.agent });
  // رسوم مارّة على العميل مش عليها عمولة
  const p2 = PL.splitPrice(1000, 'single', null, 0, null, { passThrough: 50 });
  ok('الرسوم المارّة بتتشال من أساس العمولة', !!(p2 && p2.ok && p2.comm_base === 950), p2 && { comm_base: p2.comm_base, pass_through: p2.pass_through });
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
