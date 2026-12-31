'use strict';
/* TENANT-ADMIN-PAGE — صفحة شاشة الشركات: موجودة، مابتحمّلش حاجة خارجية، وبتقرا /api/tenants
   node test/TENANT-ADMIN-PAGE.test.js */
const fs = require('node:fs'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const P = path.join(ROOT, 'private', 'tenants.html');
ok(fs.existsSync(P), 'الصفحة موجودة');
const h = fs.existsSync(P) ? fs.readFileSync(P, 'utf8') : '';
ok(/fetch\('\/api\/tenants'/.test(h), 'بتقرا /api/tenants');
ok(/credentials: 'same-origin'/.test(h), 'بتبعت الكوكيز (same-origin)');
ok(!/<script[^>]+src=/i.test(h), 'مفيش سكربت خارجي');
ok(!/https?:\/\//.test(h.replace(/http:\/\/www\.w3\.org[^"]*/g, '')), 'مفيش أي رابط خارجي');
ok(/noindex/.test(h), 'الصفحة noindex');
ok(/الترخيص/.test(h) && /مجلد البيانات/.test(h) && /الدومينات/.test(h), 'الأعمدة المطلوبة موجودة');
ok(/r\.issues/.test(h), 'بتعرض التحذيرات');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/cleanPth === '\/tenants'/.test(srv), 'المسار /tenants موجود في السيرفر');
ok(/\['admin', 'executive'\]\.includes/.test(srv), 'محمي بالدور');
ok(/private', 'tenants\.html'/.test(srv), 'بيخدم الملف من private/');
console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
