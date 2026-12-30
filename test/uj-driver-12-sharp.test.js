'use strict';
// uj-driver-12-sharp.test.js — UJ-DRIVER-12 «مصروفات الطريق»
// مصاريف النقلة بتتجمع من سجل المصروفات + مصاريف الطلب المرتبطة، مقسومة على مين يتحملها،
// والاعتماد بيتفصل عن المعلّق. وسقف النثريات اليومي بيتفرض قبل الحفظ.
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
const R = require(path.join(ROOT, 'roadexp'));

D.db.exec("CREATE TABLE IF NOT EXISTS operations(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, offer TEXT, truck TEXT)");
D.db.exec("CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, category TEXT, amount REAL, method TEXT, bearer TEXT, details TEXT, status TEXT, requested_by TEXT, decided_by TEXT, decided_at TEXT, truck TEXT, operation TEXT)");
D.db.exec("CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL)");
D.db.prepare("INSERT INTO operations(code,offer,truck) VALUES('OP-T1','OF-1','TR-9')").run();
const ins = D.db.prepare("INSERT INTO expenses(date,category,amount,bearer,status,requested_by,truck,operation) VALUES(?,?,?,?,?,?,?,?)");
ins.run('2026-12-20', 'كارتة الطريق', 100, 'على العميل', 'معتمد', 'drv1', 'TR-9', 'OP-T1');
ins.run('2026-12-20', 'بوابات', 50, 'على الشركة', 'بانتظار الاعتماد', 'drv1', 'TR-9', 'OP-T1');
ins.run('2026-12-20', 'موازين', 25, '', 'معتمد', 'drv1', 'TR-9', 'OP-T1');
D.db.prepare("INSERT INTO request_expenses(offer_code,kind,bearer,amount) VALUES('OF-1','نولون','على المورد',40)").run();

const t = R.tripExpenses('op-t1');
ok(!!t && t.operation === 'OP-T1', 'كشف مصاريف النقلة بيتجاب بكود النقلة (حروف صغيرة برضه)', t && t.operation);
ok(t.totals.all === 175, 'إجمالي المصاريف ١٠٠+٥٠+٢٥ = ١٧٥', t && t.totals);
ok(t.totals.approved === 125, 'المعتمد ١٢٥ بس (المعلّق مش محسوب)', t && t.totals.approved);
ok(t.totals.pending === 50, 'والمعلّق ٥٠ منفصل', t && t.totals.pending);
ok(t.totals.order === 40, 'ومصاريف الطلب المرتبطة (نولون المورد) ٤٠', t && t.totals.order);
ok(t.by_bearer['على العميل'].total === 125 && t.by_bearer['على الشركة'].total === 50, 'التقسيم على مين يتحمل: العميل ١٢٥ (١٠٠ + ٢٥ مسؤول افتراضي) والشركة ٥٠', t && t.by_bearer);
ok(t.expenses.every((r) => String(r.bearer || '').trim() !== ''), 'المصروف اللي «مين يتحمل» فاضي بياخد المسؤول الافتراضي لنوعه', t.expenses.map((r) => r.bearer));
ok(t.by_category['كارتة الطريق'] === 100 && t.by_category['بوابات'] === 50, 'والتقسيم على نوع المصروف', t && t.by_category);
ok(R.tripExpenses('OP-NOPE') === null, 'نقلة مش موجودة = null مش صفر', R.tripExpenses('OP-NOPE'));

// سقف النثريات اليومي: فوق السقف مرفوض قبل الحفظ
const cap = R.cfg().cap, petty = R.cfg().petty;
let over = null;
try { R.validateNew({ category: petty, amount: cap + 1, requested_by: 'drv1', date: '2026-12-20' }, { username: 'drv1' }); } catch (e) { over = e; }
ok(over && over.status === 400 && /سقف/.test(over.message), 'نثريات فوق السقف اليومي مرفوضة ٤٠٠ برسالة السقف', over && over.message);
ok(R.validateNew({ category: petty, amount: 10, requested_by: 'drv1', date: '2026-12-20' }, { username: 'drv1' }) === true, 'وتحت السقف بتعدّي', true);
ok(R.validateNew({ category: 'كارتة الطريق', amount: 9999, requested_by: 'drv1' }, { username: 'drv1' }) === true, 'وغير النثريات مش مربوط بالسقف', true);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
