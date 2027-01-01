'use strict';
// PRICE-REASON-NOT-SAVED — تغيير سعر العرض من غير سبب يترفض (أمر محمد ١ يناير ٢٠٢٧)
//   node test/PRICE-REASON-REQUIRED.test.js
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('pricereason');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
(async () => {
  const u = H.user('pr-admin', 'admin');
  const ck = H.sess(u);
  H.ins('offers', { code: 'OF-PR1', client: 'C1', price: 10000, date: '2027-01-01', status: 'مسودة', calc: 'بالوزن (طن)', tons: 20, unit: 'طن' });
  D.bump();
  const put = (body) => H.call('PUT', '/api/offers/OF-PR1', { cookie: ck, body });
  // ١) تغيير سعر من غير سبب ⇒ مرفوض
  const r1 = await put({ price: 12000 });
  ok(r1.status === 400, '١) تغيير السعر من غير سبب بيترفض ٤٠٠', r1.status);
  const row1 = D.db.prepare('SELECT price, price_reason FROM offers WHERE code=?').get('OF-PR1') || {};
  ok(row1.price === 10000, '٢) والسعر ماتغيّرش في القاعدة', row1);
  // ٢) الحارس موجود في المصدر على مسار التعديل العام
  const srv = require('node:fs').readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(/if \(existing && priceChanged && !reason\) throw bad\('تغيير سعر العرض لازم يكون معاه سبب/.test(srv), '٣) الحارس في server.js على مسار تعديل عرض موجود (مش على إنشاء عرض)', null);
  // ٣) ومسار التسعير (orderflow) بيطلب سبب مكتوب ٥ حروف على الأقل
  const of = require('node:fs').readFileSync(path.join(ROOT, 'orderflow.js'), 'utf8');
  ok(/reason\.length < 5/.test(of), '٤) مسار التسعير بيطلب سبب مكتوب', null);
  // ٤) رسالة الرفض واضحة للعميل
  ok(/لازم يكون معاه سبب/.test(String(r1.body || '')), '٥) رسالة الرفض بتقول السبب', String(r1.body || '').slice(0, 80));
  console.log('RESULT PRICE-REASON-REQUIRED pass=' + pass + ' fail=' + fail);
  try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
