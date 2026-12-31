'use strict';
// test/EXPENSE-RECEIPT-APPROVAL.named.test.cjs — أي مصروف: صورة إيصال + اعتماد من حد تاني
//   قرار محمد ٣١ ديسمبر: مفيش مصروف بيدخل الحساب من غير صورة · اللي بيصرف ميعتمدش لنفسه.
//   المنطق بيتنفّذ هنا فعلًا على قاعدة؛ والتركيب في db.update بيتأكد من نص الملف نفسه.
const fs = require('fs'), path = require('path');
const S = require('./_stubdb').install();
const D = require('../db');
try { if (!D.reqCtx) D.reqCtx = { getStore: () => ({}) }; } catch (e) { }
const E = require('../exprules');
const R = require('./_stubdb').runner();

D.db.exec(`CREATE TABLE IF NOT EXISTS expenses (code TEXT PRIMARY KEY, date TEXT, category TEXT, amount REAL, status TEXT,
  requested_by TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, operation TEXT, bearer TEXT, truck TEXT,
  details TEXT, receipt TEXT, spent_by TEXT, receipt_at TEXT, is_test INTEGER DEFAULT 0)`);
D.db.exec("CREATE TABLE IF NOT EXISTS action_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user_id INTEGER, username TEXT, role TEXT, ip TEXT, surface TEXT, action TEXT, entity TEXT, entity_id TEXT, item_code TEXT, output_ref TEXT, before_json TEXT, after_json TEXT, detail TEXT, request_id TEXT, ok INTEGER, err TEXT)");
E.ensure();
const put = (code, extra) => D.db.prepare("INSERT OR REPLACE INTO expenses(code,date,category,amount,status,requested_by,spent_by,operation,receipt) VALUES(?,?,?,?,?,?,?,?,?)")
  .run(code, '2026-12-20', 'طريق', 500, 'بانتظار الاعتماد', 'driver7', 'driver7', 'OP-1', (extra && extra.receipt) || null);

// ١) اعتماد من غير صورة ⇒ مرفوض بسبب مكتوب
put('EXP-1');
let e1 = null; try { E.guardApprove('EXP-1', 'ops_mgr1'); } catch (e) { e1 = e; }
R.ok(e1 && e1.status === 409 && /إيصال/.test(e1.message), 'EXPENSE-RECEIPT · اعتماد من غير صورة إيصال ⇒ ٤٠٩ بسبب', e1 && e1.message);
R.ok(!E.counted(E.rowOf('EXP-1')), 'EXPENSE-RECEIPT · المصروف لسه مش محسوب', E.rowOf('EXP-1').status);

// ٢) الصورة لوحدها مايعتمدش
E.attachReceipt('EXP-1', { file: 'receipts/exp1.jpg', amount: 500, actor: 'driver7' });
R.ok(E.hasReceipt(E.rowOf('EXP-1')) && !E.counted(E.rowOf('EXP-1')), 'EXPENSE-RECEIPT · الصورة اترفعت والمصروف لسه مش معتمد', E.rowOf('EXP-1').status);

// ٣) اللي صرف مايعتمدش لنفسه
let e3 = null; try { E.guardApprove('EXP-1', 'driver7'); } catch (e) { e3 = e; }
R.ok(e3 && e3.status === 403 && /لنفسه/.test(e3.message), 'EXPENSE-RECEIPT · اللي صرف مايعتمدش لنفسه ⇒ ٤٠٣', e3 && e3.message);

// ٤) مدير تاني يعدّي البوابة
const g = E.guardApprove('EXP-1', 'ops_mgr1');
R.ok(g && g.approved === true && g.by === 'ops_mgr1' && !!g.at, 'EXPENSE-RECEIPT · مدير تاني بيعدّي البوابة وبيسجل مين وامتى', g);

// ٥) الصورة والمبلغ على المصروف
const ex1 = E.rowOf('EXP-1');
R.ok(String(ex1.receipt) === 'receipts/exp1.jpg' && Number(ex1.amount) === 500, 'EXPENSE-RECEIPT · الصورة والمبلغ على المصروف', { r: ex1.receipt, a: ex1.amount });

// ٦) التدقيق
const logs = D.db.prepare("SELECT action, username FROM action_log WHERE action='expense_receipt' ORDER BY id DESC LIMIT 2").all();
R.ok(logs.length >= 1, 'EXPENSE-RECEIPT · رفع الإيصال متسجل في التدقيق', logs);

// ٧) التركيب: db.update بيستدعي البوابة قبل تحويل الحالة لـ«معتمد»
const dbs = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
R.ok(/e === 'expenses' && patch && String\(patch\.status \|\| ''\) === 'معتمد'\)[\s\S]{0,200}guardApprove/.test(dbs), 'EXPENSE-RECEIPT · db.update بيستدعي guardApprove قبل الاعتماد');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
R.ok(/require\('\.\/exprules'\)\.route/.test(srv), 'EXPENSE-RECEIPT · راوت رفع الإيصال موصول في server.js');

// ٨) مصروف معتمد وعنده صورة مايتوقفش
put('EXP-2', { receipt: 'receipts/exp2.jpg' });
R.ok(E.guardApprove('EXP-2', 'acc_mgr1').approved === true, 'EXPENSE-RECEIPT · مصروف عنده صورة بيتعتمد عادي');

R.done('EXPENSE-RECEIPT-APPROVAL');
