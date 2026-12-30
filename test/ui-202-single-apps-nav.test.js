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
t(/\/download/.test(app), 'صفحة التحميل نفسها لسه موجودة (مفيش ميزة اتشالت)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
