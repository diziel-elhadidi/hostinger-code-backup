'use strict';
// ============================================================================
// test/paydemand-route.test.js (٣١ ديسمبر ٢٠٢٦ — عمى «مطالبات الدفع»)
//   paydemand.js مكانش بيتقاس من السيرفر. اللي هنا بيضرب /api/payment-demands:
//   الصلاحيات · الفتح من غير مستحق · الفتح بمبلغ صريح · الإقفال قبل التحصيل ·
//   وإن المطالبة مالهاش أثر محاسبي (مطالبة مش قيد).
//   node test/paydemand-route.test.js
// ============================================================================
const H = require('./_evharness').boot('paydemand-route');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-PD', name: 'عميل مطالبات', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-PD0', name: 'عميل بلا فواتير', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('invoices', { invoice_no: 'INV-PD-1', party_code: 'CL-PD', party: 'CL-PD', currency: 'جنيه', total: 12000, subtotal: 12000, vat_amount: 0, status: 'مرسلة', date: today, issue_date: today, created_at: H.D.now() });
  H.D.bump();

  const acc = H.sess(H.user('pd_acc', 'accountant', {}));
  const ops = H.sess(H.user('pd_ops', 'operations', {}));
  const glBefore = D.db.prepare('SELECT COUNT(*) c FROM gl_entries').get().c;

  // ١) الصلاحيات
  const rOps = await H.call('GET', '/api/payment-demands', { cookie: ops });
  ok(rOps.status === 403, '١) التشغيل ميشوفش مطالبات الدفع — ٤٠٣', rOps.status);
  const rNo = await H.call('GET', '/api/payment-demands');
  ok(rNo.status === 401 || rNo.status === 403, '١) بدون جلسة ⇒ مرفوض', rNo.status);
  const rList = await H.call('GET', '/api/payment-demands', { cookie: acc });
  ok(rList.status === 200, '١) المحاسب بيشوف القايمة — ٢٠٠', rList.status + ' ' + String(rList.body).slice(0, 120));

  // ٢) فتح من غير عميل ⇒ مرفوض
  const rP0 = await H.call('POST', '/api/payment-demands', { cookie: acc, body: { amount: 100 } });
  ok(rP0.status >= 400 && rP0.status < 500, '٢) مطالبة من غير عميل ⇒ مرفوض', rP0.status);

  // ٣) عميل بلا مستحق ⇒ مرفوض
  const rP1 = await H.call('POST', '/api/payment-demands', { cookie: acc, body: { party: 'CL-PD0' } });
  ok(rP1.status >= 400 && rP1.status < 500, '٣) عميل مفيش عليه مستحق ⇒ مرفوض', rP1.status + ' ' + String(rP1.body).slice(0, 140));

  // ٤) مطالبة بمبلغ صريح ⇒ مفتوحة والمتبقي = المبلغ
  const rP2 = await H.call('POST', '/api/payment-demands', { cookie: acc, body: { party: 'CL-PD', amount: 5000, note: 'مطالبة تجريبية' } });
  ok(rP2.status === 200, '٤) فتح مطالبة ٥٠٠٠ — ٢٠٠', rP2.status + ' ' + String(rP2.body).slice(0, 160));
  const v = rP2.json || {};
  ok(!!v.code, '٤) المطالبة مرقّمة', v.code);
  ok(v.status === 'مفتوحة', '٤) وحالتها مفتوحة', v.status);
  ok(v.amount === 5000 && v.left === 5000, '٤) المبلغ والمتبقي ٥٠٠٠', JSON.stringify([v.amount, v.left]));
  ok(v.collected === 0, '٤) وصفر محصّل', v.collected);

  // ٥) الإقفال قبل التحصيل ⇒ مرفوض برسالة المتبقي
  const rClose = await H.call('POST', '/api/payment-demands/' + encodeURIComponent(v.code) + '/close', { cookie: acc, body: {} });
  ok(rClose.status >= 400 && rClose.status < 500, '٥) إقفال قبل التحصيل ⇒ مرفوض', rClose.status + ' ' + String(rClose.body).slice(0, 160));
  const still = await H.call('GET', '/api/payment-demands/' + encodeURIComponent(v.code), { cookie: acc });
  ok((still.json || {}).status === 'مفتوحة', '٥) والمطالبة لسه مفتوحة', (still.json || {}).status);

  // ٦) المطالبة مش قيد محاسبي
  ok(D.db.prepare('SELECT COUNT(*) c FROM gl_entries').get().c === glBefore, '٦) صفر قيود من فتح مطالبة', 'gl_entries');

  // ٧) مطالبة بمبلغ أكبر من المستحق — أقيس السلوك الحالي
  const rBig = await H.call('POST', '/api/payment-demands', { cookie: acc, body: { party: 'CL-PD', amount: 999999 } });
  ok(rBig.status >= 400 && rBig.status < 500, '٧) مطالبة أكبر من المستحق ⇒ مرفوض', rBig.status + ' · مستحق ' + 12000);

  console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
  H.done(fails ? 1 : 0, { pass: checks - fails });
})().catch((e) => { console.error('EXC', e && e.stack || e); H.done(1, { pass: 0 }); });
