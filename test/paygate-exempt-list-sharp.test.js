'use strict';
// paygate-exempt-list-sharp.test.js — PAYGATE-EXEMPT-LIST
// قرار محمد ١٩ ديسمبر: الإعفاء من العربون للشركة والمصنع بس. المقاول والمكتب والفاضي بيدفعوا.
// و«مش عارف السعر» = مقفول، مش إعفاء.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
delete process.env.MOVE_PAY_GATE_MODE;
const P = require(path.join(ROOT, 'paygate'));
const comp = (cls, price) => ({ maps: { ops: new Map([['OP-1', { code: 'OP-1', c_class: cls, client_price: price, c_cur: 'EGP', status: 'جاري التنفيذ' }]]) } });
const tryMove = (cls, price) => { try { return P.checkMove('OP-1', comp(cls, price)); } catch (e) { return { threw: e.message }; } };
const r1 = tryMove('شركة', 1000);
ok(r1.why === 'CLIENT_EXEMPT' && r1.ok === true, 'الشركة معفية من العربون', r1);
const r2 = tryMove('مصنع', 1000);
ok(r2.why === 'CLIENT_EXEMPT' && r2.ok === true, 'والمصنع معفي', r2);
const r3 = tryMove('مقاول', 1000);
ok(r3.why !== 'CLIENT_EXEMPT', 'المقاول مش معفي — بيدفع', r3);
const r4 = tryMove('مكتب', 1000);
ok(r4.why !== 'CLIENT_EXEMPT', 'والمكتب مش معفي', r4);
const r5 = tryMove('', 1000);
ok(r5.why !== 'CLIENT_EXEMPT', 'والفاضي مش إعفاء — بيدفع', r5);
const r6 = tryMove('شركة', 0);
ok(r6.ok === false && r6.why === 'NO_PRICE', 'نقلة بلا سعر: الإعفاء مايتقدمش على «مش عارف = مقفول»', r6);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
