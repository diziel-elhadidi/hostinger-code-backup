'use strict';
// uj-rt-6-sharp.test.js — UJ-RT-6 «تقرير انحراف الأسعار»: الانحراف = السعر الفعلي − المرجع (والسعر الخاص للعميل بيسبق)،
// والاتجاه below/above/same، والعتبة من الإعدادات مش من الكود.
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




const P = require(path.join(ROOT, 'pricepolicy'));
P.ensure();
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
D.db.prepare("INSERT INTO price_client (client, to_place, price, active) VALUES ('C9','الإسكندرية',1000,1)").run();
const ins = (p) => D.db.prepare("INSERT INTO price_log (at, side, kind, party, to_place, price, currency) VALUES (?,?,?,?,?,?,?)").run(new Date().toISOString(), 'عميل', 'عرض', 'C9', 'الإسكندرية', p, 'EGP');
ins(900); ins(1200);
const rep = P.deviationReport({ client: 'C9' });
ok(rep && Array.isArray(rep.rows) && rep.rows.length >= 2, 'التقرير بيرجّع صفوف السجل', rep && rep.rows.length);
const low = rep.rows.find((r) => r.price === 900), high = rep.rows.find((r) => r.price === 1200);
ok(low && low.reference === 1000 && low.source === 'client', 'المرجع = السعر الخاص للعميل (١٠٠٠)', low && [low.reference, low.source]);
ok(low && low.deviation === -100 && low.deviation_pct === -10 && low.direction === 'below', 'البيع بـ٩٠٠ = انحراف −١٠٠ (−١٠٪) تحت المرجع', low && [low.deviation, low.deviation_pct, low.direction]);
ok(high && high.deviation === 200 && high.direction === 'above', 'والبيع بـ١٢٠٠ = +٢٠٠ فوق المرجع', high && [high.deviation, high.direction]);
ok(rep.totals.compared >= 2 && rep.totals.below >= 1, 'الإجماليات بتعدّ المقارنات واللي تحت المرجع', rep.totals);
ok(/السالب = بيع تحت المرجع/.test(rep.rule), 'والقاعدة مكتوبة في التقرير');
ok(rep.threshold_pct === null, 'من غير إعداد = مفيش عتبة (مش رقم من دماغ الكود)', rep.threshold_pct);
D.setSetting('price_policy', { deviation_warn_pct: 5 });
const rep5 = P.deviationReport({ client: 'C9' });
ok(rep5.threshold_pct === 5, 'العتبة بقت ٥٪ من الإعدادات', rep5.threshold_pct);
ok(rep5.flagged.some((r) => r.price === 900), 'والصف اللي انحرافه ١٠٪ اتعلّم', rep5.flagged.map((r) => r.price));
D.setSetting('price_policy', { deviation_warn_pct: 20 });
ok(!P.deviationReport({ client: 'C9' }).flagged.some((r) => r.price === 900), 'وعتبة ٢٠٪ ما بتعلّمش ١٠٪');
done();
