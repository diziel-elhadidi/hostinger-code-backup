'use strict';
// ============================================================================
// test/agent-comm-20pct-1225.test.js
// ١ يناير ٢٠٢٧ — اترحّل للموديل المعتمد (قرار محمد المؤكد مرتين ١/١ ٣:٠٧ ص و٥:٠٤ ص، عبر main):
//   ديزل ٨٪ إجمالي (٥٪ صافي + ٣٪ إداري سطر مستقل) · العربية ٨٠٪ × الناولون · الوكيل ٢٪ · التأمين ١٣٪ · العميل ١٠٣٪.
//   اللي اتغيّر عن نسخة ٢٨ ديسمبر: العمولة ٧٪ ⇒ ٨٪ · العربية = السعر − ٧٪ ⇒ ٨٠٪ × الناولون ·
//   والخدمة/التأمين (الباراميتر الرابع في splitPrice) **جوّه** الـ١٠٣٪ كسطر ١٣٪ — مش بند فوق السعر.
//
// المثال المرجعي بالحرف (١٠٬٠٠٠):
//   العميل ١٠٬٣٠٠ (١٠٣٪) · العربية ٨٬٠٠٠ (٨٠٪) · الوكيل ٢٠٠ · ديزل صافي ٥٠٠ + ٣٠٠ إداري = ٨٠٠ ·
//   التأمين ١٬٣٠٠ · والمجموع: ٨٬٠٠٠ + ٢٠٠ + ٨٠٠ + ١٬٣٠٠ = ١٠٬٣٠٠ (صفر فرق).
//
//   node test/agent-comm-20pct-1225.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-comm20-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const RD = require(path.join(ROOT, 'ratedefaults'));
const PL = require(path.join(ROOT, 'pricelayer'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) الرقم الافتراضي نفسه
ok(RD.DEFAULT_COMM_PCT === 0.08, 'ratedefaults: DEFAULT_COMM_PCT = ٨٪ (٥٪ صافي + ٣٪ إداري)', RD.DEFAULT_COMM_PCT);
ok(RD.DEFAULT_AGENT_PCT === 0.02 && RD.DEFAULT_ADMIN_ON_TOP_PCT === 0.03, 'الوكيل ٢٪ والإداري ٣٪ زي ما هم', { a: RD.DEFAULT_AGENT_PCT, d: RD.DEFAULT_ADMIN_ON_TOP_PCT });

// ٢) النسب الفعلية اللي الحساب بيقراها
const r = PL.ratesFor('single');
ok(r.admin_pct === 0.03 && r.comm_pct === 0.08 && r.agent_pct === 0.02, 'ratesFor(single): ٣٪ إداري · ٨٪ ديزل · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
ok(r.agent_from === 'dizel_share', 'الوكيل بيتخصم من نصيب ديزل', r.agent_from);

// ٣) المثال المرجعي بالحرف: ١٠٬٠٠٠
const s = PL.splitPrice(10000, 'single', null, 0);
ok(s.ok === true, 'التوزيع اتحسب', s);
ok(r2(s.invoice) === 10300, 'العميل بيدفع ١٠٬٣٠٠', r2(s.invoice));
ok(r2(s.cost_budget) === 8000, 'العربية بتاخد ٨٬٠٠٠ (٨٠٪ × الناولون)', r2(s.cost_budget));
ok(r2(s.agent) === 160, 'الوكيل ١٦٠ (٢٪ × نصيب العربية ٨٬٠٠٠ — كان ٢٪ من الوعاء = ٢٠٠)', r2(s.agent));
ok(r2(s.comm) === 540, 'عمولة ديزل الصافي ٥٤٠ (٥٪ من الوعاء + ٤٠ فرق عمولة الوكيل)', r2(s.comm));
ok(r2(s.admin) === 300, 'الإداري ٣٠٠ (٣٪ فوق السعر)', r2(s.admin));
ok(r2(s.dizel_take) === 840, 'ديزل ٥٤٠ + ٣٠٠ إداري = ٨٤٠', r2(s.dizel_take));
ok(r2(r2(s.cost_budget) + r2(s.agent) + r2(s.dizel_take) + r2(s.insurance_reserved)) === r2(s.invoice), 'المجموع بيقفل: ٨٬٠٠٠ + ٢٠٠ + ٨٠٠ + تأمين ١٬٣٠٠ = ١٠٬٣٠٠', r2(s.cost_budget) + r2(s.agent) + r2(s.dizel_take) + r2(s.insurance_reserved));

// ٤) نفس المثال والقسط المسجّل ٥٠٠. الباراميتر الرابع في splitPrice هو **قسط التأمين** (نفس بند الخدمة
//    اللي كان بيتكلم عنه قرار ٢٥ ديسمبر ٩:٣٧م) — وهو في الموديل المعتمد **جوّه** الـ١٠٣٪ كسطر ١٣٪،
//    والقسط المسجّل بيحل محل السطر طالما مش أكبر منه. على ١٠٬٠٠٠: القسط ٥٠٠ < سطر ١٬٣٠٠ ⇒
//    ديزل الصافي = ١٠٬٣٠٠ − ٨٬٠٠٠ − ٥٠٠ − ٢٠٠ = ١٬٦٠٠ · الإجمالي ١٠٬٣٠٠ زي ما هو.
const ins = PL.splitPrice(10000, 'single', null, 500);
ok(r2(ins.base) === 10300, 'قسط ٥٠٠: الوعاء = ١٠٬٣٠٠ (النقلة + الإداري)', r2(ins.base));
ok(r2(ins.cost_budget) === 8000, 'قسط ٥٠٠: العربية ٨٬٠٠٠ (القسط مش بيتخصم من المالك)', r2(ins.cost_budget));
ok(r2(ins.agent) === 160 && r2(ins.dizel_take) === 1640, 'قسط ٥٠٠: الوكيل ١٦٠ · ديزل ١٬٦٤٠ (١٠٬٣٠٠ − ٨٬٠٠٠ − ٥٠٠ − ١٦٠)', { agent: r2(ins.agent), dizel: r2(ins.dizel_take) });
ok(r2(r2(ins.cost_budget) + r2(ins.agent) + r2(ins.dizel_take) + 500) === r2(ins.base), 'قسط ٥٠٠: المجموع بيقفل على الوعاء ١٠٬٣٠٠ (القسط جوّه التقسيم)', r2(ins.cost_budget) + r2(ins.agent) + r2(ins.dizel_take));

// ٥) مقياس تاني: ٢٠٬٠٠٠ → عميل ٢٠٬٦٠٠ · عربية ١٦٬٠٠٠ · وكيل ٣٢٠ (٢٪ × ١٦٬٠٠٠) · ديزل ١٬٦٨٠
const b = PL.splitPrice(20000, 'single', null, 0);
ok(r2(b.invoice) === 20600 && r2(b.cost_budget) === 16000 && r2(b.agent) === 320 && r2(b.dizel_take) === 1680,
  '٢٠٬٠٠٠: عميل ٢٠٬٦٠٠ · عربية ١٦٬٠٠٠ · وكيل ٣٢٠ · ديزل ١٬٦٨٠', { inv: r2(b.invoice), truck: r2(b.cost_budget), agent: r2(b.agent), dizel: r2(b.dizel_take) });

// ٦) الوكيل من نصيب ديزل مش من العربية: لو الوكيل صفر، العربية ما بتتغيرش وديزل تزيد بقيمته
const noAgent = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0 });
ok(r2(noAgent.cost_budget) === 8000 && r2(noAgent.dizel_take) === 1000, 'بدون وكيل: العربية ٨٬٠٠٠ زي ما هي وديزل ١٬٠٠٠ (٢٠٪ من غير اتفاق مرفوضة)', { truck: r2(noAgent.cost_budget), dizel: r2(noAgent.dizel_take) });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
