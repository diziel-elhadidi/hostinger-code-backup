'use strict';
// ============================================================================
// test/uj-pay-02-2-predue-reminders.test.js — UJ-PAY-02-2
//   التذكيرات كانت بعد التأخير بس (٣/٧/١٥/٣٠). المطلوب: تذكير قبل الميعاد كمان
//   (٧/٣/١ يوم قبل الاستحقاق) بنبرة ودّية، ودرجة واحدة لكل مرحلة، والتأخير زي ما هو.
//   node test/uj-pay-02-2-predue-reminders.test.js
//   على الكود القديم: PAYREMIND_JS=/path/old/payremind.js node test/uj-pay-02-2-predue-reminders.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE bols(id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT, snapshot TEXT, op_code TEXT, status TEXT);
CREATE TABLE operations(code TEXT, offer TEXT, delivery_date TEXT);
CREATE TABLE offers(code TEXT, client TEXT, pay_due_date TEXT, credit_days INTEGER);
CREATE TABLE parties(code TEXT, name TEXT, credit_days INTEGER);
CREATE TABLE bol_payments(id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER, amount REAL, status TEXT);
`);
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({}), noTest: () => '',
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

let PR;
try { PR = require(process.env.PAYREMIND_JS || '../payremind'); } catch (e) { console.log('✗ تحميل payremind فشل: ' + e.message); process.exit(1); }
PR.setDb(D);

// مستندان: واحد مستحق بعد ٥ أيام (ما قبل الميعاد) وواحد متأخر ٤ أيام
db.prepare('INSERT INTO parties(code,name,credit_days) VALUES(?,?,?)').run('CL-1', 'شركة النور', 0);
db.prepare('INSERT INTO operations(code,offer,delivery_date) VALUES(?,?,?)').run('OP-1', 'OF-1', '2026-12-01');
db.prepare('INSERT INTO operations(code,offer,delivery_date) VALUES(?,?,?)').run('OP-2', 'OF-2', '2026-12-01');
db.prepare('INSERT INTO offers(code,client,pay_due_date,credit_days) VALUES(?,?,?,?)').run('OF-1', 'CL-1', '2026-12-27', 0);   // باقي ٥ أيام
db.prepare('INSERT INTO offers(code,client,pay_due_date,credit_days) VALUES(?,?,?,?)').run('OF-2', 'CL-1', '2026-12-18', 0);   // متأخر ٤ أيام
db.prepare('INSERT INTO bols(bol_no,snapshot,op_code,status) VALUES(?,?,?,?)').run('BOL-1', JSON.stringify({ client_prevat: 1000 }), 'OP-1', 'valid');
db.prepare('INSERT INTO bols(bol_no,snapshot,op_code,status) VALUES(?,?,?,?)').run('BOL-2', JSON.stringify({ client_prevat: 2000 }), 'OP-2', 'valid');

const run1 = PR.generate('2026-12-22', { username: 'acc1' });
const rows = () => db.prepare('SELECT * FROM pay_reminders ORDER BY tier').all();
const byDoc = (d) => rows().filter((r) => r.doc === d);

// ١) قبل الميعاد
{ const pre = byDoc('BOL-1');
  ok(pre.length === 1, '١) المستند اللي بعد ٥ أيام أخد تذكير واحد', String(pre.length));
  ok(pre[0] && Number(pre[0].tier) === -7, '١) الدرجة -٧ (أقرب مرحلة ما قبل الميعاد)', pre[0] ? String(pre[0].tier) : '-');
  ok(pre[0] && /باقي 5 يوم|باقي ٥ يوم/.test(String(pre[0].body_ar)), '١) النص بيقول باقي كام يوم', pre[0] ? String(pre[0].body_ar).slice(0, 60) : '-');
  ok(pre[0] && Number(pre[0].days_late) === -5, '١) days_late سالب = لسه ما استحقش', pre[0] ? String(pre[0].days_late) : '-'); }

// ٢) التأخير زي ما هو
{ const late = byDoc('BOL-2');
  ok(late.length === 1 && Number(late[0].tier) === 3, '٢) المتأخر ٤ أيام أخد درجة ٣', late.length ? String(late[0].tier) : 'مفيش'); }

// ٣) مفيش تكرار لو شغّلنا تاني في نفس اليوم
{ const before = rows().length; PR.generate('2026-12-22', { username: 'acc1' });
  ok(rows().length === before, '٣) التشغيل التاني في نفس اليوم ما كررش', String(rows().length - before)); }

// ٤) بعد يومين: المستند اللي كان بعد ٥ أيام بقى بعد ٣ أيام → درجة -٣
{ PR.generate('2026-12-24', { username: 'acc1' });
  const pre = byDoc('BOL-1').filter((r) => Number(r.tier) < 0);
  ok(pre.some((r) => Number(r.tier) === -3), '٤) مرحلة -٣ اتولدت لما قرب الميعاد', pre.map((r) => r.tier).join(',')); }

// ٥) بعد السداد: التذكيرات المستحقة بتتوقف
{ db.prepare("INSERT INTO bol_payments(bol_id,amount,status) VALUES(?,?,?)").run(1, 1000, 'مدفوعة');
  const r2 = PR.generate('2026-12-24', { username: 'acc1' });
  const live = db.prepare("SELECT COUNT(*) c FROM pay_reminders WHERE doc='BOL-1' AND state='مستحق'").get().c;
  ok(Number(live) === 0, '٥) بعد السداد مفيش تذكير مستحق على المستند', String(live));
  ok(Array.isArray(r2.tiers_before) && r2.tiers_before.length === 3, '٥) درجات ما قبل الميعاد ظاهرة في الرد', JSON.stringify(r2.tiers_before)); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
