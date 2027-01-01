'use strict';
// ============================================================================
// PAYMENTS-REMAINING-NEGATIVE (٣٠/١٢/٢٠٢٦) — رجوع ٦٣٥:
//   POST /api/payments رجّع «الدفعة 645 أكبر من المتبقي −21500» لأن due رجع ٠.
//   السبب: clientTotalDue اتنادت على الصف الخام (مفيهوش client_price/cinv) ⇒ ٠.
//   الحالة المطلوب تغطيتها: نقلة مدفوعة ٢١٬٥٠٠ من ٢٢٬١٤٥ ⇒ المتبقي ٦٤٥، دفعة ٦٤٥ تعدّي و٦٤٦ تترفض.
// التشغيل: node test/59-PAYMENTS-REMAINING-NEGATIVE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-g59-pay-neg');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
const P = require('../payments');
const K = { clientTotal: () => 21500 };
const dueFor = P.dueFor;

console.log('== ١) المستحق من الصف المحسوب ==');
ok('PAYMENTS-REMAINING-NEGATIVE dueFor مصدَّرة', typeof dueFor === 'function');
ok('صف محسوب بـcinv ⇒ ٢٢٬١٤٥', dueFor({ cinv: 22145, client_price: 21500 }, null, K) === 22145);
ok('صف محسوب بـcinv=0 ⇒ سعر النقلة + الإداري ٣٪ = ٢٢٬١٤٥', dueFor({ cinv: 0, client_price: 21500 }, null, K) === 22145);

console.log('== ٢) الصف الخام مايرجعش صفر (ده اللي كسر الدفعات) ==');
const raw = { code: 'OP-2026-130068', c_rate: 21500, qty_plan: 1 };
const dRaw = dueFor(null, raw, K);
// ١ يناير ٢٠٢٧ (قرار main): الصف الخام بيمشي بنفس مصدر الفاتورة — K.clientTotal + الإداري ٣٪.
//   التوقع القديم (٢١٬٥٠٠ بدون إداري) اتغيّر بعد PAYMENTS-BASE-EXCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦).
//   المهم اللي الفحص بيمسكه: **مايرجعش صفر** — مش الرقم بالظبط.
ok('صف خام ⇒ مش صفر (٢١٬٥٠٠ + إداري ٣٪ = ٢٢٬١٤٥)', dRaw === 22145 && dRaw > 0, dRaw);
// بدل فحص النص: بنقيس السلوك — الصف الخام بيمشي على K.clientTotal (الدالة اللي المستدعي بيمرّرها)
//   ولو الدالة دي رجعت رقم، الناتج لازم يبقى أكبر منه بالإداري.
const dRaw2 = dueFor(null, { code: 'OP-X', c_rate: 1000, qty_plan: 1 }, { clientTotal: () => 5000 });
ok('الصف الخام بيقرا K.clientTotal (٥٬٠٠٠ ⇒ ٥٬١٥٠)', dRaw2 === 5150, dRaw2);

console.log('== ٣) الحالة بالحرف: مدفوع ٢١٬٥٠٠ من ٢٢٬١٤٥ ==');
const due = dueFor({ cinv: 22145, client_price: 21500 }, null, K);
const paid = 21500;
const remaining = Math.round((due - paid) * 100) / 100;
ok('المتبقي = ٦٤٥ (مش −٢١٬٥٠٠)', remaining === 645, remaining);
const allows = (amt) => !(amt > remaining + 0.01);
ok('دفعة ٦٤٥ تعدّي', allows(645) === true);
ok('دفعة ٦٤٦ تترفض', allows(646) === false);
ok('المتبقي مش سالب لأي صف مسعّر', dueFor({ cinv: 22145 }, null, K) - paid > 0);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
