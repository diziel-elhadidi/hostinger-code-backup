'use strict';
// test/DEF-094-play-store-published-wrong.test.js — بند PLAY-STORE-PUBLISHED-WRONG
// العيب الأصلي: الداشبورد كان بيقول للعميل إن التطبيقات «مش منشورة على جوجل بلاي» وهي منشورة للعامة
// (app.diziel.client · app.diziel.partner · app.diziel.staff).
// التيست بيثبت الحقيقة اللي الشاشة لازم تقولها: التلاتة متاحة على المتجر، ولينك المتجر موجود للتلاتة،
// ومفيش أي ادعاء بعدم النشر ولا أي ملف تطبيق.
// التشغيل: node test/DEF-094-play-store-published-wrong.test.js
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const sheet = APP.slice(APP.indexOf('function appsSheet()'), APP.indexOf('function appsBtn('));
const STORE = (APP.match(/const PLAY_STORE = \{[\s\S]*?\};/) || [''])[0];

// ١) الادعاء القديم اتشال من الورقة ومن الملف كله
ok('DEF-094: مفيش «مش منشورين على جوجل بلاي» في app.js', APP.indexOf('مش منشورين على جوجل بلاي') === -1);
ok('DEF-094: الورقة مفيهاش «مش متاح على جوجل بلاي» ولا «لسه مش منشور»', !/مش متاح على جوجل بلاي|لسه مش منشور|ليس على Google Play/.test(sheet));

// ٢) الشاشة بتقول الحقيقة
ok('DEF-094: الورقة بتقول إن التطبيقات التلاتة متاحة على Google Play', /التطبيقات التلاتة متاحة على Google Play/.test(sheet), sheet.slice(0, 120));

// ٣) اللينكات الحقيقية للتلاتة
for (const id of ['app.diziel.client', 'app.diziel.partner', 'app.diziel.staff']) {
  ok('DEF-094: لينك المتجر موجود في الكود: ' + id, STORE.indexOf(id) >= 0);
}
ok('DEF-094: كارت التطبيق بيرندر زرار المتجر من PLAY_STORE', /PLAY_STORE\[kind\]/.test(sheet));

// ٤) المتجر هو الطريق الوحيد — مفيش ملف تطبيق
ok('DEF-094: مفيش ملف .apk ولا زرار تحميل ملف في الورقة', !/\.apk/i.test(sheet) && !/APK\[/.test(sheet));

// ٥) صفحة /download بتاعة السيرفر بتقول نفس الحقيقة (مصدر تاني للعميل)
const A = require(path.join(ROOT, 'apkpage.js'));
const ar = String(A.page('ar', { url: '/download' }));
ok('DEF-094: صفحة /download فيها التلات لينكات', ['client', 'partner', 'staff'].every((k) => ar.indexOf('apps/details?id=app.diziel.' + k) >= 0));
ok('DEF-094: صفحة /download مفيهاش «ليس على Google Play بعد»', ar.indexOf('ليس على Google Play بعد') === -1);

console.log('\nDEF-094: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
