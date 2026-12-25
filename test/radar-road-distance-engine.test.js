'use strict';
// test/radar-road-distance-engine.test.js — UJ-RADAR-ROAD-DISTANCE (مسافة الطريق)
// لو محرك التوجيه رجّع مسافة طريق حقيقية: بنستبدل الخط المستقيم ونغيّر النوع لـroad.
// لو المحرك وقع أو رجّع تقدير: بنفضل على الخط المستقيم المعلَّم «تقريبي» — مفيش أرقام مخترعة.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radarroad-' + process.pid);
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
ins('trucks', { code: 'TR-RD', head_plate: 'ط ر د', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });
ins('truck_positions', { truck: 'TR-RD', lat: 30.35, lng: 31.25, acc: 20, speed: 0, ts: Date.now(), source: 'app' });
const find = (l) => l.find((t) => t.truck === 'TR-RD');
(async () => {
  ok(typeof R.emptyTrucksRoad === 'function', 'في نسخة async بتحسب مسافة الطريق', typeof R.emptyTrucksRoad);
  let calls = 0;
  const roadOk = async () => { calls++; return { km: 41.7, minutes: 38, kind: 'road' }; };
  const a = find(await R.emptyTrucksRoad({ lat: 30.04, lng: 31.23, roadKm: roadOk }));
  ok(!!a && a.distance_kind === 'road', 'مسافة الطريق بتستبدل الخط المستقيم والنوع road', a && a.distance_kind);
  ok(!!a && a.distance_km === 41.7 && a.approx === false, 'الرقم من المحرك (٤١.٧ كم) ومش معلَّم تقريبي', a && [a.distance_km, a.approx]);
  ok(!!a && Number.isFinite(a.straight_km) && a.straight_km < 41.7, 'والخط المستقيم محفوظ للمقارنة', a && a.straight_km);
  ok(!!a && a.road_minutes === 38, 'ومعاها زمن الطريق', a && a.road_minutes);
  ok(calls === 1, 'المحرك اتنادى مرة واحدة للعربية', calls);
  const roadFail = async () => { throw new Error('engine down'); };
  const b = find(await R.emptyTrucksRoad({ lat: 30.04, lng: 31.23, roadKm: roadFail }));
  ok(!!b && b.distance_kind === 'straight' && b.approx === true, 'محرك واقع = الخط المستقيم المعلَّم تقريبي (مش رقم مخترع)', b && [b.distance_kind, b.approx]);
  const roadEst = async () => ({ km: 54.2, kind: 'estimate' });
  const c = find(await R.emptyTrucksRoad({ lat: 30.04, lng: 31.23, roadKm: roadEst }));
  ok(!!c && c.distance_kind === 'straight', 'تقدير المحرك (estimate) مش بيتقال عليه مسافة طريق', c && c.distance_kind);
  let called = 0;
  const noRef = await R.emptyTrucksRoad({ roadKm: async () => { called++; return { km: 1, kind: 'road' }; } });
  ok(called === 0 && find(noRef).distance_km === undefined, 'من غير نقطة مرجعية المحرك مايتنداش خالص', called);
  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
