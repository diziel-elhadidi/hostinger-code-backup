'use strict';
// ============================================================================
// test/PAY-IDEM-RECEIPTS.test.js — PAYMENT-IDEMPOTENCY (بند فلوس)
//   «الدفع لازم يكون idempotent — نفس الطلب مايتسجلش مرتين»
//
//   العيب: POST /api/payment-receipts كان بيعمل إيصال جديد كل مرة (رقم تسلسلي جديد)
//   حتى لو ده إعادة إرسال لنفس الطلب. عميل بيدوس مرتين / الشبكة بتعيد ⇒ إيصالين
//   ⇒ تحصيلين في الدفتر بعد الاعتماد ⇒ فلوس متعددة مرتين.
//
//   السلوك المطلوب (نفس النمط اللي في invoices.js:1027 لدفعات الفواتير):
//     • Idempotency-Key (هيدر) أو idempotency_key (في البودي) = نفس الطلب.
//       نفس المفتاح لنفس العميل ⇒ نفس الإيصال (duplicate:true)، مش إيصال تاني.
//     • مفتاح مختلف ⇒ إيصال جديد (مفيش دمج زيادة).
//     • المفتاح مربوط بالعميل: نفس المفتاح لعميل تاني = طلب مختلف.
//     • إعادة إرسال من غير مفتاح: مفيش منع أعمى (ممكن يكون دفعين حقيقيين)،
//       بس مفيش سكوت — الرد بيعلّم possible_duplicate، وبيتكتب في action_log.
//   node test/PAY-IDEM-RECEIPTS.test.js
// ============================================================================
const H = require('./_evharness').boot('pay-idem');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const n = (sql, ...a) => { try { const q = () => D.db.prepare(sql).get(...a); const r = (typeof D.withTest === 'function') ? D.withTest(q) : q(); return r ? Number(r.c || 0) : 0; } catch (e) { console.log('  (count err: ' + e.message + ')'); return -1; } };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-ID1', name: 'عميل التكرار', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-ID2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const ck = H.sess(H.user('idem_acc', 'accountant', {}));

  const body = (extra) => Object.assign({ client_id: 'CL-ID1', amount: 5000, method: 'cash', received_at: today, note: 'تحصيل نقدي' }, extra || {});

  // ── ١) نفس المفتاح مرتين ⇒ إيصال واحد ─────────────────────────────────────
  const r1 = await H.call('POST', '/api/payment-receipts', { cookie: ck, headers: { 'Idempotency-Key': 'IDEM-K1' }, body: body() });
  ok(r1.status === 200, '١) أول إرسال ٢٠٠', r1.status + ' ' + String(r1.body).slice(0, 160));
  const no1 = (r1.json || {}).receipt_no;
  ok(!!no1, '١) اتعمل إيصال برقم', no1);

  const r2 = await H.call('POST', '/api/payment-receipts', { cookie: ck, headers: { 'Idempotency-Key': 'IDEM-K1' }, body: body() });
  ok(r2.status === 200, '٢) إعادة الإرسال بنفس المفتاح ٢٠٠ (مش خطأ)', r2.status + ' ' + String(r2.body).slice(0, 160));
  const no2 = (r2.json || {}).receipt_no;
  ok(no2 === no1, '٢) ويرجّع نفس الإيصال', String(no2) + ' ≠ ' + String(no1));
  ok((r2.json || {}).duplicate === true, '٢) ومعلّم duplicate:true', JSON.stringify((r2.json || {}).duplicate));

  const cnt = n("SELECT COUNT(*) c FROM payment_receipts WHERE client_id='CL-ID1'");
  ok(cnt === 1, '٣) صف واحد بس في الداتابيز (مش اتنين)', 'rows=' + cnt);

  const row = (typeof D.withTest === 'function' ? D.withTest(() => D.db.prepare("SELECT idem_key, amount FROM payment_receipts WHERE client_id='CL-ID1'").get()) : D.db.prepare("SELECT idem_key, amount FROM payment_receipts WHERE client_id='CL-ID1'").get());
  ok(!!row && String(row.idem_key) === 'IDEM-K1', '٣) المفتاح متسجل على الصف', row && row.idem_key);
  ok(!!row && Number(row.amount) === 5000, '٣) والمبلغ زي ما هو', row && row.amount);

  // ── ٢) الاعتماد: قيد تحصيل واحد بس (الفلوس ماتعدّتش مرتين) ────────────────
  const beforeLedger = n("SELECT COUNT(*) c FROM ledger WHERE type='تحصيل من عميل'");
  const ap = await H.call('POST', '/api/payment-receipts/' + encodeURIComponent(no1) + '/approve', { cookie: ck, body: {} });
  ok(ap.status === 200, '٤) اعتماد الإيصال ٢٠٠', ap.status + ' ' + String(ap.body).slice(0, 160));
  const afterLedger = n("SELECT COUNT(*) c FROM ledger WHERE type='تحصيل من عميل'");
  ok(afterLedger - beforeLedger === 1, '٤) قيد تحصيل واحد في الدفتر', 'delta=' + (afterLedger - beforeLedger));
  const sumLedger = n("SELECT SUM(net) c FROM ledger WHERE type='تحصيل من عميل' AND party='CL-ID1'");
  ok(sumLedger === 5000, '٤) وإجمالي التحصيل ٥٠٠٠ مش ١٠٠٠٠', 'sum=' + sumLedger);

  // ── ٣) مفتاح مختلف = طلب مختلف ────────────────────────────────────────────
  const r3 = await H.call('POST', '/api/payment-receipts', { cookie: ck, headers: { 'Idempotency-Key': 'IDEM-K2' }, body: body() });
  ok(r3.status === 200 && (r3.json || {}).receipt_no !== no1, '٥) مفتاح تاني ⇒ إيصال جديد', r3.status + ' ' + (r3.json || {}).receipt_no);
  ok(n("SELECT COUNT(*) c FROM payment_receipts WHERE client_id='CL-ID1'") === 2, '٥) بقى صفين', 'rows=2');

  // ── ٤) نفس المفتاح لعميل تاني = طلب مختلف ────────────────────────────────
  const r4 = await H.call('POST', '/api/payment-receipts', { cookie: ck, headers: { 'Idempotency-Key': 'IDEM-K1' }, body: body({ client_id: 'CL-ID2' }) });
  ok(r4.status === 200 && (r4.json || {}).receipt_no !== no1, '٦) نفس المفتاح لعميل تاني ⇒ إيصال مستقل', r4.status + ' ' + (r4.json || {}).receipt_no);
  ok(n("SELECT COUNT(*) c FROM payment_receipts WHERE client_id='CL-ID2'") === 1, '٦) للعميل التاني صف واحد', 'rows=1');

  // ── ٥) إعادة إرسال من غير مفتاح: مفيش سكوت ────────────────────────────────
  const r5 = await H.call('POST', '/api/payment-receipts', { cookie: ck, body: body({ client_id: 'CL-ID2', amount: 700, reference: 'RC-IDEM-1' }) });
  ok(r5.status === 200, '٧) إرسال من غير مفتاح ٢٠٠', r5.status + ' ' + String(r5.body).slice(0, 160));
  const no5 = (r5.json || {}).receipt_no;
  const r6 = await H.call('POST', '/api/payment-receipts', { cookie: ck, body: body({ client_id: 'CL-ID2', amount: 700, reference: 'RC-IDEM-1' }) });
  ok(r6.status === 200, '٧) وإعادة إرساله ٢٠٠ (مفيش منع أعمى)', r6.status);
  const pd = (r6.json || {}).possible_duplicate;
  ok(!!pd && pd.receipt_no === no5, '٧) الرد التاني معلّم possible_duplicate بنفس رقم الإيصال الأول', JSON.stringify(pd));
  ok(n("SELECT COUNT(*) c FROM audit WHERE action='payment_receipt_possible_duplicate'") >= 1, '٨) والاحتمال متسجل في سجل التدقيق', 'audit');
  ok(n("SELECT COUNT(*) c FROM payment_receipts WHERE client_id='CL-ID2'") === 3, '٨) الصفين الاتنين موجودين (مفيش حذف صامت)', 'rows=3');

  // ── ٦) البوابة (الموبايل): نفس المفتاح على تسجيل الشيك ⇒ شيك واحد ──────────
  const ckClient = H.sess(H.user('idem_client', 'portal', { party: 'CL-ID1', perms: JSON.stringify({ owner: true }) }));
  const CHQ = { 'x-app-area': 'client' };
  const chqBody = (k) => ({ amount: 900, cheque_no: 'CHQ-IDEM-1', bank: 'بنك مصر', cheque_date: today, idempotency_key: k });
  const p1 = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CHQ, body: chqBody('PORTAL-K1') });
  ok(p1.status === 200, '٩) البوابة: تسجيل شيك ٢٠٠', p1.status + ' ' + String(p1.body).slice(0, 160));
  const pno1 = (p1.json || {}).receipt_no;
  const p2 = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CHQ, body: chqBody('PORTAL-K1') });
  ok(p2.status === 200 && (p2.json || {}).receipt_no === pno1, '٩) نفس المفتاح ⇒ نفس الإيصال', p2.status + ' ' + (p2.json || {}).receipt_no);
  ok((p2.json || {}).duplicate === true, '٩) ومعلّم duplicate:true', JSON.stringify((p2.json || {}).duplicate));
  ok(n("SELECT COUNT(*) c FROM payment_receipts WHERE client_id='CL-ID1' AND method='cheque'") === 1, '١٠) شيك واحد بس في الداتابيز', 'rows');
  const p3 = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CHQ, body: { amount: 900, cheque_no: 'CHQ-IDEM-1', bank: 'بنك مصر', cheque_date: today, idempotency_key: 'PORTAL-K2' } });
  ok(p3.status === 200 && (p3.json || {}).receipt_no !== pno1, '١٠) مفتاح تاني من البوابة ⇒ شيك جديد (مفيش دمج زيادة)', p3.status + ' ' + (p3.json || {}).receipt_no);

  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); H.done(null, { pass: checks - fails, fail: fails + 1 }); });
