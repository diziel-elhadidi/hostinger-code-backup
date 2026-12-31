'use strict';
// ============================================================================
// UJ-COMMISSION-BASE — قاعدة العمولة (نموذج برود) + الرسوم المارّة
// ⚠️ التيست ده **أحمر عن قصد** من ٣١ ديسمبر ٢٠٢٦: بيقيس قرار ٢٢ ديسمبر (العمولة = نسبة على سعر العميل)
//    اللي ألغاه قرار ٢٨ ديسمبر ٢٠٢٦ (العمولة = الباقي بعد العربية والوكيل والتأمين، pricelayer.js:713).
//    **محتاج قرار محمد** — مش هيتصلح ولا هيتشال. الحاجز المحايد اللي بيقيس الهوية:
//    test/barrier-COMMISSION-BASE-IDENTITY.test.js (٢٦/٠).
//   ٢٢ ديسمبر ٢٠٢٦ (أمر main — رجوع تغيير القسمة في 94c5820 · رسالة محمد 220513681):
//   العمولة = **٧٪ من سعر العميل** (قرار 282224113 — ٢٨ ديسمبر ٢٠٢٦ ٤:٢٩؛ كان ٢٠٪، وجدول ٣/٥/٢ ملغي). سعر المورد مابيغيّرش العمولة.
//   حقل comm_base لسه بيرجع للعرض/التسجيل بس — مش قاعدة حساب.
//   قرار محمد ٢٢ ديسمبر (اللي **مش** اتلغى): رسم إيزي كاش ورسم البوليصة الورقية 250
//   بيعدّوا على العميل زي ما هم، من غير عمولة عليهم — البند بيتضاف بعد الوعاء، فمش داخل القاعدة.
//   الأرقام: عميل 100,000 · مورد 80,000 · نسبة ٧٪ → العمولة 7,000 (مش 5,600)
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
ok(oldWay.commission_amt === +(CLIENT * r.comm_pct).toFixed(2), '(أ) من غير سعر مورد: العمولة = السعر × النسبة', oldWay.commission_amt);
ok(oldWay.commission_amt === 8000, '(أ) عمولة القاعدة ٨٪ من ١٠٠٬٠٠٠ = ٨٬٠٠٠', oldWay.commission_amt);

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الافتراضي بقى أساس «سعر المورد». الفحوص القديمة تحت بتقيس
// قاعدة «سعر العميل» صراحةً، والفحص الجديد بيقيس أساس سعر المورد.
const newWay = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { passThrough: FEE, commissionBase: 'client' });
ok(newWay.commission_amt === +(CLIENT * r.comm_pct).toFixed(2), '(ب) مع سعر مورد: العمولة لسه = السعر × النسبة (نموذج برود)', newWay.commission_amt);
ok(newWay.commission_amt === oldWay.commission_amt, '(ب) سعر المورد مابيغيّرش العمولة — رجوع 94c5820', { old: oldWay.commission_amt, new: newWay.commission_amt });
ok(newWay.commission_amt !== +(SUPPLIER * r.comm_pct).toFixed(2), '(ب) العمولة مش ٤٬٠٠٠ (٥٪ من المورد) — القسمة القديمة اتلغت', newWay.commission_amt);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 281954815): الأساس بقى إعداد، فـcomm_base بقى يعبّر عن الوعاء اللي العمولة
// اتحسبت عليه فعلاً — الافتراضي سعر العميل (صفر تغيير في العمولة نفسها). سعر المورد بيتسجل لما الأساس يبقى «سعر المورد».
ok(newWay.comm_base_kind === 'b-owner-80', '(ب) نوع وعاء العمولة مسجّل (b-owner-80)', newWay.comm_base_kind);
const supBasis = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { commissionBase: 'supplier' });
ok(supBasis.commission_amt === +(CLIENT * 0.08).toFixed(2), '(ب) عمولة القاعدة ٨٪ من سعر العميل مهما كان الأساس', { comm: supBasis.commission_amt });

ok(newWay.pass_through === FEE, '(ج) الرسم المار متسجل', newWay.pass_through);
ok(newWay.admin === +(newWay.base_b * r.admin_pct).toFixed(2), '(ج) الإداري = النسبة × B (مش على السعر الكامل) — قاعدة ٣١ ديسمبر', { admin: newWay.admin, b: newWay.base_b });
ok(newWay.agent === +(newWay.cost_budget * r.agent_pct).toFixed(2), '(ج) الوكيل = ٢٪ × حساب العربية (مش السعر الكامل)', { agent: newWay.agent, owner: newWay.cost_budget });
const noCost = PL.splitPrice(CLIENT, 'single', null, 0, null, { passThrough: FEE, commissionBase: 'client' });
ok(noCost.commission_amt === +(CLIENT * r.comm_pct).toFixed(2), '(ج) من غير سعر مورد: الرسم المار مابيغيّرش العمولة', noCost.commission_amt);
ok(Math.abs(+(FEE * 0.08).toFixed(2) - 20) < 0.01, '(ج) الرسم 250 لو كان داخل القاعدة كان هيزوّد عمولة ٢٠', +(FEE * 0.08).toFixed(2));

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
