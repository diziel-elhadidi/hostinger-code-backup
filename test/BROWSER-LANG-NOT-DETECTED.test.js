// BROWSER-LANG-NOT-DETECTED — مفيش تبديل تلقائي للغة حسب المتصفح: العربي افتراضي إلا باختيار صريح
// node test/BROWSER-LANG-NOT-DETECTED.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/LANG_AUTOSWITCH=off/.test(APP), '١) قرار إيقاف التبديل التلقائي موثّق في الكود', '');
ok(!/navigator\.language\s*===?\s*['"]en|navigator\.languages/.test(APP), '٢) مفيش قراءة لغة المتصفح للاختيار', (APP.match(/.{0,40}navigator\.languages?.{0,40}/) || [''])[0]);
const langInit = (APP.match(/const L10N = \{[^}]*\}/) || [''])[0];
ok(/PREF\.lang/.test(langInit), '٣) اللغة من تفضيل المستخدم المحفوظ', langInit.slice(0, 120));
ok(/_dzQlang/.test(langInit) && /'ar'/.test(langInit), '٤) الافتراضي عربي إلا ?lang=en صريح', langInit.slice(0, 160));
ok(!/Accept-Language/.test(APP), '٥) مفيش اعتماد على Accept-Language', '');
console.log('\nBROWSER-LANG-NOT-DETECTED: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
