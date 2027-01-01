'use strict';
// uj-order-14-sharp.test.js — UJ-ORDER-14 «مصاريف الطريق والتحميل والتنزيل»
// كشف مصاريف النقلة: إجمالي/معتمد/بانتظار + تقسيم «مين يتحمل» + مصاريف الطلب + سقف النثريات اليومي.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-order14-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'roadexp'));
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };

ins('operations', { code: 'OP-R14', offer: 'OF-R14', truck: 'TR-1', status: 'جاري التنفيذ' });
ins('expenses', { code: 'EX-1', date: '2026-12-20', category: 'بوابات', amount: 100, bearer: 'على العميل', status: 'معتمد', operation: 'OP-R14', method: 'نقدي' });
ins('expenses', { code: 'EX-2', date: '2026-12-20', category: 'موازين', amount: 50, bearer: 'على الشركة', status: 'بانتظار الاعتماد', operation: 'OP-R14', method: 'نقدي' });

ok(R.tripExpenses('NO-SUCH') === null, 'نقلة مش موجودة بترجع null', null);
const t = R.tripExpenses('op-r14');
ok(!!t, 'كشف المصاريف بيرجع للنقلة (بأي حالة حروف)', !!t);
ok(t && t.totals.all === 150, 'إجمالي مصاريف النقلة 150', t && t.totals.all);
ok(t && t.totals.approved === 100, 'المعتمد 100', t && t.totals.approved);
ok(t && t.totals.pending === 50, 'اللي بانتظار الاعتماد 50', t && t.totals.pending);
ok(t && t.totals.order === 0 && Array.isArray(t.order_expenses), 'مصاريف الطلب منفصلة (فاضية هنا)', t && t.totals.order);
ok(t && t.by_bearer['على العميل'].total === 100 && t.by_bearer['على الشركة'].total === 50, 'التقسيم حسب مين يتحمل', t && t.by_bearer);
ok(t && t.expenses.length === 2, 'صفين المصاريف ظاهرين في الكشف', t && t.expenses.length);
ok(t && /مفيش صرف تلقائي/.test(String(t.rule)), 'القاعدة مكتوبة: مفيش صرف تلقائي', t && t.rule);

const cap = R.cfg().cap;
ok(R.validateNew({ category: 'بوابات', amount: 1000 }, { username: 'u1' }) === true, 'بند مش نثريات مش متأثر بالسقف', null);
let over = null; try { R.validateNew({ category: R.cfg().petty, amount: cap + 1, requested_by: 'u1' }, { username: 'u1' }); } catch (e) { over = e; }
ok(!!over && over.status === 400, 'نثريات فوق السقف اليومي بتترفض 400', over && over.message);
ok(R.validateNew({ category: R.cfg().petty, amount: 5, requested_by: 'u2' }, { username: 'u2' }) === true, 'نثريات تحت السقف بتعدي', null);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
