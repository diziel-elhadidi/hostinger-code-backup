'use strict';
// test/CREDIT-GATE-INDIV-PREPAD-OK-OVER-TRUE.test.js
// البند: فرد دفع مقدمًا لازم يعدّي، و`over` يبقى false لما المقدّم يغطي —
//   عشان المستدعين اللي بيقروا `over` مايقفلوهوش غلط.
// الكود: credit-gate.js — فرع (فرد + رصيد مسبق + مفيش حد ائتماني).
const N = require('./_named')('CREDIT-GATE-INDIV-PREPAD-OK-OVER-TRUE');
const D = N.boot();
const CG = N.req('credit-gate');

D.setSetting('credit_balance_from_receipts', 'on');   // الرصيد الدائن من الإيصالات شغال
D.db.prepare("INSERT INTO parties(code,name,type,credit_limit) VALUES(?,?,?,?)").run('CL-IND-1', 'فرد دافع مقدم', 'فرد', 0);
// إيصال دفع معتمد **غير مرتبط بنقلة** = رصيد مقدم ٥٬٠٠٠
D.db.prepare("INSERT INTO payment_receipts(receipt_no,client_id,amount,method,status,operation,received_at) VALUES(?,?,?,?,?,?,?)").run('RC-IND-1', 'CL-IND-1', 5000, 'cash', 'approved', '', '2026-12-31T10:00:00Z');

const covered = CG.evaluate('CL-IND-1', 3000, { payTerms: 'credit' });
N.ok(covered && covered.ok === true, 'فرد برصيد مسبق: الطلب عدّى (ok=true)', covered && covered.ok);
N.ok(covered && covered.over === false, 'والطلب المغطّى: over=false (مش true)', covered && { over: covered.over, order: covered.order, prepaid: covered.prepaid });
N.ok(covered && covered.covered_by_prepaid === true, 'ومعلّم إنه مغطّى بالمقدّم', covered && covered.covered_by_prepaid);
N.ok(covered && Number(covered.credit) === 0, 'وسياسة الفرد زي ما هي: مفيش رصيد دائن (credit=0)', covered && covered.credit);

const notCovered = CG.evaluate('CL-IND-1', 8000, { payTerms: 'credit' });
N.ok(notCovered && notCovered.ok === true, 'فرد برصيد مسبق: لسه ok=true (السداد مقدّمًا مسموح)', notCovered && notCovered.ok);
N.ok(notCovered && notCovered.over === true, 'لكن الطلب اللي أكبر من المقدّم: over=true', notCovered && { over: notCovered.over, order: notCovered.order, prepaid: notCovered.prepaid });

N.done();
