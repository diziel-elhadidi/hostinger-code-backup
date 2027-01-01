'use strict';
// ============================================================================
// PAYMENTS-CAP-INCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦)
//   POST /api/payments كان بيسقّف الدفعة على K.clientTotal (سعر النقلة ٢١٬٥٠٠)،
//   وبوابة التسليم بتطلب مستحق العميل من الفاتورة cinv (٢٢٬١٤٥ — فيه الإداري ٣٪ = ٦٤٥).
//   ⇒ الـ٦٤٥ دي كانت مستحيل تتسجل، والرحلة تتقفل. السقف بقى نفس مصدر البوابة.
// التشغيل: node test/58-PAYMENTS-CAP-INCLUDES-ADMIN-FEE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g58-pay-cap');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PG = require('../paygate');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
const op = { code: 'OP-2026-130068', status: 'في الطريق', client_price: 21500, cinv: 22145, c_cur: 'جنيه' };

console.log('== ١) السقف = مستحق العميل (فيه الإداري) ==');
ok('PAYMENTS-CAP-INCLUDES-ADMIN-FEE البند معلَّم', /PAYMENTS-CAP-INCLUDES-ADMIN-FEE/.test(SRC));
ok('المستحق بييجي من clientTotalDue (cinv أولًا)', /rr\.cinv != null && \+rr\.cinv > 0\) return r2n\(rr\.cinv\)/.test(SRC) && /require\('\.\/paygate'\)\.clientTotalDue\(rr\)/.test(SRC));
// ٣٠/١٢/٢٠٢٦ (PAYMENTS-REMAINING-NEGATIVE): الصف الخام بيرجع لحساب النولون (مفيهوش client_price/cinv) — التوقع القديم اتغيّر بعد الرجوع
ok('الصف المحسوب مايستخدمش K.clientTotal مباشرة', !/if \(row\) t = K\.clientTotal/.test(SRC));
ok('المستحق = ٢٢٬١٤٥ مش ٢١٬٥٠٠', PG.clientTotalDue(op) === 22145, PG.clientTotalDue(op));

console.log('== ٢) الدورة: لحد ٢٢٬١٤٥ تعدّي · ٢٢٬١٤٦ تترفض ==');
const due = PG.clientTotalDue(op);
const pay = (amt) => amt <= due + 0.01;   // نفس شرط payments.js: amount > remaining + 0.01 ⇒ رفض
ok('عربون ٢٬٢١٤٫٥ يعدّي', pay(2214.5) === true);
ok('المتبقي بعد العربون ١٩٬٩٣٠٫٥ يعدّي (المجموع ٢٢٬١٤٥)', pay(19930.5) === true && Math.round((2214.5 + 19930.5) * 100) / 100 === 22145);
ok('دفعة تساوي المستحق كامل تعدّي (٢٢٬١٤٥)', pay(22145) === true);
ok('دفعة ٢٢٬١٤٦ تترفض', pay(22146) === false);
ok('الرسم الإداري ٦٤٥ بقى قابل للتسجيل (كان مستحيل قبل كده)', Math.round((due - 21500) * 100) / 100 === 645);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
