'use strict';
// test/otp-6-digits.test.js — OTP-6
//
// العيب: خانة كود التحقق (تفعيل 2FA) كانت maxlength: 8، والسيرفر بيقبل ٦ بالظبط
// (totp.js:17 → String(code).replace(/\s/g,'') ثم /^\d{6}$/). يعني المستخدم يكتب ٧ أو ٨ أرقام،
// المتصفح مايمنعوش، والسيرفر يرد «كود غلط» — والمشكلة في الطول مش في الكود.
//
// الإصلاح: ٦ خانات · تنضيف أي حاجة مش رقم وقت الكتابة أو اللصق (الناس بتلصق «123 456») ·
// رسالة واضحة لو الكود ناقص قبل ما ننده السيرفر.
const fs = require('node:fs');
const path = require('node:path');

let ok = 0, bad = 0;
const t = (cond, label, extra) => { if (cond) { ok++; console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra ? ' :: ' + extra : '')); } };

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const totp = fs.readFileSync(path.join(__dirname, '..', 'totp.js'), 'utf8');

// ١) السيرفر — المصدر
t(/const c = String\(code \|\| ''\)\.replace\(\/\\s\/g, ''\); if \(!\/\^\\d\{6\}\$\/\.test\(c\)/.test(totp), 'السيرفر بيقبل ٦ أرقام بالظبط بعد شيل المسافات');

// ٢) خانة تفعيل 2FA بقت ٦
const field = app.match(/inputmode: 'numeric', dir: 'ltr', maxlength: (\d+), placeholder: '------'/);
t(!!field, 'خانة كود التفعيل موجودة');
t(field && field[1] === '6', 'الخانة maxlength = ٦ مش ٨', field ? field[1] : '—');

// ٣) تنضيف المدخلات (لصق «123 456»)
t(/code\.addEventListener\('input', \(\) => \{ const v = String\(code\.value \|\| ''\)\.replace\(\/\\D\/g, ''\)\.slice\(0, 6\)/.test(app), 'بينضّف أي حاجة مش رقم ويقصّر على ٦ وقت الكتابة/اللصق');

// ٤) تحقّق قبل النداء + رسالة مفهومة
t(/const _c = String\(code\.value \|\| ''\)\.replace\(\/\\D\/g, ''\);/.test(app), 'بيبعث الكود منضّف للسيرفر');
t(/if \(_c\.length !== 6\) \{ err\.textContent = 'الكود ٦ أرقام — اكتب الستة كلهم\.'; return; \}/.test(app), 'رسالة واضحة لو الكود ناقص قبل النداء');

// ٥) ما اتلمسش: خانة كود المراجعة الإداري (طولها بيتحدد من الإعدادات، مش ٦)
t(/const err = h\('div', \{ class: 'err' \}\), box = h\('div', \{\}\), code = h\('input', \{ inputmode: 'numeric', dir: 'ltr', maxlength: 8/.test(app), 'خانة كود المراجعة الإداري (maxlength 8) زي ما هي — طولها من الإعدادات');

console.log((bad ? 'FAILED' : 'OK') + ' — ' + ok + ' ناجح · ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
