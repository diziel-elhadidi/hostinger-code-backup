'use strict';
// ============================================================================
// قيد فاتورة العميل في الدفتر لازم يكون متوازن — الضريبة كانت بتتخصم مرتين.
//   قبل الإصلاح (فاتورة ١١٬٢٠٠ + ضريبة ١٬٥٦٨ = ١٢٬٧٦٨):
//     مدين ١٢٬٧٦٨ · دائن ١١٬٢٠٠ · الفرق ١٬٥٦٨ · الإيراد المعترف به ٩٬٦٣٢ · ميزان المراجعة balanced=false.
//   بعد الإصلاح:
//     مدين ١٢٬٧٦٨ · دائن ١٢٬٧٦٨ · الإيراد المعترف به ١١٬٢٠٠ · ميزان المراجعة balanced=true · diff=0.
//   node test/journal-invoice-balanced.test.js
// ============================================================================
const H = require('./_evharness').boot('jrnlbal');
const D = H.D, ins = H.ins, now = D.now();
const K = require('../compute');
const IN = require('../invoices'), J = require('../journal');
ins('parties', { code: 'CL-JB', type: 'عميل مباشر', name: 'عميل الدفتر', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now, is_test: 0 });
ins('offers', { code: 'OF-JB', date: '2026-12-01', client: 'CL-JB', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now, is_test: 0 });
ins('operations', { code: 'OP-JB', offer: 'OF-JB', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-JB', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
ins('attachments', { entity: 'operations', ref_code: 'OP-JB', kind: K.POD_KIND, name: 'pod.pdf', mime: 'application/pdf', size: 10, stored: 'pod.pdf', created_at: now });
try { D.bump(); } catch (e) { }
let err = null;
try { IN.createFromOp({ opCode: 'OP-JB', dueDays: null, user: 'admin' }); } catch (e) { err = e; }
H.ok(!err, 'قيد فاتورة العميل: الفاتورة طلعت', err && err.message);
const row = H.db.prepare("SELECT * FROM invoices WHERE op_code='OP-JB'").get();
H.ok(!!row && Number(row.vat_amount) > 0, 'قيد فاتورة العميل: الفاتورة فيها ضريبة (الحالة اللي العيب كان بيبان فيها)', row && JSON.stringify({ subtotal: row.subtotal, vat: row.vat_amount, total: row.total }));
const entries = (() => { const jr = J.build({}); return Array.isArray(jr) ? jr : (jr && jr.entries) || []; })();
const mine = entries.filter((e) => e.operation === 'OP-JB');
const debit = mine.reduce((a, e) => a + e.lines.reduce((x, l) => x + (+l.debit || 0), 0), 0);
const credit = mine.reduce((a, e) => a + e.lines.reduce((x, l) => x + (+l.credit || 0), 0), 0);
H.ok(Math.abs(debit - credit) < 0.01, 'قيد فاتورة العميل: مدين = دائن على النقلة', { debit, credit, diff: Math.round((debit - credit) * 100) / 100 });
const recog = mine.filter((e) => e.kind === 'اعتراف إيراد').reduce((a, e) => a + e.lines.reduce((x, l) => x + (+l.credit || 0) * (l.account === 'إيرادات النقل' ? 1 : 0), 0), 0);
H.ok(Math.abs(recog - Number(row.subtotal)) < 0.01, 'قيد فاتورة العميل: الإيراد المعترف به = صافي الفاتورة قبل الضريبة', { recognized: recog, subtotal: row.subtotal });
const tb = J.trialBalance(new URL('http://x/?cur=جنيه'), {});
H.ok(tb.balanced === true && Math.abs(tb.diff) < 0.01, 'قيد فاتورة العميل: ميزان المراجعة متوازن', { balanced: tb.balanced, diff: tb.diff });
H.done('الدفتر: قيد الفاتورة متوازن والإيراد مش ناقص بمقدار الضريبة');
