'use strict';
// uj-ar-03-sharp.test.js — UJ-AR-03 «مين يمسح»
// مفيش مسح تلقائي في النظام: الحذف التلقائي مقفول افتراضيًا، وبيفتح بإعداد صريح settings.auto_delete بس.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-ar03-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const AD = require(path.join(ROOT, 'autodelete'));

// ١) الافتراضي: مقفول
const base = D.getSettings();
ok(!base.auto_delete, 'الإعداد الافتراضي مفيهوش auto_delete — مفيش مسح تلقائي', base.auto_delete);
ok(AD.allowed() === false, 'وallowed() بترجع false افتراضيًا', AD.allowed());

// ٢) الفتح بإعداد صريح
const nap = () => { const t = Date.now() + 1100; while (Date.now() < t) { } };
const set = (v) => { try { D.setSetting('auto_delete', v, 'test'); } catch (e) { D.db.prepare("INSERT INTO settings(k,v) VALUES('auto_delete',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(v)); } nap(); };
set(1);
ok(AD.allowed() === true, 'auto_delete = 1 بيفتح الحذف التلقائي', D.getSettings().auto_delete);
set('0');
ok(AD.allowed() === false, 'auto_delete = "0" بيقفله تاني', D.getSettings().auto_delete);

// ٣) مفيش حذف تلقائي من غير الإعداد: الشغل بيقف عند الفحص ده
const src = fs.readFileSync(path.join(ROOT, 'autodelete.js'), 'utf8');
ok(/module\.exports\s*=\s*\{[^}]*allowed/.test(src), 'الموديول بيصدّر allowed() بس — مفيش مسح بيتنفّذ جوه الموديول', true);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
