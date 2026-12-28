'use strict';
// test/browser-lang-not-detected.test.js — BROWSER-LANG-NOT-DETECTED
// القرار المنفذ (main · ١٨ ديسمبر ٢٠٢٦): التبديل التلقائي للغة اتقفل. اللغة بتتحدد بالاختيار اليدوي
// المحفوظ (PREF.lang) أو بپارامتر ?lang=en، ومش بلغة المتصفح.
// الاختبار يثبت التلاتة: مفيش تحويل تلقائي · الاختيار اليدوي شغال · ?lang شغال.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) القرار مسجّل في الكود بنصه
ok(/LANG_AUTOSWITCH=off/.test(APP), 'القرار مكتوب: LANG_AUTOSWITCH=off');
ok(/التبديل التلقائي للغة اتقفل/.test(APP), 'نص القرار موجود (التبديل التلقائي للغة اتقفل)');

// ٢) مفيش قراءة للغة المتصفح في تحديد اللغة
const langLine = (APP.match(/const L10N = \{[^\n]*/) || [''])[0];
ok(!!langLine, 'سطر تعريف L10N موجود');
ok(!/navigator\.language|navigator\.languages/.test(APP), 'مفيش استخدام لـnavigator.language في app.js خالص');
ok(!/navigator\.language/.test(langLine), 'تحديد اللغة مش معتمد على لغة المتصفح');

// ٣) الاختيار اليدوي المحفوظ هو الحاكم
ok(/PREF\.lang === 'en' \|\| PREF\.lang === 'ar'/.test(langLine), 'اللغة المحفوظة يدويًا (PREF.lang) بتتقرا الأول');

// ٤) ?lang=en شغال
ok(/_dzQlang/.test(APP) && /URLSearchParams\(location\.search\)\.get\('lang'\)/.test(APP), 'پارامتر ?lang بيتقرا من الرابط');
ok(/\(_dzQlang \|\| 'ar'\)/.test(langLine), 'الترتيب: محفوظ ← ?lang ← عربي افتراضي');

// ٥) التبديل اليدوي بيتحفظ (setLang)
ok(/function setLang|const setLang/.test(APP), 'دالة تبديل اللغة اليدوي موجودة');
ok(/PREF\.lang\s*=/.test(APP) || /dz-prefs/.test(APP), 'اختيار اللغة بيتحفظ في تفضيلات الجهاز');

console.log('\n' + pass + ' ok · ' + fail + ' failed');
process.exit(fail ? 1 : 0);
