'use strict';
// test/split-875.test.js — ٢٢ ديسمبر ٢٠٢٦ (قرار محمد 220855224 — عبر main): ٨٩٪ عربية · ٣٪ إداري · ٥٪ عمولة · ٣٪ وكيل.
// كان ٨٠/١٢/٥/٣ من كوميت f4e7eb7c (٢١ ديسمبر) — اتلغى بقراره.
// الوعاء = الإجمالي قبل الضريبة. لو اتمرر تأمين، بيتخصم قبل التوزيع (زي ما كانت الدالة).
// المرجع الحسابي: ١٠٬٠٠٠ وتأمين ٢٠٠ → وعاء ٩٬٨٠٠ → عربية ٨٬٧٢٢ · ديزل ٧٨٤ · وكيل ٢٩٤.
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
eq(Math.round((r.admin_pct + r.comm_pct)*100)/100, 0.08, 'نصيب ديزل = ٨٪ (admin ٣ + comm ٥)');
eq(r.agent_pct, 0.03, 'نصيب الوكيل = ٣٪');
eq(r.source, 'settings', 'المصدر = الإعدادات المخزَّنة (بذرة قراره، مفيش افتراضي صامت)');

// ٢) التأمين بيتخصم قبل التوزيع: ١٠٬٠٠٠ وتأمين ٢٠٠
const s = P.splitPrice(10000, 'single', null, 200);
eq(s.ok, true, 'التوزيع اتحسب');
eq(s.insurance, 200, 'قسط التأمين مسجّل في النتيجة');
eq(s.base, 9800, 'صافي التوزيع بعد التأمين = ٩٬٨٠٠');
eq(s.cost_budget, 8722, 'نصيب العربية = ٨٬٧٢٢');
eq(s.dizel_take, 784, 'نصيب ديزل = ٧٨٤');
eq(s.agent, 294, 'نصيب الوكيل = ٢٩٤');
eq(8722 + 784 + 294, 9800, 'المجموع = صافي التوزيع بالظبط');

// ٣) من غير تأمين (أو لسه مش متسعر) الحساب شغال بصفر
const z = P.splitPrice(10000, 'single', null, 0);
eq(z.base, 10000, 'من غير تأمين: الأساس = السعر');
eq(z.cost_budget, 8900, 'من غير تأمين: العربية ٨٬٩٠٠');
eq(z.dizel_take, 800, 'من غير تأمين: ديزل ٨٠٠');
eq(z.agent, 300, 'من غير تأمين: الوكيل ٣٠٠');
const n = P.splitPrice(10000, 'single');
eq(n.base, 10000, 'من غير تمرير تأمين خالص: الأساس = السعر');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
