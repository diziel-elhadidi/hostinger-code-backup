'use strict';
// test/split-875.test.js — ٣٪ إداري · ٧٪ عمولة · ٢٪ وكيل من نصيب ديزل.
// ---------------------------------------------------------------------------
// ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main — الترتيب الجديد): سعر العميل ← الإداري ٣٪ عليه ← اللي قبل الضريبة ←
//   التقسيم منه (العربية · الوكيل ٢٪ من السعر المتفق · ديزل الباقي). التأمين pass-through: بيتحصّل من
//   العميل مدفونًا في سطر النقل، وبيطلع لشركة التأمين، وصفر في نصيب ديزل.
// المرجع الحسابي: ١٠٬٠٠٠ وتأمين ٢٠٠ → إداري ٣٠٠ → اللي قبل الضريبة ١٠٬٣٠٠ → عمولة ٧٠٠ · عربية ٩٬٦٠٠ ·
//   ديزل ٥٠٠ · وكيل ٢٠٠ · العميل بيدفع ١٠٬٥٠٠ (١٠٬٣٠٠ + قسط ٢٠٠).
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

// ١) النسب الافتراضية: شركة ٢٣٪ (٣ إداري + ٢٠ عمولة) · وكيل ٢٪ · مالك ٧٥٪
const r = P.ratesFor('single');
eq(Math.round((r.admin_pct + r.comm_pct)*100)/100, 0.10, 'إداري + عمولة = ١٠٪ (٣ + ٧)');
eq(r.agent_pct, 0.02, 'نصيب الوكيل = ٢٪');
eq(r.source, 'default', 'المصدر الافتراضي في قاعدة فاضية');

// ٢) قرار محمد ٢٥ ديسمبر (٢:١٧ + ٩:٥٠م): التأمين بند مستقل — **مش بيتخصم قبل التوزيع**، والوعاء = السعر.
//    الفحص القديم كان بيثبت base = السعر − التأمين وده قرار ملغي.
const s = P.splitPrice(10000, 'single', null, 200);
eq(s.ok, true, 'التوزيع اتحسب');
eq(s.insurance, 200, 'قسط التأمين مسجّل في النتيجة');
eq(s.base, 10300, 'اللي قبل الضريبة = سعر العميل ١٠٬٠٠٠ + الإداري ٣٠٠');
eq(s.cost_budget, 9600, 'نصيب العربية = ٩٬٦٠٠ (اللي قبل الضريبة − العمولة ٧٠٠)');
eq(s.dizel_take, 700, 'نصيب ديزل = ٧٠٠ (٥٠٠ الباقي + قسط ٢٠٠ — مفيش شركة تأمين، فهو تأمين ديزل نفسه)');
eq(s.agent, 200, 'نصيب الوكيل = ٢٠٠');
eq(9600 + 700 + 200, s.invoice, 'المجموع = عربية + ديزل + وكيل = ١٠٬٥٠٠ = اللي العميل بيدفعه (القسط جوّه نصيب ديزل)');

// ٣) من غير تأمين (أو لسه مش متسعر) الحساب شغال بصفر
const z = P.splitPrice(10000, 'single', null, 0);
eq(z.base, 10300, 'من غير تأمين: اللي قبل الضريبة ١٠٬٣٠٠');
eq(z.cost_budget, 9600, 'من غير تأمين: العربية ٩٬٦٠٠');
eq(z.dizel_take, 500, 'من غير تأمين: ديزل ٥٠٠');
eq(z.agent, 200, 'من غير تأمين: الوكيل ٢٠٠');
const n = P.splitPrice(10000, 'single');
eq(n.base, 10300, 'من غير تمرير تأمين خالص: اللي قبل الضريبة ١٠٬٣٠٠');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
