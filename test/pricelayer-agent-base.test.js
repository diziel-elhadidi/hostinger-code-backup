'use strict';
// ============================================================================
// test/pricelayer-agent-base.test.js — PRICELAYER-AGENT-BASE (قرار محمد ١ يناير ٢٠٢٧)
//   «النسبة تتحسب على سعر العربية وتتخصم من عمولة ديزل»:
//   عمولة الوكيل = ٢٪ × **نصيب العربية** (مش الناولون)، والفرق بيتخصم من عمولة ديزل.
//   مثال محمد بالحرف: ناولون ١٠٬٠٠٠ ونصيب عربية ٨٬٠٠٠ ⇒ الوكيل ١٦٠ بدل ٢٠٠، وصافي ديزل بيزيد ٤٠.
//   سعر العميل **ما بيتغيّرش** (١٠٣٪ في كل الحالات).
//   node test/pricelayer-agent-base.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('agentbase');
const MR = require(path.join(__dirname, '..', 'moneyrule'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const CFG = { owner: 0.8, diesel: 0.08, admin: 0.03, ins_reserve: 0.13, agent: 0.02, vat: 0.14, ins_off: false, ins_mode: 'percent' };
const build = (ownerPrice) => MR.build(ownerPrice, { hasAgent: true, cfg: CFG, settings: {} });

// ---------- ١) مثال محمد بالحرف: عربية ٨٬٠٠٠ / ناولون ١٠٬٠٠٠ ----------
{ const d = build(8000);
  ok(d.ok === true && d.base_b === 10000, '١) الأساس B = ١٠٬٠٠٠', d && { ok: d.ok, base_b: d.base_b });
  ok(Math.abs(d.agent - 207.79) < 0.01, '٢) عمولة الوكيل = ٢٪ × المدفوع ١٠٬٣٨٩٫٦١ = ٢٠٧٫٧٩', d && d.agent);
  ok(Math.abs(d.diesel_net - 519.48) < 0.01, '٣) صافي ديزل = ٨٪ × المدفوع − الإداري = ٥١٩٫٤٨', d && d.diesel_net);
  ok(Math.abs(d.pre_vat - 10389.61) < 0.01, '٤) العميل بيدفع ١٠٬٣٨٩٫٦١ (سعر المالك ÷ ٠٫٧٧)', d && d.pre_vat);
  ok(d.closes === true, '٥) الهوية مقفولة (مالك + تأمين + ديزل + وكيل = اللي العميل بيدفعه)', d && d.closes);
  ok(d.owner === 8000, '٦) نصيب العربية ما اتغيّرش (٨٬٠٠٠)', d && d.owner); }

// ---------- ٢) نفس القاعدة على ١٠٠٬٠٠٠ ----------
{ const d = build(80000);
  ok(d.base_b === 100000, '٧) الأساس ١٠٠٬٠٠٠', d && d.base_b);
  ok(Math.abs(d.agent - 2077.92) < 0.01, '٨) الوكيل ٢٪ × المدفوع ١٠٣٬٨٩٦٫١ = ٢٬٠٧٧٫٩٢', d && d.agent);
  ok(Math.abs(d.diesel_net - 5194.81) < 0.01, '٩) صافي ديزل ٥٬١٩٤٫٨١ (٨٪ × المدفوع − الإداري)', d && d.diesel_net);
  ok(Math.abs(d.pre_vat - 103896.1) < 0.01, '١٠) العميل ١٠٣٬٨٩٦٫١ (٨٠٬٠٠٠ ÷ ٠٫٧٧)', d && d.pre_vat); }

// ---------- ٣) مسار الاتفاق (split): سعر العميل مدخل، والوكيل من نصيب العربية ----------
{ const s = MR.split(103000, 80000, { hasAgent: true, cfg: CFG });
  ok(s.ok === true, '١١) split بيعدّي', s && s.code);
  ok(s.agent === 2060, '١٢) الوكيل في split = ٢٪ × المدفوع ١٠٣٬٠٠٠ = ٢٬٠٦٠', s && { agent: s.agent, owner: s.owner });
  ok(s.pre_vat === 103000, '١٣) والعميل زي ما هو (١٠٣٬٠٠٠ — الإداري جوّه الـ٨٪ مش فوقه)', s && { pre_vat: s.pre_vat, admin: s.admin }); }

// ---------- ٤) من غير وكيل: نصيبه يروح ديزل زي الأول ----------
{ const d = MR.build(80000, { hasAgent: false, cfg: CFG, settings: {} });
  ok(d.ok === true && d.agent === 0, '١٤) من غير وكيل ⇒ الوكيل صفر', d && d.agent);
  ok(Math.abs(d.diesel_net - 7088.62) < 0.01, '١٥) ونصيب الوكيل كله (٢٪ × المدفوع) بيروح صافي ديزل ⇒ ٧٬٠٨٨٫٦٢', d && d.diesel_net);
  ok(Math.abs(d.pre_vat - 101265.82) < 0.01, '١٦) وسعر العميل ما بينزلش (١٠٣٬٨٩٦٫١)', d && d.pre_vat); }

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
