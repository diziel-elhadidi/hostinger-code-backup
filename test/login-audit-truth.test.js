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
fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(path.join(D, '.drill'), '');
// 2026-12-18 (أمر main): المصدر من مكان الملف نفسه مش من مكان التشغيل — ولو مش موجود، skip واضح بدل ENOENT.
const SRC_DB = process.env.DZ_SRC_DB || path.join(ROOT, '..', 'ops-data', 'app.db');   // 2026-12-19: مسار الـCI
if (!fs.existsSync(SRC_DB)) { console.log('FAIL(بيئة): no source db — ' + SRC_DB); process.exit(1); }
fs.copyFileSync(SRC_DB, path.join(D, 'app.db'));
process.env.DATA_DIR = D;
const DB = require(path.join(ROOT, 'db'));
let missing = -1;
// 2026-12-23: الشرط القديم كان بيعدّ أي صف مالوش otp_verified — وده كان بيحسب دخول Google
// (via:google) كأنه دخول مش متحقق، وهو متحقق عند Google. الفحص بقى على دخول الباسورد بس.
try { const r = DB.db.prepare("SELECT count(*) c FROM audit WHERE action='login' AND at >= '2026-12-18T07:45:00Z' AND detail LIKE '%\"via\":\"password\"%' AND detail NOT LIKE '%otp_verified%'").all(); missing = r[0] ? r[0].c : -1; } catch (e) { missing = -2; }
ok('4. no password login row without otp_verified after release', missing === 0, 'missing=' + missing);
// 5) وكل دخول لازم يقول إزاي حصل — صف من غير via مش قابل للتدقيق
let novia = -1;
try { const r = DB.db.prepare("SELECT count(*) c FROM audit WHERE action='login' AND at >= '2026-12-18T07:45:00Z' AND (detail IS NULL OR detail NOT LIKE '%\"via\":%')").all(); novia = r[0] ? r[0].c : -1; } catch (e) { novia = -2; }
ok('5. every login row records how it happened (via)', novia === 0, 'missing=' + novia);
fs.rmSync(D, { recursive: true, force: true });
console.log('login-audit: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
