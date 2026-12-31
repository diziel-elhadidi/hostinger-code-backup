'use strict';
// MANIFEST-404 — /manifest.json كان بيرجع 404 وتطبيق الويب بيطلبه.
//   المانيفست كان بيتخدم على /app-manifest/<app>.json بس (index.html بيحط الوصلة دي وقت الخدمة)،
//   فالمتصفح/التطبيق المثبّت اللي بيطلب /manifest.json (أو /manifest.webmanifest) كان بياخد 404.
//   الإصلاح: الاتنين بيخدموا مانيفست الموقع نفسه، وrelated_applications بيفضل على /app-manifest/site.json.
//   فشل-أول: على كود الأب /manifest.json = 404.
//   node test/manifest-404.test.js
const H = require('./_evharness').boot('manifest404');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

(async () => {
  const a = await H.call('GET', '/manifest.json');
  ok('/manifest.json = 200 مش 404', a.status === 200, 'status=' + a.status + ' body=' + String(a.body).slice(0, 80));
  ok('/manifest.json نوعه manifest+json', /application\/manifest\+json/.test(String(a.headers['Content-Type'] || '')), String(a.headers['Content-Type']));
  ok('/manifest.json فيه اسم وأيقونات وstart_url', !!(a.json && a.json.name && Array.isArray(a.json.icons) && a.json.icons.length >= 2 && a.json.start_url === '/'), JSON.stringify(a.json && { name: a.json.name, icons: (a.json.icons || []).length, start_url: a.json.start_url }));
  ok('/manifest.json هوية التطبيق على المسار الرسمي', !!(a.json && Array.isArray(a.json.related_applications) && /\/app-manifest\/site\.json$/.test(String((a.json.related_applications[0] || {}).url || ''))), JSON.stringify(a.json && a.json.related_applications));

  const b = await H.call('GET', '/manifest.webmanifest');
  ok('/manifest.webmanifest = 200', b.status === 200, 'status=' + b.status);
  ok('/manifest.webmanifest مانيفست صالح', !!(b.json && b.json.name && Array.isArray(b.json.icons)), String(b.body).slice(0, 80));

  const c = await H.call('GET', '/app-manifest/site.json');
  ok('/app-manifest/site.json زي ما هو (مفيش انحدار)', c.status === 200 && !!(c.json && c.json.name), 'status=' + c.status);
  const d = await H.call('GET', '/app-manifest/staff.json');
  ok('/app-manifest/staff.json مانيفست الموظفين لسه شغال', d.status === 200 && /الموظفين|الإدارة/.test(String((d.json || {}).name || '')), JSON.stringify((d.json || {}).name));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  H.done(null, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL انفجار: ' + (e && e.message)); process.exit(1); });
