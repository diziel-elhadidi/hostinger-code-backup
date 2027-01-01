'use strict';
// NO-WAY-BACK-IN: مدخل الدخول لازم يشتغل بالصيغتين (#login و #/login) — الشرطة كانت بتوقّع على اللاندنج.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n)); };
const i = src.indexOf('function showEntry()');
const seg = i < 0 ? '' : src.slice(i, i + 900);
t('١) showEntry بتعرف #login', /location\.hash === '#login'/.test(seg));
t('٢) showEntry بتعرف #/login', /location\.hash === '#\/login'/.test(seg));
t('٣) showEntry بتعرف #/signup', /location\.hash === '#\/signup'/.test(seg));
t('٤) popstate بيعرف #/login كمان', /hs === '#\/login'/.test(src));
t('٥) مفيش مفتاح localStorage بيعني «داخل» (الجلسة على السيرفر)', !/localStorage\.getItem\('dz_(signed|session|auth)/.test(src));
console.log('\nNO-WAY-BACK-IN: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
