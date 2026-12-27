'use strict';
// ============================================================================
// test/uj-mkt-8-route.behavior.test.cjs — UJ-MKT-8 «صفحة هبوط لكل حملة على /c/<CODE>»
//   بيقيس المسار الحقيقي على السيرفر (server.js:4868 → SEO.handle)، مش الموديول لوحده:
//   /c/<CODE> ⇒ 200 + اسم الحملة من جدول campaigns + CTA على /quote بالـUTM
//   + عدّاد الفتحات في campaign_views بيزيد + الحملة الموقوفة/الكود الغلط ⇒ 404.
//   الإصلاح: 7f59b72 (campaignpage.js + ربط المسار في seo.js).
// ============================================================================
const H = require('./_evharness').boot('mkt8route');
const today = new Date().toISOString().slice(0, 10);

H.ins('campaigns', { code: 'CMP-1', name: 'نقل أثاث — عرض الشتاء', audience: 'ملاك', channel: 'facebook', notes: 'خصم على أول نقلة', start_date: '2026-01-01', end_date: '2030-12-31', active: 1 });
H.ins('campaigns', { code: 'CMP-2', name: 'حملة موقوفة', audience: 'ملاك', channel: 'google', notes: '', active: 0 });

const views = (code) => { try { return H.db.prepare('SELECT COUNT(*) n FROM campaign_views WHERE code=?').get(code).n; } catch (e) { return -1; } };

(async () => {
  const a = await H.call('GET', '/c/CMP-1');
  H.ok(a.status === 200, 'UJ-MKT-8: /c/CMP-1 بيرد 200', a.status);
  H.ok(/نقل أثاث — عرض الشتاء/.test(a.body), 'UJ-MKT-8: الصفحة فيها اسم الحملة من بيانات campaigns', (a.body || '').length);
  H.ok(/\/quote\?[^"'<>]*utm_campaign=CMP-1/.test(a.body), 'UJ-MKT-8: الـCTA على /quote ومعاه utm_campaign=CMP-1', ((a.body || '').match(/href="[^"]*quote[^"]*"/) || [])[0]);

  const n1 = views('CMP-1');
  await H.call('GET', '/c/CMP-1');
  const n2 = views('CMP-1');
  H.ok(n1 === 1 && n2 === 2, 'UJ-MKT-8: كل فتح بيتسجل في campaign_views (1 ثم 2)', [n1, n2]);

  const off = await H.call('GET', '/c/CMP-2');
  H.ok(off.status === 404, 'UJ-MKT-8: حملة موقوفة ⇒ 404 مش صفحة فاضية', off.status);
  const none = await H.call('GET', '/c/CMP-999');
  H.ok(none.status === 404, 'UJ-MKT-8: كود مش موجود ⇒ 404', none.status);

  H.done('UJ-MKT-8 route · ' + today);
})();
