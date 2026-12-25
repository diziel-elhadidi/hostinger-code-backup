'use strict';
// test/radar-radius-settings.test.js — RADAR-RADIUS-SETTINGS
// العميل يختار نطاق البحث من قايمة في الإعدادات (١٠ · ٥٠ · ١٠٠ · ٢٥٠ · ٥٠٠ كم · مصر كل).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radarradii-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'radar'));
R.ensure();
ok(typeof R.radii === 'function', 'الرادار بياخد قايمة أنصاف الأقطار من الإعدادات', typeof R.radii);
const dflt = R.radii();
ok(Array.isArray(dflt) && dflt.length === 6, 'القايمة الافتراضية ٦ اختيارات', dflt);
ok(dflt[0] === 10 && dflt[4] === 500 && dflt[5] === 'مصر كل', 'القيم: ١٠ · … · ٥٠٠ · مصر كل', dflt);
D.setSetting('radar_radii', [5, 25, 'مصر كل']);
const mine = R.radii();
ok(mine.length === 3 && mine[0] === 5 && mine[1] === 25, 'إعداد العميل بيتقرا زي ما هو', mine);
D.setSetting('radar_radii', ['خربان', -3, 0, 120]);
const cleaned = R.radii();
ok(cleaned.length === 1 && cleaned[0] === 120, 'القيم الغلط بتتشال والباقي بيفضل', cleaned);
D.setSetting('radar_radii', []);
ok(R.radii().length === 6, 'إعداد فاضي بيرجع الافتراضي', R.radii());
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
