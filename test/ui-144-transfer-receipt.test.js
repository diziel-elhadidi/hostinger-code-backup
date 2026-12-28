'use strict';
// test/ui-144-transfer-receipt.test.js — UI-144: رفع إيصال تحويل من بوابة العميل.
//   القاعدة (قرار Main ٢٨ ديسمبر): الإيصال = **مطالبة** pending للمالية، مش دفعة.
//   الفحص: (١) الرفع بيعمل صف pending ومرفق وتدقيق. (٢) **مفيش أي أثر على رصيد العميل** ولا على كشفه.
//           (٣) العميل يشوف الحالة والرفض بسببه. (٤) المدخلات الناقصة بتترفض.
const N = require('./_named')('UI-144');
const H = require('./_evharness').boot('ui144-transfer-receipt');
const D = require('../db');

// صورة PNG حقيقية 1×1 — الرفع بيتحقق إن المحتوى يطابق الامتداد
const B64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  H.ins('parties', { code: 'CL-TR', name: 'عميل تحويل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('tr_client', 'portal', { party: 'CL-TR', perms: JSON.stringify({ owner: true }) }));
  const room0 = await H.call('GET', '/api/portal/client-room', { cookie: ck });   // تسخين + قراءة أولى

  const empty = await H.call('GET', '/api/portal/transfer-receipts', { cookie: ck });
  N.ok(empty.status === 200 && Array.isArray(empty.json && empty.json.receipts) && empty.json.receipts.length === 0, 'قبل الرفع: قايمة فاضية', empty.status + ' ' + empty.body.slice(0, 120));

  const noAmt = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: { amount: 0, reference: 'TRX-1', name: 'r.png', data: B64 } });
  N.ok(noAmt.status === 400, 'مبلغ صفر بيترفض', noAmt.status + ' ' + noAmt.body.slice(0, 120));
  const noRef = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: { amount: 5000, reference: '', name: 'r.png', data: B64 } });
  N.ok(noRef.status === 400, 'من غير رقم مرجع بيترفض', noRef.status + ' ' + noRef.body.slice(0, 120));
  const noFile = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: { amount: 5000, reference: 'TRX-1' } });
  N.ok(noFile.status === 400, 'من غير صورة إيصال بيترفض', noFile.status + ' ' + noFile.body.slice(0, 120));

  let up = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: { amount: 12500, reference: 'TRX-99881', received_at: H.D.now().slice(0, 10), name: 'transfer.png', data: B64, note: 'تحويل من بنك مصر' } });
  if (!up.status) up = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: { amount: 12500, reference: 'TRX-99881', received_at: H.D.now().slice(0, 10), name: 'transfer.png', data: B64, note: 'تحويل من بنك مصر' } });
  const no = up.json && up.json.receipt && up.json.receipt.receipt_no;
  N.ok(up.status === 200 && !!no, 'الرفع اتعمل وبيرجّع رقم إيصال', up.status + ' ' + up.body.slice(0, 200));
  N.ok(up.json && up.json.receipt && up.json.receipt.status === 'pending', 'الحالة pending (مطالبة مستنية مراجعة)', up.json && up.json.receipt && up.json.receipt.status);
  N.ok(up.json && String(up.json.receipt.created_by || '').indexOf('portal:') === 0, 'مصدره العميل (created_by = portal:…)', up.json && up.json.receipt.created_by);

  const row = D.withTest(() => D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(String(no)));
  N.ok(!!row && String(row.status) === 'pending', 'الصف متسجل في payment_receipts بحالة pending', row && row.status);
  N.ok(row && Number(row.amount) === 12500 && String(row.reference) === 'TRX-99881', 'المبلغ والمرجع متسجلين زي ما العميل كتبهم', row && { amount: row.amount, reference: row.reference });
  N.ok(row && row.attachment_doc_id, 'الإيصال الأصلي محفوظ ومربوط بالمطالبة', row && row.attachment_doc_id);
  const att = row && D.withTest(() => D.db.prepare('SELECT * FROM attachments WHERE id=?').get(Number(row.attachment_doc_id)));
  N.ok(!!att && String(att.kind) === 'إيصال تحويل' && String(att.ref_code) === 'CL-TR', 'المرفق متسجل على ملف العميل بنوع «إيصال تحويل»', att && { kind: att.kind, ref: att.ref_code });
  // ٢٨ ديسمبر ٢٠٢٦: سطر تدقيق واحد للحركة — الترحيل لـPR.create() موقوف على عيب D.tx المتداخل (شوف تعليق portal.js)
  const aud = D.withTest(() => D.db.prepare("SELECT * FROM audit WHERE action='payment_receipt_create' AND code=?").get(String(no)));
  N.ok(!!aud, 'التدقيق payment_receipt_create متسجل (سطر واحد من PR.create)', aud && aud.action);

  // أهم فحص: مفيش أي أثر مالي
  const room1 = await H.call('GET', '/api/portal/client-room', { cookie: ck });
  const m0 = (room0.json && room0.json.money) || {}, m1 = (room1.json && room1.json.money) || {};
  N.ok(JSON.stringify(m0) === JSON.stringify(m1), 'رصيد العميل وكشفه ما اتغيّرش بعد الرفع (مطالبة مش دفعة)', { before: m0, after: m1 });
  const gl = D.withTest(() => D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE ref=?").get(String(no)));
  N.ok(Number(gl && gl.c) === 0, 'مفيش قيد في الدفتر على الإيصال قبل الاعتماد', gl && gl.c);

  const list = await H.call('GET', '/api/portal/transfer-receipts', { cookie: ck });
  const mine = ((list.json && list.json.receipts) || []).find((r) => String(r.receipt_no) === String(no));
  N.ok(!!mine, 'الإيصال ظاهر في قايمة العميل', list.body.slice(0, 160));
  N.ok(mine && String(mine.status) === 'pending', 'العميل شايف حالته: مستني مراجعة', mine && mine.status);

  // رفض بسبب: العميل يشوف السبب
  const PR = require('../paymentreceipts');
  PR.reject(no, { reason: 'المبلغ مش مطابق لكشف البنك' }, { username: 'acc1', role: 'accountant' });
  const list2 = await H.call('GET', '/api/portal/transfer-receipts', { cookie: ck });
  const rej = ((list2.json && list2.json.receipts) || []).find((r) => String(r.receipt_no) === String(no));
  N.ok(rej && String(rej.status) === 'rejected' && /مش مطابق/.test(String(rej.reject_reason || '')), 'بعد الرفض: العميل شايف «مرفوض» والسبب مكتوب', rej && { status: rej.status, reason: rej.reject_reason });

  // عميل تاني مايشوفش إيصالات غيره
  H.ins('parties', { code: 'CL-TR2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck2 = H.sess(H.user('tr_client2', 'portal', { party: 'CL-TR2', perms: JSON.stringify({ owner: true }) }));
  const other = await H.call('GET', '/api/portal/transfer-receipts', { cookie: ck2 });
  N.ok(other.status === 200 && ((other.json && other.json.receipts) || []).length === 0, 'عميل تاني مايشوفش إيصالات غيره', other.body.slice(0, 120));
  // ---- الربط في شاشة «الدفع» ----
  const fs = require('node:fs'), path = require('node:path');
  const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  N.ok(/function transferReceiptBox\(\)/.test(A) && /await transferReceiptBox\(\)/.test(A), 'صندوق إيصالات التحويل مركّب في شاشة «الدفع»');
  N.ok(/api\('portal\/transfer-receipts', \{ method: 'POST', body: \{ amount:/.test(A), 'الفورم بيبعت POST portal/transfer-receipts بنفس الحقول');
  N.ok(/api\('portal\/transfer-receipts'\)/.test(A), 'الصندوق بيقرا GET portal/transfer-receipts');
  N.ok(/r\.status === 'rejected' && r\.reject_reason/.test(A), 'سبب الرفض بيظهر للعميل');
  N.ok(/readAsDataURL/.test(A) && /f\.size > 9 \* 1048576/.test(A), 'الصورة بتتحوّل dataURL وبحد أقصى ٩ ميجا');
  N.done();
})();
