'use strict';
// test/453-google-domain.test.js — دخول جوجل: DEC-054 ألغى شرط دومين الشركة.
// الحالتان المطلوبتان: إيميل مؤكد ومسجل على حساب واحد → مسموح · على أكثر من حساب → مرفوض.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const line = (re) => (SRV.split('\n').find((l) => re.test(l)) || '');

// ١) القاعدة في الكود: لا اشتراط نطاق ولا hd — الشرط هو عدد الحسابات
ok(/DEC-054/.test(SRV), 'الكود بيسجل DEC-054 (إلغاء شرط النطاق)');
ok(!/payload\.hd\b|\.hd\s*===|hd:\s*g\.hd/.test(SRV), 'مفيش اشتراط hd من جوجل');
const rowsLine = line(/FROM users WHERE LOWER\(TRIM\(email\)\)=\?/);
ok(!!rowsLine, 'في استعلام على الإيميل المسجل', rowsLine.slice(0, 80));
ok(/role NOT IN \('portal','driver','applicant','agent'\)/.test(rowsLine), 'الاستعلام بيستثني حسابات البوابة/السواق/المتقدمين/الوكلاء');
const dupLine = line(/rows\.length > 1/);
ok(!!dupLine && /403/.test(dupLine), 'أكثر من حساب بنفس الإيميل → ٤٠٣', (dupLine || '').slice(0, 90));
const oneLine = line(/const u = rows\[0\]/);
ok(!!oneLine, 'حساب واحد → بيكمل الدخول بالحساب ده');
ok(!/if \(!em\.endsWith\('@' \+ dom\)\) throw/.test(SRV), 'مفيش رفض بسبب إن الإيميل مش @diziel.app');
ok(/if \(em\.endsWith\('@' \+ dom\)\) throw new HttpErr\(403/.test(SRV), 'دومين الشركة مستخدم لرسالة أوضح بس (إيميل شركة مش مسجل)');

// ٢) السلوك: نفس استعلام السيرفر على قاعدة مؤقتة
const DIR = path.join(os.homedir(), '.dz-test-453');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}
const D = require('../db');
const db = D.db;
// 2026-12-20 (P8): برود عنده فهرس فريد على lower(email) — فالإيميل المكرر مستحيل يتخزن.
// التيست ده بيختبر منطق البوابة على بيانات قديمة (قبل ما الفهرس يتعمل)، فبنشيل الفهرس هنا
// عشان نقدر نزرع حسابين بنفس الإيميل. اللي بيمنع التكرار في الواقع هو الفهرس نفسه.
try { db.exec('DROP INDEX IF EXISTS users_email_lower_uq'); } catch (e) {}
for (const c of ['email', 'role', 'active', 'google_sub']) { try { db.exec('ALTER TABLE users ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
const Q = "SELECT * FROM users WHERE LOWER(TRIM(email))=? AND role NOT IN ('portal','driver','applicant','agent')";
const gate = (em) => { const rows = db.prepare(Q).all(String(em).trim().toLowerCase()); if (!rows.length) return 'not_staff'; if (rows.length > 1) return 'rejected_duplicate'; return 'allowed'; };

db.prepare("INSERT INTO users(username,role,active,email) VALUES('m453a','admin',1,'owner453@gmail.com')").run();
ok(gate('owner453@gmail.com') === 'allowed', 'إيميل مؤكد ومسجل على حساب واحد → مسموح');
ok(gate('OWNER453@Gmail.com ') === 'allowed', 'نفس الإيميل بحروف/مسافات مختلفة → برضه مسموح');
ok(gate('stranger453@gmail.com') === 'not_staff', 'إيميل مش مسجل → مش موظف (مش مسموح)');
db.prepare("INSERT INTO users(username,role,active,email) VALUES('m453b','accountant',1,'owner453@gmail.com')").run();
ok(gate('owner453@gmail.com') === 'rejected_duplicate', 'إيميل مسجل على حسابين → مرفوض');
db.prepare("INSERT INTO users(username,role,active,email) VALUES('p453','portal',1,'portal453@gmail.com')").run();
ok(gate('portal453@gmail.com') === 'not_staff', 'حساب بوابة بنفس الإيميل مش بيدخل مسار الموظفين');

console.log('\n453: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
