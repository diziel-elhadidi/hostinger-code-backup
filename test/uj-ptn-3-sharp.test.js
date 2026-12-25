'use strict';
// uj-ptn-3-sharp.test.js — UJ-PTN-3 «الحصص والنسب»: إجمالي الحصص بيجمع الشراكات النشطة بس، وبيقرّب لرقمين عشريين،
// والشريك الموقوف أو المنتهي ما بيدخلش في الإجمالي.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));




const P = require(path.join(ROOT, 'partners'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
ok(typeof P.totalShares === 'function', 'فيه حساب إجمالي الحصص', typeof P.totalShares);
const t = P.totalShares([{ row: { status: 'نشط' }, now: 25 }, { row: { status: 'نشط' }, now: 30.5 }, { row: { status: 'موقوف' }, now: 44.5 }]);
ok(t === 55.5, 'الإجمالي = ٥٥.٥ (النشط بس)', t);
ok(P.totalShares([]) === 0, 'قايمة فاضية = صفر');
ok(P.totalShares([{ row: { status: 'نشط' }, now: 33.333 }, { row: { status: 'نشط' }, now: 33.333 }]) === 66.66, 'كل حصة بتتقرّب لرقمين عشريين قبل الجمع', P.totalShares([{ row: { status: 'نشط' }, now: 33.333 }, { row: { status: 'نشط' }, now: 33.333 }]));
const mb = P.monthBounds('2026-02');
ok(mb.from === '2026-02-01' && mb.to === '2026-02-28', 'حدود الشهر بتتحسب صح (فبراير ٢٨)', mb);
ok(P.monthBounds('2024-02').to === '2024-02-29', 'وسنة كبيسة ٢٩ فبراير', P.monthBounds('2024-02').to);
let bad = null; try { P.monthBounds('٢٠٢٦/٠٢'); } catch (e) { bad = e; }
ok(bad && bad.status === 400, 'شهر بصيغة غلط = مرفوض ٤٠٠', bad && bad.message);
done();
