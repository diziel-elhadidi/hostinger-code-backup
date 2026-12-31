// UJ-INVOICE-ISTEST-DEFAULT — أمر مين ٢٨ ديسمبر ٢٠٢٦: `invoices.js` كان فيه `is_test INTEGER DEFAULT 1`
// في الـDDL بتاعه، مخالف لـ`schema.sql` (DEFAULT 0). الإدراج اللي مابيسّمش العمود كان بيتحسب «تجربة» ويختفي من القراءات.
// التست بيثبت: الافتراضي بقى 0 · الإدراج اللي مابيسّمش العمود بيطلع is_test = 0 · القراءة الملفوفة بتشوفه.
const H = require('./_evharness').boot('ujv-invoice-istest-default');
const D = H.D;
const assert = require('assert');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
// ١) الـDDL نفسه: الافتراضي 0
const col = D.db.prepare('PRAGMA table_info(invoices)').all().find((c) => c.name === 'is_test');
assert.strictEqual(String(col && col.dflt_value), '0', 'افتراضي is_test على جدول الفواتير = 0 — الفعلي ' + (col && col.dflt_value));
// ٢) إدراج ما بيسّمش العمود خالص
D.db.prepare("INSERT INTO invoices(invoice_no, issue_date, created_at, subtotal, total) VALUES('T-ISTEST-1','2026-12-28','2026-12-28T00:00:00Z',100,100)").run();
D.bump();
const viaWrapper = D.db.prepare("SELECT is_test FROM invoices WHERE invoice_no='T-ISTEST-1'").get();
assert.strictEqual(Number(viaWrapper && viaWrapper.is_test), 0, 'الإدراج اللي مابيسّمش العمود = is_test 0 (مش تجربة) — الفعلي ' + (viaWrapper && viaWrapper.is_test));
assert.strictEqual(!!viaWrapper, true, 'القراءة الملفوفة بتشوف الصف — مش مخفي كصف تجربة');
// ٣) قراءة خام من الملف نفسه، بره أي فلتر
const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const row = raw.prepare("SELECT is_test FROM invoices WHERE invoice_no='T-ISTEST-1'").get();
raw.close();
assert.strictEqual(Number(row && row.is_test), 0, 'القراءة الخام: is_test = 0 — الفعلي ' + (row && row.is_test));
console.log('UJ-INVOICE-ISTEST-DEFAULT PASS ' + JSON.stringify({ dflt: String(col.dflt_value), wrapper: Number(viaWrapper.is_test), raw: Number(row.is_test) }));
H.done(null, { pass: 4 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
