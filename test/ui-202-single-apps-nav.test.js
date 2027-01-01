'use strict';
// UI-202: بند واحد للتطبيقات في القائمة (بدل «التطبيقات» و«تحميل التطبيقات»).
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const nav = app.slice(app.indexOf('const SITE_NAV ='), app.indexOf('const SITE_NAV =') + 400);
console.log('UI-202 — بند تطبيقات واحد');
t(/\['\/apps', 'التطبيقات'\]/.test(nav), 'بند «التطبيقات» موجود');
t(!/\['\/download', 'تحميل التطبيقات'\]/.test(nav), 'بند «تحميل التطبيقات» المكرر اتشال من القائمة');
t(/التطبيقات والتحميل/.test(app), 'الفوتر فيه بند واحد بيغطي الاتنين');
// 2026-12-31 (أمر main): صفحة التحميل اتنقلت من public/app.js لصفحة السيرفر apkpage.js — الفحص بقى على الصفحة المخدومة نفسها (سلوك، مش نص ملف).
const AP = require(path.join(__dirname, '..', 'apkpage.js'));
const _dl = String(AP.page('ar', { url: '/download', headers: {} }));
t((_dl.match(/https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.(client|staff|partner)/g) || []).length === 3 && !/(?:href|src)="[^"]*\.apk/i.test(_dl), 'صفحة /download بتتخدم وفيها ٣ أزرار متجر وصفر .apk');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
