'use strict';
// ============================================================================
// test/barrier-LATE-FEE-1PCT.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: فايدة تأخير ١٪ شهريًا بسيطة على المتأخر — مفتاح في الإعدادات، على الرصيد المتأخر
//   بعد الاستحقاق، سطر منفصل في الكشف، مش إيراد ولا عمولة، بتتوقف لو دفع، ومش على عميل
//   قبل إقراره، ومش قبل تأكيد المحامي.
//   node test/barrier-LATE-FEE-1PCT.test.js
// ============================================================================
const B = require('./_barrier').boot('late-fee');
const T = require('./_barrier').harness('LATE-FEE-1PCT');
const LF = require('../latefee');
const INV = require('../invoices');

const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
B.ins('parties', { code: 'CD-LF', name: 'عميل متأخر', type: 'عميل مباشر', status: 'نشط' });
B.ins('invoices', { created_at: new Date().toISOString(), invoice_no: 'INV-LF-1', party_code: 'CD-LF', issue_date: day(60), due_date: day(45), currency: 'جنيه', subtotal: 10000, total: 10000, status: 'صادرة', is_test: 0 });

T.ok(LF.DEFAULT_PCT === 0.01, 'النسبة الافتراضية ١٪', LF.DEFAULT_PCT);
T.ok(LF.calcFor('CD-LF', 'جنيه').applicable === false, 'افتراضيًا مفيش تحصيل (المفتاح مقفول)');
B.D.setSetting('late_fee_enabled', '1');
const gated = LF.calcFor('CD-LF', 'جنيه');
T.ok(gated.applicable === false && /المحامي|العقد/.test(String(gated.reason)), 'من غير تأكيد المحامي مفيش تحصيل', gated.reason);
B.D.setSetting('late_fee_legal_ok', '1');
const noAck = LF.calcFor('CD-LF', 'جنيه');
T.ok(noAck.applicable === false && /إقرار/.test(String(noAck.reason)), 'من غير إقرار العميل مفيش تحصيل', noAck.reason);

LF.ack('CD-LF', 'lawyer', 'v1.4');
const r = LF.calcFor('CD-LF', 'جنيه');
T.ok(r.applicable === true, 'بعد الإقرار والتأكيد: الفايدة بقت مستحقة', r);
T.ok(Math.abs(r.overdue - 10000) < 0.01, 'المتأخر ١٠٠٠٠', r.overdue);
T.ok(Math.abs(r.fee - 150) < 0.6, 'الفايدة = ١٠٠٠٠ × ١٪ × (٤٥/٣٠) ≈ ١٥٠', r.fee);

const line = LF.statementLine('CD-LF', 'جنيه');
T.ok(!!line && line.kind === 'late_fee', 'بيطلع سطر منفصل في الكشف', line && line.kind);
T.ok(line && line.interest === true && line.revenue === false && line.commission === false, 'السطر مش إيراد ومش عمولة', line);
T.ok(line && Math.abs(line.invoice - r.fee) < 0.01, 'مبلغ السطر = الفايدة', line && line.invoice);

// دفع كامل ⇒ الفايدة تتوقف
B.D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,method) VALUES(?,?,?,?,?)").run('INV-LF-1', new Date().toISOString(), 10000, 'جنيه', 'كاش');
const after = LF.calcFor('CD-LF', 'جنيه');
T.ok(after.applicable === false && after.fee === 0, 'العميل دفع ⇒ مفيش فايدة', after);

// عميل موقوف: مفيش فايدة عليه حتى لو متأخر
B.D.db.prepare("DELETE FROM invoice_payments WHERE invoice_no='INV-LF-1'").run();
B.D.db.prepare("UPDATE parties SET status='موقوف' WHERE code='CD-LF'").run();
const susp = LF.calcFor('CD-LF', 'جنيه');
T.ok(susp.applicable === false && /موقوف/.test(String(susp.reason)), 'عميل موقوف: مفيش فايدة', susp);
B.D.db.prepare("UPDATE parties SET status='نشط' WHERE code='CD-LF'").run();
T.ok(LF.calcFor('CD-LF', 'جنيه').applicable === true, 'رجع نشط ⇒ الفايدة رجعت (مفيش تحصيل على موقوف)', null);
T.done();
