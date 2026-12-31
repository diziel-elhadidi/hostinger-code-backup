'use strict';
// ============================================================================
// بند ٤٤٥ — صفحة الهبوط تتغير لغتها حسب لغة المتصفح، مع تبديل يدوي بيتحفظ
//   node test/445-lang-persist.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const ENTRY = fs.readFileSync(path.join(ROOT, 'archive/site-preview/entry.js'), 'utf8');

const START = ";(function(){try{var p=location.pathname";
const END = "}catch(e){}})();";
const i0 = ENTRY.indexOf(START);
ok(i0 >= 0, 'الـbundle فيه سكربت بدء للغة');
const i1 = i0 >= 0 ? ENTRY.indexOf(END, i0) : -1;
ok(i1 > i0, 'سكربت البدء مقفول صح');
const BOOT = i0 >= 0 && i1 > i0 ? ENTRY.slice(i0, i1 + END.length) : '';

ok(/dz_lang=\(ar\|en\)/.test(BOOT), 'بيقرا كوكي dz_lang');
ok(/navigator\.language/.test(BOOT), 'بيقرا لغة المتصفح');
ok(/location\.replace\('\/en'/.test(BOOT), 'بيحوّل لـ/en');
ok(/p!=='\/'&&p!=='\/index\.html'/.test(BOOT), 'بيشتغل على صفحة الهبوط بس');

function run(pathname, cookie, language) {
  let replaced = null;
  const location = { pathname, search: '', hash: '', replace: (u) => { replaced = u; } };
  const document = { cookie };
  const navigator = { language };
  try { new Function('location', 'document', 'navigator', BOOT)(location, document, navigator); } catch (e) { return 'ERR:' + e.message; }
  return replaced;
}

ok(run('/', '', 'ar-EG') === null, 'متصفح عربي على / → يفضل عربي');
ok(run('/', '', 'en-US') === '/en', 'متصفح إنجليزي على / → /en', String(run('/', '', 'en-US')));
ok(run('/', '', 'fr-FR') === '/en', 'أي لغة مش عربية → /en');
ok(run('/', 'dz_lang=ar', 'en-US') === null, 'اختيار المستخدم (ar) بيغلب لغة المتصفح');
ok(run('/', 'dz_lang=en', 'ar-EG') === '/en', 'اختيار المستخدم (en) بيغلب لغة المتصفح');
ok(run('/en', '', 'en-US') === null, 'الرابط الصريح /en مبيتحولش تاني');
ok(run('/ar/quote', '', 'en-US') === null, 'صفحة عربية صريحة مبيتحولش');
ok(run('/quote', '', 'en-US') === null, 'صفحة من غير بادئة لغة مبيتحولش (مش صفحة هبوط)');

const sw = /className:"dz-lang",hrefLang:u,lang:u,onClick:\(\)=>\{try\{document\.cookie="dz_lang="\+u\+";path=\/;max-age=31536000;SameSite=Lax"\}catch\(e\)\{\}\}/.test(ENTRY);
ok(sw, 'زرار التبديل بيكتب كوكي dz_lang سنة كاملة');
ok((ENTRY.match(/dz_lang/g) || []).length >= 2, 'الكوكي مستخدمة في القراءة والكتابة');

console.log(fails ? '\nFAILED 445 — ' + fails + '/' + checks : '\nOK 445 — ' + checks + '/' + checks + ' فحص: اللغة التلقائية + الاختيار المحفوظ');
process.exit(fails ? 1 : 0);
