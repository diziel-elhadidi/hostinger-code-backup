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

// ١) ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م + المواصفة النهائية ٣:٠٧–٣:١٠م): **الإداري ٣٪ فوق السعر** شغال،
//    والعمولة **بقت الباقي** (مش نسبة توزيع). نسبة ٧٪ (قرار ٤:٢٩م) اتلغت، والـ١٨٪ في الإعدادات للعرض بس.
//    فالمجموع ٣ + ١٨ = ٢١٪ إعداد مش أساس توزيع.
const r = P.ratesFor('single');
eq(r.admin_pct, 0.03, 'الإداري = ٣٪ (فوق السعر) — قاعدة شغالة');
eq(Math.round((r.admin_pct + r.comm_pct)*100)/100, 0.10, 'إعدادات: إداري ٣٪ + ديزل ٧٪ (قرار محمد ٢٨ ديسمبر ٨:٥٩م)');
eq(r.agent_pct, 0.02, 'نصيب الوكيل = ٢٪ (نموذج محمد ٢٨ ديسمبر ٩:٠٨م)');
eq(r.source, 'default', 'المصدر الافتراضي في قاعدة فاضية');

// ٢) ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م «القسط على ديزل» — عبر main): القسط **بيتخصم من نصيب ديزل**،
//    والعميل بيدفعه مدفون في السعر ⇒ الفاتورة = السعر + الإداري (القسط مش فوقها).
//    (بيُلغي توقّع ٢٥ ديسمبر: «التأمين بند مستقل مش بيتخصم قبل التوزيع».)
//    وقرار محمد ٢٨ ديسمبر (287154335): العربية بتاخد **سعرها المسجل** — والنسبة ٨٧٫٥٪ ملغية.
//   ٢٨ ديسمبر ٢٠٢٦ ٨:٥٩م (محمد): ديزل ٧٪ · وكيل ٣٪ · المنفّذ = الباقي. من غير سعر مورد مسجل:
//    المنفّذ = ١٠٬٠٠٠ − ٧٠٠ − ٣٠٠ = ٩٬٠٠٠ (الـ٨٠٪ القديمة ملغية).
const s = P.splitPrice(10000, 'single', null, 200);
eq(s.ok, true, 'التوزيع اتحسب');
eq(s.insurance, 200, 'قسط التأمين مسجّل في النتيجة');
eq(s.base, 10300, 'اللي قبل الضريبة = سعر العميل ١٠٬٠٠٠ + الإداري ٣٠٠');
eq(s.cost_budget, 8000, 'نصيب المالك = ٨٬٠٠٠ = ٩٬٣٠٠ − تأمين ١٣٪ ١٬٣٠٠ (محمد ٩:١٠م)');
eq(s.dizel_take, 800, 'نصيب ديزل = ٨٠٠ = (١٠٬٠٠٠ + ٣٠٠ إداري) − ٩٬٣٠٠ − ٢٠٠ وكيل (محمد ٩:٠٨م)');
eq(s.agent, 200, 'نصيب الوكيل = ٢٠٠ (٢٪)');
eq(s.invoice, 10300, 'الفاتورة = السعر ١٠٬٠٠٠ + الإداري ٣٠٠ (القسط جوّه السعر مش فوقه)');
eq(8000 + 800 + 200 + 1300, s.invoice, 'القفل: منفّذ + ديزل(بعد القسط، والوكيل جوّاه) + إداري + القسط المحجوز = الفاتورة');

// ٣) من غير تأمين (أو لسه مش متسعر) الحساب شغال بصفر
const z = P.splitPrice(10000, 'single', null, 0);
eq(z.base, 10300, 'من غير تأمين: اللي قبل الضريبة ١٠٬٣٠٠');
eq(z.cost_budget, 8000, 'من غير تأمين صريح: المالك ٨٬٠٠٠ (التأمين ١٣٪ من حسابه)');
eq(z.dizel_take, 800, 'من غير تأمين: ديزل ٨٠٠ = ١٠٬٣٠٠ − ٩٬٣٠٠ − ٢٠٠ وكيل');
eq(z.agent, 200, 'من غير تأمين: الوكيل ٢٠٠');
const n = P.splitPrice(10000, 'single');
eq(n.base, 10300, 'من غير تمرير تأمين خالص: اللي قبل الضريبة ١٠٬٣٠٠');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
