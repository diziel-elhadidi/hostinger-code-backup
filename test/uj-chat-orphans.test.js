'use strict';
// ============================================================================
// UJ-CHAT-ORPHANS — تنظيف الملفات اليتيمة في مجلد المحادثة/المستندات
//   ملف على القرص بلا صف في trip_chat_files وعمره أكتر من ٢٤ ساعة → يتشال والعدد يتسجل.
//   الملف اللي ليه صف عمره ما يتشال — الدليل يفضل حتى لو النقلة اتقفلت.
//   node test/uj-chat-orphans.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-chat-orphans-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const CPath = require.resolve(path.join(ROOT, 'compute'));
require.cache[CPath] = { id: CPath, filename: CPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map(), par: new Map(), drv: new Map() } }), todayISO: () => new Date().toISOString().slice(0, 10) } };
const CH = require(path.join(ROOT, 'chat'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }
// الكتابة المباشرة على الجداول المعلَّمة (trip_chat_files) بتتفلتر في marksfilter — الاختبار بيشتغل على RAW
D.showTest = () => true;
db.prepare("CREATE TABLE IF NOT EXISTS trip_chat_files(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, op TEXT, stored TEXT, thumb TEXT, mime TEXT, size INTEGER, created_at TEXT)").run();

const FD = path.join(DIR, 'files'); fs.mkdirSync(FD, { recursive: true });
const old = Date.now() / 1000 - 3 * 86400;
const mkFile = (name, ageSec) => { const p = path.join(FD, name); fs.writeFileSync(p, 'x'); fs.utimesSync(p, ageSec || old, ageSec || old); return p; };

// ملف متسجل (ليه صف) · ملف يتيم قديم · ملف جديد (ممكن يكون بيتكتب دلوقتي)
db.prepare('INSERT INTO trip_chat_files(chat_id,op,stored,thumb,mime,size,created_at) VALUES(?,?,?,?,?,?,?)').run(1, 'OP-X', 'aaaa1111.webm', null, 'audio/webm', 10, D.now());
mkFile('aaaa1111.webm');
mkFile('deadbeef.webm');
mkFile('fresh.webm', Date.now() / 1000);

// ---------- ١) تجربة بدون مسح ----------
const dry = CH.cleanupOrphans(true);
ok(dry.orphans.indexOf('deadbeef.webm') >= 0, 'اليتيم القديم اتلقط في التجربة', JSON.stringify(dry.orphans));
ok(dry.deleted === 0 && fs.existsSync(path.join(FD, 'deadbeef.webm')), 'التجربة مامسحتش حاجة', dry.deleted);

// ---------- ٢) التنفيذ ----------
const run = CH.cleanupOrphans(false);
ok(run.deleted === 1, 'ملف يتيم واحد اتشال', run.deleted);
ok(!fs.existsSync(path.join(FD, 'deadbeef.webm')), 'الملف اليتيم مش موجود على القرص');
ok(fs.existsSync(path.join(FD, 'aaaa1111.webm')), 'الملف اللي ليه صف ما اتشالش');
ok(fs.existsSync(path.join(FD, 'fresh.webm')), 'الملف الجديد (أقل من ٢٤ ساعة) ما اتشالش');
const aud = db.prepare("SELECT * FROM audit WHERE action='chat_orphans_deleted'").all();
ok(aud.length === 1, 'العدد اتسجل في التدقيق', aud.length);

// ---------- ٣) مفيش يتيم = مفيش تدقيق جديد ----------
const again = CH.cleanupOrphans(false);
ok(again.deleted === 0 && db.prepare("SELECT COUNT(*) n FROM audit WHERE action='chat_orphans_deleted'").get().n === 1, 'تشغيل تاني مش بيسجل حاجة جديدة');

// ---------- ٤) المؤقّت اليومي موجود ----------
ok(typeof CH.startOrphanTimer === 'function' && !!CH.startOrphanTimer(), 'مؤقّت التنظيف اليومي شغال', typeof CH.startOrphanTimer);

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
