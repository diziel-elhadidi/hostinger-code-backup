'use strict';
// UI-132: عدد العربيات بيتحسب من الوزن والحمولة، والتحذير «الوزن أكبر من حمولة الشاحنة» بيظهر فعلاً.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// نستخرج الدالتين من الملف ونجربهم فعليًا
function grab(name) {
  const i = app.indexOf('const ' + name + ' = ');
  if (i < 0) return null;
  if (name === 'capOf') { const e = app.indexOf('\n  };', i); return app.slice(i, e + 5); }
  const j = app.indexOf('\n', i);
  return app.slice(i, j);
}
const capLine = grab('capOf'), trucksLine = grab('trucksFor');
let capOf = null, trucksFor = null;
try {
  const S = { meta: { settings: { truck_type_min_tons: { 'ترلة': 30, 'جامبو': 10 } } } };
  const vehP = { value: 'ترلة' };
  const TRUCK_CAP_DEF = { 'ترلة': 30, 'جامبو': 10 };
  eval(capLine.replace('const capOf', 'capOf'));
  eval(trucksLine.replace('const trucksFor', 'trucksFor'));
} catch (e) { console.log('  (تعذر تحميل الدوال: ' + e.message + ')'); }

console.log('UI-132 — عدد العربيات من الوزن والحمولة');
t(/const capOf = \(\) => null/.test(app) === false, 'capOf مابقاش بترجع null دايمًا');
t(capOf && capOf() === 30, 'حمولة التريلا بترجع من الإعدادات (٣٠ طن)');
t(/truck_type_min_tons/.test(capLine || '') , 'حمولة النوع بتتقرأ من إعدادات الإدارة مش رقم ثابت في الكود');
t(trucksFor && trucksFor(100, 30) === 4, '١٠٠ طن على تريلا ⇒ ٤ عربيات (مش واحدة)');
t(trucksFor && trucksFor(25, 30) === 1, '٢٥ طن على تريلا ⇒ عربية واحدة');
t(trucksFor && trucksFor(5, null) === 1, 'لو الحمولة مش معروفة ⇒ عربية واحدة (سلوك آمن)');
t(/trucks_needed: trucksFor\(\+tons\.value, capOf\(\)\)/.test(app), 'الطلب بيبعت العدد المحسوب بدل ١ دايمًا');
t(/الوزن أكبر من حمولة الشاحنة/.test(app) && /capNote\.textContent = /.test(app), 'التحذير بيظهر وبيكتب العدد المطلوب');
t(/syncCap/.test(app), 'التحذير بيتحدّث مع تغيير الوزن أو نوع الشاحنة');
t(/TRUCK_CAP_DEF/.test(app) && /truck_type_min_tons/.test(app), 'الافتراضي في الكود والإعدادات بتغلب عليه');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
