'use strict';
// ============================================================================
// NAV-MATCHES-SERVER-PERMS (١ يناير ٢٠٢٧، قرار main) — فحص سلوكي مش فحص واجهة
//
// العيب: شاشة «الموافقات» بتظهر لأي دور مش في `DENY`، والضغط بيرجع ٤٠٣ من السيرفر —
//   «شاشة مفتوحة وزرار مقفول».
// الحكم في السيرفر: `EX.isMgr(u)` = `M.MANAGERS` = ['admin','executive'] (extras.js:53 · meta.js:283).
//
// الفحص ده على **السلوك**: كل دور بيطلب المسار الحقيقي، والنتيجة هي الحكم.
//   (مش بيقرا ملف واجهة — أي تعديل في الواجهة مش بيكسره، ولو حد فتح البوابة في السيرفر بيمسكه.)
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('navperms');
const D = H.D;
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };

// طلب تسجيل واحد موجود عشان المسار يرجّع قايمة مش خطأ
ins('parties', { code: 'P-NAV1', name: 'متقدم', type: 'عميل مباشر', status: 'نشط' });
ins('signups', { user_id: 0, kind: 'client', name: 'متقدم تجريبي', phone: '01000000000', status: 'بانتظار الموافقة' });

const ROLES = [
  ['nav.admin', 'admin', 200],
  ['nav.exec', 'executive', 200],
  ['nav.acc', 'accountant', 403],
];
const sess = {};
for (const [name, role] of ROLES) { const id = H.user(name, role); sess[role] = H.sess(id); }

(async () => {
  for (const [, role, expect] of ROLES) {
    const r = await H.call('GET', '/api/signups', { cookie: sess[role] });
    H.ok('NAV-MATCHES-SERVER-PERMS: دور «' + role + '» على /api/signups ⇒ ' + expect, r.status === expect, r.status + ' ' + String(r.body).slice(0, 90));
  }
  // والضابط التاني: نفس القاعدة على مسار الاعتماد نفسه (مش القايمة بس)
  for (const [, role, expect] of ROLES) {
    const r = await H.call('POST', '/api/signups/1/approve', { cookie: sess[role], body: {} });
    const allowed = r.status !== 403;
    H.ok('نفس الدور «' + role + '» على مسار الاعتماد ⇒ ' + (expect === 200 ? 'مسموح' : 'مرفوض'), allowed === (expect === 200), r.status + ' ' + String(r.body).slice(0, 80));
  }
  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})();
