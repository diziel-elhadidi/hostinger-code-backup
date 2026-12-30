'use strict';
// PAYOUTGATE-OPENS-ON-FAILURE — بند 314 (مسار المحاسب والمراجع)
//   العيب: حارس صرف المورد كان بيرجع ok:true (يعني «عدّي») على NO_OP و NO_AMOUNT و CANCELED —
//   أي عطل في القراءة كان بيفتح الصرف، وده عكس قرار محمد 217817210 (مفيش صرف على العميان).
//   الاختبار بيتأكد إن «مش عارف» = مقفول، وإن تعذّر الاستعلام بيرمي GATE_DATA_UNAVAILABLE مش يعدّي.
//   node test/payoutgate-failclosed.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payoutgate-fc-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec('CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, status TEXT, sinv REAL, s_payable REAL, supplier_price REAL, s_cur TEXT, c_amt REAL, client_price REAL, c_cur TEXT, is_test INTEGER DEFAULT 0); CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, offer TEXT, type TEXT, net REAL, currency TEXT, void TEXT, review TEXT);');
const io = db.prepare('INSERT INTO operations(code,offer,status,sinv,s_payable,s_cur,c_amt,client_price,c_cur,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)');
io.run('OP-PAID', 'OF-1', 'تم التسليم', 5000, 5000, 'جنيه', 10000, 10000, 'جنيه');
io.run('OP-CANCEL', 'OF-2', 'ملغاة', 3000, 3000, 'جنيه', 4000, 4000, 'جنيه');
io.run('OP-ZERO', 'OF-3', 'تم التسليم', 0, 0, 'جنيه', 2000, 2000, 'جنيه');
db.prepare('INSERT INTO ledger(operation,offer,type,net,currency,void,review) VALUES(?,?,?,?,?,?,?)').run('OP-PAID', 'OF-1', 'تحصيل من عميل', 5000, 'جنيه', '', 'معتمد');

const settings = { payout_gate_mode: 'block' };
const inj = { db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' };
const P = require('../payoutgate').setDb(inj);

// ١) نقلة مش موجودة = «مش عارف» = مقفول
const kNo = P.check('OP-MISSING');
ok(kNo.ok === false, 'PAYOUTGATE-OPENS-ON-FAILURE: نقلة مش مقروءة = البوابة مقفولة (ok=false)');
ok(kNo.why === 'NO_OP', 'PAYOUTGATE-OPENS-ON-FAILURE: السبب NO_OP', String(kNo.why));
const eNo = P.enforce('OP-MISSING', { username: 'acc', role: 'accountant' }, {});
ok(eNo.ok === false && /مقفولة/.test(String(eNo.message || '')), 'PAYOUTGATE-OPENS-ON-FAILURE: الصرف اتمنع برسالة مفهومة', String(eNo.message || '').slice(0, 60));

// ٢) نقلة ملغاة = مقفولة
const kCan = P.check('OP-CANCEL');
ok(kCan.ok === false && kCan.why === 'CANCELED', 'PAYOUTGATE-OPENS-ON-FAILURE: نقلة ملغاة = مقفولة');

// ٣) مستحق غير محسوب = مقفول
const kZero = P.check('OP-ZERO');
ok(kZero.ok === false && kZero.why === 'NO_AMOUNT', 'PAYOUTGATE-OPENS-ON-FAILURE: مستحق صفر/غير محسوب = مقفول');

// ٤) نقلة مغطاة بالكامل = مسموحة (البوابة مش بتقفل على الصح)
const kOk = P.check('OP-PAID');
ok(kOk.ok === true, 'PAYOUTGATE-OPENS-ON-FAILURE: نقلة مغطاة بالتحصيل = مسموحة');
eq(kOk.missing, 0, 'PAYOUTGATE-OPENS-ON-FAILURE: الناقص صفر على النقلة المغطاة');

// ٥) تعذّر الاستعلام = GATE_DATA_UNAVAILABLE (مش «مفيش صفوف» ومش تعدية)
const badDb = { prepare: () => { throw new Error('database is locked'); } };
const P2 = require('../payoutgate').setDb({ db: badDb, getSettings: () => ({ payout_gate_mode: 'block' }), setSetting: () => {}, noTest: () => '' });
let thrown = null;
try { P2.check('OP-PAID'); } catch (e) { thrown = e; }
ok(!!thrown, 'PAYOUTGATE-OPENS-ON-FAILURE: فشل القراءة بيرمي خطأ بدل ما يعدّي');
ok(thrown && thrown.code === 'GATE_DATA_UNAVAILABLE', 'PAYOUTGATE-OPENS-ON-FAILURE: كود الخطأ GATE_DATA_UNAVAILABLE', thrown && thrown.code);

console.log(fails ? `\n${fails} فشل` : '\nPAYOUTGATE-OPENS-ON-FAILURE: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
