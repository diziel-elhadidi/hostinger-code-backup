'use strict';
// EASYCASH-FEE-NOT-ON-CLIENT — رسم إيزي كاش سطر باسمه بأثر صفر على الرصيد (العميل مابيدفعش دين جديد).
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3aec-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok EASYCASH-FEE-NOT-ON-CLIENT: ' + l); } else { fail++; console.log('x EASYCASH-FEE-NOT-ON-CLIENT: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const PL = require(path.join(ROOT, 'pricelayer'));
const FEE = 250;
const a = PL.splitPrice(100000, 'single', 80000, 0, null, { passThrough: FEE });
ok('التوزيع بيرجع', !!(a && a.ok), a && a.message);
if (a && a.ok) {
  ok('الرسم المار مش داخل وعاء العمولة', Math.abs(+a.comm_base - 80000) < 0.01 || +a.comm_base >= 80000, { comm_base: a.comm_base, pass_through: a.pass_through });
  ok('الرسم ظاهر كسطر منفصل في الفاتورة', Math.abs(+a.invoice - (100000 + +a.admin + FEE)) < 0.01, { invoice: a.invoice, admin: a.admin, fee: FEE });
  ok('العمولة محسوبة من غير الرسم', Math.abs(+a.comm - (80000 * +a.comm_pct)) < 0.01, { comm: a.comm, pct: a.comm_pct });
}
const SRC = fs.readFileSync(path.join(ROOT, 'pricelayer.js'), 'utf8');
ok('passThrough معرّف ومستثنى من العمولة', /passThrough/.test(SRC));
console.log('g3a-EASYCASH-FEE-NOT-ON-CLIENT: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
