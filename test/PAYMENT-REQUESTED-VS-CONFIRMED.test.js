'use strict';
// ============================================================================
// test/PAYMENT-REQUESTED-VS-CONFIRMED.test.js — ١ يناير ٢٠٢٧
//   PAYMENT-METHOD-OVERWRITTEN-ON-SUBMIT: العميل اختار «تحويل بنكي / المبلغ كامل عند التسليم»
//   والطلب اتسجل «كاش / مقدم ١٠٪». السبب قرار محمد ٢٥ ديسمبر: السيرفر بيحط وسيلة السداد وشروطه
//   من إعدادات الشركة (portal.js:٣٠٨٢–٣٠٩١) — مش اختيار العميل.
//   القرار: الشاشة ممنوع توعد بحاجة النظام مش هينفّذها. لازم تعرض **المطلوب** و**المؤكد** منفصلين،
//   والمؤكد جاي من رد السيرفر.
//   التشغيل: node test/PAYMENT-REQUESTED-VS-CONFIRMED.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('payreq');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع «' + w + '» · طلع «' + g + '»');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const CODE = 'ORD-PAY-1';
H.ins('parties', { code: 'CL-PY1', name: 'عميل سداد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uid = H.user('py.client', 'portal', { party: 'CL-PY1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);
// السيرفر كتب المؤكد: كاش · مقدم ١٠٪ — والعميل طلب: بعد التفريغ
H.ins('offers', { code: CODE, date: '2027-01-01', client: 'CL-PY1', status: 'جديد', approval: 'بانتظار الموافقة', from_place: 'القاهرة', to_place: 'أسوان', tons: 20, source: 'تطبيق',
  pay_method: 'cash', pay_terms: 'advance', advance_pct: 10, pay_terms_requested: 'on_delivery', created_at: new Date().toISOString() });

(async () => {
  const g = await H.call('GET', '/api/portal/requests/' + CODE, { cookie: ck });
  let r = {}; try { r = JSON.parse(String(g.body)); } catch (e) { }
  eq(g.status, 200, '١) صفحة الطلب ⇒ ٢٠٠', g.body);
  ok(r.pay && r.pay.method === 'cash', '٢) المؤكد وصل: كاش', JSON.stringify(r.pay));
  ok(r.pay && r.pay.terms === 'advance' && r.pay.advance_pct === 10, '٣) المؤكد وصل: مقدم ١٠٪', JSON.stringify(r.pay));
  ok(r.pay && r.pay.requested === 'on_delivery', '٤) المطلوب وصل كمان (مش بديل للمؤكد)', JSON.stringify(r.pay));
  ok(r.pay && !!r.pay.requested_label, '٥) المطلوب بلافتته', JSON.stringify(r.pay && r.pay.requested_label));
  ok(!!(r.pay && r.pay.terms_label), '٦) المؤكد بلافتته', String(r.pay && r.pay.terms_label));

  // الشاشة: خطوة ٥ والمراجعة وصفحة الطلب
  ok(/طريقة السداد المطلوبة/.test(src) && /شروط السداد المطلوبة/.test(src), '٧) خطوة ٥ بتسمّيهم «مطلوبة»');
  ok(/الشركة بتأكد شروط السداد النهائية/.test(src), '٨) سطر «الشركة بتأكد» تحت الحقلين');
  ok(/add\('مطلوب', _req\)/.test(src) && /add\('المؤكد'/.test(src), '٩) المراجعة بتعرض سطرين: مطلوب · المؤكد');
  ok(/السداد المؤكد/.test(src) && /tr\('انت طلبت'\)/.test(src), '١٠) صفحة الطلب بتعرض المؤكد + «انت طلبت»');
  ok(!/add\('طريقة الدفع'/.test(src) && !/add\('ميعاد الدفع'/.test(src), '١١) مفيش سطر مراجعة بيسمّي المطلوب «الدفع» كأنه ملزم');

  console.log((fails ? 'FAIL' : 'OK') + ' payment-requested-vs-confirmed — ' + (checks - fails) + '/' + checks);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
