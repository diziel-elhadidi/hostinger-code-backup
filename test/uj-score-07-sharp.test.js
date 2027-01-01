'use strict';
// uj-score-07-sharp.test.js — UJ-SCORE-07 «تقرير النواقص»: كل كيان ناقص مستنداته بيظهر بدرجته،
// مرتب من الأقل، والنواقص بتتجمّع بعددها لكل مستند، وفلتر «أقل من» شغال.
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




const S = require(path.join(ROOT, 'docscore'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
D.db.prepare("INSERT INTO trucks (code, head_plate) VALUES ('R7-A','ر أ')").run();
const fut = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
D.db.prepare("INSERT INTO trucks (code, head_plate, insurance_exp, head_exp, gps_no) VALUES ('R7-B','ر ب',?,?, 'G7')").run(fut, fut);
const rep = S.report({ kind: 'trucks' });
ok(rep && Array.isArray(rep.rows) && rep.total >= 2, 'التقرير فيه الكيانات الناقصة', rep && rep.total);
const codes = rep.rows.map((r) => r.code);
ok(codes.includes('R7-A') && codes.includes('R7-B'), 'والاتنين موجودين', codes);
ok(rep.rows[0].score <= rep.rows[rep.rows.length - 1].score, 'مرتب من الأقل درجة', rep.rows.map((r) => r.score));
ok(rep.by_kind.some((k) => k.entity === 'trucks' && k.count >= 2), 'تجميع بالنوع', rep.by_kind);
ok(rep.by_doc.some((d) => /صور العربية|إثبات الملكية/.test(d.doc) && d.count >= 1), 'تجميع بالناقص (كل مستند وعدده)', rep.by_doc.slice(0, 3));
const onlyA = S.report({ kind: 'trucks', below: 1 });
ok(!onlyA.rows.some((r) => r.code === 'R7-B'), 'فلتر «أقل من ١٪» بيشيل اللي فوقه', onlyA.rows.map((r) => r.code));
ok(rep.rows.every((r) => Array.isArray(r.missing)), 'كل صف فيه قايمة الناقص');
done();
