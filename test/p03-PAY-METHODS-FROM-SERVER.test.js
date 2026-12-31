'use strict';
// PAY-METHODS-FROM-SERVER — وسائل الدفع بتيجي من السيرفر (/api/meta) مش قايمة مكتوبة في الفورم.
const DIR = require('./_drill').mk('p03paymethods-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03paymethods');
const D = H.D;

(async () => {
  const uid = H.user('sales_pm1', 'sales');
  const r = await H.call('GET', '/api/meta', { cookie: H.sess(uid) });
  H.ok(r.status === 200 && !!r.json, 'PAY-METHODS-FROM-SERVER: /api/meta بيرجع ٢٠٠', r.status);
  const lists = (r.json && r.json.lists) || {};
  const pm = lists.pay_methods || lists.payment_methods;
  H.ok(Array.isArray(pm) && pm.length > 0, 'PAY-METHODS-FROM-SERVER: قايمة وسائل الدفع موجودة في رد السيرفر', JSON.stringify(pm));
  H.ok(Array.isArray(pm) && pm.includes('كاش'), 'PAY-METHODS-FROM-SERVER: «كاش» من القايمة المركزية', JSON.stringify(pm && pm.slice(0, 4)));
  D.setSetting('lists', Object.assign({}, D.getSettings().lists, { pay_methods: ['كاش', 'تحويل بنكي', 'طريقة جديدة P03'] }), { username: 'test' });
  const r2 = await H.call('GET', '/api/meta', { cookie: H.sess(uid) });
  const pm2 = ((r2.json && r2.json.lists) || {}).pay_methods || [];
  H.ok(pm2.includes('طريقة جديدة P03'), 'PAY-METHODS-FROM-SERVER: إضافة وسيلة من الإعدادات بتوصل للفورم من غير نشر كود', JSON.stringify(pm2));
  H.done();
})();
