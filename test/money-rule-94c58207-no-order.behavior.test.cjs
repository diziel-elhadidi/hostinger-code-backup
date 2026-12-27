'use strict';
// ============================================================================
// MONEY-RULE-94C58207-NO-ORDER — قرار محمد ٢٦ ديسمبر ٧:١٥ م («زي رأيك على الكل»):
//   العمولة على سعر النقلة نفسه (P): ٢٠٪ عمولة ديزل · ٢٪ وكيل · ٣٪ إداري فوق السعر.
//   الكوميت 94c58207 كان بيحسب العمولة على سعر المورد — b503fe08 رجّعها على P.
//   بيفشل على b503fe08^ (عمولة ٧٪ من سعر المورد).
// ============================================================================
const PL = require('../pricelayer');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// سعر النقلة ١٠٠٠، سعر المورد ٨٠٠ — العمولة بتتحسب على ١٠٠٠ مش على ٨٠٠
const s = PL.splitPrice(1000, 'single', 800, 0);
ok(!!s && s.ok === true, 'التقسيم رجع نتيجة', s && s.code);
ok(s.comm === 200, 'عمولة ديزل ٢٠٪ من سعر النقلة = ٢٠٠ (مش ٧٪ من سعر المورد = ٥٦)', s.comm);
ok(s.agent === 20, 'الوكيل ٢٪ من سعر النقلة = ٢٠', s.agent);
ok(s.admin === 30, 'الإداري ٣٪ = ٣٠', s.admin);
ok(s.invoice === 1030, 'الفاتورة = السعر + ٣٪ إداري فوقه = ١٠٣٠', s.invoice);
ok(s.cost_budget === 800, 'سعر المورد زي ما هو في الميزانية = ٨٠٠', s.cost_budget);

// نفس السعر من غير سعر مورد: نفس العمولة بالظبط — يعني الأساس هو P
const n = PL.splitPrice(1000, 'single', null, 0);
ok(n.comm === s.comm && n.agent === s.agent, 'العمولة ما بتتغيرش بوجود سعر المورد (الأساس P)', { with_cost: s.comm, without: n.comm });

// النسب المقروءة على الفرع
const r = PL.ratesFor('single');
ok(r.comm_pct === 0.2 && r.agent_pct === 0.02, 'نسب الفرع: عمولة ٢٠٪ · وكيل ٢٪', { comm: r.comm_pct, agent: r.agent_pct });

// سعر أعلى: العمولة بتكبر مع P مش مع التكلفة
const big = PL.splitPrice(2000, 'single', 800, 0);
ok(big.comm === 400, 'سعر ٢٠٠٠ بنفس سعر المورد → عمولة ٤٠٠ (٢٠٪ من P)', big.comm);

console.log(`\n${pass}/${pass + fail}`);
if (fail) process.exitCode = 1;
