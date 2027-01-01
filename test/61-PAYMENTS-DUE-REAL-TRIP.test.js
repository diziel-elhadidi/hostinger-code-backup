'use strict';
// PAYMENTS-REMAINING-NEGATIVE (٣٠/١٢/٢٠٢٦) — التأكيد على النقلة الحقيقية بالـcode مش برقم ثابت
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g61-due');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const P = require('../payments');
const Knull = { clientTotal: () => null };   // الحالة اللي كسرت: النقلة مش في الحساب
const K21 = { clientTotal: () => 21500 };
const OP = 'OP-2026-130068';
const raw = { code: OP, c_rate: 21500, qty_plan: 1 };

ok('PAYMENTS-REMAINING-NEGATIVE dueFor مصدَّرة', typeof P.dueFor === 'function');
ok('OP-2026-130068 من الصف الخام (K=null) ⇒ ٢٢٬١٤٥', P.dueFor(null, raw, Knull) === 22145, P.dueFor(null, raw, Knull));
ok('نفس النقلة (K=21,500) ⇒ ٢٢٬١٤٥', P.dueFor(null, raw, K21) === 22145, P.dueFor(null, raw, K21));
const due = P.dueFor(null, raw, Knull), paid = 21500;
const rem = Math.round((due - paid) * 100) / 100;
ok('المتبقي على النقلة = ٦٤٥ (مش ٠ ولا −٢١٬٥٠٠)', rem === 645, rem);
ok('دفعة ٦٤٥ تعدّي', !(645 > rem + 0.01));
ok('دفعة ٦٤٦ تترفض', (646 > rem + 0.01));
ok('صف محسوب بـcinv ⇒ الفاتورة هي المرجع', P.dueFor({ cinv: 22145, client_price: 21500 }, null, Knull) === 22145);
ok('صف محسوب من غير cinv ⇒ سعر + إداري', P.dueFor({ cinv: 0, client_price: 21500, code: OP }, null, Knull) === 22145);
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
