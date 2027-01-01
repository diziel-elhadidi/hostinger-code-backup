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
  ok(d.ok === true && d.base_b === 8000, '١) الأساس B = المدخل ٨٬٠٠٠', d && { ok: d.ok, base_b: d.base_b });
  ok(d.agent === 128, '٢) عمولة الوكيل = ٢٪ × نصيب المالك ٦٬٤٠٠ = ١٢٨', d && d.agent);
  ok(d.diesel_net === 400.8, '٣) صافي ديزل = (٨٬٢٤٠ − ٦٬٤٠٠ − ١٬٠٧١٫٢٠ − ١٢٨) − إداري ٢٤٠ = ٤٠٠٫٨٠', d && d.diesel_net);
  ok(d.pre_vat === 8240, '٤) العميل بيدفع ٨٬٢٤٠ (B ٨٬٠٠٠ + إداري ٢٤٠)', d && d.pre_vat);
  ok(d.closes === true, '٥) الهوية مقفولة (مالك + تأمين + ديزل + وكيل = اللي العميل بيدفعه)', d && d.closes);
  ok(d.owner === 6400, '٦) نصيب المالك = ٨٠٪ × ٨٬٠٠٠ = ٦٬٤٠٠', d && d.owner); }

// ---------- ٢) نفس القاعدة على ١٠٠٬٠٠٠ ----------
{ const d = build(80000);
  ok(d.base_b === 80000, '٧) الأساس ٨٠٬٠٠٠ (المدخل)', d && d.base_b);
  ok(d.agent === 1280, '٨) الوكيل ٢٪ × ٦٤٬٠٠٠ = ١٬٢٨٠', d && d.agent);
  ok(d.diesel_net === 4008, '٩) صافي ديزل ٤٬٠٠٨ (٨٢٬٤٠٠ − ٦٤٬٠٠٠ − ١٠٬٧١٢ − ١٬٢٨٠ − إداري ٢٬٤٠٠)', d && d.diesel_net);
  ok(d.pre_vat === 82400, '١٠) العميل ٨٢٬٤٠٠ (B ٨٠٬٠٠٠ + إداري ٢٬٤٠٠)', d && d.pre_vat); }

// ---------- ٣) مسار الاتفاق (split): سعر العميل مدخل، والوكيل من نصيب العربية ----------
{ const s = MR.split(103000, 80000, { hasAgent: true, cfg: CFG });
  ok(s.ok === true, '١١) split بيعدّي', s && s.code);
  ok(s.agent === 1280, '١٢) الوكيل في split = ٢٪ × ٦٤٬٠٠٠ = ١٬٢٨٠', s && { agent: s.agent, owner: s.owner });
  ok(s.pre_vat === 103000, '١٣) والعميل زي ما هو (١٠٣٬٠٠٠ — الإداري جوّه الـ٨٪ مش فوقه)', s && { pre_vat: s.pre_vat, admin: s.admin }); }

// ---------- ٤) من غير وكيل: نصيبه يروح ديزل زي الأول ----------
{ const d = MR.build(80000, { hasAgent: false, cfg: CFG, settings: {} });
  ok(d.ok === true && d.agent === 0, '١٤) من غير وكيل ⇒ الوكيل صفر', d && d.agent);
  ok(d.diesel_net === 5288, '١٥) ونصيب الوكيل كله بيروح صافي ديزل ⇒ ٥٬٢٨٨', d && d.diesel_net);
  ok(d.pre_vat === 82400, '١٦) وسعر العميل ما بينزلش (٨٢٬٤٠٠)', d && d.pre_vat); }

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
