'use strict';
// ============================================================================
// UJ-OPS-10 — تنبيه بلاغ العجز المفتوح (النزاعات والعجز والحوادث)
// ----------------------------------------------------------------------------
// العيب: بلاغ عجز فاضل «بانتظار القرار» مالهوش أي تصعيد — ممكن يقعد شهور وفلوسه تضيع.
// القرار (main، ٢ يناير ٢٠٢٧): تنبيه لغرفة الحسابات عند تجاوز ٧ أيام، **مفيش تكرار يومي**
// (كل ٧ أيام كحد أقصى)، والبلاغ اللي بيتقفل يخرج فورًا. مفيش تغيير في قواعد القرار ولا المبالغ.
// التيست بيشتغل على قاعدة صغيرة مستقلة (shortageaging.sweep بتاخد db وnotify) — مش على الرانر الكبير.
//
// node test/UJ-OPS-10-SHORTAGE-AGING.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const SA = require('../shortageaging');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DAY = 24 * 3600 * 1000;
const T = Date.parse('2027-01-02T09:00:00+02:00');
const ago = (d) => new Date(T - d * DAY).toISOString();
const at = (d) => new Date(T + d * DAY).toISOString();

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE shortages (code TEXT PRIMARY KEY, operation TEXT, status TEXT, c_amount REAL, s_amount REAL, created_by TEXT, created_at TEXT, aging_notified_at TEXT);
         CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT);`);
db.prepare("INSERT INTO users (id,username) VALUES (1,'acct1'),(2,'acct2'),(3,'ops1')").run();

const sent = [];
const notify = { staffExact: () => [1, 2], notify: (ids, n) => { sent.push({ ids: ids.slice(), n: n }); } };

const add = (code, status, ageDays, extra) => db.prepare('INSERT INTO shortages (code,operation,status,created_by,created_at,c_amount) VALUES (?,?,?,?,?,?)')
  .run(code, 'OP-SH-1', status, 'ops1', ago(ageDays), extra == null ? null : extra);

add('SH-OLD', 'بانتظار القرار', 10);
add('SH-NEW', 'بانتظار القرار', 3);
add('SH-CLOSED', 'معتمد', 30, 500);

console.log('\n=== ١) القديم بس اللي بيتنبّه عليه');
const r1 = SA.sweep({ db, notify, now: at(0) });
ok(r1.notified === 1, 'تنبيه واحد (القديم ١٠ أيام) — الجديد ٣ أيام والمقفول برّا', r1);
ok(sent.length === 1 && sent[0].n.ref_code === 'SH-OLD', 'الإشعار على البلاغ القديم نفسه', sent[0] && sent[0].n.ref_code);
ok(!!db.prepare('SELECT aging_notified_at a FROM shortages WHERE code=?').get('SH-OLD').a, 'وقت التنبيه اتسجل على البلاغ');
ok(db.prepare('SELECT aging_notified_at a FROM shortages WHERE code=?').get('SH-CLOSED').a == null, 'البلاغ المقفول ماتلمسش');

console.log('\n=== ٢) مفيش تكرار يومي');
ok(SA.sweep({ db, notify, now: at(1) }).notified === 0, 'تاني يوم: مفيش تنبيه', sent.length);
ok(SA.sweep({ db, notify, now: at(3) }).notified === 0, 'تالت يوم: التاني لسه ٦ أيام ⇒ مفيش تنبيه', sent.length);

console.log('\n=== ٣) البلاغ التاني بيدخل لما يعدّي ٧ أيام — والقديم لسه مكررش');
const r3 = SA.sweep({ db, notify, now: at(5) });
ok(r3.notified === 1 && sent[sent.length - 1].n.ref_code === 'SH-NEW', 'التاني (٣+٥=٨ أيام) اتنبّه عليه لما عدّى ٧', { r3, last: sent[sent.length - 1] && sent[sent.length - 1].n.ref_code });
ok(sent.filter((s) => s.n.ref_code === 'SH-OLD').length === 1, 'القديم لسه إشعار واحد بس', sent.length);

console.log('\n=== ٤) بعد ٧ أيام من آخر تنبيه: تكرار');
SA.sweep({ db, notify, now: at(7.1) });
ok(sent.filter((s) => s.n.ref_code === 'SH-OLD').length === 2, 'القديم اتنبّه عليه تاني بعد ٧ أيام', sent.length);

console.log('\n=== ٥) اللي بيتقفل يخرج فورًا');
db.prepare("UPDATE shortages SET status='معتمد', c_amount=200 WHERE code='SH-OLD'").run();
const before = sent.filter((s) => s.n.ref_code === 'SH-OLD').length;
SA.sweep({ db, notify, now: at(20) });
ok(sent.filter((s) => s.n.ref_code === 'SH-OLD').length === before, 'بلاغ مقفول ⇒ مفيش تنبيه جديد', before);

console.log('\n=== ٦) الرسالة فيها اللي مطلوب');
const body = String(sent[0].n.body || '');
ok(/SH-OLD/.test(body), 'كود البلاغ', body);
ok(/OP-SH-1/.test(body), 'النقلة', body);
ok(/المبلغ/.test(body), 'المبلغ', body);
ok(/10 يوم/.test(body), 'عدد الأيام', body);
ok(/الحسابات/.test(body), 'مين عليه القرار', body);
ok(!sent[0].ids.includes(3), 'اللي سجّل البلاغ مش من المستقبلين', sent[0].ids);

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
