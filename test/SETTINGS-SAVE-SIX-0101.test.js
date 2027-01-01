'use strict';
// ============================================================================
// SETTINGS-SAVE-SIX-0101 — الستة مفاتيح اللي كانت بتترفض بصمت
//   أمر main ١ يناير ٢٠٢٧: `min_trip_price` · `truck_pct` · `diesel_pct` · `driver_pct`
//   · `expense_approve_limit` · `sales_commission_pct` كانوا في KNOWN بس ومفيش معالج حفظ —
//   الشاشة بترجّع 200 «تم» والقيمة مش بتتحفظ، والنظام بيحسب بالافتراضي.
//   الحارس: (١) كل مفتاح ليه معالج حفظ وتحقق في server.js · (٢) القيمة المحفوظة المحرك بيقراها
//   · (٣) القيمة اللي تتشال يرجع الافتراضي.
//   node test/SETTINGS-SAVE-SIX-0101.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-set6-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }

const KEYS = ['min_trip_price', 'truck_pct', 'diesel_pct', 'driver_pct', 'expense_approve_limit', 'sales_commission_pct'];
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---- ١) كل مفتاح ليه معالج حفظ في server.js (مش KNOWN بس) ----
const block = (() => { const i = src.indexOf('SETTINGS-SAVE-SIX'); return i < 0 ? '' : src.slice(i, i + 4000); })();
ok(!!block, '١) بلوك حفظ الستة موجود في server.js');
for (const k of KEYS) ok(block.indexOf("'" + k + "'") >= 0, '١) المفتاح ' + k + ' ليه معالج حفظ', null);
ok(block.indexOf('throw bad(') >= 0, '١) المعالج بيرفض القيمة الغلط بـbad (٤٠٠) مش ٢٠٠ كاذبة');
ok(block.indexOf('D.setSetting(') >= 0, '١) المعالج بيكتب فعلاً بـD.setSetting');
ok(block.indexOf('D.audit(') >= 0, '١) والكتابة بتتسجل في التدقيق');

// ---- ٢) القيمة المحفوظة المحرك بيقراها ----
const D = require(path.join(ROOT, 'db'));
const MR = require(path.join(ROOT, 'moneyrule'));
const base = MR.cfgFromDb();
D.setSetting('truck_pct', 0.85);
ok(MR.cfgFromDb().owner === 0.85, '٢) truck_pct محفوظ ٠٫٨٥ ⇒ المحرك بيقراه', MR.cfgFromDb().owner);
D.setSetting('diesel_pct', 0.1);
ok(MR.cfgFromDb().diesel === 0.1, '٢) diesel_pct محفوظ ٠٫١٠ ⇒ المحرك بيقراه', MR.cfgFromDb().diesel);
D.setSetting('driver_pct', 0.03);
ok(MR.cfgFromDb().driver === 0.03 || require(path.join(ROOT, 'pricelayer')).driverPct() === 0.03, '٢) driver_pct محفوظ ٠٫٠٣ ⇒ بيوصله المحرك/الطبقة', require(path.join(ROOT, 'pricelayer')).driverPct());

// ---- ٣) الأرقام بتتحسب بالنسب المحفوظة ----
const r2x = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const Bx = r2x(80000 / 0.85);   // truck_pct المحفوظ ٠٫٨٥
const s = MR.split(103000, 80000, { settings: D.getSettings(), hasAgent: true, adminBase: 100000 });
const wantD = r2x(Bx * 0.10 + (Bx * 0.02 - 80000 * 0.02));
ok(s.ok && Math.abs(s.diesel - wantD) < 0.01,
  '٣) diesel_pct ٠٫١٠ المحفوظ بيدخل الحساب فعلاً (ديزل = ١٠٪ × B + فرق الوكيل)', { got: s.diesel, want: wantD });

// ---- ٤) مسح القيمة ⇒ رجوع للافتراضي ----
try { D.db.prepare("DELETE FROM settings WHERE k='truck_pct'").run(); } catch (e) { }
try { D.db.prepare("DELETE FROM settings WHERE k='diesel_pct'").run(); } catch (e) { }
try { D.bump(); } catch (e) { }
const back = MR.cfgFromDb();
ok(back.owner === base.owner, '٤) بعد المسح truck_pct رجع للافتراضي (' + base.owner + ')', back.owner);
ok(back.diesel === base.diesel, '٤) وبعده diesel_pct رجع للافتراضي (' + base.diesel + ')', back.diesel);

// ---- ٥) المفاتيح لسه في KNOWN (مفيش مفتاح اتشال بالغلط) ----
const km = src.match(/const KNOWN = \[([\s\S]*?)\];/);
const known = km ? km[1] : '';
for (const k of KEYS) ok(known.indexOf("'" + k + "'") >= 0, '٥) ' + k + ' لسه في KNOWN');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
