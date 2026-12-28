'use strict';
// INSURANCE-BEFORE-SPLIT — قرار محمد ٢٥ ديسمبر ٩:٣٧ م (وتصحيح ٢٦ ديسمبر): التأمين/بند الخدمة على العميل
// ضمن سعر الخدمة، ومش بيتخصم من نصيب العربية ولا من نصيب الوكيل.
// القياس على splitPrice نفسها: نفس السعر ونفس التكلفة، مرة بلا تأمين ومرة بـ٢٢٠٠.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-insbeforesplit');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
const PL = require('../pricelayer');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 200) : '')); } };
const near = (a, b) => Math.abs(+a - +b) < 0.011;
const P = 25000, COST = 18000, INS = 2200;
const A = PL.splitPrice(P, 'single', COST, 0, null, {});
const B = PL.splitPrice(P, 'single', COST, INS, null, {});
t('INSURANCE-BEFORE-SPLIT · الحساب بيرجع نتيجة', !!A && A.ok !== false && !!B && B.ok !== false, { A: A && A.code, B: B && B.code });
// الإداري ٣٪ بيتحسب على (السعر + بند الخدمة)، فالفاتورة بتزيد بمقدار التأمين + الإداري اللي عليه
t('INSURANCE-BEFORE-SPLIT · بند الخدمة بيتضاف على فاتورة العميل (مع الإداري اللي عليه)', !!B && near(B.invoice - A.invoice, INS + (B.admin - A.admin)) && B.invoice - A.invoice >= INS, { invoiceA: A && A.invoice, invoiceB: B && B.invoice, adminA: A && A.admin, adminB: B && B.admin });
t('INSURANCE-BEFORE-SPLIT · نصيب العربية ما اتغيرش بسبب التأمين', !!B && near(B.cost_budget, A.cost_budget), { A: A && A.cost_budget, B: B && B.cost_budget });
t('INSURANCE-BEFORE-SPLIT · نصيب الوكيل ما اتغيرش بسبب التأمين', !!B && near(B.agent, A.agent), { A: A && A.agent, B: B && B.agent });
t('INSURANCE-BEFORE-SPLIT · العمولة (هامش ديزل) مش متأثرة بالتأمين', !!B && near(B.comm, A.comm), { A: A && A.comm, B: B && B.comm });
t('INSURANCE-BEFORE-SPLIT · من غير بوليصة (تأمين صفر) مفيش بند خدمة', !!A && near(A.invoice, A.invoice) && !(A.invoice > P + (A.admin || 0) + 0.011), { invoice: A && A.invoice, admin: A && A.admin });
const over = PL.splitPrice(1000, 'single', 500, 2200, null, {});
t('INSURANCE-BEFORE-SPLIT · تأمين أكبر من السعر مرفوض', !!over && over.ok === false && over.code === 'INSURANCE_OVER_PRICE', over && over.code);
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
