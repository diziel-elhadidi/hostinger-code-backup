'use strict';
// test/ui-317.test.js — بند UI-317: الصفحات بتطلب «Plex Arabic» والملف مش معرّفها، فالفونت مش بيتحمّل.
//
// العيب القديم: seo.js بيعمل preload لـ/fonts/IBMPlexSansArabic-Regular.woff2، وseo.css بيستخدم
// font-family:"Plex Arabic" في عشرات المواضع — بس مفيش @font-face بالاسم ده، فالخط بيتحمّل على
// الفاضي والصفحات بتقع على system-ui.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'seo.css'), 'utf8');
const SEO = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');

ok(/@font-face\{font-family:"Plex Arabic";src:url\(\/fonts\/IBMPlexSansArabic-Regular\.woff2\)/.test(CSS), 'UI-317: «Plex Arabic» معرّف على IBMPlexSansArabic-Regular');
ok(/font-family:"Plex Arabic"/.test(CSS), 'UI-317: الملفات لسه بتستخدم نفس اسم العائلة');
const faces = (CSS.match(/@font-face\{font-family:"Plex Arabic"/g) || []).length;
ok(faces >= 2, 'UI-317: أكتر من وزن واحد معرّف (Regular + عريض)', String(faces));
ok(/IBMPlexSansArabic-Bold\.woff2/.test(CSS), 'UI-317: الوزن العريض كمان متوصّل');
ok(/preload" href="\/fonts\/IBMPlexSansArabic-Regular\.woff2/.test(SEO), 'UI-317: الـpreload اللي في seo.js بقى له وجهة');
ok(fs.existsSync(path.join(__dirname, '..', 'public', 'fonts', 'IBMPlexSansArabic-Regular.woff2')), 'UI-317: ملف الفونت نفسه موجود في public/fonts');

console.log((fail ? 'FAIL' : 'OK') + ' ui-317 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
