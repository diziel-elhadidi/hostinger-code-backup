'use strict';
// UI-223: القايمة الجانبية فيها بحث + مفضلة + «آخر اللي فتحته».
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = app.indexOf('const navFind = () => {');
const fn = i >= 0 ? app.slice(i, app.indexOf('// تسجيل آخر شاشة اتفتحت', i)) : '';
console.log('UI-223 — بحث ومفضلة وآخر شاشات');
t(i >= 0, 'فيه مكوّن بحث في القايمة');
t(/placeholder: 'ابحث في الشاشات…'/.test(fn), 'خانة بحث مكتوب عليها واضح');
t(/allKeys\.filter\(\(k\) => lblOf\(k\)\.includes\(t\)/.test(fn), 'البحث بيفلتر أسماء الشاشات');
t(/LS_FAV|dz_nav_fav/.test(fn), 'المفضلة محفوظة على الجهاز');
t(/aria-pressed/.test(fn), 'نجمة المفضلة معلنة لقارئ الشاشة');
t(/dz_nav_rec/.test(app), 'آخر ٥ شاشات بتتسجل');
t(/navFind\(\), groups/.test(app), 'البحث محطوط فوق مجموعات القايمة');
t(/NAV\.map\(\(\[k\]\) => k\)\.filter\(allowed\)/.test(fn), 'بيحترم صلاحيات الدور (مابيعرضش شاشات ممنوعة)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
