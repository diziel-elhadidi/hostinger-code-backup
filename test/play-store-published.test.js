'use strict';
// ============================================================================
// PLAY-STORE-PUBLISHED (2026-12-28) — التلات تطبيقات منشورة على Google Play
//
// العيب الحيّ: صفحة /download وورقة التطبيقات في public/app.js كانوا بيقولوا
// «مش منشورين على جوجل بلاي» — وده غلط: الصفحات التلاتة بترد 200 ومطوّرها
// «Diziel Co.» (تحقق حي ٢٨ ديسمبر: app.diziel.client · app.diziel.staff ·
// app.diziel.partner). النص لازم يقول الواقع، والزرار لازم يوصّل للمتجر.
//
// التيست بيبني صفحة /download الحقيقية من apkpage.page() (نفس اللي السيرفر
// بيرجّعه) ويقارن HTML الخارج — مش نص الملف.
//   node test/play-store-published.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('playstore');
const ROOT = path.join(__dirname, '..');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const count = (hay, needle) => String(hay).split(needle).length - 1;

const A = require(path.join(ROOT, 'apkpage.js'));
const URL = {
  client: 'https://play.google.com/store/apps/details?id=app.diziel.client',
  staff: 'https://play.google.com/store/apps/details?id=app.diziel.staff',
  partner: 'https://play.google.com/store/apps/details?id=app.diziel.partner',
};

// ---- ١) الصفحة العربية: كل تطبيق عليه لينك المتجر ----
const ar = String(A.page('ar', { url: '/download' }));
for (const k of ['client', 'staff', 'partner']) {
  ok(ar.indexOf(URL[k]) > -1, 'صفحة /download (عربي) فيها لينك Google Play لتطبيق ' + k);
}
ok(count(ar, 'متاح على Google Play') === 3, 'التلات كروت بيعرضوا «متاح على Google Play» (٣ مرات)', 'count=' + count(ar, 'متاح على Google Play'));
ok(ar.indexOf('ليس على Google Play بعد') === -1, 'مفيش أي كارت بيقول «ليس على Google Play بعد»');
ok(ar.indexOf('app.diziel.partner') > -1 && count(ar, 'play.google.com/store/apps/details') === 3, 'عدد أزرار المتجر = ٣ بالظبط', 'count=' + count(ar, 'play.google.com/store/apps/details'));

// ---- ٢) الصفحة الإنجليزية بنفس الحقيقة ----
const en = String(A.page('en', { url: '/download' }));
for (const k of ['client', 'staff', 'partner']) {
  ok(en.indexOf(URL[k]) > -1, 'صفحة /download (إنجليزي) فيها لينك المتجر لتطبيق ' + k);
}
ok(count(en, 'Available on Google Play') === 3, 'التلات كروت (إنجليزي) بيعرضوا «Available on Google Play»', 'count=' + count(en, 'Available on Google Play'));
ok(en.indexOf('Not on Google Play yet') === -1, 'مفيش «Not on Google Play yet» في النسخة الإنجليزية');

// ---- ٣) سجل بناء ملفه مش موجود: التحذير بيتكلم عن نسخة الموقع بس، والمتجر بيفضل معروض ----
// بنحقن صف بناء لملف مش موجود على الديسك — ده اللي بيولّع رسالة «مش متاحة حاليًا».
const D = require(path.join(ROOT, 'db'));
A.ensure();
D.db.prepare("INSERT INTO app_builds (app_key, name, version, build_number, file_path, size_bytes, sha256, built_at, created_at, is_test) VALUES ('partner','تطبيق التشغيل (السواق والشريك)','0.0.0-test',1,'/download/apk/partner/not-on-disk.apk',1,'x','2026-12-28','2026-12-28',0)").run();
const reg = A.registry().apps.find((a) => a.key === 'partner');
ok(reg && reg.latest && reg.latest.available === false, 'السجل بيعتبر الملف غير متاح (latest.available=false) لما الملف مش على الديسك');
const ar2 = String(A.page('ar', { url: '/download' }));
const partnerCard = ar2.slice(ar2.indexOf('تطبيق التشغيل'), ar2.indexOf('تطبيق الموظفين'));
ok(partnerCard.indexOf('النسخة المرفوعة على الموقع مش متاحة حاليًا') > -1, 'التحذير بيقول إن نسخة الموقع هي اللي مش متاحة، مش إن التطبيق مش منشور');
ok(partnerCard.indexOf(URL.partner) > -1, 'مع التحذير، لينك Google Play لسه معروض (مفيش طريق مسدود)');
ok(partnerCard.indexOf('النسخة الرسمية على Google Play') > -1, 'نص التحذير بيوجّه للمتجر كنسخة رسمية');

// ---- ٤) ورقة التطبيقات في public/app.js: البنية (مش سلوك متصفح) ----
// (فحص نصي/بنية — مقصود: app.js بيتنفّذ في المتصفح، والسلوك المُثبت فوق هو سلوك السيرفر)
const appjs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(appjs.indexOf('مش منشورين على جوجل بلاي') === -1, 'app.js: الادعاء القديم «مش منشورين على جوجل بلاي» اتشال');
for (const k of ['client', 'staff', 'partner']) {
  ok(appjs.indexOf(URL[k]) > -1, 'app.js: PLAY_STORE فيه لينك ' + k);
}
ok(/PLAY_STORE\[kind\]/.test(appjs), 'app.js: كارت التطبيق بيرندر زرار المتجر من PLAY_STORE');
ok(appjs.indexOf('التطبيقات التلاتة متاحة على Google Play') > -1, 'app.js: النص الجديد بيقول إن التلاتة على المتجر');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
H.done();
process.exit(fails ? 1 : 0);
