'use strict';
// MONEY-MODEL-ADMIN-LINE — نموذج محمد المنشور (١ يناير ٢٠٢٧، مؤكَّد عبر main):
//   مالك ٨٠٪ × النولون · تأمين ١٣٪ · وكيل ٢٪ · ديزل إجمالي ٨٪ (صافي ٥٪ + إداري ٣٪) · العميل = النولون + ٣٪ إدارية.
//   والإداري **سطر مستقل في الفاتورة** (admin_included_in_price = false) — مش جوّه السعر.
// الكود: clientprice.js — مسار الـgross-up (buildPrice من غير سعر متفق) + مسار moneyrule.
//   node test/MONEY-MODEL-ADMIN-LINE.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-adminline-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const CP = require(path.join(ROOT, 'clientprice.js'));

// مثال محمد ١: نولون ١٠٠٬٠٠٠ (المالك ٨٠٪ = ٨٠٬٠٠٠)
{ const b = CP.buildPrice({ supplier_price: 80000 }, { operation: 'AL-100', client: 'AL-C1' });
  ok(b.client_price === 100000, '١) النولون ١٠٠٬٠٠٠ = ٨٠٬٠٠٠ ÷ ٠٫٨ (الإداري مش جوّه المقام)', b.client_price);
  ok(b.owner_take === 80000, '٢) المالك ٨٠٪ = ٨٠٬٠٠٠', b.owner_take);
<<<<<<< HEAD
  ok(b.commission === 5400, '٣) صافي ديزل = ٥٬٤٠٠ (٥٪ + ٤٠٠ فرق عمولة الوكيل اللي بقى ٢٪ × نصيب العربية ٨٠٬٠٠٠ = ١٬٦٠٠ بدل ٢٬٠٠٠)', b.commission);
=======
  // ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL + قرار main: العمولة = الباقي): الخانة `commission` هنا = **هامش ديزل
//   بالقاعدة** (٥٪ × الأساس) مش الباقي. الباقي اللي بيغذّي `commission_amt` بيتحسب في clientprice.
// ١ يناير ٢٠٢٧ (قرار main): الخانة دي = **إجمالي ديزل** (diesel_gross) — مش الصافي.
//   الوكيل بقى ٢٪ × نصيب العربية (١٬٦٠٠ بدل ٢٬٠٠٠) والفرق ٤٠٠ راح ديزل ⇒ ٥٬٤٠٠.
ok(b.commission === 5400, '٣) diesel_gross = ٥٪ × ١٠٠٬٠٠٠ + ٤٠٠ فرق الوكيل = ٥٬٤٠٠', b.commission);
>>>>>>> 9c476b207b65758cccc628644b3163d49bbc46b4
  ok(b.admin === 3000, '٤) الإداري ٣٪ = ٣٬٠٠٠ سطر مستقل', b.admin);
  ok(b.admin_included_in_price === false, '٥) admin_included_in_price = false (مش مدفون في السعر)', b.admin_included_in_price);
  ok(b.invoice_before_vat === 103000, '٦) إجمالي العميل قبل الضريبة = ١٠٣٬٠٠٠ (١٠٠٬٠٠٠ + ٣٬٠٠٠)', b.invoice_before_vat);
  ok(b.total === 117420, '٧) الإجمالي بعد ضريبة ١٤٪ = ١١٧٬٤٢٠', b.total); }

// مثال محمد ٢: نولون ٦١٬٥٠٠ (المالك ٤٩٬٢٠٠)
{ const c = CP.buildPrice({ supplier_price: 49200 }, { operation: 'AL-615', client: 'AL-C2' });
  ok(c.client_price === 61500, '٨) النولون ٦١٬٥٠٠', c.client_price);
  ok(c.owner_take === 49200, '٩) المالك ٤٩٬٢٠٠', c.owner_take);
<<<<<<< HEAD
  ok(c.commission === 3321, '١٠) صافي ديزل ٣٬٣٢١ (٥٪ + ٢٤٦ = ٢٪ × (٦١٬٥٠٠ − ٤٩٬٢٠٠) فرق عمولة الوكيل)', c.commission);
=======
  ok(c.commission === 3321, '١٠) diesel_gross = ٥٪ × ٦١٬٥٠٠ + ٢٤٦ فرق الوكيل = ٣٬٣٢١', c.commission);
>>>>>>> 9c476b207b65758cccc628644b3163d49bbc46b4
  ok(c.admin === 1845, '١١) الإداري ١٬٨٤٥ (٣٪)', c.admin);
  ok(c.invoice_before_vat === 63345, '١٢) إجمالي العميل ٦٣٬٣٤٥', c.invoice_before_vat); }

// مثال ٣: المورد ٤٩٬٥٠٠ (الرقم اللي التيستات القديمة بتستخدمه)
{ const a = CP.buildPrice({ supplier_price: 49500 }, { operation: 'AL-495', client: 'AL-C3' });
  ok(a.client_price === 61875, '١٣) النولون ٦١٬٨٧٥ = ٤٩٬٥٠٠ ÷ ٠٫٨', a.client_price);
  ok(a.admin === 1856.25, '١٤) الإداري ١٬٨٥٦٫٢٥ سطر مستقل', a.admin);
  ok(a.invoice_before_vat === 63731.25, '١٥) إجمالي العميل ٦٣٬٧٣١٫٢٥ — نفس رقم محمد', a.invoice_before_vat);
<<<<<<< HEAD
  ok(a.commission === 3341.25, '١٦) صافي ديزل ٣٬٣٤١٫٢٥ (٥٪ + ٢٤٧٫٥ = ٢٪ × (٦١٬٨٧٥ − ٤٩٬٥٠٠)) مش ١١٬٤٧١ (١٨٪)', a.commission);
=======
  ok(a.commission === 3341.25, '١٦) diesel_gross = ٥٪ × ٦١٬٨٧٥ + ٢٤٧٫٥٠ فرق الوكيل = ٣٬٣٤١٫٢٥ (مش ١١٬٤٧١ = ١٨٪)', a.commission);
>>>>>>> 9c476b207b65758cccc628644b3163d49bbc46b4
  ok(a.admin_included_in_price === false, '١٧) الإداري مش مدفون', a.admin_included_in_price); }

// الإقفال: مالك + تأمين + وكيل + ديزل إجمالي = اللي العميل بيدفعه قبل الضريبة
{ const b = CP.buildPrice({ supplier_price: 80000 }, { operation: 'AL-CLOSE', client: 'AL-C4' });
  const ins = +(b.insurance_reserve || 0);
  ok(b.owner_take + b.dizel_and_agent === b.invoice_before_vat,
     '١٨) مالك ٨٠٬٠٠٠ + (ديزل + وكيل + تأمين محجوز) ٢٣٬٠٠٠ = ١٠٣٬٠٠٠ (الفاتورة مقفولة)',
     { owner: b.owner_take, ins, dizel_and_agent: b.dizel_and_agent, inv: b.invoice_before_vat });
  ok(b.dizel_and_agent === 23000, '١٩) نصيب ديزل = صافي ٥٬٠٠٠ + وكيل ٢٬٠٠٠ + إداري ٣٬٠٠٠ + تأمين محجوز ١٣٬٠٠٠ = ٢٣٬٠٠٠', b.dizel_and_agent);
  ok(+(b.insurance_reserve) === 13000, '٢٠) التأمين ١٣٪ = ١٣٬٠٠٠', b.insurance_reserve); }


// ============================================================================
// التأمين المقفول (قرار محمد ١ يناير ٢٠٢٧): العميل بيدفع ١٠٣٪ دايمًا — النولون + ٣٪ إداري + ١٣٪ تأمين.
//   الـ١٣٪ لما التأمين مقفول بتتحوّل حسب ins_off_share: ديزل (افتراضي) أو المالك أو العميل.
// ============================================================================
const MR = require(path.join(ROOT, 'moneyrule.js'));
const CFG = (share) => ({ owner: 0.8, diesel: 0.08, admin: 0.03, ins_reserve: 0.13, agent: 0.02, vat: 0.14, ins_off: true, ins_mode: 'percent', ins_off_share: share });
{ const d = MR.build(48000, { hasAgent: true, cfg: CFG('diesel'), settings: {} });   // نولون ٦٠٬٠٠٠
  ok(d.owner === 48000, '٢١) مالك ٨٠٪ = ٤٨٬٠٠٠', d.owner);
  ok(d.diesel === 12840, '٢٢) ديزل = ٨٪ + ١٣٪ + ٢٤٠ فرق عمولة الوكيل = ١٢٬٨٤٠ (التأمين المقفول بيروح لديزل)', d.diesel);
  ok(d.admin === 1800, '٢٣) إداري ٣٪ = ١٬٨٠٠ سطر', d.admin);
  ok(d.commission_net === 11040, '٢٤) صافي ديزل ١١٬٠٤٠ (١٢٬٨٤٠ − ١٬٨٠٠)', d.commission_net);
  ok(d.client_price === 60000, '٢٥) النولون ٦٠٬٠٠٠ — السعر مانزلش', d.client_price);
  ok(d.client_price + d.admin === 61800, '٢٦) العميل بيدفع ٦١٬٨٠٠ (١٠٣٪)', d.client_price + d.admin);
  ok(d.closes === true, '٢٧) الفاتورة مقفولة (مالك + ديزل + وكيل = العميل)', d.closes); }
{ const o = MR.build(48000, { hasAgent: true, cfg: CFG('owner'), settings: {} });
  ok(o.owner === 55800, '٢٨) ins_off_share=owner ⇒ المالك ٤٨٬٠٠٠ + ٧٬٨٠٠ = ٥٥٬٨٠٠', o.owner);
  ok(o.diesel === 4884, '٢٩) وديزل ٨٪ (٤٬٨٠٠) + ٨٤ فرق عمولة الوكيل (٢٪ × (٦٠٬٠٠٠ − ٥٥٬٨٠٠)) = ٤٬٨٨٤', o.diesel);
  ok(o.client_price + o.admin === 61800 && o.closes === true, '٣٠) والعميل ٦١٬٨٠٠ والفاتورة مقفولة', { c: o.client_price, cl: o.closes }); }


// ============================================================================
// تجاوز نسبة ديزل متفق عليه (قرار محمد ١ يناير ٢٠٢٧): التجاوز على **سعر العميل**،
//   والمالك ٨٠٪ والتأمين ١٣٪ والوكيل ٢٪ ثابتين. ٨٪ ⇒ ١٠٣٪ · ١٠٪ ⇒ ١٠٥٪ · ٥٪ ⇒ ١٠٠٪. ومايتطبقش غير باتفاق مسجّل.
// ============================================================================
{ const d = CP.buildPrice({ supplier_price: 48000, commission_pct: 0.10, commission_agreed: true }, { operation: 'OV-10', client: 'OV-C' });
  ok(d.invoice_before_vat === 63000, '٣١) تجاوز ١٠٪ ⇒ العميل ١٠٥٪ = ٦٣٬٠٠٠', d.invoice_before_vat);
  ok(d.owner_take === 48000, '٣٢) والمالك ٤٨٬٠٠٠ زي ما هو — التجاوز مابينزّلوش', d.owner_take);
  ok(d.admin === 1800, '٣٣) والإداري ١٬٨٠٠ على النولون (مش على التجاوز)', d.admin);
<<<<<<< HEAD
  ok(d.commission === 4440, '٣٤) صافي ديزل = ١٠٪ × ٦٠٬٠٠٠ − ١٬٨٠٠ + ٢٤٠ فرق عمولة الوكيل = ٤٬٤٤٠', d.commission);
=======
  // الخانة هنا = **صافي ديزل** (diesel_net) — ٦٬٢٤٠ إجمالي − إداري ١٬٨٠٠ = ٤٬٤٤٠.
  ok(d.commission === 4440, '٣٤) diesel_net = ١٠٪ × ٦٠٬٠٠٠ + ٢٤٠ فرق الوكيل − ١٬٨٠٠ = ٤٬٤٤٠', d.commission);
>>>>>>> 9c476b207b65758cccc628644b3163d49bbc46b4
  ok(d.owner_take + d.dizel_and_agent === d.invoice_before_vat, '٣٥) والفاتورة مقفولة (مالك ٤٨٬٠٠٠ + نصيب ديزل ١٥٬٠٠٠ = ٦٣٬٠٠٠)', { inv: d.invoice_before_vat, sum: d.owner_take + d.dizel_and_agent }); }
{ const f = CP.buildPrice({ supplier_price: 48000, commission_pct: 0.05, commission_agreed: true }, { operation: 'OV-05', client: 'OV-C' });
  ok(f.invoice_before_vat === 60000, '٣٦) تجاوز ٥٪ ⇒ العميل ١٠٠٪ = ٦٠٬٠٠٠', f.invoice_before_vat);
  ok(f.owner_take === 48000 && f.admin === 1800, '٣٧) والمالك والإداري زي ما هما', { o: f.owner_take, a: f.admin }); }
{ const n = CP.buildPrice({ supplier_price: 48000, commission_pct: 0.10 }, { operation: 'OV-NO', client: 'OV-C' });
  ok(n.invoice_before_vat === 61800, '٣٨) تجاوز بلا اتفاق مسجّل ⇒ بيرجع للافتراضي ١٠٣٪', n.invoice_before_vat);
  ok((n.warnings || []).some((w) => /مفيش اتفاق مسجّل/.test(w)), '٣٩) وبينبّه إن التجاوز اترفض', n.warnings); }
{ let th = null; try { CP.buildPrice({ supplier_price: 48000, commission_pct: -0.1, commission_agreed: true }, { operation: 'OV-NEG', client: 'OV-C' }); } catch (e) { th = e; }
  ok(!!th, '٤٠) تجاوز سالب بيترفض برسالة', th ? String(th.message || th).slice(0, 60) : null); }

console.log('RESULT MONEY-MODEL-ADMIN-LINE pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
