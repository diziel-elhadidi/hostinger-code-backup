'use strict';
// UJ-AUTH-08 — «تصحيح بيانات الإيميلات» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// القاعدة: الإيميل معرّف حساب، فمقارنته لازم تكون حساسة-لحالة-الأحرف لأي اتجاه.
// العيب: `server.js` كان بيفحص التكرار بـ `WHERE email=?` (حساس لحالة الأحرف) بينما باقي المسارات
// بتقارن `lower(email)=?` ⇒ حسابين ياخدوا نفس الإيميل بحالة مختلفة، وبعدها الدخول/الاسترجاع بالإيميل
// بيرجع «مسجل على أكثر من حساب» وبيقفل الاتنين.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('ujauth08');

(async () => {
  let E = null, err = null;
  try { E = require('../emailid'); } catch (e) { err = e; }
  H.ok('UJ-AUTH-08 · فحص الإيميل في مكان واحد', !!E && typeof E.takenBy === 'function', err && err.message);

  const A = H.user('qa.mailA', 'sales', { email: 'Qa.MailA@Example.COM' });
  const B = H.user('qa.mailB', 'sales', { email: 'qa.mailb@example.com' });

  if (E) {
    const t1 = E.takenBy('qa.maila@example.com', B);
    H.ok('UJ-AUTH-08 · نفس الإيميل بحالة أحرف تانية = مأخوذ', !!t1 && Number(t1.id) === Number(A), JSON.stringify(t1));
    const t2 = E.takenBy('  QA.MAILA@EXAMPLE.COM  ', B);
    H.ok('UJ-AUTH-08 · مسافات وحالة كبيرة = نفس الإيميل', !!t2 && Number(t2.id) === Number(A), JSON.stringify(t2));
    const t3 = E.takenBy('qa.maila@example.com', A);
    H.ok('UJ-AUTH-08 · صاحب الإيميل نفسه مابيتعارضش مع نفسه', !t3, JSON.stringify(t3));
    const t4 = E.takenBy('nobody@example.com', B);
    H.ok('UJ-AUTH-08 · إيميل جديد مابيتعارضش', !t4, JSON.stringify(t4));
    const t5 = E.takenBy('', B);
    H.ok('UJ-AUTH-08 · إيميل فاضي مش تعارض', !t5, JSON.stringify(t5));
  }

  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  H.ok('UJ-AUTH-08 · مسار إضافة الإيميل بيسأل الفحص الموحّد', /require\('\.\/emailid'\)\.takenBy\(/.test(SRV));
  H.ok('UJ-AUTH-08 · مفيش فحص تكرار حساس لحالة الأحرف باقي', !/SELECT 1 FROM users WHERE email=\? AND id<>\?/.test(SRV));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
