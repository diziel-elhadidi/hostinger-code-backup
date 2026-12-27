'use strict';
// PAY-METHOD-LIST — وسيلة السداد لازم تكون من القايمة (قرار محمد ٢٢ ديسمبر ٢٠٢٦).
// العيب: حقل pay_method معرّف text مش select، فتحقق القوايم العام ماكانش بيشتغل عليه —
// طلب اتقبل ٢٠٠ بـpay_method نص حر («شيك مؤجل ٩٠ يوم») والقايمة ٥ قيم بس.
// الإصلاح: 8d31c892 (paymethod.js + تحقق على مسار حفظ العروض). الأب: 8d31c892^.
//   node test/pay-method-list.behavior.test.cjs
const H = require('./_evharness').boot('paymethod');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const u = H.sess(H.user('pm_exec', 'executive'));
  H.ins('parties', { code: 'CD-PM', name: 'عميل وسيلة سداد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 500000, credit_days: 30 });
  let list = [];
  try { list = (H.D.getSettings().lists || {}).pay_methods || []; } catch (e) { list = []; }
  const valid = Array.isArray(list) && list.length ? String(list[0]) : 'تحويل بنكي';
  const bad = 'شيك مؤجل ٩٠ يوم';
  const deliverBy = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);   // تاريخ محسوب، مش مكتوب

  // ١) قيمة برّه القايمة = ٤٠٠
  const BASE = { client: 'CD-PM', from_place: 'أ', to_place: 'ب', price: 1000, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', tons: 10, weigh_tol: 0.003, deliver_by: deliverBy };
  const r1 = await H.call('POST', '/api/offers', { cookie: u, body: Object.assign({}, BASE, { pay_method: bad }) });
  ok(r1.status === 400, 'PAY-METHOD-LIST: وسيلة سداد برّه القايمة = ٤٠٠', { status: r1.status, body: String(r1.body || '').slice(0, 200) });
  ok(/PAY_METHOD_INVALID|وسيلة السداد|pay_method/i.test(String(r1.body || '')), 'PAY-METHOD-LIST: الرفض بيرجّع سبب مسمّى', String(r1.body || '').slice(0, 160));

  // ٢) قيمة من القايمة = بتتقبل
  const r2 = await H.call('POST', '/api/offers', { cookie: u, body: Object.assign({}, BASE, { pay_method: valid }) });
  // القيمة من القايمة مابتترفضش بسبب وسيلة السداد (أي ٤٠٠ تاني سببه حقول تانية في العرض)
  ok(!/وسيلة السداد|PAY_METHOD_INVALID/.test(String(r2.body || '')), 'PAY-METHOD-LIST: قيمة من القايمة مابتترفضش بسبب وسيلة السداد', { status: r2.status, valid, body: String(r2.body || '').slice(0, 160) });

  try { H.server.close(); } catch (e) { }
  console.log('\n' + (fail ? '✗' : '✓') + ' PAY-METHOD-LIST: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
