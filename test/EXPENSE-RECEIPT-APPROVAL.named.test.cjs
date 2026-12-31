'use strict';
// test/EXPENSE-RECEIPT-APPROVAL.named.test.cjs — أي مصروف: صورة إيصال + اعتماد من حد تاني
//   قرار محمد ٣١ ديسمبر: مفيش مصروف بيدخل الحساب من غير صورة · اللي بيصرف ميعتمدش لنفسه.
//   التيست بيمشي على db.js الحقيقي — نفس مسار كل الشاشات (D.insert و D.update)، مش على موديول معزول.
const H = require('./_evharness').boot('exprule');
const D = require('../db');
const E = require('../exprules');
E.ensure();

const base = (code, extra) => Object.assign({ code, date: '2026-12-20', category: 'طريق', amount: 300, status: 'بانتظار الاعتماد', requested_by: 'driver7', spent_by: 'driver7' }, extra || {});
const tryIt = (fn) => { try { fn(); return null; } catch (e) { return e; } };

// ١) إنشاء مصروف «معتمد» من غير صورة ⇒ ٤٠٩
const e1 = tryIt(() => D.insert('expenses', base('HK-A', { status: 'معتمد' }), 'driver7'));
H.ok('EXPENSE-RECEIPT · إنشاء معتمد من غير صورة ⇒ ٤٠٩', e1 && e1.status === 409 && /إيصال/.test(e1.message), e1 && e1.message);

// ٢) إنشاء معتمد بصورة بس من نفس اللي صرفه ⇒ ٤٠٣
const e2 = tryIt(() => D.insert('expenses', base('HK-B', { status: 'معتمد', receipt: 'r.jpg' }), 'driver7'));
H.ok('EXPENSE-RECEIPT · إنشاء معتمد من نفس اللي صرفه ⇒ ٤٠٣', e2 && e2.status === 403 && /لنفسه/.test(e2.message), e2 && e2.message);

// ٣) تعديل لـ«معتمد» من غير صورة ⇒ ٤٠٩ والحالة ماتتغيّرش
D.insert('expenses', base('HK-C'), 'driver7');
const e3 = tryIt(() => D.update('expenses', 'HK-C', { status: 'معتمد' }, 'ops_mgr1'));
H.ok('EXPENSE-RECEIPT · اعتماد من غير صورة ⇒ ٤٠٩', e3 && e3.status === 409, e3 && e3.message);
H.ok('EXPENSE-RECEIPT · الحالة فضلت «بانتظار الاعتماد» بعد المحاولة الفاشلة', String(D.getRow('expenses', 'HK-C').status) === 'بانتظار الاعتماد', D.getRow('expenses', 'HK-C').status);

// ٤) اللي صرف مايعتمدش لنفسه
E.attachReceipt('HK-C', { file: 'receipts/hk-c.jpg', amount: 300, actor: 'driver7' });
const e4 = tryIt(() => D.update('expenses', 'HK-C', { status: 'معتمد' }, 'driver7'));
H.ok('EXPENSE-RECEIPT · اللي صرف مايعتمدش لنفسه ⇒ ٤٠٣', e4 && e4.status === 403 && /لنفسه/.test(e4.message), e4 && e4.message);

// ٥) الطريق السليم: صورة + مدير تاني ⇒ معتمد ومين وامتى متسجلين
D.update('expenses', 'HK-C', { status: 'معتمد' }, 'ops_mgr1');
const r5 = D.getRow('expenses', 'HK-C');
H.ok('EXPENSE-RECEIPT · صورة + مدير تاني ⇒ معتمد', String(r5.status) === 'معتمد' && r5.decided_by === 'ops_mgr1' && !!r5.decided_at, { st: r5.status, by: r5.decided_by });
H.ok('EXPENSE-RECEIPT · الصورة والمبلغ على المصروف', String(r5.receipt) === 'receipts/hk-c.jpg' && Number(r5.amount) === 300, { r: r5.receipt, a: r5.amount });
H.ok('EXPENSE-RECEIPT · المعتمد بس بيتحسب', E.counted(r5) === true, E.counted(r5));

// ٦) التدقيق
const lg = D.db.prepare("SELECT action, username FROM action_log WHERE action='expense_receipt' ORDER BY id DESC LIMIT 3").all();
H.ok('EXPENSE-RECEIPT · رفع الإيصال متسجل في التدقيق', lg.length >= 1, lg);

// ٧) مفيش طريق تاني بيكتب «معتمد» على expenses بره db.insert/db.update
const { execSync } = require('child_process');
let raw = '';
try { raw = execSync("rg -n \"UPDATE expenses SET status\" --glob '!test/**' -g '*.js' . || true", { cwd: require('path').join(__dirname, '..'), encoding: 'utf8' }); } catch (e) { raw = ''; }
const rawApproved = raw.split('\n').filter((l) => /معتمد/.test(l));
H.ok('EXPENSE-RECEIPT · مفيش UPDATE خام بيحط «معتمد» على expenses', rawApproved.length === 0, rawApproved);

H.done();
