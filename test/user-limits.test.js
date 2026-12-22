'use strict';
// test/user-limits.test.js — حدود الحساب: session_days + ip_lock (قرار محمد عبر main 2026-12-22).
// in-process: قاعدة في الذاكرة، من غير سيرفر. صفر فحوص = فشل صريح.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

let UL = null;
try { UL = require('../userlimits'); } catch (e) { ok('الوحدة userlimits موجودة', false, e && e.message); }
if (UL) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, role TEXT)');
  db.exec("INSERT INTO users(id,username,role) VALUES(1,'a','driver')");
  db.exec('CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires INTEGER)');
  db.exec('CREATE TABLE action_log(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user_id INTEGER, username TEXT, role TEXT, ip TEXT, surface TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT, ok INTEGER)');
  const D = { db };

  ok('ensureCols بيرجّع true', UL.ensureCols(D) === true);
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  ok('العمود session_days موجود', cols.includes('session_days'));
  ok('العمود ip_lock موجود', cols.includes('ip_lock'));

  db.exec("INSERT INTO users(id,username,role,session_days,ip_lock) VALUES(2,'b','seed',3,'203.0.113.5')");
  const b = UL.limitRow(D, 2);
  ok('limitRow بيرجّع الصف', !!(b && b.session_days === 3 && b.ip_lock === '203.0.113.5'), b);
  ok('limitRow لحساب مش موجود = null', UL.limitRow(D, 999) === null);

  ok('daysOf: NULL = مفيش سقف', UL.daysOf({ session_days: null }) === null);
  ok('daysOf: 3 = 3', UL.daysOf({ session_days: 3 }) === 3);
  ok('daysOf: نص 5 = 5', UL.daysOf({ session_days: '5' }) === 5);
  ok('daysOf: 0 = مفيش سقف', UL.daysOf({ session_days: 0 }) === null);
  ok('daysOf: 9999 بيتقصّر لـ365', UL.daysOf({ session_days: 9999 }) === 365);
  ok('capDays: حساب من غير سقف = الافتراضي 30', UL.capDays(D, 1, 30) === 30);
  ok('capDays: سقف 3 يغلب 365', UL.capDays(D, 2, 365) === 3);
  ok('capDays: السقف ما بيطوّلش', UL.capDays(D, 2, 1) === 1);

  ok('ipMatch: مطابق بالظبط', UL.ipMatch('203.0.113.5', '203.0.113.5') === true);
  ok('ipMatch: مختلف', UL.ipMatch('203.0.113.6', '203.0.113.5') === false);
  ok('ipMatch: CIDR /24 جوّه', UL.ipMatch('203.0.113.77', '203.0.113.0/24') === true);
  ok('ipMatch: CIDR /24 برّه', UL.ipMatch('203.0.114.77', '203.0.113.0/24') === false);
  ok('ipMatch: CIDR /32', UL.ipMatch('203.0.113.5', '203.0.113.5/32') === true);
  ok('ipMatch: ::ffff: بيتشال', UL.ipMatch('::ffff:203.0.113.5', '203.0.113.5') === true);
  ok('ipMatch: IPv6 بادئة', UL.ipMatch('2a02:4780:27:1751:0:c22:5096:1', '2a02:4780:27:1751::/64') === true);
  ok('ipMatch: IPv6 برّه', UL.ipMatch('2a02:4780:99::1', '2a02:4780:27:1751::/64') === false);

  ok('allowed: من غير قفل = مسموح', UL.allowed({ ip_lock: null }, '1.2.3.4') === true);
  ok('allowed: قايمة فيها عنوانين — الأول', UL.allowed({ ip_lock: '1.2.3.4,5.6.7.8' }, '1.2.3.4') === true);
  ok('allowed: قايمة فيها عنوانين — التاني', UL.allowed({ ip_lock: '1.2.3.4, 5.6.7.8' }, '5.6.7.8') === true);
  ok('allowed: عنوان برّه القايمة = مرفوض', UL.allowed({ ip_lock: '1.2.3.4' }, '9.9.9.9') === false);
  ok('allowed: IP مش معروف = ما بنرفضش', UL.allowed({ ip_lock: '1.2.3.4' }, null) === true);

  ok('denyCount قبل أي رفض = 0', UL.denyCount(D, '2026-01-01') === 0);
  UL.denyLog(D, { id: 2, username: 'b', role: 'seed', ip_lock: '203.0.113.5' }, '9.9.9.9', 'session');
  ok('denyCount بعد رفض = 1', UL.denyCount(D, '2026-01-01') === 1);
  const row = db.prepare("SELECT * FROM action_log WHERE action='ip_lock_deny'").get();
  ok('الرفض متسجل بالـIP الصح', !!(row && row.ip === '9.9.9.9'), row && row.ip);
  ok('الرفض متسجل بالـuser_id الصح', !!(row && row.user_id === 2), row && row.user_id);
  ok('الرفض متسجل بوقت', !!(row && row.at), row && row.at);
  ok('الرفض ok=0', !!(row && row.ok === 0), row && row.ok);
  ok('الرفض detail فيه مكان الرفض', !!(row && String(row.detail).includes('where')), row && row.detail);

  db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run('tk', 2, Date.now() + 1e6);
  ok('killSessions بيمسح جلسات الحساب', UL.killSessions(D, 2) === 1 && db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=2').get().n === 0);
}

const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok('بوابة الجلسة بتقرا حدود الحساب من UL.limitRow', /const _lm = UL\.limitRow\(D, r\.id\)/.test(src));
ok('sessUser بقى بياخد الـIP', /function sessUser\(t, ip\)/.test(src));
ok('بوابة الجلسة بتستدعي UL.allowed', /if \(!UL\.allowed\(_lm, ip\)\)/.test(src));
ok('الجلسة المرفوضة بتتقفل', /UL\.denyLog\(D, _lm, ip, 'session'\)/.test(src));
ok('getUser بيبعت الـIP للجلسة', /sessUser\(t, clientIp\(req\)\)/.test(src));
ok('newSession بيطبّق سقف المدة', /UL\.capDays\(D, userId, days \|\| SESSION_DAYS\)/.test(src));
ok('الدخول مرفوض من IP برّه القفل', /UL\.denyLog\(D, _lm, ip, 'login'\); throw new HttpErr\(403/.test(src));
ok('الدخول بيسلّم الـIP', /SESSION_DAYS_KNOWN : SESSION_DAYS, clientIp\(req\)\)/.test(src));

if (pass + fail === 0) { console.log('FAIL: صفر فحوص اتشغّلت — مفيش دليل'); process.exit(1); }
console.log('user-limits: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
