'use strict';
// ============================================================================
// test/agent-comm-20pct-1225.test.js  (الاسم للتاريخ — المضمون على نموذج ٣١ ديسمبر ٢٠٢٦)
// ---------------------------------------------------------------------------
// قرار محمد ٣١ ديسمبر ٢٠٢٦ (318119615 · 318126418) — المنشور على برود 1476f38209:
//   سعر العربية = إجمالي · المالك بياخد السعر − ٢٠٪ (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through).
//   التأمين والعمولة والوكيل كلهم نسبة من سعر العربية · الإداري ٣٪ فوق سعر العميل · ديزل الباقي.
//   (توقعات ٢٨ ديسمبر — عربية ٩٬٣٠٠ · ديزل ٨٠٠ · إجمالي ١٠٬٣٠٠ — اتلغت بالقرار ده.)
//
// المثال المرجعي بالحرف (١٠٬٠٠٠ بلا سعر مورد مسجّل ⇒ المالك = ١٠٬٠٠٠ − ٢٠٪):
//   العميل ١٠٬٣٠٠ (السعر + ٣٪ إداري فوقه) · المالك ٨٬٠٠٠ · تأمين محجوز ١٬٣٠٠ · وكيل ٢٠٠ · ديزل ٨٠٠.
//   والمجموع: ٨٬٠٠٠ + ١٬٣٠٠ + ٢٠٠ + ٨٠٠ = ١٠٬٣٠٠ (صفر فرق).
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

// ١) الأرقام الافتراضية نفسها
ok(RD.DEFAULT_COMM_PCT === 0.07, 'ratedefaults: DEFAULT_COMM_PCT = ٧٪', RD.DEFAULT_COMM_PCT);
ok(RD.DEFAULT_AGENT_PCT === 0.02 && RD.DEFAULT_ADMIN_ON_TOP_PCT === 0.03, 'الوكيل ٢٪ والإداري ٣٪ زي ما هم', { a: RD.DEFAULT_AGENT_PCT, d: RD.DEFAULT_ADMIN_ON_TOP_PCT });
ok(RD.DEFAULT_INSURANCE_RESERVE_PCT === 0.13, 'تأمين المالك ١٣٪ (قرار ٣١ ديسمبر)', RD.DEFAULT_INSURANCE_RESERVE_PCT);

// ٢) النسب الفعلية اللي الحساب بيقراها
const r = PL.ratesFor('single');
ok(r.admin_pct === 0.03 && r.comm_pct === 0.07 && r.agent_pct === 0.02, 'ratesFor(single): ٣٪ إداري · ٧٪ عمولة · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
ok(r.agent_from === 'dizel_share', 'الوكيل بيتخصم من نصيب ديزل', r.agent_from);

// ٣) المثال المرجعي: ١٠٬٠٠٠ بلا سعر مورد ⇒ المالك ٨٬٠٠٠ · تأمين ١٬٣٠٠ · وكيل ٢٠٠ · ديزل ٨٠٠
const s = PL.splitPrice(10000, 'single', null, 0);
ok(s.ok === true, 'التوزيع اتحسب', s.ok);
ok(r2(s.invoice) === 10300, 'العميل بيدفع ١٠٬٣٠٠ (١٠٬٠٠٠ + ٣٪ إداري فوقه)', r2(s.invoice));
ok(r2(s.owner_net) === 8000, 'المالك بياخد ٨٬٠٠٠ (السعر − ٢٠٪)', r2(s.owner_net));
ok(r2(s.insurance_reserved) === 1300, 'التأمين المحجوز ١٬٣٠٠ (١٣٪ من السعر)', r2(s.insurance_reserved));
ok(r2(s.agent) === 200, 'الوكيل ٢٠٠ (٢٪ من السعر)', r2(s.agent));
ok(r2(s.admin) === 300, 'الإداري ٣٠٠ (٣٪ فوق السعر)', r2(s.admin));
ok(r2(s.dizel_take) === 800, 'ديزل ٨٠٠ = ١٠٬٣٠٠ − ٨٬٠٠٠ − ١٬٣٠٠ − ٢٠٠', r2(s.dizel_take));
ok(r2(r2(s.owner_net) + r2(s.insurance_reserved) + r2(s.agent) + r2(s.dizel_take)) === r2(s.invoice), 'المجموع بيقفل: ٨٬٠٠٠ + ١٬٣٠٠ + ٢٠٠ + ٨٠٠ = ١٠٬٣٠٠', r2(s.owner_net) + r2(s.insurance_reserved) + r2(s.agent) + r2(s.dizel_take));

// ٤) نفس المثال والقبض/القسط متسجل (٥٠٠): القسط المكتوب بيكسب على نسبة الـ١٣٪ ⇒ المالك ٨٬٨٠٠
const ins = PL.splitPrice(10000, 'single', null, 500);
ok(r2(ins.insurance_reserved) === 500, 'قسط ٥٠٠: المحجوز ٥٠٠ (المكتوب على النقلة بيكسب)', r2(ins.insurance_reserved));
ok(r2(ins.owner_net) === 8800, 'قسط ٥٠٠: المالك ٨٬٨٠٠ (١٠٬٣٠٠ − ٥٠٠ − ٢٠٠ − ٨٠٠)', r2(ins.owner_net));
ok(r2(ins.agent) === 200 && r2(ins.dizel_take) === 800, 'قسط ٥٠٠: الوكيل ٢٠٠ · ديزل ٨٠٠ زي ما هم', { agent: r2(ins.agent), dizel: r2(ins.dizel_take) });
ok(r2(r2(ins.owner_net) + r2(ins.insurance_reserved) + r2(ins.agent) + r2(ins.dizel_take)) === r2(ins.invoice), 'قسط ٥٠٠: المجموع بيقفل على ١٠٬٣٠٠', r2(ins.owner_net) + r2(ins.insurance_reserved) + r2(ins.agent) + r2(ins.dizel_take));

// ٥) مقياس تاني: ٢٠٬٠٠٠ ⇒ عميل ٢٠٬٦٠٠ · مالك ١٦٬٠٠٠ · تأمين ٢٬٦٠٠ · وكيل ٤٠٠ · ديزل ١٬٦٠٠
const b = PL.splitPrice(20000, 'single', null, 0);
ok(r2(b.invoice) === 20600 && r2(b.owner_net) === 16000 && r2(b.insurance_reserved) === 2600 && r2(b.agent) === 400 && r2(b.dizel_take) === 1600,
  '٢٠٬٠٠٠: عميل ٢٠٬٦٠٠ · مالك ١٦٬٠٠٠ · تأمين ٢٬٦٠٠ · وكيل ٤٠٠ · ديزل ١٬٦٠٠', { inv: r2(b.invoice), owner: r2(b.owner_net), ins: r2(b.insurance_reserved), agent: r2(b.agent), dizel: r2(b.dizel_take) });

// ٦) من غير وكيل: نصيب الوكيل بيروح لديزل — المالك والتأمين ما بيتغيروش
const noAgent = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0 });
ok(r2(noAgent.owner_net) === 6700 && r2(noAgent.insurance_reserved) === 1300 && r2(noAgent.dizel_take) === 2300, 'بدون وكيل (عمولة ٢٠٪): مالك ٦٬٧٠٠ · تأمين ١٬٣٠٠ · ديزل ٢٬٣٠٠', { owner: r2(noAgent.owner_net), ins: r2(noAgent.insurance_reserved), dizel: r2(noAgent.dizel_take) });
ok(r2(r2(noAgent.owner_net) + r2(noAgent.insurance_reserved) + r2(noAgent.dizel_take)) === r2(noAgent.invoice), 'بدون وكيل: المجموع بيقفل على ١٠٬٣٠٠', r2(noAgent.owner_net) + r2(noAgent.insurance_reserved) + r2(noAgent.dizel_take));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
