'use strict';
// ============================================================================
// UJ-COMMISSION-BASE — قاعدة العمولة (نموذج برود) + الرسوم المارّة
//   ٢٢ ديسمبر ٢٠٢٦ (أمر main — رجوع تغيير القسمة في 94c5820 · رسالة محمد 220513681):
//   العمولة = **٧٪ من سعر العميل** (قرار 282224113 — ٢٨ ديسمبر ٢٠٢٦ ٤:٢٩؛ كان ٢٠٪، وجدول ٣/٥/٢ ملغي). سعر المورد مابيغيّرش العمولة.
//   حقل comm_base لسه بيرجع للعرض/التسجيل بس — مش قاعدة حساب.
//   قرار محمد ٢٢ ديسمبر (اللي **مش** اتلغى): رسم إيزي كاش ورسم البوليصة الورقية 250
//   بيعدّوا على العميل زي ما هم، من غير عمولة عليهم — البند بيتضاف بعد الوعاء، فمش داخل القاعدة.
//   الأرقام: عميل 100,000 · مورد 80,000 · نسبة ٧٪ → العمولة 7,000 (مش 5,600)
//
//  ٣١ ديسمبر ٢٠٢٦ — موديل (ب) owner-net-80 (قرار محمد عبر main): العمولة/نصيب ديزل = **الباقي** بعد
//  نصيب المالك (٨٠٪ من سعر المورد) والتأمين (١٣٪ من المورد) والوكيل (٢٪ من المورد). النسبة comm_pct
//  بقت مرجع للعرض والتنبيه بس. على عميل ١٠٠٬٠٠٠ ومورد ٨٠٬٠٠٠: مالك ٦٤٬٠٠٠ · تأمين ١٠٬٤٠٠ ·
//  وكيل ١٬٦٠٠ · ديزل = ١٠٣٬٠٠٠ − ٦٤٬٠٠٠ − ١٠٬٤٠٠ − ١٬٦٠٠ = ٢٧٬٠٠٠.
//   node test/uj-commission-base.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs'); const os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-commbase-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PL = require(path.join(ROOT, 'pricelayer'));
const r = PL.ratesFor('single');
const CLIENT = 100000, SUPPLIER = 80000, FEE = 250;

const oldWay = PL.splitPrice(CLIENT, 'single', null, 0, null, { commissionBase: 'client' });
ok(oldWay.comm === oldWay.dizel_take, '(أ) من غير سعر مورد: العمولة المعروضة = نصيب ديزل الفعلي (الباقي)', { comm: oldWay.comm, dizel: oldWay.dizel_take });
ok(oldWay.comm === 8000, '(أ) من غير سعر مورد: الباقي = ١٠٣٬٠٠٠ − ٨٠٬٠٠٠ − ١٣٬٠٠٠ − ٢٬٠٠٠ = ٨٬٠٠٠', oldWay.comm);

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الافتراضي بقى أساس «سعر المورد». الفحوص القديمة تحت بتقيس
// قاعدة «سعر العميل» صراحةً، والفحص الجديد بيقيس أساس سعر المورد.
const newWay = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { passThrough: FEE, commissionBase: 'client' });
ok(newWay.comm === 27000, '(ب) مع سعر مورد: نصيب ديزل = ١٠٣٬٠٠٠ − مالك ٦٤٬٠٠٠ − تأمين ١٠٬٤٠٠ − وكيل ١٬٦٠٠ = ٢٧٬٠٠٠', newWay.comm);
ok(newWay.comm !== oldWay.comm, '(ب) سعر المورد **بيغيّر** نصيب ديزل (owner-net-80) — مش زي نموذج برود القديم', { old: oldWay.comm, new: newWay.comm });
ok(newWay.comm !== +(SUPPLIER * r.comm_pct).toFixed(2), '(ب) العمولة مش ٤٬٠٠٠ (٥٪ من المورد) — القسمة القديمة اتلغت', newWay.comm);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 281954815): الأساس بقى إعداد، فـcomm_base بقى يعبّر عن الوعاء اللي العمولة
// اتحسبت عليه فعلاً — الافتراضي سعر العميل (صفر تغيير في العمولة نفسها). سعر المورد بيتسجل لما الأساس يبقى «سعر المورد».
ok(newWay.comm_base === CLIENT, '(ب) comm_base = الوعاء اللي العمولة اتحسبت عليه فعلاً (سعر العميل)', newWay.comm_base);
const supBasis = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { commissionBase: 'supplier' });
ok(supBasis.comm_base === SUPPLIER && supBasis.comm === 27000, '(ب) أساس «سعر المورد»: comm_base = ٨٠٬٠٠٠ ونصيب ديزل لسه الباقي ٢٧٬٠٠٠', { base: supBasis.comm_base, comm: supBasis.comm });

ok(newWay.pass_through === FEE, '(ج) الرسم المار متسجل', newWay.pass_through);
ok(newWay.admin === +(CLIENT * r.admin_pct).toFixed(2), '(ج) الإداري على السعر الكامل', newWay.admin);
ok(newWay.agent === +(SUPPLIER * r.agent_pct).toFixed(2), '(ج) الوكيل ٢٪ من سعر المورد = ١٬٦٠٠ (owner-net-80)', newWay.agent);
const noCost = PL.splitPrice(CLIENT, 'single', null, 0, null, { passThrough: FEE, commissionBase: 'client' });
ok(noCost.comm === oldWay.comm && noCost.comm === 8000, '(ج) من غير سعر مورد: الرسم المار مابيغيّرش نصيب ديزل', noCost.comm);
ok(+(FEE * r.comm_pct).toFixed(2) === 17.5, '(ج) الرسم 250 لو كان داخل القاعدة كان هيزوّد عمولة ١٧٫٥', +(FEE * r.comm_pct).toFixed(2));

const M = require(path.join(ROOT, 'meta'));
ok(Number(M.DEFAULT_SETTINGS.paper_bol_fee) === 250, '(د) رسم البوليصة الورقية إعداد افتراضي 250', M.DEFAULT_SETTINGS.paper_bol_fee);

// (هـ) البند على الفاتورة: بيظهر لما البوليصة الورقية مطلوبة وبس
const IN = require(path.join(ROOT, 'invoices'));
const base = { c_cur: 'جنيه', c_rate: 10000, client_price: 10000, qty_plan: 1, c_calc: 'بالنقلة', supplier_price: 8000 };
const withPaper = IN.linesFor(Object.assign({}, base, { need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' }));
const line = (withPaper.lines || []).find((l) => l.description === 'رسم بوليصة ورقية');
ok(!!line && line.line_total === 250, '(هـ) بند «رسم بوليصة ورقية» = 250 في الفاتورة', line && line.line_total);
const noPaper = IN.linesFor(Object.assign({}, base, { need_waybill: 'لا', paper_waybill_status: 'غير مطلوبة' }));
ok(!(noPaper.lines || []).some((l) => l.description === 'رسم بوليصة ورقية'), '(هـ) مفيش بند لما البوليصة مش مطلوبة');
ok(withPaper.subtotal - noPaper.subtotal === 250, '(هـ) الإجمالي زاد 250 بالظبط', withPaper.subtotal - noPaper.subtotal);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
