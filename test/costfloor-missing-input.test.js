'use strict';
// ============================================================================
// test/costfloor-missing-input.test.js — التكلفة الأرضية مش بتتحسب بسولار صفر
//   node test/costfloor-missing-input.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-floor-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const P = require(path.join(ROOT, 'pricing'));
const base = { fuel: {}, cost: { on: true, fuel: { l_per_100: { 'تريلا': 30 }, l_per_100_empty: 22, empty_factor: 0.5 } } };

let err = null;
try { P.costFloor(base, { km: 100, truck: 'تريلا' }); } catch (e) { err = e; }
ok(!!err && err.code === 'FUEL_PRICE_MISSING', 'سعر السولار الناقص بيرمي FUEL_PRICE_MISSING (مش صفر)', err && err.code);

const okCfg = JSON.parse(JSON.stringify(base)); okCfg.fuel.price = 15;
let fl = null; err = null;
try { fl = P.costFloor(okCfg, { km: 100, truck: 'تريلا' }); } catch (e) { err = e; }
ok(!err && fl && fl.diesel === 15, 'بسعر سولار مضبوط التكلفة بتتحسب بسعر السولار الصح', err ? err.message : (fl && fl.diesel));
ok(!err && fl && Math.abs(fl.lines[0].value - 450) < 0.01, '100 كم × 30 لتر/100 × 15 = 450 جنيه سولار', fl && fl.lines && fl.lines[0] && fl.lines[0].value);

const off = JSON.parse(JSON.stringify(base)); off.cost.on = false;
ok(P.costFloor(off, { km: 100, truck: 'تريلا' }) === null, 'التكلفة الأرضية مقفولة => null زي الأول');

const src = fs.readFileSync(path.join(ROOT, 'pricing.js'), 'utf8');
ok(/out\.floor_error/.test(src), 'فشل التكلفة الأرضية بيظهر في رد التسعير (مش catch فاضي)');

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
