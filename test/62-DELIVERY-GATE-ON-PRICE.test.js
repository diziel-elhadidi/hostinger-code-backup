'use strict';
// DELIVERY-GATE-ON-PRICE (٣٠/١٢/٢٠٢٦، قرار محمد عبر main):
//   بوابة التسليم (١٣) بتقارن على سعر العميل المتفق عليه (price) — الرسم الإداري ٣٪ هامش ديزل
//   وبيتحصل في مرحلة ١٤، مش شرط للتسليم.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g62-price');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const DG = require('../delivergate');
const OP = 'OP-2026-130068';
const op = { code: OP, offer: '', status: 'في الطريق', client_price: 21500, cinv: 22145, c_cur: 'جنيه', c_class: 'شركة', pay_terms: 'نقدي' };
const comp = { maps: { ops: new Map([[OP, op]]), off: new Map() }, R: { operations: [op] } };
const withPaid = (n) => DG.check(OP, comp, { paidFor: () => ({ collected: n }) });

console.log('== DELIVERY-GATE-ON-PRICE ==');
const a = withPaid(21500);
ok('المطلوب عند التسليم = ٢١٬٥٠٠ (سعر العميل) مش ٢٢٬١٤٥', a.due === 21500, a.due);
ok('collected=21500 ⇒ ١٣ تعدّي', a.ok === true && a.missing === 0, { ok: a.ok, missing: a.missing });
const b = withPaid(20000);
ok('collected=20000 ⇒ ترفض بناقص ١٬٥٠٠', b.ok === false && b.missing === 1500, { ok: b.ok, missing: b.missing });
const c = withPaid(22145);
ok('لو حصّل الإداري كمان (22145) برضه يعدّي', c.ok === true && c.missing === 0);
ok('السبب BALANCE_OPEN لما ناقص', b.why === 'BALANCE_OPEN', b.why);
const SRC = fs.readFileSync(path.join(__dirname, '..', 'delivergate.js'), 'utf8');
ok('الكود بيقرا client_price أولًا', /num\(o\.client_price\) \|\| require\('\.\/paygate'\)\.clientTotalDue\(o\)/.test(SRC));
ok('البند معلَّم في الكود', /DELIVERY-GATE-ON-PRICE/.test(SRC));
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
