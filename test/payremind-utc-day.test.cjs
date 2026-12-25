'use strict';
// test/payremind-utc-day.test.cjs — بند PAYREMIND-UTC-DAY (بند ٣١٦) — كوميت 0adc9ff.
// العيب: مرجع «النهاردة» في payremind.js كان يوم UTC، فبين ١٢ و٢ فجر القاهرة بيفضل «إمبارح»
// ⇒ days_late بيقل بيوم ⇒ شريحة التذكير بتتأخر يوم. الإثبات: ساعة موقوفة على ١٢:٣٠ فجر القاهرة.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const FIXED = Date.parse('2026-12-24T22:30:00Z');
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } }
global.Date = FakeDate;
ok(new RealDate(FIXED).toISOString().slice(0, 10) === '2026-12-24', 'الساعة الموقوفة: يوم UTC = ٢٤ ديسمبر', new RealDate(FIXED).toISOString());
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-utcday-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT); CREATE TABLE bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT, snapshot TEXT, op_code TEXT, status TEXT, is_test INTEGER DEFAULT 0); CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, delivery_date TEXT, is_test INTEGER DEFAULT 0); CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, pay_due_date TEXT, credit_days INTEGER, is_test INTEGER DEFAULT 0); CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, credit_days INTEGER, is_test INTEGER DEFAULT 0); CREATE TABLE bol_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER, amount REAL, status TEXT); CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, u TEXT, act TEXT, e TEXT, c TEXT, d TEXT, at TEXT);");
db.prepare("INSERT INTO operations(code,offer,delivery_date,is_test) VALUES('OP-1','OF-1','2026-12-10',0)").run();
db.prepare("INSERT INTO offers(code,client,pay_due_date,credit_days,is_test) VALUES('OF-1','C-1','2026-12-18',0,0)").run();
db.prepare("INSERT INTO parties(code,name,credit_days,is_test) VALUES('C-1','عميل أ',0,0)").run();
db.prepare("INSERT INTO bols(bol_no,snapshot,op_code,status,is_test) VALUES('BOL-1',?,'OP-1','valid',0)").run(JSON.stringify({ money: { client_prevat: 5000 } }));
const PR = require('../payremind').setDb({ db, now: () => new RealDate(FIXED).toISOString(), audit: () => {}, noTest: () => '', getSettings: () => ({ payremind: { tiers: [3, 7, 15, 30] } }) });
PR.ensure();
const recv = PR.receivables(null);
ok(recv.length === 1, 'البوليصة السارية ظهرت في المستحقات', recv.length);
ok(recv[0] && Number(recv[0].days_late) === 7, 'days_late = ٧ من يوم القاهرة (مش ٦ من يوم UTC)', recv[0] && recv[0].days_late);
const g = PR.generate(null, { username: 'system', role: 'admin' });
ok(g && g.date === '2026-12-25', 'التوليد بيرجع تاريخ يوم القاهرة (٢٥)', g && g.date);
ok(g && g.created && g.created[0] && Number(g.created[0].tier) === 7, 'التذكير اتحسب على شريحة ٧ مش شريحة ٣', g && g.created && g.created[0] && g.created[0].tier);
global.Date = RealDate;
console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
