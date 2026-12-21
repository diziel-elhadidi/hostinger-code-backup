'use strict';
// test/split-875.test.js — قرار محمد ٢١ ديسمبر (النهائي): ٨٠٪ عربية · ٣٪ وكيل · ١٧٪ ديزل (١٢ إداري + ٥ عمولة).
// الوعاء = الإجمالي قبل الضريبة. لو اتمرر تأمين، بيتخصم قبل التوزيع (زي ما كانت الدالة).
// المرجع الحسابي: ١٠٬٠٠٠ وتأمين ٢٠٠ → وعاء ٩٬٨٠٠ → عربية ٧٬٨٤٠ · ديزل ١٬٦٦٦ · وكيل ٢٩٤.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.SPLIT_DIR || path.join(require('node:os').homedir(), '.dz-test-split875');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const P = require('../pricelayer');
let pass = 0, fail = 0;
const eq = (got, want, label) => { if (String(got) === String(want)) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + ' — طلع ' + got + ' والمطلوب ' + want); } };

// ١) النسب الافتراضية: شركة ٨٪ (٣ إداري + ٥ عمولة) · وكيل ٥٪ · مالك ٨٧٪
const r = P.ratesFor('single');
eq(Math.round((r.admin_pct + r.comm_pct)*100)/100, 0.17, 'نصيب ديزل = ١٧٪ (admin+comm)');
eq(r.agent_pct, 0.03, 'نصيب الوكيل = ٣٪');
eq(r.source, 'default', 'المصدر الافتراضي في قاعدة فاضية');

// ٢) التأمين بيتخصم قبل التوزيع: ١٠٬٠٠٠ وتأمين ٢٠٠
const s = P.splitPrice(10000, 'single', null, 200);
eq(s.ok, true, 'التوزيع اتحسب');
eq(s.insurance, 200, 'قسط التأمين مسجّل في النتيجة');
eq(s.base, 9800, 'صافي التوزيع بعد التأمين = ٩٬٨٠٠');
eq(s.cost_budget, 7840, 'نصيب العربية = ٧٬٨٤٠');
eq(s.dizel_take, 1666, 'نصيب ديزل = ١٬٦٦٦');
eq(s.agent, 294, 'نصيب الوكيل = ٢٩٤');
eq(7840 + 1666 + 294, 9800, 'المجموع = صافي التوزيع بالظبط');

// ٣) من غير تأمين (أو لسه مش متسعر) الحساب شغال بصفر
const z = P.splitPrice(10000, 'single', null, 0);
eq(z.base, 10000, 'من غير تأمين: الأساس = السعر');
eq(z.cost_budget, 8000, 'من غير تأمين: العربية ٨٬٠٠٠');
eq(z.dizel_take, 1700, 'من غير تأمين: ديزل ١٬٧٠٠');
eq(z.agent, 300, 'من غير تأمين: الوكيل ٣٠٠');
const n = P.splitPrice(10000, 'single');
eq(n.base, 10000, 'من غير تمرير تأمين خالص: الأساس = السعر');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
