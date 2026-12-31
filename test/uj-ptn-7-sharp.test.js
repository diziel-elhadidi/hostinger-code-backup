'use strict';
// uj-ptn-7-sharp.test.js — UJ-PTN-7 «المستحقات والعمولة»: التوزيع المعتمد بيتقيد بالقيمة + العمولة (التزام واحد للشريك)،
// والقيد متوازن (مدين = دائن)، والتوزيع اللي قيمته صفر ما بيتقيدش.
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
try { D.db.exec("CREATE TABLE IF NOT EXISTS partner_distributions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, period TEXT, cur TEXT, partner TEXT, amount REAL, commission REAL, status TEXT, updated_at TEXT, paid_at TEXT)"); } catch (e) { }
try { D.db.exec("CREATE TABLE IF NOT EXISTS partner_withdrawals (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, partner TEXT, amount REAL, cur TEXT, method TEXT, status TEXT, paid_at TEXT)"); } catch (e) { }
D.db.prepare("INSERT INTO partner_distributions (code, period, cur, partner, amount, commission, status, updated_at) VALUES ('D1','2026-11','EGP','P1',100,10,'معتمد','2026-12-01')").run();
D.db.prepare("INSERT INTO partner_distributions (code, period, cur, partner, amount, commission, status, updated_at) VALUES ('D2','2026-11','EGP','P1',0,0,'معتمد','2026-12-01')").run();
const rows = P.distributionEntries();
const d1 = rows.filter((r) => r.ref === 'D1');
ok(d1.length === 1, 'التوزيع المعتمد بيتقيد مرة واحدة', d1.length);
const e = d1[0];
const debit = e.lines.reduce((a, l) => a + (+l.debit || 0), 0), credit = e.lines.reduce((a, l) => a + (+l.credit || 0), 0);
ok(debit === 110 && credit === 110, 'القيمة = ١٠٠ + عمولة ١٠ والقيد متوازن', [debit, credit]);
ok(e.lines.some((l) => l.party === 'P1' && (+l.credit || 0) === 110), 'الالتزام على الشريك نفسه', e.lines);
ok(!rows.some((r) => r.ref === 'D2'), 'التوزيع الصفري ما بيتقيدش', rows.map((r) => r.ref));
ok(e.kind === 'توزيع أرباح الشركاء', 'نوع القيد مكتوب', e.kind);
done();
