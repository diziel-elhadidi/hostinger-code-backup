'use strict';
// ============================================================================
// MANIFEST-404 — التطبيق المثبّت والمتصفح بيطلبو /manifest.json و/manifest.webmanifest
//   وكانوا ٤٠٤ (المانيفست كان على /app-manifest/<app>.json بس). المطلوب:
//   ١) /manifest.json ⇒ ٢٠٠ بالـ content-type الصح وبجسم JSON فيه name/start_url/icons
//   ٢) /manifest.webmanifest ⇒ ٢٠٠ بـ application/manifest+json (كان text/plain لأن الملف
//      static في public/ ومفتاح .webmanifest ماكانش في خريطة MIME — المتصفح بيرفضه كمانيفست)
//   ٣) /app-manifest/site.json ⇒ ٢٠٠ و related_applications بيشير على المسار الرسمي
//   node test/MANIFEST-404.test.js
// ============================================================================
const H = require('./_evharness').boot('manifest404');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const isManifestType = (t) => /application\/manifest\+json/.test(String(t || ''));

(async () => {
  // ---------- ١) /manifest.json ----------
  const a = await H.call('GET', '/manifest.json');
  eq(a.status, 200, 'GET /manifest.json ⇒ ٢٠٠ (مش ٤٠٤)');
  ok(isManifestType(a.headers['Content-Type'] || a.headers['content-type']), 'content-type = application/manifest+json', a.headers['Content-Type'] || a.headers['content-type']);
  ok(a.json && typeof a.json === 'object', 'الجسم JSON صالح');
  ok(a.json && !!a.json.name, 'المانيفست فيه name', a.json && a.json.name);
  ok(a.json && !!a.json.start_url, 'المانيفست فيه start_url', a.json && a.json.start_url);
  ok(a.json && Array.isArray(a.json.icons) && a.json.icons.length > 0, 'المانيفست فيه icons');
  const rel = a.json && a.json.related_applications;
  ok(Array.isArray(rel) && rel.length > 0 && rel[0].url && /\/app-manifest\/site\.json$/.test(rel[0].url), 'related_applications بيشير على /app-manifest/site.json', rel);

  // ---------- ٢) /manifest.webmanifest — نفس المحتوى، مش text/plain ----------
  const b = await H.call('GET', '/manifest.webmanifest');
  eq(b.status, 200, 'GET /manifest.webmanifest ⇒ ٢٠٠');
  const bt = b.headers['Content-Type'] || b.headers['content-type'];
  ok(isManifestType(bt), 'content-type = application/manifest+json (مش text/plain)', bt);
  ok(!/text\/plain/.test(String(bt || '')), 'مش بيخدم كـ text/plain');
  ok(b.json && typeof b.json === 'object' && !!b.json.name, 'جسم الـ .webmanifest JSON صالح وفيه name', b.json && b.json.name);

  // ---------- ٣) المسار الرسمي لسه شغال ----------
  const c = await H.call('GET', '/app-manifest/site.json');
  eq(c.status, 200, 'GET /app-manifest/site.json ⇒ ٢٠٠');
  ok(isManifestType(c.headers['Content-Type'] || c.headers['content-type']), 'content-type = application/manifest+json', c.headers['Content-Type'] || c.headers['content-type']);

  // ---------- ٤) تطبيق تاني لسه بيخدم مانيفسته ----------
  const d = await H.call('GET', '/app-manifest/staff.json');
  eq(d.status, 200, 'GET /app-manifest/staff.json ⇒ ٢٠٠');
  ok(d.json && !!d.json.name, 'مانيفست الموظفين فيه name', d.json && d.json.name);

  // ---------- ٥) مسار مش مانيفست مايتأثرش ----------
  const e = await H.call('GET', '/manifest-ghalat.json');
  ok(e.status !== 200 || !isManifestType(e.headers['Content-Type'] || e.headers['content-type']), 'مسار مانيفست غير معروف مابيرجعش مانيفست', e.status);

  H.done('MANIFEST-404', { pass: 14, fail: fails });
})();
