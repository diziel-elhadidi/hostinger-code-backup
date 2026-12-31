'use strict';
// sessionpick.js — ٣١ ديسمبر ٢٠٢٦ (SESSION-SURFACE-CROSSTALK):
//   المتصفح الواحد بيحمل جلستين: `sid` (موظف) و`csid` (بوابة: عميل/سواق/وكيل/متقدّم).
//   القاعدة القديمة في server.js:199 كانت بتدّي csid الأولوية **دايمًا**، فبعد ما السواق يدخل
//   في نفس المتصفح، طلب الموظف التشغيلي بقى ياخد جلسة السواق (٤٠٣ + /api/meta بيرجّع حساب السواق).
//   القاعدة الجديدة: **السطح يتحدد من المسار** — مسار بوابة ⇒ جلسة البوابة، مسار ستاف ⇒ جلسة الستاف.
//   ومفيش إلغاء صامت: لو مفيش جلسة للسطح المطلوب، بناخد التانية بدل ما نرجّع «مش مسجل» فجأة.
const PORTAL_ROOTS = new Set([
  'portal', 'driver', 'me', 'twoway', 'assist', 'doc-requests', 'doc-view', 'deficit', 'prayer',
  'load-board', 'training', 'client-errors', 'docscore', 'radar', 'party-docs', 'client-docs',
  'contacts', 'invite-links', 'uploads', 'attachments', 'legal', 'terms', '2fa', 'password',
  'account', 'webauthn', 'signup', 'onboard', 'driverdocs', 'track'
]);

// سطح الطلب من المسار: 'portal' أو 'staff'
function surfaceOf(url) {
  let p = String(url || '');
  try { p = p.split('?')[0].split('#')[0]; } catch (e) { }
  const seg = p.replace(/^\/+/, '').split('/').filter(Boolean);
  if (seg[0] === 'api') seg.shift();
  if (!seg.length) return 'staff';
  return PORTAL_ROOTS.has(String(seg[0])) ? 'portal' : 'staff';
}

// يختار المستخدم الصح للسطح. a = جلسة الستاف (sid/Bearer) · b = جلسة البوابة (csid)
// isExternal: دالة بتقول هل الدور ده دور بوابة (عشان نتأكد إن الاختيار مطابق للسطح مش بالترتيب بس)
function pick(a, b, url, isExternal) {
  const surface = surfaceOf(url);
  const ext = typeof isExternal === 'function' ? isExternal : () => false;
  const aExt = !!a && ext(a), bExt = !!b && ext(b);
  const fits = (u) => !!u && ((surface === 'portal') ? ext(u) : !ext(u));
  // ١) المرشّح المطابق للسطح
  if (surface === 'portal') { if (fits(b)) return b; if (fits(a)) return a; }
  else { if (fits(a)) return a; if (fits(b)) return b; }
  // ٢) مفيش مطابق: بدل ما نرجّع «مش مسجل» ونقفل الشاشة، بناخد الموجود (نفس سلوك ما قبل الإصلاح)
  return (surface === 'portal' ? (b || a) : (a || b)) || null;
}

module.exports = { surfaceOf, pick, PORTAL_ROOTS };
