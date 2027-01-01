'use strict';
// ============================================================================
// بند: تذكير سداد آلي متدرّج — payremind.js
//   node test/payremind.test.js
//   بيثبت: الدرجات، حساب الاستحقاق، نص عربي وإنجليزي، مفيش تكرار،
//   والإيقاف التلقائي لما المستند يتصفّى.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payremind-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, credit_days REAL);
CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, pay_due_date TEXT, credit_days REAL);
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, delivery_date TEXT);
CREATE TABLE bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT, op_code TEXT, snapshot TEXT, status TEXT);
CREATE TABLE bol_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER, amount REAL, status TEXT);
`);
db.prepare('INSERT INTO parties(code,name,credit_days) VALUES(?,?,?)').run('CD-001', 'شركة الدلتا للنقل', 30);
db.prepare('INSERT INTO parties(code,name,credit_days) VALUES(?,?,?)').run('CD-002', 'مصنع النيل', 0);
db.prepare('INSERT INTO offers(code,client,pay_due_date,credit_days) VALUES(?,?,?,?)').run('ORD-1', 'CD-001', '2026-12-11', 0);   // متأخر ١٠ أيام
db.prepare('INSERT INTO offers(code,client,pay_due_date,credit_days) VALUES(?,?,?,?)').run('ORD-2', 'CD-002', null, 15);        // تسليم ٢٠ + ١٥ = متأخر ٥ أيام
db.prepare('INSERT INTO offers(code,client,pay_due_date,credit_days) VALUES(?,?,?,?)').run('ORD-3', 'CD-002', null, 0);          // مفيش ميعاد
db.prepare('INSERT INTO operations(code,offer,delivery_date) VALUES(?,?,?)').run('OP-1', 'ORD-1', '2026-12-01');
db.prepare('INSERT INTO operations(code,offer,delivery_date) VALUES(?,?,?)').run('OP-2', 'ORD-2', '2026-12-01');
db.prepare('INSERT INTO operations(code,offer,delivery_date) VALUES(?,?,?)').run('OP-3', 'ORD-3', '2026-12-01');
const bol = (no, op, total) => db.prepare('INSERT INTO bols(bol_no,op_code,snapshot,status) VALUES(?,?,?,?)').run(no, op, JSON.stringify({ money: { client_prevat: total } }), 'valid');
bol('BOL-1', 'OP-1', 10000);
bol('BOL-2', 'OP-2', 5000);
bol('BOL-3', 'OP-3', 7000);

let settings = {};
const PR = require('../payremind').setDb({ db, now: () => '2026-12-21T09:00:00Z', audit: () => {}, getSettings: () => settings, noTest: () => '' });

const TODAY = '2026-12-21';
// ---- ١) الدرجات ----
eq(PR.tiers().join(','), '3,7,15,30', 'الدرجات الافتراضية ٣/٧/١٥/٣٠');
eq(PR.tierFor(2), null, 'متأخر يومين = مفيش تذكير لسه');
eq(PR.tierFor(3), 3, 'متأخر ٣ أيام = الدرجة الأولى');
eq(PR.tierFor(10), 7, 'متأخر ١٠ أيام = الدرجة التانية (مش الأولى تاني)');
eq(PR.tierFor(31), 30, 'متأخر ٣١ يوم = الدرجة الرابعة');
settings = { payremind: { tiers: [5, 20] } };
eq(PR.tiers().join(','), '5,20', 'الدرجات بتتقرأ من الإعدادات لو موجودة');
eq(PR.tierFor(10), 5, 'بإعدادات مخصصة: ١٠ أيام = درجة ٥');
settings = {};

// ---- ٢) الاستحقاق ----
const recv = PR.receivables(TODAY);
eq(recv.length, 2, 'مستندين ليهم ميعاد ومبلغ باقي (التالت مفيش له ميعاد)');
const b1 = recv.find(r => r.doc === 'BOL-1');
eq(b1.days_late, 10, 'BOL-1 متأخر ١٠ أيام من ميعاد الصرف المكتوب');
eq(b1.due_src, 'manual', 'الميعاد جه من «ميعاد الصرف»');
const b2 = recv.find(r => r.doc === 'BOL-2');
eq(b2.days_late, 5, 'BOL-2: التسليم ١ ديسمبر + ١٥ يوم آجل = ١٦ ديسمبر (متأخر ٥ أيام)');
ok(b2.due === '2026-12-16', 'BOL-2 ميعاده ١٦ ديسمبر', b2.due);
eq(b2.due_src, 'auto', 'الميعاد اتحسب تلقائي من التسليم + أيام الآجل');

// ---- ٣) التوليد: قالب عربي وإنجليزي، مرة واحدة لكل درجة ----
const g1 = PR.generate(TODAY, { username: 'acc1' });
eq(g1.created_count, 2, 'اتولد تذكيرين: واحد لكل مستند مستحق');
const r1 = db.prepare('SELECT * FROM pay_reminders WHERE doc=?').get('BOL-1');
eq(r1.tier, 7, 'BOL-1 (١٠ أيام) خد درجة ٧');
ok(r1.body_ar && r1.body_ar.includes('BOL-1') && r1.body_ar.includes('10,000.00'), 'النص العربي فيه رقم المستند والمبلغ', r1.body_ar);
ok(r1.body_en && /BOL-1/.test(r1.body_en) && /10,000\.00/.test(r1.body_en), 'النص الإنجليزي فيه نفس البيانات', r1.body_en);
ok(/Diziel|ديزل/.test(r1.body_ar) && /Diziel/.test(r1.body_en), 'كل تذكير فيه اسم الشركة بالعربي والإنجليزي');
const g2 = PR.generate(TODAY, { username: 'acc1' });
eq(g2.created_count, 0, 'تشغيل تاني في نفس اليوم مابيكررش تذكير');
eq(g2.skipped_count, 2, 'وبيقول إنه موجود قبل كده');

// ---- ٤) السداد: إيقاف تلقائي ----
db.prepare("INSERT INTO bol_payments(bol_id,amount,status) VALUES(?,?,?)").run(1, 10000, 'مدفوعة');
const g3 = PR.generate(TODAY, { username: 'acc1' });
ok(g3.stopped.some(s => s.doc === 'BOL-1'), 'BOL-1 اتصفّى فتذكيره اتوقف');
const after = db.prepare('SELECT * FROM pay_reminders WHERE doc=?').get('BOL-1');
eq(after.state, 'موقوف', 'حالة التذكير بقت «موقوف»');
ok(/اتصفّى/.test(after.stop_reason || ''), 'سبب الإيقاف مكتوب على التذكير', after.stop_reason);
eq(g3.created_count, 0, 'مفيش تذكير جديد لمستند اتصفّى');

// ---- ٥) تذكير موقوف مايتسجلش كمُرسل ----
let threw = null; try { PR.markSent(after.id, { username: 'acc1' }); } catch (e) { threw = e; }
ok(threw && /موقوف/.test(threw.message), 'التذكير الموقوف مايتسجلش «اتبعت»');
const live = db.prepare('SELECT * FROM pay_reminders WHERE doc=?').get('BOL-2');
const ms = PR.markSent(live.id, { username: 'acc1' });
ok(ms.ok, 'التذكير الساري يتسجل كمُرسل');
eq(db.prepare('SELECT state FROM pay_reminders WHERE id=?').get(live.id).state, 'اتبعت', 'حالته بقت «اتبعت»');

// ---- ٦) الدفعة الجزئية: الباقي هو اللي بيتطالب بيه ----
db.prepare("INSERT INTO bol_payments(bol_id,amount,status) VALUES(?,?,?)").run(2, 2000, 'مدفوعة');
const recv2 = PR.receivables(TODAY);
eq(recv2.find(r => r.doc === 'BOL-2').remaining, 3000, 'الباقي بعد دفعة جزئية = ٣٠٠٠');
const g4 = PR.generate('2027-01-05', { username: 'acc1' });   // متأخر ١٥ يوم دلوقتي
const b2r = db.prepare('SELECT * FROM pay_reminders WHERE doc=? ORDER BY tier DESC').all('BOL-2');
eq(b2r[0].tier, 15, 'درجة ١٥ اتولدت لما التأخير زاد');
ok(b2r[0].body_ar.includes('3,000.00'), 'التذكير الجديد بالمبلغ الباقي مش الأصلي', b2r[0].body_ar);
ok(!g4.stopped.some(s => s.doc === 'BOL-2'), 'BOL-2 لسه مش متصفّى فمااتوقفش');

// ---- ٧) المستند اللي مالوش ميعاد مايتولدش له تذكير ----
ok(!db.prepare('SELECT 1 FROM pay_reminders WHERE doc=?').get('BOL-3'), 'BOL-3 (مفيش ميعاد) مفيش له تذكير');

console.log(fails ? '\nFAIL ' + fails : '\nOK — تذكير السداد المتدرّج سليم');
process.exit(fails ? 1 : 0);
