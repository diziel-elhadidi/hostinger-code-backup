'use strict';
// test/radar-road-distance.test.js — RADAR-ROAD-DISTANCE
// المسافة في الرادار: خط مستقيم **مكتوب إنه تقريبي** (distance_kind=straight · approx=true)،
// ونطاق البحث بيفلتر بيها. مفيش ادعاء إنها مسافة طريق.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radardist-' + process.pid);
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
ins('trucks', { code: 'TR-NEAR', head_plate: 'ط ن 1', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });
ins('trucks', { code: 'TR-FAR', head_plate: 'ط ف 1', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });
ins('truck_positions', { truck: 'TR-NEAR', lat: 30.05, lng: 31.25, acc: 20, speed: 0, ts: Date.now(), source: 'app' });
ins('truck_positions', { truck: 'TR-FAR', lat: 27.20, lng: 31.20, acc: 20, speed: 0, ts: Date.now(), source: 'app' });

const plain = R.emptyTrucks();
const pn = plain.find((t) => t.truck === 'TR-NEAR');
ok(!!pn && pn.distance_km === undefined, 'من غير نقطة مرجعية مفيش مسافة مخترعة', pn && pn.distance_km);

const withRef = R.emptyTrucks({ lat: 30.04, lng: 31.23 });
const a = withRef.find((t) => t.truck === 'TR-NEAR');
const b = withRef.find((t) => t.truck === 'TR-FAR');
ok(!!a && Number.isFinite(a.distance_km), 'مع نقطة مرجعية بتحسب مسافة', a && a.distance_km);
ok(!!a && a.distance_kind === 'straight', 'ونوعها «خط مستقيم» مش طريق', a && a.distance_kind);
ok(!!a && a.approx === true, 'ومعلّمة إنها تقريبية', a && a.approx);
ok(!!a && a.distance_km < 5, 'العربية القريبة مسافتها أقل من ٥ كم', a && a.distance_km);
ok(!!b && b.distance_km > 300, 'والبعيدة (أسيوط) مسافتها أكبر من ٣٠٠ كم', b && b.distance_km);

const near = R.emptyTrucks({ lat: 30.04, lng: 31.23, radius_km: 50 });
ok(near.length === 1 && near[0].truck === 'TR-NEAR', 'نطاق ٥٠ كم بيرجّع القريبة بس', near.map((x) => x.truck));
const wide = R.emptyTrucks({ lat: 30.04, lng: 31.23, radius_km: 500 });
ok(wide.length === 2, 'نطاق ٥٠٠ كم بيرجّع الاتنين', wide.length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
