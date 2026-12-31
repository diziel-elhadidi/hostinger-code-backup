'use strict';
// UI-196 — قرار محمد ٢٦ ديسمبر ٢٠٢٦ (٧:٤٢ م)، بيعدّل قرار ٢١ ديسمبر: tel: مسموح في نطاق واحد بس.
//
//   ١) شاشات الموظفين (الداشبورد = public/app.js): tel: **مسموح** على أرقام العملاء والجهات.
//   ٢) الموقع (seo.js + صفحات public/*.html + site-preview): tel: **ممنوع** — صفر.
//   ٣) تطبيق العميل وتطبيق الشريك: مش في الريبو ده (diziel-apps) — الفحص هنا بيغطي اللي في الشجرة،
//      والنسخة المكافئة في ريبو التطبيقات لازم تتحقق هناك.
//   ٤) رقم ديزل (01222244141) مايظهرش كنص ولا كرابط tel: — الفحص هنا على الموقع؛ والظهور في شاشات
//      الموظفين (fuel.js) متسجل كسؤال مفتوح لمحمد، مش بيتحايل عليه هنا.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const app = read('public/app.js');
const seo = read('seo.js');
const DZ_NUMBER = '01000192313';
const OLD_WRONG = '01222244141';

console.log('UI-196 — tel: في نطاقه الصح (قرار ٢٦ ديسمبر)');

// ---------- (١) شاشات الموظفين: tel: مسموح على أرقام الجهات ----------
const dashTel = (app.match(/'tel:'/g) || []).length;
t(dashTel >= 1, 'الداشبورد فيه رابط tel: على رقم جهة (مسموح في شاشات الموظفين)');
t(!new RegExp("'tel:'\\s*\\+\\s*'" + DZ_NUMBER).test(app), 'مفيش رابط tel: على رقم ديزل في الداشبورد');
const fuelSrc = read('fuel.js') + read('fueladmin.js');
t(fuelSrc.includes(DZ_NUMBER), 'رقم ديزل الصح (01000192313) موجود في شاشات الموظفين (شاشة الوقود) بس');
t(!read('fuel.js').includes(DZ_NUMBER), 'fuel.js (بيتنادى من portal.js للشريك) بلا رقم — الرقم في fueladmin.js بس');

// ---------- (٢) الموقع: صفر tel: ----------
t(!/href\s*=\s*["']?tel:|["']tel:["']/.test(seo), 'seo.js (صفحات الموقع) فيه صفر tel:');
const htmlFiles = fs.readdirSync(path.join(ROOT, 'public'))
  .filter((f) => f.endsWith('.html'));
const htmlWithTel = htmlFiles.filter((f) => /href\s*=\s*["']?tel:|["']tel:["']/.test(read(path.join('public', f))));
t(htmlWithTel.length === 0, 'صفحات public/*.html فيها صفر tel:', JSON.stringify(htmlWithTel));
const previewDirs = ['archive/site-preview', 'archive/site-preview-v1'];
const previewWithTel = [];
for (const d of previewDirs) {
  const abs = path.join(ROOT, d);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs)) {
    if (!/\.html$/.test(f)) continue;   // حزم JS الميني‑فايد فيها «hotel:» وغيرها — الفحص على صفحات HTML بس
    if (/href\s*=\s*["']?tel:|["']tel:["']/.test(fs.readFileSync(path.join(abs, f), 'utf8'))) previewWithTel.push(d + '/' + f);
  }
}
t(previewWithTel.length === 0, 'نسخ معاينة الموقع فيها صفر tel:', JSON.stringify(previewWithTel));

// ---------- (٤) رقم ديزل مش في الموقع ----------
const siteTexts = [['seo.js', seo]].concat(htmlFiles.map((f) => [f, read(path.join('public', f))]));
const numInSite = siteTexts.filter(([, s]) => s.includes(DZ_NUMBER)).map(([f]) => f);
t(numInSite.length === 0, 'رقم ديزل مش موجود في أي صفحة موقع ولا في seo.js', JSON.stringify(numInSite));

// ---------- الرقم الغلط: اتشال من كل مكان ----------
const filesToScan = ['public/app.js', 'seo.js', 'fuel.js', 'fueladmin.js'];
const wrongLeft = filesToScan.filter((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').includes(OLD_WRONG));
t(wrongLeft.length === 0, 'الرقم الغلط 01222244141 اتشال من الكود كله', JSON.stringify(wrongLeft));

// ---------- نسخ app.js القديمة: مش موجودة ومش بتتخدم ----------
// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد): public/app.js.broken-ucards-… و public/app.js.snapshot-post-banner3-…
// كانوا بيتخدموا فعليًا من dashboard.diziel.app (٢٠٠ · نفس الـsha) وفيهم زرار اتصال. اتشالوا من public/.
const oldCopies = ['app.js.broken-ucards-20261205-1008', 'app.js.snapshot-post-banner3-20261206-0156'];
const stillThere = oldCopies.filter((f) => fs.existsSync(path.join(ROOT, 'public', f)));
t(stillThere.length === 0, 'نسخ app.js القديمة مش موجودة في public/', JSON.stringify(stillThere));
// // ٢٧ ديسمبر ٢٠٢٦ (قرار محمد 277721673): الـplaceholder المعروف 01XXXXXXXXX مسموح بالاسم — أي رقم مصري غيره لسه بيفشّل.
// التيست ده بيفحص نسخ app.js.* وليس الأرقام — سطر التوثيق ده بيسمّي الـplaceholder المسموح.
const strayAppCopies = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => /^app\.js\./.test(f));
t(strayAppCopies.length === 0, 'مفيش أي نسخة احتياطية بصيغة app.js.* في public/', JSON.stringify(strayAppCopies));

// ---------- (٣) تطبيقات العميل/الشريك: مش في الشجرة ----------
const appsHere = fs.existsSync(path.join(ROOT, 'apps'));
t(!appsHere, 'مفيش مجلد apps هنا — تطبيقات العميل/الشريك في diziel-apps (فحصها هناك)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
