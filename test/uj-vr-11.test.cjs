'use strict';
// test/uj-vr-11.test.cjs — بند UJ-VR-11: إيميل واحد = حساب واحد.
// الفهرس الفريد users_email_lower_uq على lower(email) هو اللي بيمنع حسابين يتشاركوا نفس الإيميل.
// العيب اللي كان: الفهرس بيتعمل قبل ما عمود users.email يتضاف في الهجرة، فالمحاولة تفشل
// بـ«no such column: email» وتتسجل «H8 index skipped» كأنها تصادم — يعني قاعدة جديدة تطلع
// بلا فهرس فريد على الإيميل، وحسابين بنفس الإيميل يعدّوا.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-vr-11');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
// نمسك لوج الإقلاع: أي «H8 index … skipped» على الإيميل = فشل
const logged = []; const origErr = console.error;
console.error = (...a) => { logged.push(a.join(' ')); };
const D = require('../db');
console.error = origErr;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

const skippedEmail = logged.filter((l) => /H8 index users_email_lower_uq skipped/.test(l));
ok(skippedEmail.length === 0, 'الإقلاع مابيطبعش «H8 index users_email_lower_uq skipped»', skippedEmail.join(' | ').slice(0, 160));

const idx = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND name='users_email_lower_uq'").get();
ok(!!idx, 'الفهرس الفريد users_email_lower_uq موجود على القاعدة بعد الإقلاع', JSON.stringify(idx));
ok(idx && /lower\(email\)/i.test(idx.sql), 'الفهرس على lower(email) — يعني حالة الحروف مش بتفرق', idx ? idx.sql : '');
ok(idx && /UNIQUE/i.test(idx.sql), 'الفهرس UNIQUE', idx ? idx.sql : '');

// السلوك نفسه: حسابين بنفس الإيميل (بحالة حروف مختلفة) — التاني لازم يفشل
db.prepare("INSERT INTO users(username,name,role,email) VALUES('vr11_a','أ','client','person@example.com')").run();
let dup = null;
try { db.prepare("INSERT INTO users(username,name,role,email) VALUES('vr11_b','ب','client','PERSON@Example.com')").run(); } catch (e) { dup = e; }
ok(!!dup && /UNIQUE|constraint/i.test(String(dup.message)), 'إيميل مكرر بحالة حروف مختلفة بيترفض', dup ? String(dup.message).slice(0, 80) : 'عدّى');
// ونفس الحساب بإيميل تاني عادي
let okIns = true;
try { db.prepare("INSERT INTO users(username,name,role,email) VALUES('vr11_c','ج','client','other@example.com')").run(); } catch (e) { okIns = false; }
ok(okIns, 'إيميل مختلف بيعدي عادي');
// والإيميل الفاضي مش بيتعارض (أكتر من حساب بلا إيميل مسموح)
let emptyOk = true;
try { db.prepare("INSERT INTO users(username,name,role,email) VALUES('vr11_d','د','client','')").run(); db.prepare("INSERT INTO users(username,name,role,email) VALUES('vr11_e','ه','client','')").run(); } catch (e) { emptyOk = false; }
ok(emptyOk, 'حسابين بلا إيميل مسموحين (الفهرس جزئي)');

// السكيما بتعرّف نفس الفهرس
const sch = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
ok(/CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uq ON users\(lower\(email\)\)/.test(sch), 'schema.sql بيعرّف الفهرس الفريد على lower(email)');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
