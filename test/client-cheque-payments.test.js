'use strict';
// ============================================================================
// test/client-cheque-payments.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ٤)
//   «سداد بالشيكات للشركات والأفراد» — «شيك» كان موجود كطريقة دفع في القوايم،
//   ومفيش مسار سداد بالشيك من العميل.
//
//   اللي هنا: العميل بيسجل شيك (رقم الشيك · البنك · تاريخ الاستحقاق · المبلغ)،
//   والإيصال بيتعمل **pending** على مسار إيصالات الدفع الموجود — ومفيش أي أثر مالي
//   لحد ما **المحاسب** يعتمده، وساعتها القيد بيتكتب من مسار الاعتماد نفسه (مش من هنا).
//   الشرط المحروس بالتيست: مفيش فلوس بتتحرك بسبب شيك العميل نفسه.
//   node test/client-cheque-payments.test.js
// ============================================================================
const H = require('./_evharness').boot('client-cheque');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-CHQ', name: 'شركة شيكات', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-OTH', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-CHQ', head_plate: 'ص ل ن 2', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-CHQ', client: 'CL-CHQ', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-CHQ', offer: 'OF-CHQ', status: 'تم التسليم', truck: 'TRK-CHQ', driver: 'DR-CHQ', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 10000, c_cur: 'جنيه' });
  H.ins('offers', { code: 'OF-OTH', client: 'CL-OTH', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'طنطا', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-OTH', offer: 'OF-OTH', status: 'تم التسليم', truck: 'TRK-CHQ', driver: 'DR-CHQ', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 3000, c_cur: 'جنيه' });
  H.D.bump();
  const ckClient = H.sess(H.user('chq_client', 'portal', { party: 'CL-CHQ', perms: JSON.stringify({ owner: true }) }));
  const ckAcc = H.sess(H.user('chq_acc', 'accountant', {}));

  const ledgerBefore = D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c;

  // ١) الشيك من غير رقم/بنك مرفوض
  const rNo = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CH, body: { amount: 5000, bank: 'بنك مصر' } });
  ok(rNo.status >= 400 && rNo.status < 500, '١) شيك من غير رقم ⇒ مرفوض', rNo.status + ' ' + String(rNo.body).slice(0, 120));
  const rNoBank = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CH, body: { amount: 5000, cheque_no: '123456' } });
  ok(rNoBank.status >= 400 && rNoBank.status < 500, '١) وشيك من غير بنك ⇒ مرفوض', rNoBank.status);

  // ٢) شيك سليم: إيصال pending بتفاصيله
  const rOk = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CH, body: { amount: 5000, cheque_no: 'CHQ-778812', bank: 'البنك الأهلي', cheque_date: today, operation: 'OP-CHQ' } });
  ok(rOk.status === 200, '٢) تسجيل الشيك ٢٠٠', rOk.status + ' ' + String(rOk.body).slice(0, 200));
  const v = rOk.json || {};
  ok(!!v.receipt_no && String(v.receipt_no).startsWith('PR-'), '٢) اتعمل إيصال مرقّم', v.receipt_no);
  ok(v.status === 'pending', '٢) وحالته pending (مش معتمد)', v.status);
  ok(v.method === 'cheque', '٢) وطريقته شيك', v.method);
  ok(v.cheque_no === 'CHQ-778812' && v.bank === 'البنك الأهلي', '٢) ورقم الشيك والبنك متسجلين', JSON.stringify([v.cheque_no, v.bank]));
  ok(v.cheque_date === today, '٢) وتاريخ الشيك', v.cheque_date);
  ok(v.amount === 5000, '٢) والمبلغ زي ما هو', v.amount);

  // ٣) مفيش فلوس اتحركت بسبب الشيك
  ok(D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c === ledgerBefore, '٣) صفر قيود محاسبية من تسجيل الشيك', 'ledger');
  ok(!v.ledger_code, '٣) والإيصال مالوش قيد', v.ledger_code);

  // ٤) العميل مايعتمدش شيكه بنفسه
  const rSelf = await H.call('POST', '/api/payment-receipts/' + v.receipt_no + '/approve', { cookie: ckClient, headers: CH, body: {} });
  ok(rSelf.status === 403 || rSelf.status === 400, '٤) العميل مايعتمدش — ٤٠٣', rSelf.status + ' ' + String(rSelf.body).slice(0, 120));
  ok(D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c === ledgerBefore, '٤) ولسه مفيش قيد', 'ledger');

  // ٥) المحاسب بيعتمد ⇒ القيد بيتكتب من مسار الاعتماد (نفس مسار أي إيصال)
  const rApp = await H.call('POST', '/api/payment-receipts/' + v.receipt_no + '/approve', { cookie: ckAcc, body: {} });
  ok(rApp.status === 200, '٥) اعتماد المحاسب ٢٠٠', rApp.status + ' ' + String(rApp.body).slice(0, 160));
  const lg = D.db.prepare("SELECT * FROM ledger WHERE operation='OP-CHQ'").all();
  ok(lg.length === 1, '٥) اتكتب قيد واحد على النقلة', lg.length);
  ok(lg.length === 1 && String(lg[0].type) === 'تحصيل من عميل' && Number(lg[0].net) === 5000, '٥) نوعه تحصيل من عميل بالمبلغ', lg.length && JSON.stringify([lg[0].type, lg[0].net]));
  ok(lg.length === 1 && String(lg[0].review) === 'معتمد', '٥) وحالته معتمد', lg.length && lg[0].review);

  // ٦) العزل: شيك عميل مايتحطش على نقلة عميل تاني
  const rOther = await H.call('POST', '/api/portal/cheques', { cookie: ckClient, headers: CH, body: { amount: 1000, cheque_no: 'CHQ-999001', bank: 'بنك القاهرة', operation: 'OP-OTH' } });
  ok(rOther.status === 200, '٦) الشيك اتسجل', rOther.status);
  ok(!D.db.prepare("SELECT 1 x FROM ledger WHERE operation='OP-OTH'").get(), '٦) ومافيش قيد على نقلة مش بتاعته', 'OP-OTH');

  // ٧) العميل بيشوف شيكاته هو بس
  const rList = await H.call('GET', '/api/portal/cheques', { cookie: ckClient, headers: CH });
  ok(rList.status === 200, '٧) قايمة الشيكات ٢٠٠', rList.status);
  const rows = (rList.json || {}).rows || [];
  ok(rows.length >= 2, '٧) وفيها شيكاته', rows.length);
  ok(rows.every((r) => r.client_id === 'CL-CHQ'), '٧) وكلها على حسابه', JSON.stringify(rows.map((r) => r.client_id)));
  ok(rows.some((r) => r.status === 'approved'), '٧) وحالة المعتمد باينة', JSON.stringify(rows.map((r) => r.status)));

  // ٣١ ديسمبر ٢٠٢٦: التيست كان بيطبع العدد وينادي H.done() من غير ما يعلنه، فالفاحص كان بيرجّع
  // ZERO_CHECKS — يعني «صفر فحوص = دليل باطل» رغم إنه بيشغّل فحوص. بنعلن العدد ونفشل لو فيه فاشل.
  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  if (fails) process.exit(1);
  H.done(null, { pass: checks });
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
