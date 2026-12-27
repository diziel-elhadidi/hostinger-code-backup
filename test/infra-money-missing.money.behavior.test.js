'use strict';
// ============================================================================
// test/infra-money-missing.money.behavior.test.js
// INFRA-MONEY-MISSING («مسار الفلوس مش على برود») — قياس العيب على الرأس 6466f44b
//
// البند: جرد مسار الفلوس. الكوميت `83774a20` (جرد ١٩ موديول) تيست جرد بس — مش تغيير سلوك.
// القياس على الرأس: كل موديول فلوس لازم يكون **موصول فعليًا** براوت شغال.
// على 6466f44b: `depositreceipts.js` و`paydemand.js` ملفات موجودة وبتحتوي `route()` — ومفيش
// أي ملف بينادي عليهم (`grep require('./depositreceipts')` = صفر)، فالراوت بيرجع ٤٠٤.
//
// التيست بيكلم الراوت الحقيقي بجلسة أدمن:
//   (أ) GET /api/deposit-receipts ⇒ المفروض ٢٠٠ بقايمة (إيصالات الديبوزيت موصولة)
//   (ب) GET /api/payment-demands ⇒ المفروض ٢٠٠ بقايمة (مطالبات الدفع موصولة)
//   (ج) ضابط: GET /api/invoices ⇒ ٢٠٠ (موديول فلوس موصول — التيست نفسه بيشتغل صح)
// ============================================================================
const H = require('./_evharness').boot('infra-money');
const admin = H.user('infra_admin', 'admin');
const cookie = H.sess(admin);

// فيكستشر متأكد: حساب الأدمن وجلسته موجودين فعلًا
H.ok(H.D.db.prepare("SELECT COUNT(*) n FROM users WHERE username='infra_admin' AND role='admin'").get().n === 1, 'فيكستشر: حساب الأدمن موجود');
H.ok(H.D.db.prepare('SELECT COUNT(*) n FROM sessions').get().n >= 1, 'فيكستشر: الجلسة موجودة');

(async () => {
  const a = await H.call('GET', '/api/deposit-receipts', { cookie });
  H.ok(a.status === 200, '(أ) GET /api/deposit-receipts موصول ويرد ٢٠٠', a.status + ' · ' + String(a.body).slice(0, 160));

  const b = await H.call('GET', '/api/payment-demands', { cookie });
  H.ok(b.status === 200, '(ب) GET /api/payment-demands موصول ويرد ٢٠٠', b.status + ' · ' + String(b.body).slice(0, 160));

  const c = await H.call('GET', '/api/invoices', { cookie });
  H.ok(c.status === 200, '(ج) ضابط: GET /api/invoices بيرد ٢٠٠', c.status + ' · ' + String(c.body).slice(0, 120));

  H.done();
})();
