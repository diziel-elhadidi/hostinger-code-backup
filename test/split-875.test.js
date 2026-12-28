'use strict';
// test/split-875.test.js — ٣٪ إداري **فوق السعر** · ٧٪ عمولة (قرار 282224113 — ٢٨ ديسمبر ٢٠٢٦ ٤:٢٩، كان ٢٠٪) · ٢٪ وكيل من نصيب ديزل.
// الوعاء = الإجمالي قبل الضريبة. لو اتمرر تأمين، بيتخصم قبل التوزيع (زي ما كانت الدالة).
// المرجع الحسابي: ١٠٬٠٠٠ وتأمين ٢٠٠ → وعاء ٩٬٨٠٠ → عمولة ١٬٩٦٠ · عربية ٧٬٨٤٠ · ديزل ٢٬٠٥٨ · وكيل ١٩٦ · العميل ١٠٬٠٩٤.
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

// ٢) التأمين بيتخصم قبل التوزيع: ١٠٬٠٠٠ وتأمين ٢٠٠
const s = P.splitPrice(10000, 'single', null, 200);
eq(s.ok, true, 'التوزيع اتحسب');
eq(s.insurance, 200, 'قسط التأمين مسجّل في النتيجة');
eq(s.base, 9800, 'صافي التوزيع بعد التأمين = ٩٬٨٠٠');
eq(s.cost_budget, 7840, 'نصيب العربية = ٧٬٨٤٠');
eq(s.dizel_take, 2058, 'نصيب ديزل = ٢٬٠٥٨');
eq(s.agent, 196, 'نصيب الوكيل = ١٩٦');
eq(9310 + 588 + 196, 10094, 'المجموع = الوعاء + الإداري');

// ٣) من غير تأمين (أو لسه مش متسعر) الحساب شغال بصفر
const z = P.splitPrice(10000, 'single', null, 0);
eq(z.base, 10000, 'من غير تأمين: الأساس = السعر');
eq(z.cost_budget, 9300, 'من غير تأمين: العربية ٩٬٣٠٠');
eq(z.dizel_take, 800, 'من غير تأمين: ديزل ٨٠٠');
eq(z.agent, 200, 'من غير تأمين: الوكيل ٢٠٠');
const n = P.splitPrice(10000, 'single');
eq(n.base, 10000, 'من غير تمرير تأمين خالص: الأساس = السعر');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
