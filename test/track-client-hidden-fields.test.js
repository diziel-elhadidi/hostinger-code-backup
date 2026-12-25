'use strict';
// test/track-client-hidden-fields.test.js — TRACK-CLIENT-HIDDEN-FIELDS (قرار محمد ٧:١٢م · WB-03)
//   القاعدة: تليفون السواق **مايظهرش في أي رد للعميل**. التواصل من المحادثة جوه النظام بس.
//   الفحص: (١) حمولة العميل للنقلة مفيهاش الرقم خالص (ولا في أي مفتاح ولا في أي نص).
//          (٢) الحقول القديمة موجودة بالشكل الآمن (driver_phone=null · driver_phone_available=false)
//              عشان الشاشات القديمة ما تقعش.
//          (٣) مصدر واحد بس بيحط driver_phone، وب يحطه null.
//   node test/track-client-hidden-fields.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.TCH_DIR || path.join(require('node:os').homedir(), '.dz-test-tch');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const PT = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const PHONE = '01001234567';

db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES(?,?,?,?,?)").run('CL-T', 'عميل مباشر', 'عميل التتبع', 'نشط', 'معتمد');
try { db.exec('ALTER TABLE trucks ADD COLUMN rated_capacity_ton REAL'); } catch (e) { }
db.prepare("INSERT INTO trucks(code,type,status,rated_capacity_ton) VALUES(?,?,?,?)").run('TR-T', 'تريلا ستارة', 'متاحة', 30);
db.prepare("INSERT INTO drivers(code,name,phone,status,approval) VALUES(?,?,?,?,?)").run('DR-T', 'سواق التتبع', PHONE, 'نشط', 'معتمد');
db.prepare("INSERT INTO driver_links(truck,driver,status) VALUES(?,?,?)").run('TR-T', 'DR-T', 'active');
db.prepare("INSERT INTO offers(code,client,date,status,from_place,to_place,price,tons) VALUES(?,?,?,?,?,?,?,?)").run('OF-T', 'CL-T', '2026-12-20', 'تم الاتفاق', 'القاهرة', 'أسوان', 5000, 20);
db.prepare("INSERT INTO operations(code,offer,truck,driver,status,start_date,driver_ok,tons) VALUES(?,?,?,?,?,?,?,?)").run('OP-T', 'OF-T', 'TR-T', 'DR-T', 'في الطريق', '2026-12-21', 'نعم', 20);
const h = D.hashPw('Pw123456!');
const uid = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('cl_track', 'عميل التتبع', 'portal', 'CL-T', h.salt, h.hash).lastInsertRowid);
const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);

const s = PT.oneShipment(u, 'OP-T');
ok(!!s, 'TRACK-CLIENT-HIDDEN-FIELDS: حمولة العميل بترجع', s === null ? 'null' : 'ok');
const json = JSON.stringify(s || {});
ok(json.indexOf(PHONE) < 0, 'TRACK-CLIENT-HIDDEN-FIELDS: رقم تليفون السواق مش موجود في رد العميل', (json.match(/\d{10,}/g) || []).slice(0, 3).join(','));
ok(!/driver_phone"\s*:\s*"/.test(json), 'TRACK-CLIENT-HIDDEN-FIELDS: مفيش أي driver_phone بقيمة', json.slice(0, 120));
ok((s || {}).driver_phone === null, 'TRACK-CLIENT-HIDDEN-FIELDS: driver_phone = null للعميل', JSON.stringify((s || {}).driver_phone));
ok((s || {}).driver_phone_available === false, 'TRACK-CLIENT-HIDDEN-FIELDS: driver_phone_available = false (مفيش علامة إنه متاح)', JSON.stringify((s || {}).driver_phone_available));
ok(!!(s || {}).driver_name, 'TRACK-CLIENT-HIDDEN-FIELDS: اسم السواق لسه ظاهر (مش الرقم)', String((s || {}).driver_name));

// مقبض على شكل رقم = رقم → بيتشال كمان
db.prepare("UPDATE drivers SET display_handle=? WHERE code=?").run(PHONE, 'DR-T');
const s2 = PT.oneShipment(u, 'OP-T');
ok(JSON.stringify(s2 || {}).indexOf(PHONE) < 0, 'TRACK-CLIENT-HIDDEN-FIELDS: مقبض السواق لو شكله رقم بيتشال', String((s2 || {}).driver_username));

const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const sets = src.match(/s\.driver_phone\s*=/g) || [];
ok(sets.length === 1 && /s\.driver_phone = null;/.test(src), 'TRACK-CLIENT-HIDDEN-FIELDS: مصدر واحد بس بيحط driver_phone وب يحطه null', sets.join(' · '));
ok(!/s\.driver_phone = _ok \? String\(d\.phone\)/.test(src), 'TRACK-CLIENT-HIDDEN-FIELDS: الكود القديم اللي كان بيبعت الرقم اتشال', 'لسه موجود');

console.log('\ntrack-client-hidden-fields: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
