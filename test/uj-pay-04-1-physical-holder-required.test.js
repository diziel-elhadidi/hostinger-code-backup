'use strict';
// test/uj-pay-04-1-physical-holder-required.test.js — UJ-PAY-04-1 (٢٥ ديسمبر ٢٠٢٦)
//   البند: «المستندات الأصلية اللي مع العربية — مين بيستلمها وإزاي».
//   العيب: origdocs.validate كان بيطلب رقم الإرسالية للورقي، لكن **مش بيطلب اسم المسؤول** —
//   فسلسلة الحيازة تبدأ من غير مالك. الإصلاح: الورقي (كوريير/بريد) لازم اسم اللي استلمه،
//   والرقمي (صورة وواتساب وتوقيع إلكتروني) زي ما هو — مالوش حيازة فيزيائية.
//   node test/uj-pay-04-1-physical-holder-required.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.P041_DIR || path.join(require('node:os').homedir(), '.dz-test-p041');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const OD = require('../origdocs');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const who = { username: 'tester', role: 'operations' };
const call = (args) => { try { return { ok: true, v: OD.setDoc(Object.assign({ user: who, ip: '127.0.0.1' }, args)) }; } catch (e) { return { ok: false, msg: String(e.message || e), status: e.status }; } };

db.prepare("INSERT INTO operations(code,status,start_date) VALUES(?,?,?)").run('OP-D1', 'في الطريق', '2026-12-20');
db.prepare("INSERT INTO operations(code,status,start_date) VALUES(?,?,?)").run('OP-D2', 'في الطريق', '2026-12-20');
db.prepare("INSERT INTO operations(code,status,start_date) VALUES(?,?,?)").run('OP-D3', 'في الطريق', '2026-12-20');

const noHolder = call({ code: 'OP-D1', method: 'كوريير بعقد', ref: 'SHIP-77', state: 'اتشحنت' });
ok(noHolder.ok === false, 'UJ-PAY-04-1: مستند ورقي من غير اسم المسؤول → مرفوض', JSON.stringify(noHolder).slice(0, 160));
ok(/المسؤول|استلمه/.test(String(noHolder.msg || '')), 'UJ-PAY-04-1: الرفض بيقول إن اسم اللي استلمه مطلوب', String(noHolder.msg || '').slice(0, 140));

const withHolder = call({ code: 'OP-D1', method: 'كوريير بعقد', ref: 'SHIP-77', holder: 'أ. كريم — التشغيل', state: 'اتشحنت' });
ok(withHolder.ok === true, 'UJ-PAY-04-1: ورقي باسم المسؤول → بيتسجل', JSON.stringify(withHolder.v || withHolder).slice(0, 200));
ok(!!withHolder.v && withHolder.v.holder === 'أ. كريم — التشغيل', 'UJ-PAY-04-1: المسؤول ظاهر على النقلة', JSON.stringify(withHolder.v && withHolder.v.holder));
ok(!!withHolder.v && withHolder.v.history.length === 1 && withHolder.v.history[0].holder === 'أ. كريم — التشغيل', 'UJ-PAY-04-1: سلسلة الحيازة بدأت بمالك مكتوب', JSON.stringify(withHolder.v && withHolder.v.history));

const second = call({ code: 'OP-D1', state: 'اتسلمت للتشغيل', holder: 'أ. منى — المكتب' });
ok(second.ok === true && second.v.history.length === 2, 'UJ-PAY-04-1: التسليم التاني بيتسجل في نفس السلسلة', JSON.stringify(second.v && second.v.history.length));

const digital = call({ code: 'OP-D2', method: 'صورة وواتساب وتوقيع إلكتروني', state: 'مقفولة' });
ok(digital.ok === true, 'UJ-PAY-04-1: المستند الرقمي مش بيتطلب له مسؤول', JSON.stringify(digital).slice(0, 160));

const mail = call({ code: 'OP-D3', method: 'بريد', ref: 'POST-9' });
ok(mail.ok === false && /المسؤول|استلمه/.test(String(mail.msg || '')), 'UJ-PAY-04-1: البريد كمان ورقي — مسؤول مطلوب', String(mail.msg || '').slice(0, 140));

const src = fs.readFileSync(path.join(__dirname, '..', 'origdocs.js'), 'utf8');
ok(/isPhysical\(m\) && !String\(holder == null \? '' : holder\)\.trim\(\)/.test(src), 'UJ-PAY-04-1: الفرض على المسؤول موجود في الفاليديتور نفسه', 'مش موجود');

console.log('\nuj-pay-04-1: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
