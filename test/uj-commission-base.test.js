'use strict';
// ============================================================================
// UJ-COMMISSION-BASE — العمولة على سعر المورد، والرسوم المارّة بره القاعدة
//   قرار محمد ٢٢ ديسمبر: العمولة (هامش ديزل) على سعر المورد · سعر العميل = سعر المورد + الهامش ·
//   رسم إيزي كاش ورسم البوليصة الورقية 250 بيعدّوا على العميل زي ما هم، من غير عمولة عليهم.
//   الأرقام: عميل 100,000 · مورد 80,000 · نسبة الهامش 5٪
//     قبل: 5,000 (5٪ من سعر العميل) · بعد: 4,000 (5٪ من سعر المورد) — فرق 1,000 على النقلة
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

const oldWay = PL.splitPrice(CLIENT, 'single', null, 0);
ok(oldWay.comm === +(CLIENT * r.comm_pct).toFixed(2), '(أ) من غير سعر مورد: العمولة = السعر × النسبة', oldWay.comm);

const newWay = PL.splitPrice(CLIENT, 'single', SUPPLIER, 0, null, { passThrough: FEE });
ok(newWay.comm_base === SUPPLIER, '(ب) قاعدة العمولة = سعر المورد', newWay.comm_base);
ok(newWay.comm === +(SUPPLIER * r.comm_pct).toFixed(2), '(ب) العمولة = سعر المورد × النسبة', newWay.comm);
ok(newWay.comm < oldWay.comm, '(ب) العمولة الجديدة أقل من القديمة', { old: oldWay.comm, new: newWay.comm });
ok(+(oldWay.comm - newWay.comm).toFixed(2) === 1000, '(ب) الفرق 1000 على نقلة 100,000/80,000 بنسبة 5٪', +(oldWay.comm - newWay.comm).toFixed(2));

ok(newWay.pass_through === FEE, '(ج) الرسم المار متسجل ومش داخل القاعدة', newWay.pass_through);
const noCost = PL.splitPrice(CLIENT, 'single', null, 0, null, { passThrough: FEE });
ok(noCost.comm === +((CLIENT - FEE) * r.comm_pct).toFixed(2), '(ج) من غير سعر مورد: الرسم بيتستبعد من القاعدة', noCost.comm);
ok(+(FEE * r.comm_pct).toFixed(2) === 12.5, '(ج) الرسم 250 لو كان داخل القاعدة كان هيزوّد عمولة 12.5', +(FEE * r.comm_pct).toFixed(2));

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
