'use strict';
// ============================================================================
// RECEIPT-ALLOCATION-0102 — ٢ يناير ٢٠٢٧ (بند الشيت U-088)
//   الإيصال المعتمد كان بيتسجل في الخزنة والدفتر، لكنه **مش بيتخصم من أي فاتورة**:
//   paymentreceipts.js مكانش بيكتب على invoice_payments، وpaydemand/tripsplit بيقروا «المدفوع» من هناك.
//   القاعدة: المعتمد بس هو اللي يوزّع · أقدم فاتورة أولًا · المجموع = مبلغ الإيصال بالحرف ·
//   الباقي دفعة مقدمة · الإلغاء يرجّع التوزيع كامل.
// ============================================================================
const H = require('./_evharness').boot('rcptalloc0102');
const D = H.D;
const PR = require('../paymentreceipts');
const RA = require('../receiptalloc');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const now = D.now();
H.ins('parties', { code: 'RA-1', name: 'عميل تخصيص', type: 'عميل مباشر', kind: 'client', status: 'نشط' });
const inv = (no, total, date) => { try { D.db.prepare("INSERT INTO invoices(invoice_no, party_code, issue_date, subtotal, vat_amount, total, status, currency, created_at) VALUES(?,?,?,?,?,?, 'معتمدة','EGP',?)").run(no, 'RA-1', date, Math.round(total / 1.14 * 100) / 100, Math.round((total - total / 1.14) * 100) / 100, total, now); } catch (e) { console.log('INV-ERR ' + e.message); } };
inv('INV-RA-1', 2000, '2027-01-01');
inv('INV-RA-2', 2500, '2027-01-02');
try { D.bump(); } catch (e) { }
const U = { username: 'qa.acc', name: 'محاسب', role: 'accountant' };
const paidOf = (no) => { try { return Number(D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no=? AND voided_at IS NULL').get(no).s) || 0; } catch (e) { return 0; } };
const allocOf = (rc) => { try { return D.db.prepare('SELECT invoice_no, amount FROM invoice_payments WHERE receipt_no=? AND voided_at IS NULL ORDER BY id').all(rc); } catch (e) { return []; } };

(async () => {
  RA.ensure();
  // ---------- ١) إيصال ٣٬٠٠٠ على فاتورتين (٢٬٠٠٠ + ٢٬٥٠٠) ----------
  const r1 = PR.create({ client_id: 'RA-1', amount: 3000, method: 'cash', received_at: '2027-01-02' }, U);
  const no1 = r1.receipt_no || r1.code;
  ok(!!no1, '١) الإيصال اتعمل', r1);
  const before1 = [paidOf('INV-RA-1'), paidOf('INV-RA-2')];
  ok(before1[0] === 0 && before1[1] === 0, '١ب) قبل الاعتماد: مفيش توزيع (المسودة مابتلمسش)', before1);
  PR.approve(no1, {}, U);
  const a1 = allocOf(no1);
  ok(paidOf('INV-RA-1') === 2000, '١ج) الفاتورة الأولى اتقفلت بالكامل (٢٬٠٠٠)', paidOf('INV-RA-1'));
  ok(paidOf('INV-RA-2') === 1000, '١د) التانية خدت الباقي (١٬٠٠٠ من ٢٬٥٠٠)', paidOf('INV-RA-2'));
  ok(Math.round(a1.reduce((s, r) => s + Number(r.amount), 0) * 100) / 100 === 3000, '١هـ) مجموع التوزيع = مبلغ الإيصال بالحرف (٣٬٠٠٠)', a1);

  // ---------- ٢) إيصال أكبر من الإجمالي ⇒ الباقي دفعة مقدمة ----------
  const r2 = PR.create({ client_id: 'RA-1', amount: 5000, method: 'cash', received_at: '2027-01-03' }, U);
  const no2 = r2.receipt_no || r2.code;
  PR.approve(no2, {}, U);
  const a2 = allocOf(no2);
  const sum2 = Math.round(a2.reduce((s, r) => s + Number(r.amount), 0) * 100) / 100;
  ok(sum2 === 1500, '٢) التوزيع = المتبقي على الفواتير بس (١٬٥٠٠ من ٥٬٠٠٠)', { a2, sum2 });
  ok(Math.round((5000 - sum2) * 100) / 100 === 3500, '٢ب) الباقي ٣٬٥٠٠ دفعة مقدمة (مش متوزّع)', 5000 - sum2);

  // ---------- ٣) إلغاء ⇒ رجوع كامل ----------
  PR.voidReceipt(no1, { reason: 'إيصال مكرر بالغلط' }, U);
  ok(paidOf('INV-RA-1') === 0 && paidOf('INV-RA-2') === 1500, '٣) الإلغاء رجّع توزيع الإيصال الأول بالكامل', { i1: paidOf('INV-RA-1'), i2: paidOf('INV-RA-2') });

  // ---------- ٤) إيصال غير معتمد ⇒ صفر توزيع ----------
  const r4 = PR.create({ client_id: 'RA-1', amount: 400, method: 'cash', received_at: '2027-01-04' }, U);
  const no4 = r4.receipt_no || r4.code;
  ok(allocOf(no4).length === 0, '٤) إيصال معلّق ⇒ صفر توزيع', allocOf(no4));

  console.log('\nRECEIPT-ALLOCATION-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
