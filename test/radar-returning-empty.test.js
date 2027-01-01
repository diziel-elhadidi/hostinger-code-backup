'use strict';
// test/radar-returning-empty.test.js — RADAR-RETURNING-EMPTY
// العربية الفاضية الراجعة في اتجاه موقع التحميل بتظهر في الرادار **باتجاهها** (زاوية + جهة + مسافة للتحميل).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radarret-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'radar'));
R.ensure();
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
ins('trucks', { code: 'TR-RET', head_plate: 'ط ر 1', type: 'تريلا ستارة', tons: 30, status: 'متاحة', approval: 'معتمد' });
// العربية اتحركت من (30.00,31.00) لـ(30.10,31.00) → اتجاه شمال
const t0 = Date.now() - 12 * 60000;
ins('truck_position_history', { truck: 'TR-RET', lat: 30.00, lng: 31.00, acc: 20, speed: 0, ts: t0, source: 'app' });
ins('truck_position_history', { truck: 'TR-RET', lat: 30.10, lng: 31.00, acc: 20, speed: 60, ts: Date.now(), source: 'app' });
ins('truck_positions', { truck: 'TR-RET', lat: 30.10, lng: 31.00, acc: 20, speed: 60, ts: Date.now(), source: 'app' });
// آخر نقلة ليها: تحميلها شمال (30.50) → بترجع ناحية التحميل
ins('offers', { code: 'OF-RET', client: 'C-RET', from_place: 'القاهرة', to_place: 'أسيوط', from_lat: 30.50, from_lng: 31.00, to_lat: 27.18, to_lng: 31.18, status: 'مقفول' });
ins('operations', { code: 'OP-RET', offer: 'OF-RET', truck: 'TR-RET', status: 'تم التسليم' });

const find = () => R.emptyTrucks().find((t) => t.truck === 'TR-RET');
const a = find();
ok(!!a, 'العربية الفاضية ظاهرة في الرادار', !!a);
ok(a && a.heading && typeof a.heading.deg === 'number', 'معاها اتجاه (زاوية)', a && a.heading);
ok(a && a.heading && a.heading.deg >= 0 && a.heading.deg <= 20, 'الاتجاه شمال (≈٠°)', a && a.heading && a.heading.deg);
ok(a && a.heading && a.heading.label === 'شمال', 'والجهة بالعربي «شمال»', a && a.heading && a.heading.label);
ok(a && a.heading && a.heading.moved_km > 10, 'ومسافة الحركة محسوبة', a && a.heading && a.heading.moved_km);
ok(a && a.returning && a.returning.yes === true, 'راجعة في اتجاه موقع التحميل', a && a.returning);
ok(a && a.returning && a.returning.pickup_km > 40, 'ومسافة التحميل ظاهرة', a && a.returning && a.returning.pickup_km);
D.db.prepare("UPDATE offers SET from_lat=29.50 WHERE code='OF-RET'").run();
const b = find();
ok(b && b.returning && b.returning.yes === false, 'لما التحميل يبقى في الاتجاه العكسي مش «راجعة»', b && b.returning);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
