'use strict';
// ============================================================================
// UJ-CS-SCORECARD — رقمين منفصلين للطرف: تقييم (آخر ٢٠ تقييم) + الالتزام بالمواعيد
//   مفيش درجة مركّبة. اللي مادّاش تقييم مش محسوب (مش صفر).
//   node test/uj-cs-scorecard.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-cs-scorecard-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const CS = require(path.join(ROOT, 'csdesk'));
const db = D.db;
CS.ensure();
D.showTest = () => true;
db.prepare("CREATE TABLE IF NOT EXISTS trip_ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, side TEXT NOT NULL, rater_code TEXT NOT NULL, ratee_side TEXT NOT NULL, ratee_code TEXT NOT NULL, stars INTEGER NOT NULL, tags TEXT, note TEXT, created_at TEXT NOT NULL, updated_at TEXT, edits INTEGER NOT NULL DEFAULT 0, user_id INTEGER, username TEXT, ip TEXT, ua TEXT, case_code TEXT, hidden INTEGER NOT NULL DEFAULT 0, UNIQUE(operation, side))").run();

// ٢٥ تقييم للعميل CL-SC: الأحدث ٢٠ لازم يكونوا هم المحسوبين
for (let i = 1; i <= 25; i++) db.prepare('INSERT INTO trip_ratings(operation,side,rater_code,ratee_side,ratee_code,stars,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-' + i, 'client', 'DR-1', 'client', 'CL-SC', i <= 5 ? 1 : 4, D.now());

const sc = CS.scorecard('CL-SC', 'client');
ok(sc.rating.n === 20, 'التقييم بيتحسب على آخر ٢٠ تقييم بس', sc.rating.n);
ok(sc.rating.avg === 4, 'المتوسط = ٤ (الخمسة القديمة اللي بـ١ نجمة بره النافذة)', sc.rating.avg);
ok(sc.rating.window === 20 && /مش صفر/.test(sc.rating.note), 'طريقة الحساب مكتوبة مع الرقم', sc.rating.note);

// الالتزام: ٤ مسلّمة، ٣ في الموعد
db.prepare("INSERT INTO offers(code,client) VALUES('OF-SC','CL-SC')").run();
const oi = db.prepare('INSERT INTO operations(code,offer,driver,status,on_time,start_date) VALUES(?,?,?,?,?,?)');
oi.run('OP-A', 'OF-SC', 'DR-1', 'تم التسليم', 'نعم', '2026-12-01');
oi.run('OP-B', 'OF-SC', 'DR-1', 'تم التسليم', 'نعم', '2026-12-02');
oi.run('OP-C', 'OF-SC', 'DR-1', 'مقفلة مالياً', 'نعم', '2026-12-03');
oi.run('OP-D', 'OF-SC', 'DR-1', 'تم التسليم', 'لا', '2026-12-04');
const sc2 = CS.scorecard('CL-SC', 'client');
ok(sc2.on_time.delivered === 4 && sc2.on_time.on_time === 3, 'الالتزام بيعد النقلات المسلّمة واللي في الموعد', JSON.stringify(sc2.on_time));
ok(sc2.on_time.pct === 75, 'نسبة الالتزام = ٧٥٪', sc2.on_time.pct);
ok(sc2.rating.avg === 4 && sc2.on_time.pct === 75, 'رقمين منفصلين — مفيش درجة مركّبة', JSON.stringify([sc2.rating.avg, sc2.on_time.pct]));

// طرف من غير تقييمات: مفيش تقييم (مش صفر)
const empty = CS.scorecard('CL-NONE', 'client');
ok(empty.rating.avg === null && empty.rating.n === 0, 'اللي مادّاش تقييم = مفيش تقييم مش صفر', JSON.stringify(empty.rating));
ok(empty.on_time.pct === null, 'من غير نقلات = مفيش نسبة', empty.on_time.pct);

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
