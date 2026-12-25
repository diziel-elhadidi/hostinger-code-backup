'use strict';
// test/uj-aqd-7-3-accept-requires-mandatory.test.js — UJ-AQD-7.3 (قرار محمد ١٩ ديسمبر)
//   البند: «قاعدة القبول: مفيش قبول لو الإجباري ناقص» — القرار مش مزاج، قاعدة واحدة على كل الأنواع.
//   الفحص: (١) مرشح سايق من غير مستنداته الإجبارية → canAccept بيرفض بسبب مكتوب.
//          (٢) لما المستندات الإجبارية تتعتمد → بيقبل.
//          (٣) نفس المحرك على نوع تاني (عميل) بقواعده هو — مش محرك لكل نوع.
//          (٤) التفعيل في onboard.js بيمر على canAccept قبل ما يقبل.
//   node test/uj-aqd-7-3-accept-requires-mandatory.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.AQD_DIR || path.join(require('node:os').homedir(), '.dz-test-aqd73');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const CR = require('../candrules');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

CR.seedDefaults();
const nRules = db.prepare('SELECT count(*) c FROM cand_rules WHERE active=1').get().c;
ok(nRules > 0, 'UJ-AQD-7.3: قواعد القبول الافتراضية موجودة', String(nRules));

let uSeq = 0;
const mkSignup = (kind, phone) => {
  uSeq++;
  const uid = Number(db.prepare("INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)").run('aqd_u' + uSeq, 'مرشح ' + kind, 'portal', null, 's', 'h').lastInsertRowid);
  return Number(db.prepare("INSERT INTO signups(kind,name,phone,status,created_at,user_id) VALUES(?,?,?,?,?,?)").run(kind, 'مرشح ' + kind, phone, 'جديد', D.now(), uid).lastInsertRowid);
};
const addDoc = (sid, title, status, stored) => db.prepare("INSERT INTO signup_docs(signup_id,title,status,stored) VALUES(?,?,?,?)").run(sid, title, status, stored || null);

const sDriver = mkSignup('driver', '01000009001');
const r1 = CR.canAccept(sDriver);
ok(r1.ok === false, 'UJ-AQD-7.3: سايق من غير مستندات إجبارية → مفيش قبول', JSON.stringify(r1.why || r1));
ok(/الشروط الإجبارية|مفيش قبول/.test(String(r1.why || '')), 'UJ-AQD-7.3: الرفض مكتوب بالسبب مش صامت', String(r1.why || '').slice(0, 140));

addDoc(sDriver, 'بطاقة الرقم القومي', 'معتمد', 'test/id.jpg');
const r2 = CR.canAccept(sDriver);
ok(r2.ok === false, 'UJ-AQD-7.3: مستند إجباري واحد لسه مش كفاية', JSON.stringify(r2.why || r2));

addDoc(sDriver, 'رخصة القيادة', 'معتمد', 'test/lic.jpg');
const r3 = CR.canAccept(sDriver);
ok(r3.ok === true, 'UJ-AQD-7.3: كل الإجباري معتمد → القبول بيعدي', JSON.stringify(r3.why || r3));

const sDriver2 = mkSignup('driver', '01000009002');
addDoc(sDriver2, 'بطاقة الرقم القومي', 'مرفوض', 'test/id2.jpg');
addDoc(sDriver2, 'رخصة القيادة', 'معتمد', 'test/lic2.jpg');
ok(CR.canAccept(sDriver2).ok === false, 'UJ-AQD-7.3: مستند مرفوض مش معتمد → لسه مفيش قبول', JSON.stringify(CR.canAccept(sDriver2).why || ''));

const sClient = mkSignup('client', '01000009003');
ok(CR.canAccept(sClient).ok === true, 'UJ-AQD-7.3: نفس المحرك على نوع تاني (عميل) بقواعده هو', JSON.stringify(CR.canAccept(sClient).why || ''));

const src = fs.readFileSync(path.join(__dirname, '..', 'candrules.js'), 'utf8');
ok(/r\.kind === '\*' \|\| r\.kind === String\(s\.kind/.test(src), 'UJ-AQD-7.3: محرك واحد لكل الأنواع (فلتر النوع والنطاق)', 'مش موجود');
const onboard = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');
ok(/require\('\.\/candrules'\)\.canAccept\(s\.id\)/.test(onboard), 'UJ-AQD-7.3: التفعيل في onboard بيمر على قاعدة القبول قبل ما يقبل', 'مش موجود');

console.log('\nuj-aqd-7-3: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
