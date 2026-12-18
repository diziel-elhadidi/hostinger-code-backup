'use strict';
// ============================================================================
// test/p454-agent-device-label.test.js — بند ٤٥٤: جهاز الوكيل (المتصفح السحابي) يتسمى باسمه
//   «جهاز الوكيل — متصفح سحابي» بدل تخمين «لينكس - Chrome»
//   node test/p454-agent-device-label.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, role TEXT)`);
db.exec(`CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER, did TEXT, ua TEXT, ip TEXT, created INTEGER, last_seen INTEGER, expires INTEGER)`);
db.prepare('INSERT INTO users(id,username,role) VALUES(1,?,?)').run('owner', 'admin');
db.prepare('INSERT INTO users(id,username,role) VALUES(2,?,?)').run('owner2', 'admin');
db.prepare('INSERT INTO users(id,username,role) VALUES(3,?,?)').run('owner3', 'admin');
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  db, DATA_DIR: '/tmp', now: () => '2026-12-18T00:00:00.000Z', isTestEnv: () => false,
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)),
  getSettings: () => ({}),
});
stub('../backupx', { ownerNames: () => ['owner', 'owner2', 'owner3'], isOwner: () => true });
stub('../mail', { config: () => null, EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/, send: async () => true });
const DV = require('../devices');
const AGENT = 'جهاز الوكيل — متصفح سحابي';
const CHROME_LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const u = { id: 1, username: 'owner' };

// ---------- ١) جهاز وكيل جديد (بهيدر X-Actor) ----------
const didAgent = DV.newDid();
DV.ownerGate(u, didAgent, CHROME_LINUX, '10.0.0.9', '', true);
const a1 = db.prepare('SELECT * FROM registered_devices WHERE did=?').get(didAgent);
ok(!!a1, 'جهاز الوكيل اتسجل');
ok(a1.label === AGENT, 'الاسم «' + AGENT + '» مش «لينكس - Chrome»', a1.label);
ok(a1.is_agent === 1, 'متعلّم إنه جهاز وكيل');

// ---------- ٢) صف قديم اتسمى «لينكس - Chrome» وبيتحوّل ----------
const didOld = DV.newDid();
db.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status,is_agent) VALUES(?,?,?,?,?,?,?,'approved',0)")
  .run(1, didOld, 'لينكس - Chrome', CHROME_LINUX, '10.0.0.8', Date.now(), Date.now());
DV.ownerGate(u, didOld, CHROME_LINUX, '10.0.0.8', '', true);
const a2 = db.prepare('SELECT * FROM registered_devices WHERE did=?').get(didOld);
ok(a2.label === AGENT && a2.is_agent === 1, 'صف قديم «لينكس - Chrome» بيتحول لاسم الوكيل أول ما الوكيل يدخل', a2.label);

// ---------- ٣) بعد التحويل: طلب من غير الهيدر ما بيرجّعش الاسم القديم ----------
DV.ownerGate(u, didOld, CHROME_LINUX, '10.0.0.8', '', false);
ok(db.prepare('SELECT label FROM registered_devices WHERE did=?').get(didOld).label === AGENT, 'الاسم بيفضل اسم الوكيل بعد كده');

// ---------- ٤) جهاز بشري عادي ----------
const didHuman = DV.newDid();
DV.ownerGate({ id: 3, username: 'owner3' }, didHuman, CHROME_WIN, '10.0.0.5', '', false);
const h = db.prepare('SELECT * FROM registered_devices WHERE did=?').get(didHuman);
ok(h && h.label === 'ويندوز - Chrome' && h.is_agent === 0, 'جهاز بشري عادي: «ويندوز - Chrome» زي ما هو', h && h.label);

// ---------- ٥) UA بيفضح متصفح سحابي/headless من غير هيدر ----------
const didHeadless = DV.newDid();
db.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status,is_agent) VALUES(?,?,?,?,?,?,?,'approved',0)")
  .run(2, didHeadless, '', 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0 Safari/537.36', '10.0.0.7', Date.now(), Date.now());
DV.ownerGate({ id: 2, username: 'owner2' }, didHeadless, 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0 Safari/537.36', '10.0.0.7', '', false);
const rl = DV.regList(2, null).approved.find(x => x.agent || x.device === AGENT);
ok(!!rl, 'UA بتاع headless من غير هيدر: ظهر في «أجهزتي» كجهاز وكيل', rl && rl.device);

// ---------- ٦) قايمة الجلسات ----------
const now = Date.now();
db.prepare('INSERT INTO sessions(token,user_id,did,ua,ip,created,last_seen,expires) VALUES(?,?,?,?,?,?,?,?)').run('tok-agent', 1, didAgent, CHROME_LINUX, '10.0.0.9', now, now, now + 36e5);
db.prepare('INSERT INTO sessions(token,user_id,did,ua,ip,created,last_seen,expires) VALUES(?,?,?,?,?,?,?,?)').run('tok-human', 1, didHuman, CHROME_WIN, '10.0.0.5', now, now, now + 36e5);
const list = DV.list(1, 'tok-agent');
const sAgent = list.sessions.find(s => s.current);
const sHuman = list.sessions.find(s => !s.current);
ok(sAgent && sAgent.device === AGENT, 'جلسة الوكيل في قايمة الجلسات: «' + AGENT + '»', sAgent && sAgent.device);
ok(sHuman && sHuman.device === 'ويندوز - Chrome', 'جلسة بني آدم زي ما هي', sHuman && sHuman.device);

// ---------- ٧) العمود بيضاف على قاعدة قديمة ----------
const cols = db.prepare("PRAGMA table_info('registered_devices')").all().map(r => r.name);
ok(cols.includes('is_agent'), 'عمود is_agent موجود (وبيتضاف تلقائيًا لقاعدة قديمة)');

// ---------- ٨) السيرفر بيبعت الإشارة ----------
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
// 2026-12-18: بند 477 وحّد الحارس — الإشارة بقت بتتبعت جوه ctx بتاع loginGuard بدل متغير لوحده.
// الفحص بقى على السلوك (الإشارة موجودة ومتصلة بـloginGuard) مش على شكل السطر.
ok(/x-actor/i.test(srv) && /loginGuard\([\s\S]{0,600}?agent:\s*String\(req\.headers\['x-actor'\] \|\| ''\)\.toLowerCase\(\) === 'agent'/.test(srv), 'السيرفر بيقرا X-Actor ويبعته للحارس (ownerGate عبر loginGuard)');

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
