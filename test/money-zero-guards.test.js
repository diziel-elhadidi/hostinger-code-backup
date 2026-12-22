'use strict';
// ============================================================================
// test/money-zero-guards.test.js — سعر ناقص مايتحولش لصفر
//   node test/money-zero-guards.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-zeroguard-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
const notes = [];
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: (k, e, x) => notes.push({ k, x }), warn: () => { } } }; } catch (e) {}

const Q = require(path.join(ROOT, 'quotes'));
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };

// شكل calcBasis الحقيقي (compute.js:82): محتاج calc مش فاضي ومش المقطوع، وإلا الكمية = 1 والحارس بيخرج بدري
const full = { calc: 'بالوزن (طن)', c_rate: 5000, s_rate: 4000, qty_plan: 4, tons: 20 };
let threw = null;
try { Q.unitGuard(full, { code: 'OF-X', price: null }, null, bad); } catch (e) { threw = e.message; }
ok(!threw, 'unitGuard مابيرميش لما سعر العرض ناقص (التحويل بيمشي)', threw);
ok(notes.some((n) => n.k === 'quote_unit_guard_skipped'), 'بس بيسجّل تحذير quote_unit_guard_skipped', JSON.stringify(notes.map((n) => n.k)));

notes.length = 0;
let threw2 = null;
try { Q.priceGuard(full, { code: 'OF-X', price: 0, currency: 'EGP' }, {}, bad); } catch (e) { threw2 = e.message; }
ok(!threw2, 'priceGuard مابيرميش لما سعر العرض صفر', threw2);
ok(notes.some((n) => n.k === 'quote_price_guard_skipped'), 'بس بيسجّل تحذير quote_price_guard_skipped', JSON.stringify(notes.map((n) => n.k)));

notes.length = 0;
let threw3 = null;
try { Q.unitGuard({ calc: 'بالوزن (طن)', c_rate: 20000, s_rate: 4000, qty_plan: 4, tons: 20 }, { code: 'OF-Y', price: 20000 }, null, bad); } catch (e) { threw3 = e.message; }
ok(!!threw3, 'سعر إجمالي في خانة الوحدة لسه بيترفض (الحارس شغال)', threw3 && threw3.slice(0, 40));

// الكود من غير التعليقات: التعليق بيشرح اللي كان، فلو قِسنا عليه هنقيس الماضي
const src = fs.readFileSync(path.join(ROOT, 'ocprice.js'), 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
ok(!/Number\(rate\.price\)\s*\|\|\s*0/.test(src), 'ocprice مابيحوّلش سعر العقد الناقص لصفر');
ok(/rate_without_price/.test(src), 'وبيرجع rate_without_price مع تسجيل');

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
