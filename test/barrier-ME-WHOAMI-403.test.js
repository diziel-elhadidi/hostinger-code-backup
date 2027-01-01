'use strict';
// ============================================================================
// test/barrier-ME-WHOAMI-403.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب (من المفتش): كل حسابات الموظفين بتاخد ٤٠٣ على GET /api/me — «غير مسموح لك بهذه العملية».
//   الفحص على الراوت الحقيقي بأربعة أدوار: مبيعات · عمليات · محاسب · أدمن ⇒ ٢٠٠ وبيانات الجلسة صح.
//   node test/barrier-ME-WHOAMI-403.test.js
// ============================================================================
const B = require('./_barrier').boot('me-whoami');
const T = require('./_barrier').harness('ME-WHOAMI-403');

const roles = [['EM-003', 'sales'], ['OP-001', 'operations'], ['AC-001', 'accountant'], ['AD-001', 'admin']];
(async () => {
  for (const [un, role] of roles) {
    const uid = B.user(un, role, {});
    const ck = 'sid=' + B.sess(uid);
    const r = await B.call('GET', '/api/me', { cookie: ck });
    T.ok(r.status === 200, '١ · ' + role + ' (' + un + ') ⇒ ٢٠٠ مش ٤٠٣', r.status + ' ' + String(r.body).slice(0, 120));
    const j = r.json || {};
    T.ok(j.user && j.user.username === un, '٢ · والرد بيقول مين أنا (' + un + ')', j.user && j.user.username);
    T.ok(j.user && j.user.role === role, '٣ · ودوري ' + role, j.user && j.user.role);
  }
  // من غير جلسة ⇒ ٤٠٣/٤٠١ برسالة تسجيل الدخول، مش ٢٠٠ فاضي
  const anon = await B.call('GET', '/api/me', {});
  T.ok(anon.status === 401 || anon.status === 403, '٤ · من غير جلسة ⇒ رفض', anon.status);
  // مبيعات على شاشته الأساسية
  const uid2 = B.user('EM-004', 'sales', {});
  const ck2 = 'sid=' + B.sess(uid2);
  for (const u of ['/api/leads', '/api/offers']) {
    const r = await B.call('GET', u, { cookie: ck2 });
    T.ok(r.status === 200, '٥ · مبيعات على ' + u + ' ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  }
  T.done();
})();
