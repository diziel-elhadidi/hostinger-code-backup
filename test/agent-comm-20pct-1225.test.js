'use strict';
// ============================================================================
// test/agent-comm-20pct-1225.test.js
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282224113): العمولة = النسبة المكتوبة على النقلة، ولو مفيش تبقى **٧٪** من الإعدادات.
//   الـ٢٠٪ (قرار ٢٥ ديسمبر ٢:١٧) اتشالت كافتراضي — ده تحديث لتيست كان بيثبت الـ٢٠٪.
// عمولة الوكيل ٢٪ من نصيب ديزل (قرار ٢٥ ديسمبر، لسه ساري).
//
// المثال المرجعي بالحرف (١٠٬٠٠٠):
//   العميل ١٠٬٣٠٠ (السعر + ٣٪ إداري فوقه) · العربية ٩٬٣٠٠ (١٠٬٠٠٠ − ٧٪) · الوكيل ٢٠٠ ·
//   ديزل ٧٠٠ + ٣٠٠ إداري = ١٬٠٠٠ (ناقص ٢٠٠ وكيل = ٨٠٠) · والمجموع: ٩٬٣٠٠ + ٢٠٠ + ٨٠٠ = ١٠٬٣٠٠ (صفر فرق).
//
// على b98391d2 (عمولة ٥٪) بيفشل: العربية بتطلع ٩٬٥٠٠ وديزل ٦٠٠. الافتراضي دلوقتي ٧٪.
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
ok(RD.DEFAULT_COMM_PCT === 0.07, 'ratedefaults: DEFAULT_COMM_PCT = ٧٪ (قرار ٢٨ ديسمبر 282224113)', RD.DEFAULT_COMM_PCT);
ok(RD.DEFAULT_AGENT_PCT === 0.02 && RD.DEFAULT_ADMIN_ON_TOP_PCT === 0.03, 'الوكيل ٢٪ والإداري ٣٪ زي ما هم', { a: RD.DEFAULT_AGENT_PCT, d: RD.DEFAULT_ADMIN_ON_TOP_PCT });

// ٢) النسب الفعلية اللي الحساب بيقراها
const r = PL.ratesFor('single');
ok(r.admin_pct === 0.03 && r.comm_pct === 0.07 && r.agent_pct === 0.02, 'ratesFor(single): ٣٪ إداري · ٧٪ عمولة · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
ok(r.agent_from === 'dizel_share', 'الوكيل بيتخصم من نصيب ديزل', r.agent_from);

// ٣) المثال المرجعي بالحرف: ١٠٬٠٠٠
const s = PL.splitPrice(10000, 'single', null, 0);
ok(s.ok === true, 'التوزيع اتحسب', s);
ok(r2(s.invoice) === 10300, 'العميل بيدفع ١٠٬٣٠٠', r2(s.invoice));
ok(r2(s.cost_budget) === 9300, 'العربية بتاخد ٩٬٣٠٠ (١٠٬٠٠٠ − ٧٪)', r2(s.cost_budget));
ok(r2(s.agent) === 200, 'الوكيل ٢٠٠ (٢٪ من الوعاء، من نصيب ديزل)', r2(s.agent));
ok(r2(s.comm) === 700, 'عمولة ديزل ٧٠٠ (٧٪ من الوعاء)', r2(s.comm));
ok(r2(s.admin) === 300, 'الإداري ٣٠٠ (٣٪ فوق السعر)', r2(s.admin));
ok(r2(s.dizel_take) === 800, 'ديزل ٧٠٠ + ٣٠٠ إداري − ٢٠٠ وكيل = ٨٠٠', r2(s.dizel_take));
ok(r2(r2(s.cost_budget) + r2(s.agent) + r2(s.dizel_take)) === r2(s.invoice), 'المجموع بيقفل: ٩٬٣٠٠ + ٢٠٠ + ٨٠٠ = ١٠٬٣٠٠', r2(s.cost_budget) + r2(s.agent) + r2(s.dizel_take));

// ٤) نفس المثال والخدمة/التأمين متسجل (٥٠٠).
//    قرار محمد ٢١ ديسمبر: «الوعاء = الريت + القسط، بلا خصم — القسط مدفون في الإجمالي».
//    وقرار ٢٥ ديسمبر ٩:٣٧م (256271767): «الخدمة بتتضاف على سعر العميل في رقم واحد شامل الخدمة، ومش بتتخصم من المالك».
//    يعني الوعاء ١٠٬٠٠٠ · عربية ٨٬٠٠٠ · وكيل ٢٠٠ · عمولة ٢٬٠٠٠ · إداري ٣١٥ (٣٪ على ١٠٬٥٠٠) · ديزل ٢٬١١٥ · العميل ١٠٬٨١٥.
//    (التوقع القديم ٩٬٥٠٠ / ٧٬٦٠٠ / ١٩٠ كان بيخصم القسط قبل التوزيع — اتلغى بالقرارين دول.)
const ins = PL.splitPrice(10000, 'single', null, 500);
ok(r2(ins.base) === 10000, 'خدمة ٥٠٠: الوعاء ١٠٬٠٠٠ (بلا خصم — قرار ٢١ ديسمبر + 256271767)', r2(ins.base));
ok(r2(ins.cost_budget) === 9300, 'خدمة ٥٠٠: العربية ٩٬٣٠٠ (الخدمة مش بتتخصم من المالك — 256271767)', r2(ins.cost_budget));
ok(r2(ins.agent) === 200 && r2(ins.dizel_take) === 815, 'خدمة ٥٠٠: الوكيل ٢٠٠ · ديزل ٨١٥ (٧٠٠ عمولة + ٣١٥ إداري − ٢٠٠ وكيل)', { agent: r2(ins.agent), dizel: r2(ins.dizel_take) });
ok(r2(r2(ins.cost_budget) + r2(ins.agent) + r2(ins.dizel_take)) === r2(r2(ins.base) + r2(ins.admin)), 'خدمة ٥٠٠: المجموع بيقفل على الوعاء + الإداري = ١٠٬٣١٥ (الخدمة بره التقسيم)', r2(ins.cost_budget) + r2(ins.agent) + r2(ins.dizel_take));

// ٥) مقياس تاني: ٢٠٬٠٠٠ → عميل ٢٠٬٦٠٠ · عربية ١٦٬٠٠٠ · وكيل ٤٠٠ · ديزل ٤٬٢٠٠
const b = PL.splitPrice(20000, 'single', null, 0);
ok(r2(b.invoice) === 20600 && r2(b.cost_budget) === 18600 && r2(b.agent) === 400 && r2(b.dizel_take) === 1600,
  '٢٠٬٠٠٠: عميل ٢٠٬٦٠٠ · عربية ١٨٬٦٠٠ · وكيل ٤٠٠ · ديزل ١٬٦٠٠', { inv: r2(b.invoice), truck: r2(b.cost_budget), agent: r2(b.agent), dizel: r2(b.dizel_take) });

// ٦) الوكيل من نصيب ديزل مش من العربية: لو الوكيل صفر، العربية ما بتتغيرش وديزل تزيد بقيمته
const noAgent = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0 });
ok(r2(noAgent.cost_budget) === 8000 && r2(noAgent.dizel_take) === 2300, 'بدون وكيل: العربية ٨٬٠٠٠ زي ما هي وديزل ٢٬٣٠٠', { truck: r2(noAgent.cost_budget), dizel: r2(noAgent.dizel_take) });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
