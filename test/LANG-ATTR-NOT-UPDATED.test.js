'use strict';
// LANG-ATTR-NOT-UPDATED: تبديل اللغة لازم يحدّث <html lang> وdir فورًا، مش بعد reload بس.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 140)))); };

const i = src.indexOf('async function setLang(');
const seg = i < 0 ? '' : src.slice(i, i + 700);
t('١) setLang موجودة', i > 0);
t('٢) بتحدّث documentElement.lang', /documentElement;\s*_el\.lang = \(l === 'en' \? 'en' : 'ar'\)/.test(seg));
t('٣) وبتحدّث الاتجاه dir', /_el\.dir = \(l === 'en' \? 'ltr' : 'rtl'\)/.test(seg));
t('٤) التحديث قبل الـreload', seg.indexOf('_el.lang') < seg.indexOf('location.reload'));
t('٥) setDir بتضبط الاتنين عند التحميل', /function setDir\(\) \{ const el = document\.documentElement; el\.lang = L10N\.lang; el\.dir = L10N\.lang === 'en' \? 'ltr' : 'rtl'; \}/.test(src));
console.log('\nLANG-ATTR-NOT-UPDATED: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
