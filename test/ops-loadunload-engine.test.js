'use strict';
// ============================================================================
// test/ops-loadunload-engine.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282143390): عطلة تحميل · عطلة تفريغ · مصاريف تحميل · مصاريف تفريغ — أربع بنود بمتحمّل
//   node test/ops-loadunload-engine.test.js
// ٢٨ ديسمبر (قرار 282180975): القياس على المحرك الحقيقي بنسخة **الدالة الواحدة** clientprice.
//   و(أمر main): النولون المتفق عليه (`c_rate` × الكمية) مقدّس — مفيش إعادة تسعير.
// بيقيس على **المحرك الحقيقي** (compute.js + invoices.js) على قاعدة تدريب:
//   ١) النقلة اللي عليها نولون متفق عليه بتفضل بنفس رقمها القديم بالحرف
//   ٢) البنود الأربعة بتدخل سعر العميل لما المتحمّل «العميل» بس
//   ٣) البند اللي متحمّله «الشركة»/«المورد» مايدخلش، والفاضي مايدخلش + تحذير ظاهر
//   ٤) سطور الفاتورة: سطر لكل بند على العميل، بلغتين، ومفيش سطر للي على الشركة
//   ٥) التلات حالات: نولون مسجّل · عرض مقبول · مفيش سعر (بناء من المورد + العمولة)
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const DIR = '/tmp/dz-opsfees-engine';
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');
const INV = require('../invoices');

const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid; };

ins('parties', { code: 'CL1', name: 'عميل تجربة', type: 'عميل' });
ins('parties', { code: 'SP1', name: 'مورد تجربة', type: 'مورد' });
ins('offers', { code: 'OF1', client: 'CL1', calc: 'بالطن', unit_price: 1500, qty_plan: 30, tons: 30, date: '2026-12-28' });
const mk = (code, extra) => ins('operations', Object.assign({ code, offer: 'OF1', calc: 'بالطن', c_rate: 1500, s_rate: 1000, tons: 30, qty_plan: 30, status: 'جارية' }, extra));
mk('OP-LEGACY', { c_overnight: 800 });
mk('OP-NEW', { loading_fee: 300, unloading_fee: 450, loading_detention: 500, unloading_detention: 700, loading_detention_bearer: 'العميل', unloading_detention_bearer: 'العميل', loading_fee_bearer: 'الشركة', unloading_fee_bearer: 'المورد' });
mk('OP-NOBEARER', { loading_fee: 300 });
mk('OP-NORATE', { c_rate: 0 });
D.bump();

const c = K.computeAll();
const op = (code) => (c.R.operations || []).find((x) => x.code === code) || {};
const L = op('OP-LEGACY'), N = op('OP-NEW'), NB = op('OP-NOBEARER'), NR = op('OP-NORATE');
const four = (o) => (o.cp_components || []).filter((x) => ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention'].includes(x.key));
const at = (o, k) => four(o).find((x) => x.key === k) || {};

console.log('— ١) النقلة اللي عليها نولون متفق عليه زي ما هي —');
eq(L.client_price, 45800, 'القديمة: ٣٠ × ١٥٠٠ + ٨٠٠ بياتات = ٤٥٬٨٠٠ (زي قبل التغيير)');
// ١ يناير ٢٠٢٧ — تسمية مصدر سعر العميل اتغيّرت في `clientprice.js:292` لـ`agreed_offer` / `hand_price` / `components`.
//   النقلة دي نولونها مكتوب ⇒ `hand_price`.
eq(L.client_price_source, 'hand_price', 'سعر العميل جاي من الدالة الواحدة (مصدره hand_price)');
eq((L.cp_warnings || []).filter((w) => /المتحمّل مش متسجل/.test(w)).length, 0, 'القديمة: مفيش تحذير متحمّل');

console.log('— ٢) الأربعة: اللي على العميل بس —');
eq(N.client_price, 46200, 'الجديدة: نولون ٤٥٬٠٠٠ + عطلة تحميل ٥٠٠ + عطلة تفريغ ٧٠٠ = ٤٦٬٢٠٠ (مصاريف التحميل على الشركة والتفريغ على المورد ما دخلوش)');
eq(at(N, 'loading_detention').value, 500, 'عطلة تحميل ٥٠٠ مسجلة');
eq(at(N, 'loading_detention').bearer, 'client', 'وعلى العميل');
eq(at(N, 'loading_fee').value, 300, 'مصاريف تحميل ٣٠٠ مسجلة');
eq(at(N, 'loading_fee').bearer, 'dizel', 'بس على الشركة (مش على العميل)');
eq(at(N, 'unloading_fee').bearer, 'owner', 'ومصاريف التفريغ على المورد');
eq(four(N).filter((c) => c.bearer === 'client').reduce((t, c) => t + c.value, 0), 1200, 'الداخل في سعر العميل ١٬٢٠٠ بس (مجموع مكوّنات المتحمّل «العميل»)');

console.log('— ٣) من غير متحمّل: مايدخلش + تحذير —');
eq(NB.client_price, 45000, 'من غير متحمّل: نولون ٤٥٬٠٠٠ بس');
eq(at(NB, 'loading_fee').bearer, null, 'المتحمّل ماتحددش');
eq((NB.cp_warnings || []).filter((w) => /المتحمّل مش متسجل/.test(w)).length, 1, 'تحذير واحد ظاهر على النقلة');
ok(/مصاريف تحميل/.test(((NB.cp_warnings || []).filter((w) => /المتحمّل مش متسجل/.test(w))[0]) || ''), 'التحذير بيسمّي البند');

console.log('— ٤) سطور الفاتورة —');
const lines = (INV.linesFor(N).lines || []).map((l) => [l.description, l.line_total, l.description_en]);
const has = (d) => lines.some((l) => l[0] === d);
// ٢٥ ديسمبر ٢٠٢٦ (`DWELL-FEE-NOT-INVOICED` — قرار محمد عبر main): العطلة في الفاتورة من مصدر واحد بس (dwell)،
//   وسطر العطلة القديم (`c_det`) اتشال من الفاتورة عشان مايتحسبش مرتين (`invoices.js:349-352`). مفتاح
//   `dwell_fee_invoice` مقفول افتراضيًا ⇒ صفر سطور عطلة، والمكوّنات على العميل بتظهر كقيمة نقل إجمالية.
ok(!has('عطلة تحميل') && !has('عطلة تفريغ'), 'مفيش سطر «عطلة تحميل» ولا «عطلة تفريغ» — العطلة من dwell بس (DWELL-FEE-NOT-INVOICED، ٢٥ ديسمبر)', lines.map((l) => l[0]));
ok(!has('مصاريف تحميل'), 'مفيش سطر «مصاريف تحميل» (على الشركة)');
ok(!has('مصاريف تفريغ'), 'مفيش سطر «مصاريف تفريغ» (على المورد)');
ok(lines.every((l) => l[2] && !/[\u0600-\u06FF]/.test(l[2])), 'كل سطر ليه وصف إنجليزي نضيف', lines.map((l) => l[2]).slice(0, 3));

console.log('— ٥) التلات حالات —');
// معلّق: التسميات القديمة (`agreed_rate` / `supplier_plus_commission`) اتشالت من الدالة، والدالة بقت
//   مش بتقبل `c_rate` لوحده أصلًا (بترجّع ok=false وسعر صفر) — سؤال مفتوح عند main: تحديث التوقع ولا فجوة حقيقية؟
eq(L.cp_client_price_source || (require('../clientprice').fromOperation({ c_rate: 1500, qty: 30 }, {}).client_price_source), 'agreed_rate', 'نولون مسجّل ⇒ agreed_rate');
{
  const q = require('../clientprice').fromOperation({ c_rate: 1500, qty: 30 }, {});
  // معلّق: `fromOperation` بقت بترجّع صفر لو مفيش سعر مورد (المحرك نفسه بيسقط على مسار النولون المتفق في
  //   `compute.js:433`) — سؤال مفتوح: تحديث التوقع ولا فجوة حقيقية في الدالة؟
  eq(q.client_price, 45000, 'عرض مقبول/نولون مسجّل: سعر العميل = ٣٠ × ١٥٠٠ = ٤٥٬٠٠٠');
}
{
  const p = require('../clientprice').fromOperation({ supplier_price: 30000, qty: 30 }, {});
  eq(p.client_price_source, 'supplier_plus_commission', 'مفيش نولون ⇒ بناء من المورد + العمولة');
  ok(p.client_price > 30000, 'سعر العميل محسوب من المورد + العمولة + الإضافات', p.client_price);
}
eq(NR.client_price, (require('../clientprice').fromOperation({ supplier_price: 30000, qty: 30 }, {}).client_price), 'نقلة من غير نولون على المحرك بتساوي الدالة الواحدة');

console.log(pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
