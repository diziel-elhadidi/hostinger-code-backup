'use strict';
// ============================================================================
// UJ-IT-2 · صلاحيات IT التفصيلية — itperms (منحة ٣٠ يوم بتنتهي لوحدها)
// قبل: مفيش أي تيست للمنح: أي كسر في الانتهاء أو السحب أو «البريد للمالك فقط»
//       بيفتح قسم IT لحساب مش مفروض يشوفه، وده بيبان على برود مش في التيست.
//   node test/uj-it-itperms.test.js
// بيشتغل على قاعدة في الذاكرة (node:sqlite) — مفيش أي لمس لقاعدة حقيقية.
// ============================================================================
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');

const { DatabaseSync } = require('node:sqlite');
const mem = new DatabaseSync(':memory:');
mem.exec("CREATE TABLE users (username TEXT PRIMARY KEY, name TEXT, role TEXT, active INTEGER)");
mem.exec("CREATE TABLE admin_grants (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, section TEXT NOT NULL, granted_by TEXT NOT NULL, granted_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER, revoked_by TEXT, UNIQUE(username, section, granted_at))");
mem.exec("INSERT INTO users VALUES ('owner','Owner','admin',1),('acc1','Acc One','accountant',1),('adm2','Admin Two','admin',1),('off','Off','admin',0)");

const stub = (file, exports) => { const p = path.join(ROOT, file); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db.js', { db: mem, audit: () => {} });
// ٢ يناير ٢٠٢٧: permissions.isOwner بقى بيسأل backupx.isOwner اللي بيشترط **role === 'admin'** + الاسم في
// ownerNames (backupx.js:71). الـstub القديم كان فيه ownerNames بس، فكان بيرمي وpermissions بتمسك وترجّع false.
stub('backupx.js', { ownerNames: () => ['owner'], isOwner: (u) => { if (!u || u.role !== 'admin') return false; const sn = ['owner']; return sn.length > 0 && sn.includes(String(u.username).toLowerCase()); } });
const capsCalls = [];
stub('caps.js', { can: () => false, grant: (o) => capsCalls.push(['grant', o.cap]), revoke: (o) => capsCalls.push(['revoke', o.cap]) });

const IP = require('../itperms');
const owner = { username: 'owner', role: 'admin' };
const acc = { username: 'acc1', role: 'accountant' };
const adm = { username: 'adm2', role: 'admin' };
// ٢ يناير ٢٠٢٧ — التضييق الجديد: الاسم في ownerNames لوحده مابيكفيش، لازم دور أدمن كمان.
const PERM = require('../permissions');
ok(PERM.isOwner({ username: 'owner', role: 'accountant' }) === false, 'المالك: اسمه في ownerNames بس مش أدمن ⇒ مرفوض (سلوك جديد)', PERM.isOwner({ username: 'owner', role: 'accountant' }));
ok(PERM.isOwner({ username: 'owner', role: 'admin' }) === true, 'المالك: أدمن + اسمه في ownerNames ⇒ بيعدّي', PERM.isOwner({ username: 'owner', role: 'admin' }));

// ---------- الأساسيات ----------
ok(Object.keys(IP.SECTIONS).length === 8, '٨ أقسام IT معرّفة', String(Object.keys(IP.SECTIONS).length));
ok(JSON.stringify(IP.OWNER_ONLY) === JSON.stringify(['mail']), 'البريد للمالك فقط', JSON.stringify(IP.OWNER_ONLY));
ok(IP.DAYS === 30, 'مدة المنحة الافتراضية ٣٠ يوم', String(IP.DAYS));
ok(IP.isOwner(owner) === true && IP.isOwner(acc) === false, 'المالك بيتعرف عليه من backupx');
ok(IP.has(owner, 'mail') === true, 'المالك بيعدّي على البريد');
ok(IP.has(owner, 'settings') === true, 'المالك بيعدّي على أي قسم');
ok(IP.has(null, 'backup') === false, 'بلا مستخدم = رفض');
ok(IP.has(acc, 'nope') === false, 'قسم مش موجود = رفض');
ok(IP.has(acc, 'backup') === false, 'قبل أي منحة: مفيش صلاحية');
ok(IP.has(acc, 'mail') === false, 'البريد مش بيتفتح بمنحة', String(IP.has(acc, 'mail')));

// ---------- المنحة ----------
const g1 = IP.grant('owner', 'acc1', 'backup', 30);
ok(g1.ok === true, 'المنحة اتعملت', JSON.stringify(g1));
const days = Math.round((Date.parse(g1.expires_at) - Date.now()) / 86400000);
ok(days >= 29 && days <= 30, 'المنحة ٣٠ يوم', String(days));
ok(IP.has(acc, 'backup') === true, 'بعد المنحة: القسم اتفتح');
ok(IP.has({ username: 'adm2', role: 'admin' }, 'backup') === false, 'منحة حساب مش بتفتح لباقي الحسابات');
ok(capsCalls.some((c) => c[0] === 'grant' && c[1] === 'it:backup'), 'المنحة انعكست على caps كمان');

ok(IP.grant('owner', 'acc1', 'mail', 30).err != null, 'منحة البريد مرفوضة');
ok(IP.grant('owner', 'acc1', 'nope', 30).err != null, 'منحة قسم مش موجود مرفوضة');
ok(IP.grant('owner', 'off', 'backup', 30).err != null, 'منحة لحساب متوقف مرفوضة');
ok(IP.grant('owner', 'owner', 'backup', 30).err != null, 'منحة للمالك نفسه مرفوضة');
const gLong = IP.grant('owner', 'acc1', 'actlog', 9999);
ok(gLong.ok === true && Math.round((Date.parse(gLong.expires_at) - Date.now()) / 86400000) <= 365, 'المنحة مبتعديش ٣٦٥ يوم', JSON.stringify(gLong));

// ---------- التجديد والسحب ----------
const before = mem.prepare("SELECT count(*) AS n FROM admin_grants WHERE username='acc1' AND section='backup' AND revoked_at IS NULL").get().n;
const g2 = IP.grant('owner', 'acc1', 'backup', 30);
const after = mem.prepare("SELECT count(*) AS n FROM admin_grants WHERE username='acc1' AND section='backup' AND revoked_at IS NULL").get().n;
ok(g2.ok === true && before === 1 && after === 1, 'التجديد بيسحب القديمة ويسيب منحة شغالة واحدة', before + '→' + after);
ok(IP.has(acc, 'backup') === true, 'بعد التجديد لسه شغال');

const row = mem.prepare("SELECT id FROM admin_grants WHERE username='acc1' AND section='backup' AND revoked_at IS NULL").get();
ok(IP.revoke('owner', row.id).ok === true, 'السحب نجح');
ok(IP.has(acc, 'backup') === false, 'بعد السحب: القسم اتقفل');
ok(IP.revoke('owner', row.id).err != null, 'سحب نفس المنحة تاني مرفوض');
ok(capsCalls.some((c) => c[0] === 'revoke' && c[1] === 'it:backup'), 'السحب انعكس على caps');

// ---------- الانتهاء ----------
mem.prepare("INSERT INTO admin_grants(username,section,granted_by,granted_at,expires_at) VALUES('adm2','import','owner',?,?)").run(Date.now() - 1000, Date.now() - 500);
ok(IP.has(adm, 'import') === false, 'المنحة المنتهية مبتفتحش', String(IP.has(adm, 'import')));
ok(/مقفول/.test(String(IP.need(adm, 'import'))), 'رسالة الرفض بتقول مقفول', String(IP.need(adm, 'import')));
ok(/للمالك فقط/.test(String(IP.need(adm, 'mail'))), 'رسالة البريد بتقول للمالك فقط', String(IP.need(adm, 'mail')));
ok(IP.need(owner, 'mail') === null, 'المالك مفيش رفض ليه');

// ---------- الشاشة ----------
const L = IP.list();
ok(L.sections.length === 8 && L.days === 30, 'الشاشة بتعرض الأقسام والمدة');
ok(L.rows.some((r) => r.section === 'import' && r.expired === true), 'المنحة المنتهية بتظهر expired');
const m = IP.mapFor(acc);
ok(Object.keys(m).length === 8 && m.backup === false, 'mapFor بيرجع كل الأقسام بحالتها', JSON.stringify(m));

console.log('\nRESULT ' + (checks - fails) + '/' + checks + (fails ? ' FAILS=' + fails : ' ALL PASS'));
process.exit(fails ? 1 : 0);
