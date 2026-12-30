'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok('1. review_account never exempts financial roles', /!!u\.review_account && !_FIN_ROLES\.includes\(u\.role\)/.test(src));
ok('2a. login row via password', /'login', 'users', u\.username, \{ via: 'password'/.test(src));
ok('2b. login row via google', /'login', 'users', u\.username, \{ via: 'google(_staff)?'/.test(src));
ok('3. login row has otp_verified', /otp_verified: !!otpVerified/.test(src));
const D = require('./_drill').mk('loginaudit');   // 2026-12-19: نفس قاعدة الدريل — يشتغل في الـCI كمان
try { DB.db.close(); } catch (e) { }   // 2026-12-24 (أمر main): نقفل الاتصال قبل ما نشيل الدرل — مفيش مقبض مفتوح
fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(path.join(D, '.drill'), '');
// 2026-12-18 (أمر main): المصدر من مكان الملف نفسه مش من مكان التشغيل — ولو مش موجود، skip واضح بدل ENOENT.
const SRC_DB = process.env.DZ_SRC_DB || path.join(ROOT, '..', 'ops-data', 'app.db');   // 2026-12-19: مسار الـCI
if (!fs.existsSync(SRC_DB)) { console.log('FAIL(بيئة): no source db — ' + SRC_DB); process.exit(1); }
fs.copyFileSync(SRC_DB, path.join(D, 'app.db'));
process.env.DATA_DIR = D;
const DB = require(path.join(ROOT, 'db'));
try { DB.db.exec('PRAGMA busy_timeout=5000'); } catch (e) { }   // 2026-12-24 (أمر main): ٥ ثواني انتظار بدل فشل فوري
let missing = -1;
try { const r = DB.db.prepare("SELECT count(*) c FROM audit WHERE action='login' AND at >= '2026-12-24T00:00:00Z' AND (detail IS NULL OR detail NOT LIKE '%otp_verified%')").all(); missing = r[0] ? r[0].c : -1; } catch (e) { missing = -2; }
// 2026-12-24 (قرار main): الفحص بيقيس الصفوف بعد إصلاح مساري جوجل والإيميل (server.js:1893 · :2103).
// الـ٦ صفوف قبل كده (2026-12-18، via google) تاريخية ومش بنلمسها — تعديل بيانات عشان تيست يعدّي بيفقد الأرقام معناها.
ok('4. no login row without otp_verified after release', missing === 0, 'missing=' + missing);
fs.rmSync(D, { recursive: true, force: true });
console.log('login-audit: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
