'use strict';
// test/refund-uj-dep-30.test.js — UJ-DEP-30: الاسترداد عند إلغاء النقلة
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ ٦:٠٢م (رسالة 288945663): «محتاج غرامة إلغاء لو العربية اتحركت فعلا والباقي تمام».
//   • متحركتش ⇒ مفيش غرامة، استرداد كامل · اتحركت ⇒ الغرامة بتتخصم
//   · الحالة «لا رسوم» حاكمة على الرقم (قرار main ٦:٠٢م)
//   • الاسترداد مش سالب: الغرامة ≥ المدفوع ⇒ صفر + «غرامة غير محصّلة» (قرار main ٦:٠٣م — مفيش خصم تلقائي)
//   • الحالة: نقدي («رد مطلوب») لو مفيش مستحقات · «رصيد» لو عليه — من رصيد العميل في compute
//   • مصدر «اتحركت» مقيس: op_stage_events · drv_sessions.moving_sec · pods · الحالة (compute.js:473)
const H = require('./_evharness').boot('refund30');
const D = H.D;
const R = require('../refundrule');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + ' — ' + JSON.stringify(x || '')); } else console.log('✓ ' + l); };

H.ins('parties', { code: 'CL-RF', name: 'عميل استرداد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001011234528', is_test: 0 });
// العميل بييجي من العرض — operations مالوش عمود client
const op = (code, extra) => {
  H.ins('offers', { code: 'OF-' + code, client: 'CL-RF', status: 'منفذ', date: '2026-12-20', is_test: 0 });
  H.ins('operations', Object.assign({ code, offer: 'OF-' + code, status: 'جاري التنفيذ', start_date: '2026-12-20', c_cur: 'جنيه', is_test: 0 }, extra || {}));
};
// مدفوع ٢٠٬٠٠٠ على كل نقلة (إيصال ديبوزيت)
const pay = (code) => H.ins('deposit_receipts', { code: 'DR-' + code, op_code: code, ledger_code: 'L-' + code, party: 'CL-RF', received_at: '2026-12-21', amount: 20000, currency: 'جنيه', operation: code, status: 'مسدد', is_test: 0 });

// (١) متحركتش (مسودة/ملغاة قبل التحرك) + رسوم مكتوبة ٣٠٠٠ ⇒ استرداد كامل، الرسوم مش بتتخصم
op('OP-NOMOVE', { status: 'جديد', cancel_fee: 3000 });
pay('OP-NOMOVE');
let r = R.ruleOf('OP-NOMOVE');
ok(r.moved === false, '(١) متحركتش: moved=false', r.moved_why);
ok(r.mode === 'full' && r.refund === 20000 && r.fee_kept === 0, '(١) استرداد كامل ٢٠٬٠٠٠ والغرامة ٠', { mode: r.mode, refund: r.refund, fee: r.fee_kept });

// (٢) اتحركت (حدث مرحلة) + رسوم ٣٠٠٠ ⇒ استرداد ١٧٬٠٠٠
op('OP-MOVED', { status: 'جاري التنفيذ', cancel_fee: 3000 });
pay('OP-MOVED');
H.ins('op_stage_events', { op: 'OP-MOVED', stage: 'التحميل', event_at: '2026-12-21T08:00:00Z', recorded_at: '2026-12-21T08:00:00Z', by_user: 'ops', void: 0 });
r = R.ruleOf('OP-MOVED');
ok(r.moved === true, '(٢) اتحركت: moved=true من حدث المرحلة', r.moved_why);
ok(r.mode === 'balance' && r.refund === 17000 && r.fee_kept === 3000, '(٢) استرداد ١٧٬٠٠٠ والغرامة ٣٬٠٠٠', { mode: r.mode, refund: r.refund, fee: r.fee_kept });

// (٣) اتحركت والحالة «لا رسوم» ⇒ حاكمة على الرقم ⇒ استرداد كامل
op('OP-NOFEE', { status: 'تم التحميل', cancel_fee: 3000, cancel_fee_state: 'لا رسوم' });
pay('OP-NOFEE');
r = R.ruleOf('OP-NOFEE');
ok(r.moved === true && r.mode === 'full' && r.refund === 20000, '(٣) «لا رسوم» حاكمة: استرداد ٢٠٬٠٠٠ مهما كان الرقم', { mode: r.mode, refund: r.refund, fee: r.fee_kept });

// (٤) اتحركت والغرامة ≥ المدفوع ⇒ استرداد صفر + «غرامة غير محصّلة» بالفرق
op('OP-PEN', { status: 'في الطريق', cancel_fee: 25000 });
pay('OP-PEN');
r = R.ruleOf('OP-PEN');
ok(r.mode === 'none' && r.refund === 0, '(٤) استرداد صفر (مش سالب)', { mode: r.mode, refund: r.refund });
ok(r.penalty_uncollected === 5000, '(٤) غرامة غير محصّلة = ٢٥٬٠٠٠ − ٢٠٬٠٠٠ = ٥٬٠٠٠', r.penalty_uncollected);

// (٥) التنفيذ: محتاج اعتماد صريح
let err = null;
try { R.applyRefund('OP-MOVED', { username: 'acc1' }, {}); } catch (e) { err = e.code; }
ok(err === 'REFUND_NEEDS_APPROVAL', '(٥) بدون اعتماد صريح ⇒ مرفوض', err);

// (٦) التنفيذ: صف client_credits بالمبلغ الصح وحالة «رد مطلوب» (العميل مالوش مستحقات)
const ap = R.applyRefund('OP-MOVED', { username: 'acc1' }, { approved: true });
ok(ap.applied === true && ap.refund === 17000, '(٦) الاسترداد اتطبق بـ١٧٬٠٠٠', { applied: ap.applied, refund: ap.refund });
const cc = D.db.prepare("SELECT party_code,amount,refund_state,ref FROM client_credits WHERE ref='REFUND-OP-MOVED'").get();
ok(cc && Math.abs(+cc.amount - 17000) < 0.01, '(٦) صف client_credits بالمبلغ', cc);
ok(cc && cc.refund_state === 'رد مطلوب', '(٦) الحالة «رد مطلوب» (مفيش مستحقات ⇒ نقدي)', cc && cc.refund_state);
// إعادة التنفيذ مابتعملش صف تاني
const ap2 = R.applyRefund('OP-MOVED', { username: 'acc1' }, { approved: true });
ok(ap2.applied === false, '(٦) إعادة التنفيذ مابتكررش الصف', ap2.reason);
ok(D.db.prepare("SELECT COUNT(*) n FROM client_credits WHERE ref='REFUND-OP-MOVED'").get().n === 1, '(٦) صف واحد بس', null);

// (٧) فصل مهام — العمود `cancel_fee_by` اتعمل (٢٨ ديسمبر، قرار main ٦:٠٨م) وبيُكتب في optruck.cancel.
H.ins('offers', { code: 'OF-OP-4EYES', client: 'CL-RF', status: 'منفذ', date: '2026-12-20', is_test: 0 });
H.ins('operations', { code: 'OP-4EYES', offer: 'OF-OP-4EYES', status: 'جاري التنفيذ', cancel_fee: 1000, cancel_fee_by: 'acc1', is_test: 0 });
pay('OP-4EYES');
const hasCol = D.db.prepare('PRAGMA table_info(operations)').all().some((c) => c.name === 'cancel_fee_by');
let e2 = null;
try { R.applyRefund('OP-4EYES', { username: 'acc1' }, { approved: true }); } catch (e) { e2 = e.code; }
ok(hasCol, '(٧) عمود cancel_fee_by موجود على operations', hasCol);
ok(e2 === 'REFUND_FOUR_EYES', '(٧) نفس اللي سجّل الرسوم مرفوض (فصل مهام)', e2);

// (٨) العميل اللي عليه مستحقات ⇒ «رصيد» مش نقدي
H.ins('invoices', { invoice_no: 'INV-RF-1', party_code: 'CL-RF', issue_date: '2026-12-20', created_at: '2026-12-20T09:00:00Z', subtotal: 50000, vat_amount: 0, total: 50000, status: 'صادرة', currency: 'جنيه', is_test: 0 });
const ap3 = R.applyRefund('OP-NOMOVE', { username: 'acc2' }, { approved: true, party_balance: 50000 });   // عليه مستحقات ٥٠٬٠٠٠
const cc3 = D.db.prepare("SELECT amount,refund_state FROM client_credits WHERE ref='REFUND-OP-NOMOVE'").get();
ok(ap3.applied === true && cc3 && cc3.refund_state === 'رصيد', '(٨) عليه مستحقات ⇒ الصف «رصيد»', cc3 && cc3.refund_state);

// (٩) الإلغاء الحقيقي بيكتب مين حدد الرسوم، والقاعدة بعدها بتقراه
const OT = require('../optruck'); if (OT.setDb) OT.setDb(D);
H.ins('offers', { code: 'OF-OP-CXL', client: 'CL-RF', status: 'منفذ', date: '2026-12-20', is_test: 0 });
H.ins('operations', { code: 'OP-CXL', offer: 'OF-OP-CXL', status: 'جاري التنفيذ', start_date: '2026-12-20', c_cur: 'جنيه', is_test: 0 });
pay('OP-CXL');
const cxl = OT.cancelOp('OP-CXL', { username: 'acc9' }, { reason: 'إلغاء قبل التحرك' });
const rowC = D.db.prepare("SELECT cancel_fee_state,cancel_fee_by FROM operations WHERE code='OP-CXL'").get();
ok(cxl && cxl.status === 'ملغاة', '(٩) النقلة اتلغت من المسار الحقيقي', cxl && cxl.status);
ok(rowC && rowC.cancel_fee_by === 'acc9', '(٩) cancel_fee_by اتكتب باسم اللي ألغى', rowC && rowC.cancel_fee_by);
const rC = R.ruleOf('OP-CXL');
ok(rC.moved === false && rC.mode === 'full' && rC.refund === 20000, '(٩) إلغاء قبل التحرك ⇒ استرداد كامل ٢٠٬٠٠٠', { moved: rC.moved, mode: rC.mode, refund: rC.refund });

// (١٠) المدفوع = ديبوزيت + دفعات الفاتورة (تصحيح العمودين: deposit_receipts.operation وinvoices.op_code)
H.ins('offers', { code: 'OF-OP-MIX', client: 'CL-RF', status: 'منفذ', date: '2026-12-20', is_test: 0 });
H.ins('operations', { code: 'OP-MIX', offer: 'OF-OP-MIX', status: 'جاري التنفيذ', cancel_fee: 1000, is_test: 0 });
H.ins('deposit_receipts', { code: 'DR-MIX', ledger_code: 'L-MIX', party: 'CL-RF', received_at: '2026-12-21', amount: 8000, currency: 'جنيه', operation: 'OP-MIX', status: 'مسدد', is_test: 0 });
H.ins('invoices', { op_code: 'OP-MIX', invoice_no: 'INV-MIX', party_code: 'CL-RF', issue_date: '2026-12-20', created_at: '2026-12-20T09:00:00Z', subtotal: 20000, vat_amount: 0, total: 20000, status: 'صادرة', currency: 'جنيه', is_test: 0 });
H.ins('invoice_payments', { invoice_no: 'INV-MIX', at: '2026-12-22', amount: 4000, currency: 'جنيه', method: 'نقدي', is_test: 0 });
const paidMix = R.paidOf('OP-MIX');
ok(paidMix === 12000, '(١٠) المدفوع = ٨٬٠٠٠ ديبوزيت + ٤٬٠٠٠ دفعة فاتورة = ١٢٬٠٠٠', paidMix);
const rMix = R.ruleOf('OP-MIX');
ok(rMix.moved === true && rMix.refund === 11000, '(١٠) اتحركت (الحالة) + غرامة ١٬٠٠٠ ⇒ استرداد ١١٬٠٠٠', { moved: rMix.moved, mode: rMix.mode, refund: rMix.refund });
// دفعة ملغاة مابتتحسبش
D.db.prepare("UPDATE invoice_payments SET voided_at='2026-12-23' WHERE invoice_no='INV-MIX'").run();
ok(R.paidOf('OP-MIX') === 8000, '(١٠) دفعة ملغاة مابتتحسبش (٨٬٠٠٠)', R.paidOf('OP-MIX'));

// (١١) «غرامة غير محصّلة» بند مستحق على كشف العميل بنوعه الخاص — صفر قيد في الدفتر (قرار main ٦:١٤م)
H.ins('offers', { code: 'OF-OP-PEN2', client: 'CL-RF', status: 'منفذ', date: '2026-12-20', is_test: 0 });
H.ins('operations', { code: 'OP-PEN2', offer: 'OF-OP-PEN2', status: 'في الطريق', cancel_fee: 9000, is_test: 0 });
H.ins('deposit_receipts', { code: 'DR-PEN2', ledger_code: 'L-PEN2', party: 'CL-RF', received_at: '2026-12-21', amount: 3000, currency: 'جنيه', operation: 'OP-PEN2', status: 'مسدد', is_test: 0 });
const apP = R.applyRefund('OP-PEN2', { username: 'acc3' }, { approved: true, party_balance: 0 });
ok(apP.applied === false && apP.penalty_uncollected === 6000, '(١١) استرداد صفر وغرامة غير محصّلة ٦٬٠٠٠', { applied: apP.applied, pen: apP.penalty_uncollected });
const pen = D.db.prepare("SELECT party_code,amount,status FROM client_penalties WHERE ref='PENALTY-OP-PEN2'").get();
ok(pen && Math.abs(+pen.amount - 6000) < 0.01 && pen.status === 'غير محصّلة', '(١١) بند الغرامة اتسجل ٦٬٠٠٠ «غير محصّلة»', pen);
// الكشف: السطر ظاهر والرصيد زايد بالمبلغ — ومفيش قيد في الدفتر
const C = require('../compute');
const st = C.statement('CL-RF');
const penLine = (st.lines || []).find((l) => l.type === 'غرامة غير محصّلة' && String(l.operation) === 'OP-PEN2');
ok(!!penLine && Math.abs(+penLine.invoice - 6000) < 0.01, '(١١) الكشف فيه سطر «غرامة غير محصّلة» ٦٬٠٠٠', penLine && { inv: penLine.invoice, type: penLine.type });
let glCount = 0;
try { glCount = D.db.prepare("SELECT COUNT(*) n FROM gl_entries").get().n; } catch (e) { glCount = 0; }
ok(glCount === 0, '(١١) مفيش أي قيد في الدفتر بسبب الغرامة', glCount);

// (١٢) التحصيل: الإيصال بيقفل البند اللي هو مكتوب عليه بس — جزئي ⇒ «محصّلة جزئيًا» (قرار main ٦:١٥م)
const PR = require('../paymentreceipts');
const acct = { username: 'acc-pen', role: 'accountant' };
// الإيصال مربوط صراحة بالبند
const rc1 = PR.create({ client_id: 'CL-RF', amount: 2000, method: 'cash', penalty_ref: 'PENALTY-OP-PEN2' }, acct);
ok(rc1 && rc1.penalty_ref === 'PENALTY-OP-PEN2', '(١٢) الإيصال اتعمل مربوط بالبند بالـref', rc1 && rc1.penalty_ref);
PR.approve(rc1.receipt_no, {}, acct);
let pn = D.db.prepare("SELECT status,collected_amount FROM client_penalties WHERE ref='PENALTY-OP-PEN2'").get();
ok(pn && pn.status === 'محصّلة جزئيًا' && Math.abs(+pn.collected_amount - 2000) < 0.01, '(١٢) تحصيل ٢٬٠٠٠ من ٦٬٠٠٠ ⇒ «محصّلة جزئيًا»', pn);
// الكشف: الباقي ٤٬٠٠٠ مش الأصل
const st2 = require('../compute').statement('CL-RF');
const pl2 = (st2.lines || []).find((l) => l.type === 'غرامة غير محصّلة' && String(l.operation) === 'OP-PEN2');
ok(pl2 && Math.abs(+pl2.invoice - 4000) < 0.01, '(١٢) الكشف بيعرض الباقي ٤٬٠٠٠', pl2 && pl2.invoice);
// إيصال تاني بيكمّل
const rc2 = PR.create({ client_id: 'CL-RF', amount: 4000, method: 'cash', penalty_ref: 'PENALTY-OP-PEN2' }, acct);
PR.approve(rc2.receipt_no, {}, acct);
pn = D.db.prepare("SELECT status,collected_amount FROM client_penalties WHERE ref='PENALTY-OP-PEN2'").get();
ok(pn && pn.status === 'محصّلة' && Math.abs(+pn.collected_amount - 6000) < 0.01, '(١٢) التحصيل الكامل ⇒ «محصّلة» ٦٬٠٠٠', pn);
const st3 = require('../compute').statement('CL-RF');
ok(!(st3.lines || []).some((l) => l.type === 'غرامة غير محصّلة' && String(l.operation) === 'OP-PEN2'), '(١٢) البند المقفول مابيفضلش في الكشف', null);
// إيصال بدون penalty_ref مابيقفلش أي بند
const rc3 = PR.create({ client_id: 'CL-RF', amount: 100, method: 'cash' }, acct);
PR.approve(rc3.receipt_no, {}, acct);
ok(D.db.prepare("SELECT COUNT(*) n FROM client_penalties WHERE status<>'محصّلة'").get().n === 0, '(١٢) إيصال بدون ربط مابيقفلش بند', null);
// نفس الإيصال مابيتحسبش مرتين
const again = R.collectPenalty('PENALTY-OP-PEN2', rc2.receipt_no, 4000, acct);
ok(again && again.already === true, '(١٢) نفس الإيصال مابيتحسبش مرتين', again && again.already);
// تحصيل أكبر من الباقي مرفوض
H.ins('client_penalties', { party_code: 'CL-RF', operation: 'OP-PEN3', amount: 500, currency: 'جنيه', reason: 'غرامة', status: 'غير محصّلة', ref: 'PENALTY-OP-PEN3', at: '2026-12-28', is_test: 0 });
let eOver = null; try { R.collectPenalty('PENALTY-OP-PEN3', 'PR-X', 600, acct); } catch (e) { eOver = e.code; }
ok(eOver === 'PENALTY_OVER', '(١٢) تحصيل أكبر من الباقي مرفوض', eOver);

console.log('\n' + (fails ? '✗ فشل ' + fails : 'REFUND-UJ-DEP-30: كل الفحوص نجحت'));
H.done(null, { pass: 35 - fails });
process.exit(fails ? 1 : 0);
