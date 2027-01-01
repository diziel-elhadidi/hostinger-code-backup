'use strict';
// ٣٠/١٢/٢٠٢٦ — تلات عيوب في بوابات الدفع:
//   LOAD-GATE-DEPOSIT-ONLY · PAYMENTS-TO-LEDGER · PAYMENT-IDEMPOTENCY
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const P = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
const Y = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
ok(/LOAD-GATE-DEPOSIT-ONLY/.test(P), '١) البند معلَّم');
// ٣٠/١٢/٢٠٢٦ (DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS): الأساس بقى مستحق العميل (فيه الإداري ٣٪) مش client_price الخام — التوقع القديم اتغيّر بقرار، الفحص نفسه لسه قايم
ok(/return r2\(clientTotalDue\(o\) \* p\[0\] \/ 100\);/.test(P), '٢) المستحق قبل التحميل = العربون ١٠٪ من مستحق العميل (فيه الإداري)');
ok(!/p\[0\] \+ p\[1\]/.test(P), '٣) مفيش (عربون + عند الوصول) قبل التحميل');
ok(/PAYMENTS-TO-LEDGER/.test(P), '٤) البند التاني معلَّم');
// ١ يناير ٢٠٢٧ (قرار محمد 329166478 — PAY-LEDGER-LINK): الاستعلام بقى بياخد `id` و`voided_at`
//   عشان يستثني الدفعة الملغية، فالتطابق الحرفي القديم بقى بيفشل على **نفس الجدول** — مش تغيير مصدر.
//   الفحص بقى: نفس الجدول + نفس الأعمدة الأساسية + استثناء الملغي.
//   الاستعلام مبنى بالتوصيل (id + عمود الملغي)، فبنفحص الجزئين اللي بيهمنا: الأعمدة الأساسية + الجدول.
ok(P.includes('SELECT id, amount, cur, status') && P.includes('FROM bol_payments WHERE operation=?'), '٥) الدفعات بتتقرا من bol_payments');
ok(/COALESCE\(voided_at,''\) AS vd/.test(P), '٥-ج) الدفعة الملغية مستثناة من العدّ (العمود جوّه الاستعلام نفسه)');
ok(P.includes("=== 'مدفوعة'"), '٥-ب) القرار في JS مش في SQL (GATES-179)');
ok(/collected: r2\(own \+ share \+ payments\)/.test(P), '٦) المتحصل = ليدجر + نصيب العرض + الدفعات');
ok(/K\.curOf\(r\.cur\) === cur/.test(P), '٧) الدفعة بتتحسب بعملة النقلة بس');
ok(/PAYMENT-IDEMPOTENCY/.test(Y), '٨) البند التالت معلَّم');
ok(/الدفعة دي مسجلة بالفعل/.test(Y) && /fail\(409/.test(Y), '٩) التكرار بيرجع ٤٠٩ مش صف تاني');
ok(/AND paid_at=\? AND COALESCE\(ref,''\)=COALESCE\(\?,''\)/.test(Y), '١٠) التكرار بيتحدد بالمبلغ+العملة+التاريخ+المرجع');
// ١ يناير ٢٠٢٧ (قرار main): الفحص بقى **سلوكي** — الفحص النصي كان بيكسر على كل تغيير سليم
//   (زي ما حصل مع PAYMENTS-VOID-LEDGER) وبيعدّي على أي عيب حقيقي في نفس الوقت.
//   بنحط دفعة في bol_payments ونشوف البوابة بتعدّها، وبعدين نلغيها ونشوف بتتشال.
{
  const H = require('./_evharness').boot('paygates55' + process.pid);
  const D = H.D, PG = require('../paygate');
  const OP = 'OP-PG-55';
  const comp = { maps: { ops: new Map([[OP, { code: OP, offer: '', status: 'تحت التشغيل', client_price: 5000, c_cur: 'EGP' }]]) } };
  // عمود الملغي (PAYMENTS-VOID-LEDGER) ممكن مايكونش موجود في سكيما الهارنس — بنضيفه عشان نقيس الاستثناء.
  try { D.db.prepare('SELECT voided_at FROM bol_payments LIMIT 1').all(); }
  catch (e) { try { D.db.exec('ALTER TABLE bol_payments ADD COLUMN voided_at TEXT'); } catch (_e) { } }
  D.db.prepare('INSERT INTO bol_payments(operation, amount, cur, status, paid_at, created_by, created_at) VALUES(?,?,?,?,?,?,?)')
    .run(OP, 500, 'EGP', 'مدفوعة', '2026-12-30', 'tester', '2026-12-30T10:00:00Z');
  const c1 = PG.paidFor(comp, OP).collected;
  ok(c1 === 500, '١١) دفعة في bol_payments بتتعدّ في المتحصل (' + c1 + ')');
  D.db.prepare('UPDATE bol_payments SET voided_at=? WHERE operation=?').run('2026-12-31', OP);
  const c2 = PG.paidFor(comp, OP).collected;
  ok(c2 === 0, '١٢) نفس الدفعة لما تتلغي (voided_at) ما تتعدّش (' + c2 + ')');
  const c3 = PG.paidFor(comp, OP).collected;
  D.db.prepare('UPDATE bol_payments SET voided_at=NULL WHERE operation=?').run(OP);
  const c4 = PG.paidFor(comp, OP).collected;
  ok(c3 === 0 && c4 === 500, '١٣) الرجوع عن الإلغاء بيرجّع الدفعة للعدّ (' + c4 + ')');
  // الهارنس بيطبع الملخص وبيحط كود الخروج — بنمرّر عدّاد الملف كله عشان ما يطلعش «نجح ٠».
  H.done(null, { pass: n, fail: bad });
}

