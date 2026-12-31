'use strict';
// ============================================================================
// test/NEW-EN-TERMS-PAGE-AND-UI-181.test.cjs — ٣١ ديسمبر ٢٠٢٦
//   NEW-EN-TERMS-PAGE: GET /en/terms كان ٤٠٤ مع إن الصفحة الإنجليزية موجودة في
//   public/en/terms/index.html (العربي شغال) — ناقص راوت بس.
//   UI-181: GET /ar/quote كان ٤٠٤ ولينك الـCTA في المحتوى المقروء لجوجل مكسور،
//   والصفحة موجودة في public/ar/quote/index.html.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/NEW-EN-TERMS-PAGE-AND-UI-181.test.cjs
// ============================================================================
const H = require('./_evharness').boot('en_terms_quote');

(async () => {
  const t = await H.call('GET', '/en/terms');
  const tb = String(t.body || '');
  H.ok(t.status === 200, '١) /en/terms بيرد ٢٠٠ (NEW-EN-TERMS-PAGE)', t.status);
  H.ok(/lang="en"/i.test(tb) && /terms/i.test(tb), '٢) الصفحة إنجليزية وفيها الشروط', tb.slice(0, 80));
  H.ok(tb.length > 2000, '٣) الصفحة فيها محتوى حقيقي مش صفحة خطأ', tb.length);

  const t2 = await H.call('GET', '/en/terms/');
  H.ok(t2.status === 200, '٤) /en/terms/ (بسلاش) بيرد ٢٠٠ كمان', t2.status);

  const q = await H.call('GET', '/ar/quote');
  const qb = String(q.body || '');
  H.ok(q.status === 200, '٥) /ar/quote بيرد ٢٠٠ (UI-181)', q.status);
  H.ok(qb.length > 2000 && /dir="rtl"/i.test(qb), '٦) صفحة عرض السعر العربي شغالة', qb.length);

  const q2 = await H.call('GET', '/ar/quote/');
  H.ok(q2.status === 200, '٧) /ar/quote/ (بسلاش) بيرد ٢٠٠ كمان', q2.status);

  H.done();
})();
