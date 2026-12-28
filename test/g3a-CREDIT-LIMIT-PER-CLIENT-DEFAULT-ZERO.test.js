'use strict';
// CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO — حد ائتماني لكل عميل، الافتراضي صفر، والبوابة بتمنع الآجل
// على إصدار الفاتورة/الطلب/قبول العرض.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3acredit-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO: ' + l); } else { fail++; console.log('x CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const CG = require(path.join(ROOT, 'credit-gate'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const noLim = code(D.insert('parties', { name: 'عميل من غير حد', type: 'عميل مباشر', status: 'نشط' }, 'test'));
const withLim = code(D.insert('parties', { name: 'عميل بحد', type: 'عميل مباشر', status: 'نشط', credit_limit: 50000 }, 'test'));
const a = CG.evaluate(noLim, 5000, { payTerms: 'credit' });
ok('عميل من غير حد + آجل = ممنوع', a && a.ok === false, a);
ok('كود المنع CREDIT_LIMIT_UNSET', a && a.code === 'CREDIT_LIMIT_UNSET', a && a.code);
const b = CG.evaluate(noLim, 5000, { payTerms: 'immediate' });
ok('نفس العميل كاش = مسموح (مفيش مخاطرة آجل)', b && b.ok === true, b && b.code);
const c = CG.evaluate(withLim, 5000, { payTerms: 'credit' });
ok('عميل بحد 50,000 وطلب 5,000 = مسموح', c && c.ok === true, c);
const d = CG.evaluate(withLim, 60000, { payTerms: 'credit' });
ok('تجاوز الحد = مش مسموح بالكامل (over)', d && d.over === true, d && { over: d.over, after: d.after });
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
ok('البوابة مربوطة على مسار الطلب/العرض في السيرفر', /credit-gate/.test(SRC));
console.log('g3a-CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
