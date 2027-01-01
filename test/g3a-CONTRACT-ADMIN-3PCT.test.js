'use strict';
// CONTRACT-ADMIN-3PCT — الـ٣٪ أدمن سطر منفصل فوق سعر العميل + عمولة ديزل تتحسم من مستحقات الناقل.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3a3pct-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CONTRACT-ADMIN-3PCT: ' + l); } else { fail++; console.log('x CONTRACT-ADMIN-3PCT: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const PL = require(path.join(ROOT, 'pricelayer'));
const P = 10000, COST = 7000;
const c = PL.splitPrice(P, 'contract', COST);
ok('توزيع العقد بيرجع نتيجة', !!(c && c.ok), c && c.message);
if (c && c.ok) {
  // M-436: الإداري = ٣٪ × B (B = سعر المالك ÷ ٠٫٨٠ = ٧٬٠٠٠ ÷ ٠٫٨٠ = ٨٬٧٥٠) = ٢٦٢٫٥٠ — مش ٣٪ × سعر العميل.
  ok('الإداري ٣٪ × B ٨٬٧٥٠ = ٢٦٢٫٥٠', Math.abs(+c.admin - 262.5) < 0.01, c.admin);
  // M-436: الفاتورة قبل الضريبة = T = ١٠٬٠٠٠ — الإداري جوّه السعر مش فوقه.
  ok('الفاتورة = T = ١٠٬٠٠٠ (الإداري جوّه)', Math.abs(+c.invoice - P) < 0.01, c.invoice);
  // ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد): العربية بتاخد سعرها بالظبط — مفيش خصم عمولة من ميزانية الناقل.
// في العقد: الميزانية = رقم العقد + الإداري − الوكيل = ١٠٬١٠٠ (العمولة مش بتتخصم من الناقل).
// ١ يناير ٢٠٢٧ (الموديل المعتمد): نصيب العربية = ٨٠٪ × الناولون. سعر المورد المسجّل (٧٬٠٠٠) بيان مرجعي
// مش مبلغ الصرف — moneyrule: «المالك = نسبة المالك × الناولون».
// M-436: المالك = الباقي (T − ديزل − تأمين − وكيل) = ١٠٬٠٠٠ − ٧٣٥ − ١٬١٣٧٫٥٠ − ١٤٠ = ٧٬٩٨٧٫٥٠ — مش ٨٠٪ × الناولون.
ok('ميزانية الناقل في العقد = الباقي ٧٬٩٨٧٫٥٠', Math.abs(+c.cost_budget - 7987.5) < 0.01, { cost_budget: c.cost_budget, cost: COST });
}
const s = PL.splitPrice(P, 'single', COST);
if (s && s.ok) {
  ok('نقلة فردية: الإداري ٣٪ × B = ٢٦٢٫٥٠ (جوّه T)', Math.abs(+s.admin - 262.5) < 0.01, s.admin);
  ok('نقلة فردية: ميزانية الناقل = الباقي ٧٬٩٨٧٫٥٠', Math.abs(+s.cost_budget - 7987.5) < 0.01, { cost_budget: s.cost_budget, cost: COST });
}
console.log('g3a-CONTRACT-ADMIN-3PCT: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
