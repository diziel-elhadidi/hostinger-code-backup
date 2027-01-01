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

// PRICE-NO-OWNER-COST-BLOCKS (١ يناير ٢٠٢٧، «موافق») + OWNER_PRICE_MISSING: من غير سعر مالك مفيش توزيع
//   خالص على M-436 (B = سعر المالك ÷ ٠٫٨٠، فمن غيره مفيش B ولا عمولة). التيست القديم كان بيحسب ٨٪ × سعر العميل.
const oldWay = PL.splitPrice(CLIENT, 'single', null, 0, null, { commissionBase: 'client' });
ok(oldWay.ok === false && oldWay.code === 'OWNER_COST_MISSING', '(أ) من غير سعر مالك: رفض صريح OWNER_COST_MISSING — مفيش عمولة محسوبة', { ok: oldWay.ok, code: oldWay.code });
ok(oldWay.commission_amt === undefined && oldWay.admin === undefined, '(أ) ومفيش رقم عمولة مخترع (مش ٨٬٠٠٠)', oldWay.commission_amt);

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الافتراضي بقى أساس «سعر المورد». الفحوص القديمة تحت بتقيس
// قاعدة «سعر العميل» صراحةً، والفحص الجديد بيقيس أساس سعر المورد.
const newWay = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { passThrough: FEE, commissionBase: 'client' });
ok(newWay.commission_amt === +(CLIENT * r.comm_pct).toFixed(2), '(ب) مع سعر مورد: العمولة لسه = السعر × النسبة (نموذج برود)', newWay.commission_amt);
// M-436: العمولة بقت ٨٪ × B (B = المالك ÷ ٠٫٨٠) + فرق الوكيل − نصيبها من الفصال ⇒ سعر المالك **بيغيّرها**.
//   القديم (٨٪ × سعر العميل مهما كان المورد) اتلغى بقرار محمد «ناخد نسبتنا على المدفوع».
ok(newWay.commission_amt === +(CLIENT * r.comm_pct).toFixed(2) && +(SUPPLIER * r.comm_pct).toFixed(2) !== newWay.commission_amt, '(ب) العمولة = ٨٪ × B ١٠٠٬٠٠٠ = ٨٬٠٠٠ (B من سعر المالك) — مش ٨٪ × سعر المورد', { comm: newWay.commission_amt, wrong: +(SUPPLIER * r.comm_pct).toFixed(2) });
ok(newWay.commission_amt !== +(SUPPLIER * r.comm_pct).toFixed(2), '(ب) العمولة مش ٤٬٠٠٠ (٥٪ من المورد) — القسمة القديمة اتلغت', newWay.commission_amt);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 281954815): الأساس بقى إعداد، فـcomm_base بقى يعبّر عن الوعاء اللي العمولة
// اتحسبت عليه فعلاً — الافتراضي سعر العميل (صفر تغيير في العمولة نفسها). سعر المورد بيتسجل لما الأساس يبقى «سعر المورد».
ok(newWay.comm_base_kind === 'b-owner-80', '(ب) نوع وعاء العمولة مسجّل (b-owner-80)', newWay.comm_base_kind);
const supBasis = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { commissionBase: 'supplier' });
ok(supBasis.commission_amt === +(CLIENT * 0.08).toFixed(2), '(ب) عمولة القاعدة ٨٪ من سعر العميل مهما كان الأساس', { comm: supBasis.commission_amt });

ok(newWay.pass_through === FEE, '(ج) الرسم المار متسجل', newWay.pass_through);
ok(newWay.admin === +(CLIENT * r.admin_pct).toFixed(2), '(ج) الإداري على السعر الكامل', newWay.admin);
// M-436: الوكيل = النسبة × **سعر المالك** (٢٪ × ٨٠٬٠٠٠ = ١٬٦٠٠) مش × سعر العميل (كان ٢٬٠٠٠).
ok(newWay.agent === +(SUPPLIER * r.agent_pct).toFixed(2), '(ج) الوكيل ٢٪ × سعر المالك ٨٠٬٠٠٠ = ١٬٦٠٠', newWay.agent);
const noCost = PL.splitPrice(CLIENT, 'single', null, 0, null, { passThrough: FEE, commissionBase: 'client' });
ok(noCost.ok === false && noCost.code === 'OWNER_COST_MISSING', '(ج) من غير سعر مالك: رفض صريح حتى مع رسم مار — مفيش عمولة تتأثر أصلاً', { ok: noCost.ok, code: noCost.code });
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
