'use strict';
// test/shortage-creditnote-path.test.js — كل عجز معتمد على العميل لازم يطلع له إشعار دائن
// قرار محمد ٢٥ ديسمبر (SHORTAGE-CREDIT-NOTE) + main ٢٨ ديسمبر ٥:٣١م: الإشعار هو اللي بيخصم العجز في الدفتر،
// مش قيد الفاتورة (الدليل: journal-invoice-vat-double-deduct.behavior.test.js).
// اللي بنقيسه هنا: (أ) نقلة عليها فاتورة ⇒ إشعار دائن بالمبلغ الصح · (ب) نقلة **بدون** فاتورة ⇒ إيه اللي بيحصل.
const { boot } = require('./_evharness');
const H = boot('shcn');
const D = require('../db');
const CN = require('../creditnotes');

const T = [];
const ok = (c, l, x) => { T.push(!!c); console.log((c ? '✓ ' : '✗ ') + l + (c ? '' : ' — ' + (x == null ? '' : x))); };

// عميل + نقلة
H.ins('parties', { code: 'CL-SH', name: 'عميل عجز', type: 'عميل' });
H.ins('operations', { code: 'OP-SH1', client: 'CL-SH', client_price: 10000, start_date: '2026-12-20', status: 'جاري التنفيذ', c_cur: 'جنيه' });
H.ins('operations', { code: 'OP-SH2', client: 'CL-SH', client_price: 10000, start_date: '2026-12-20', status: 'جاري التنفيذ', c_cur: 'جنيه' });
// فاتورة صادرة على النقلة الأولى بس
H.ins('invoices', { op_code: 'OP-SH1', invoice_no: 'INV-SH1', party_code: 'CL-SH', issue_date: '2026-12-20', created_at: '2026-12-20T09:00:00Z', subtotal: 10000, vat_rate: 0.14, vat_amount: 1400, total: 11400, status: 'صادرة', currency: 'جنيه' });
// عجز معتمد ٥٠٠ على التنقلتين
H.ins('shortages', { code: 'SH-1', operation: 'OP-SH1', status: 'معتمد', c_amount: 500, created_by: 'x', is_test: 0 });
H.ins('shortages', { code: 'SH-2', operation: 'OP-SH2', status: 'معتمد', c_amount: 500, created_by: 'x', is_test: 0 });

const u = { username: 'acc', role: 'accountant' };

// (أ) نقلة عليها فاتورة
let a = null, aerr = null;
try { a = CN.shortageFor('OP-SH1', u, {}); } catch (e) { aerr = e.message; }
const rowA = D.db.prepare("SELECT code,subtotal,total,op_code,source FROM credit_notes WHERE op_code='OP-SH1'").get();
ok(!aerr, '(أ) مفيش استثناء', aerr);
ok(rowA && rowA.source === 'shortage', '(أ) إشعار دائن اتعمل للنقلة اللي عليها فاتورة', JSON.stringify(rowA));
ok(rowA && Math.abs(+rowA.subtotal - 500) < 0.01, '(أ) مبلغ الإشعار = العجز ٥٠٠', rowA && rowA.subtotal);
ok(rowA && Math.abs(+rowA.total - 570) < 0.01, '(أ) إجمالي الإشعار = ٥٠٠ + ضريبة ١٤٪ = ٥٧٠', rowA && rowA.total);

// (ب) نقلة بدون فاتورة
let b = null, berr = null;
try { b = CN.shortageFor('OP-SH2', u, {}); } catch (e) { berr = e.message; }
const rowB = D.db.prepare("SELECT code FROM credit_notes WHERE op_code='OP-SH2'").get();
const sh2 = D.db.prepare("SELECT status,c_amount FROM shortages WHERE code='SH-2'").get();
console.log('RESULT_B', JSON.stringify({ returned: b ? b.code : null, err: berr, credit_note: rowB ? rowB.code : null, shortage_status: sh2 && sh2.status, amount: sh2 && sh2.c_amount }));
ok(!rowB, '(ب) نقلة بدون فاتورة: مفيش إشعار دائن (الحالة الحالية)');
ok(sh2 && sh2.status === 'معتمد', '(ب) والعجز فاضل «معتمد» — يعني الخصم اتقرر ومفيش مستند بيخصمه');

const fails = T.filter((x) => !x).length;
console.log('\n' + (fails ? '✗ فشل ' + fails : 'SHORTAGE-CREDITNOTE-PATH: كل الفحوص نجحت'));
H.done(null, { pass: T.length - fails });
// DEF-146 (٣١ ديسمبر ٢٠٢٦): التيست كان بيطبع «✗ فشل» ويخرج ٠ — العدّاد بياخد كود الخروج، فكان بيتسجل ناجح.
process.exit(fails ? 1 : 0);
