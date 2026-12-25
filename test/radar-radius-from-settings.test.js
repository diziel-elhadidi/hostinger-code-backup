'use strict';
// test/radar-radius-from-settings.test.js — UJ-RADAR-RADIUS-FROM-SETTINGS
// الاختيارات من إعدادات الأدمن (بذرة ٢٥/٥٠/١٠٠/٢٥٠)، والدواير بتترسم على النطاق المختار — مفيش ١٠٠ ثابت.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radarradset-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'radar'));
const RC = require(path.join(ROOT, 'public', 'radar-client.js'));
R.ensure();
const seed = R.radii();
ok(Array.isArray(seed) && seed.join(',') === '25,50,100,250', 'البذرة الافتراضية ٢٥/٥٠/١٠٠/٢٥٠', seed);
D.setSetting('radar_radii', [25, 50, 100]);
const three = R.radii();
ok(three.length === 3 && three.join(',') === '25,50,100', 'تغيير الإعداد لـ٣ اختيارات بيغيّر القايمة', three);
const circles = (html) => (html.match(/stroke-dasharray/g) || []).length;
const h1 = RC.render({ radii: three, radius_km: 100, trucks: [] });
ok(circles(h1) === 3, 'الدواير على النطاق المختار ١٠٠ = ٣ دواير', circles(h1));
const h2 = RC.render({ radii: three, radius_km: 50, trucks: [] });
ok(circles(h2) === 2, 'النطاق ٥٠ بيرسم دايره ٢٥ و٥٠ بس', circles(h2));
ok(/النطاق: 50 كم/.test(h2), 'والفوتر بيقول النطاق المختار', h2.slice(-160));
const h3 = RC.render({ radii: [], radius_km: 50, trucks: [] });
ok(circles(h3) === 0, 'مفيش قايمة = مفيش دواير مخترعة', circles(h3));
const src = fs.readFileSync(path.join(ROOT, 'public', 'radar-client.js'), 'utf8');
ok(!/10, 50, 100, 250, 500/.test(src), 'قايمة الأنصاف مش مكتوبة في كود الشاشة', null);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
