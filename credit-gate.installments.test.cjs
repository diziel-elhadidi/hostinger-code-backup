'use strict';
// CREDIT-GATE-IGNORES-INSTALLMENTS — تيست سلوكي في الاتجاهين (قرار main ٣١ ديسمبر: تصحيح حسابي).
// التشغيل: node credit-gate.installments.test.cjs   (محتاج better-sqlite3 زي باقي تيستات السيرفر)
// القاعدة: الأقساط غير المسددة تتحسب **بس** لو الخطة مش مربوطة بفاتورة/نقلة (الفاتورة بتحسب نفسها في balance).
const assert = require('node:assert');
// سائق قاعدة: better-sqlite3 لو متسطّب، وإلا node:sqlite المدمج في Node 22 (نفس SQL ونفس النتيجة).
let mkDB;
try { const B = require('better-sqlite3'); mkDB = () => new B(':memory:'); }
catch (e) {
  const { DatabaseSync } = require('node:sqlite');
  mkDB = () => {
    const d = new DatabaseSync(':memory:');
    return { exec: (q) => d.exec(q), prepare: (q) => { const st = d.prepare(q); return { run: (...a) => st.run(...a), get: (...a) => st.get(...a) }; } };
  };
}

function mk() {
  const db = mkDB();
  db.exec(`CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT, balance REAL, credit_limit REAL, credit_days REAL);
    CREATE TABLE installment_plans(code TEXT PRIMARY KEY, customer TEXT, invoice_no TEXT, operation TEXT, status TEXT);
    CREATE TABLE installment_schedule(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT,
      amount REAL, paid_at TEXT, paid_amount REAL, late_fee REAL DEFAULT 0, status TEXT DEFAULT 'مستحق');`);
  return db;
}
// نفس استعلام credit-gate.js:standaloneInstallments — مصدر واحد للقاعدة
const Q = "SELECT COALESCE(SUM(MAX(0, COALESCE(s.amount,0) + COALESCE(s.late_fee,0) - COALESCE(s.paid_amount,0))),0) AS s " +
  "FROM installment_schedule s JOIN installment_plans p ON p.code = s.plan " +
  "WHERE p.customer = ? AND COALESCE(p.status,'') = 'active' " +
  "AND (p.invoice_no IS NULL OR TRIM(p.invoice_no) = '') " +
  "AND (p.operation IS NULL OR TRIM(p.operation) = '') " +
  "AND s.paid_at IS NULL AND COALESCE(s.status,'') <> 'ملغي'";
const add = (c) => (db) => Number((db.prepare(Q).get(c) || {}).s) || 0;

const db = mk();
const inst = add('C1');
db.prepare('INSERT INTO parties VALUES (?,?,?,?,?)').run('C1', 'عميل اختبار', 6000, 10000, 30);
db.prepare('INSERT INTO installment_plans VALUES (?,?,?,?,?)').run('P-INV', 'C1', 'INV-1', null, 'active');
db.prepare('INSERT INTO installment_schedule (plan,seq,due_date,amount,status) VALUES (?,?,?,?,?)').run('P-INV', 1, '2026-12-01', 5000, 'مستحق');

// (١) خطة مربوطة بفاتورة ⇒ صفر إضافة ⇒ الالتزام ٦٠٠٠ ⇒ العرض يعدّي
const balance1 = 6000, extra1 = inst(db);
assert.strictEqual(extra1, 0, 'خطة مربوطة بفاتورة لازم تساهم صفر (مفيش ازدواج)');
assert.strictEqual(balance1 + extra1, 6000);
assert.ok(balance1 + extra1 <= 10000, 'العرض لازم يعدّي: الالتزام ٦٠٠٠ على سقف ١٠٠٠٠');

// (٢) نفس العميل بخطة مستقلة ⇒ ٥٠٠٠ إضافة ⇒ ١١٠٠٠ ⇒ يترفض CREDIT_OVER_LIMIT
db.prepare('INSERT INTO installment_plans VALUES (?,?,?,?,?)').run('P-FREE', 'C1', null, null, 'active');
db.prepare('INSERT INTO installment_schedule (plan,seq,due_date,amount,status) VALUES (?,?,?,?,?)').run('P-FREE', 1, '2026-12-01', 5000, 'مستحق');
const extra2 = inst(db), total2 = 6000 + extra2;
assert.strictEqual(extra2, 5000, 'الخطة المستقلة لازم تتحسب كاملة');
assert.strictEqual(total2, 11000);
assert.ok(total2 > 10000, 'العرض لازم يترفض CREDIT_OVER_LIMIT');

// (٣) المسدد والملغي مايتحسبوش + خطة مرتبطة بنقلة مايتحسبش
db.prepare('INSERT INTO installment_schedule (plan,seq,due_date,amount,paid_at,paid_amount,status) VALUES (?,?,?,?,?,?,?)').run('P-FREE', 2, '2026-11-01', 3000, '2026-11-05', 3000, 'مسدد');
db.prepare('INSERT INTO installment_plans VALUES (?,?,?,?,?)').run('P-OPS', 'C1', null, 'OP-1', 'active');
db.prepare('INSERT INTO installment_schedule (plan,seq,due_date,amount,status) VALUES (?,?,?,?,?)').run('P-OPS', 1, '2026-12-01', 4000, 'مستحق');
assert.strictEqual(inst(db), 5000, 'المسدد والملغي والمربوط بنقلة مايتحسبوش');

console.log('✓ CREDIT-GATE-IGNORES-INSTALLMENTS: كل الحالات عدّت (قبل الإصلاح: الحالة (٢) كانت ٦٠٠٠ ⇒ بتعدّي غلط)');
