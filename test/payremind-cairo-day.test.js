'use strict';
// PAYREMIND-UTC-DAY — بند 316 (مسار المحاسب والمراجع)
//   العيب: مرجع «النهاردة» في payremind.js كان `new Date().toISOString().slice(0,10)` = يوم UTC.
//   بين ١٢ و٢ فجر القاهرة اليوم في UTC لسه إمبارح ⇒ days_late بيقل بيوم ⇒ شريحة التذكير (٣/٧/١٥/٣٠)
//   بتتأخر يوم كامل. الاختبار بيوقف الساعة على ١٢:٣٠ فجر القاهرة ويتأكد إن المرجع يوم القاهرة.
//   node test/payremind-cairo-day.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

// ٢٥ ديسمبر ١٢:٣٠ ص بتوقيت القاهرة = ٢٤ ديسمبر ١٠:٣٠ م UTC
const FIXED = Date.parse('2026-12-24T22:30:00Z');
const RealDate = Date;
class FakeDate extends RealDate {
  constructor(...a) { if (a.length === 0) { super(FIXED); } else { super(...a); } }
  static now() { return FIXED; }
}
global.Date = FakeDate;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payremind-cairo-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT, snapshot TEXT, op_code TEXT, status TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, delivery_date TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, pay_due_date TEXT, credit_days INTEGER, is_test INTEGER DEFAULT 0);
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, credit_days INTEGER, is_test INTEGER DEFAULT 0);
CREATE TABLE bol_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER, amount REAL, status TEXT);
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, u TEXT, act TEXT, e TEXT, c TEXT, d TEXT, at TEXT);
`);
// بوليصتين: واحدة ميعادها ١٨ ديسمبر (متأخرة ٧ أيام بتوقيت القاهرة، ٦ أيام بيوم UTC)، وواحدة ميعادها بكرة
const snap = JSON.stringify({ money: { client_prevat: 5000 } });
db.prepare("INSERT INTO operations(code,offer,delivery_date,is_test) VALUES('OP-1','OF-1','2026-12-10',0)").run();
db.prepare("INSERT INTO offers(code,client,pay_due_date,credit_days,is_test) VALUES('OF-1','C-1','2026-12-18',0,0)").run();
db.prepare("INSERT INTO parties(code,name,credit_days,is_test) VALUES('C-1','عميل أ',0,0)").run();
db.prepare("INSERT INTO bols(bol_no,snapshot,op_code,status,is_test) VALUES('BOL-1',?,'OP-1','valid',0)").run(snap);

const inj = {
  db, now: () => new Date(FIXED).toISOString(), audit: () => {}, noTest: () => '',
  getSettings: () => ({ payremind: { tiers: [3, 7, 15, 30] } }),
};
const PR = require('../payremind').setDb(inj);
PR.ensure();

same(PR.todayCairo(), '2026-12-25', 'PAYREMIND-UTC-DAY: مرجع اليوم = يوم القاهرة (٢٥ ديسمبر) مش يوم UTC (٢٤ ديسمبر)');

const g = PR.generate(null, { username: 'system', role: 'admin' });
same(g.date, '2026-12-25', 'PAYREMIND-UTC-DAY: التوليد بيستخدم يوم القاهرة لما يتنادى من غير تاريخ (زي payremindtick)');
const recv = PR.receivables(null);
ok(recv.length === 1, 'PAYREMIND-UTC-DAY: البوليصة السارية ظهرت في المستحقات', JSON.stringify(recv));
same(recv[0].days_late, 7, 'PAYREMIND-UTC-DAY: days_late محسوب من يوم القاهرة (٧) مش يوم UTC (٦)');
ok(g.created_count === 1, 'PAYREMIND-UTC-DAY: التذكير اتحسب على شريحة ٧ (مش اتأخر لشريحة أعلى)');
ok(g.created[0].tier === 7, 'PAYREMIND-UTC-DAY: الشريحة = ٧', String(g.created[0] && g.created[0].tier));

const ov = PR.overview(null);
same(ov.date, '2026-12-25', 'PAYREMIND-UTC-DAY: شاشة التذكيرات بتقرا نفس اليوم');

global.Date = RealDate;
console.log(fails ? `\n${fails} فشل` : '\nPAYREMIND-UTC-DAY: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
