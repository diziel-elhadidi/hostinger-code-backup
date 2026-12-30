'use strict';
// ============================================================================
// UJ-NT-05 — تفضيلات المستخدم: قفل «تحديثات الرحلات» يوقف إشعارات مراحل الرحلة
//   القديم: tripStage بيبعت من غير type، ففلتر notif_prefs (notify.js بيفلتر بـn.type) ما بيشتغلش.
//   node test/uj-nt-05-trip-stage-prefs.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-nt-05-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const NT = require(path.join(ROOT, 'notify'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-5','عميل بند ٥','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-5','مورد بند ٥','مورد','نشط','معتمد')").run();
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uOps = mkUser('opsm5', 'ops_mgr');
const uClient = mkUser('cl5', 'portal', 'CL-5');
const uActor = mkUser('actor5', 'operations');
// النقلة بتيجي من محرّك الحساب؛ الاختبار ده على tripStage + تفضيلات المستخدم، فبنثبّت النقلة نفسها
const CPath = require.resolve(path.join(ROOT, 'compute'));
require.cache[CPath] = { id: CPath, filename: CPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map([['OP-5', { client: 'CL-5', supplier: 'SP-5', from_place: 'القاهرة', to_place: 'الإسكندرية' }]]) } }) } };

const rowsFor = (uid) => db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uid);
const countFor = (uid) => db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=?').get(uid).n;

// ١) التفضيل مفتوح (الافتراضي): العميل بيوصله إشعار المرحلة
NT.tripStage('OP-5', 'في الطريق', { id: uActor });
const c1 = rowsFor(uClient);
ok(c1.length === 1, 'التفضيل مفتوح: العميل وصله إشعار المرحلة', c1.length);
ok(c1[0] && c1[0].kind === 'stage' && c1[0].ref_type === 'operations' && c1[0].ref_code === 'OP-5', 'الإشعار متسجل بنوع stage ومرجع النقلة', c1[0] && [c1[0].kind, c1[0].ref_type, c1[0].ref_code].join('|'));
ok(rowsFor(uOps).length === 1, 'مسؤول التشغيل وصله إشعار', rowsFor(uOps).length);

// ٢) العميل قفل «تحديثات الرحلات»: المرحلة الجاية ما توصلوش
const cBefore = countFor(uClient), oBefore = countFor(uOps);
NT.setPref(uClient, 'trip', false);
NT.tripStage('OP-5', 'تم التسليم', { id: uActor });
ok(countFor(uClient) === cBefore, 'التفضيل مقفول: العميل ما وصلوش إشعار المرحلة', cBefore + '→' + countFor(uClient));
ok(countFor(uOps) === oBefore + 1, 'التفضيل مقفول: مسؤول التشغيل لسه بيوصله', oBefore + '→' + countFor(uOps));

// ٣) رجع فتح التفضيل: الإشعار يرجع يوصله
const c2 = countFor(uClient);
NT.setPref(uClient, 'trip', true);
NT.tripStage('OP-5', 'ملغاة', { id: uActor });
ok(countFor(uClient) === c2 + 1, 'التفضيل رجع مفتوح: الإشعار رجع للعميل', c2 + '→' + countFor(uClient));

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
