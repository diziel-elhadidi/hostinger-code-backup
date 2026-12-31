'use strict';
// test/radar-stale-as-old.test.js — RADAR-STALE-AS-OLD
// العربية اللي موقعها قديم بتفضل ظاهرة في الرادار بحالة «موقع قديم» وآخر تحديث،
// وحد القِدَم بيتقرا من الإعدادات (radar_stale_min) — مش رقم مكتوب في الكود.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radarstale-' + process.pid);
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
ins('trucks', { code: 'TR-STALE', head_plate: 'ط س 1', type: 'تريلا ستارة', tons: 30, status: 'متاحة', approval: 'معتمد' });
const oldTs = Date.now() - 40 * 60000;
ins('truck_positions', { truck: 'TR-STALE', lat: 30.05, lng: 31.25, acc: 20, speed: 0, ts: oldTs, source: 'app', driver: 'DRV-1' });
const find = () => R.emptyTrucks().find((t) => t.truck === 'TR-STALE');
const a = find();
ok(!!a, 'العربية بموقع قديم لسه ظاهرة في الرادار (مش اختفت)', !!a);
ok(a && a.last && a.last.state === 'stale', 'حالتها «موقع قديم»', a && a.last && a.last.state);
ok(a && a.last && a.last.stale === true, 'وفيها علم stale صريح', a && a.last && a.last.stale);
ok(a && a.last && a.last.age_min >= 39, 'ومعاها آخر تحديث بالدقايق', a && a.last && a.last.age_min);
D.setSetting('radar_stale_min', 60);
const b = find();
ok(b && b.last && b.last.state === 'live', 'لما الإعداد يبقى ٦٠ دقيقة نفس الموقع يبقى «مباشر»', b && b.last && b.last.state);
D.setSetting('radar_stale_min', 5);
const c = find();
ok(c && c.last && c.last.state === 'stale', 'ولما الإعداد يبقى ٥ دقايق يرجع «قديم»', c && c.last && c.last.state);
D.db.prepare('UPDATE truck_positions SET lat=?, lng=?, speed=?, ts=? WHERE truck=?').run(30.06, 31.26, 10, Date.now(), 'TR-STALE');
const d = find();
ok(d && d.last && d.last.state === 'live', 'موقع جديد = مباشر', d && d.last && d.last.state);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
