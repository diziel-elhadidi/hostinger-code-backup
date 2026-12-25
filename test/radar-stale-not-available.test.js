'use strict';
// test/radar-stale-not-available.test.js — UJ-RADAR-STALE-NOT-AVAILABLE
// العربية اللي موقعها أقدم من حد القِدَم ماتتحسبش في «متاحة الآن» — تفضل ظاهرة ومعلّمة، بس مش في العدّاد.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const RC = require(path.join(ROOT, 'public', 'radar-client.js'));
const DIR = path.join(os.homedir(), '.dz-test-radaravail-' + process.pid);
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
const fresh = (code) => { ins('trucks', { code, head_plate: code, type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' }); ins('truck_positions', { truck: code, lat: 30.05, lng: 31.25, acc: 20, speed: 0, ts: Date.now(), source: 'app' }); };
fresh('TR-A'); fresh('TR-B');
const data = () => ({ radius_km: 100, radii: R.radii(), updated_min: 1, trucks: R.emptyTrucks({ lat: 30.04, lng: 31.23, radius_km: 100 }) });
const count = (html) => Number((html.match(/<b>(\d+)<\/b> متاحة الآن/) || [])[1]);
const before = RC.render(data());
ok(count(before) === 2, 'قبل: ٢ متاحة', count(before));
// نفس العربية بموقع قديم (ساعتين)
D.db.prepare('UPDATE truck_positions SET ts=? WHERE truck=?').run(Date.now() - 120 * 60000, 'TR-B');
const after = RC.render(data());
ok(count(after) === 1, 'بعد: القديمة ماتحسبتش — العدّاد ١', count(after));
ok(/موقعها قديم/.test(after) && /ط|TR-B/.test(after), 'بس لسه ظاهرة في الجدول ومعلّمة', null);
ok(/عربية واحدة موقعها قديم — مش محسوبة في المتاح/.test(after), 'وفيها سطر بيشرح الفرق', null);
const api = R.emptyTrucks({ lat: 30.04, lng: 31.23, radius_km: 100 });
ok(api.filter((t) => t.last && !(t.last.stale || t.last.state === 'stale')).length === 1, 'ونفس الحساب في الـAPI (متاح = غير قديم)', api.length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
