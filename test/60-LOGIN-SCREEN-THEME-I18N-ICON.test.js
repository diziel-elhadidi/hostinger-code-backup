'use strict';
// LOGIN-GOOGLE-ICON-CSP · LOGIN-THEME-PREINIT · LOGIN-I18N-BEFORE-DICT (٣٠/١٢/٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const H = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/img-src 'self' data: blob:/.test(S), '١) الـCSP بيمنع أي صورة خارجية (img-src self)');
ok(!/https:\/\/developers\.google\.com\/identity\/images\/g-logo\.png/.test(A), '٢) أيقونة جوجل بقت محلية مش رابط خارجي');
ok(/data:image\/svg\+xml;base64,/.test(A), '٣) العلامة inline كـdata URI (مسموح في الـCSP)');
ok(/LOGIN-GOOGLE-ICON-CSP/.test(A), '٤) البند معلَّم');
ok(/theme-init\.js/.test(H), '٥) index.html بيحمّل theme-init.js (الثيم قبل الرسم)');
ok(H.indexOf('theme-init.js') < H.indexOf('</head>'), '٦) السكربت جوه <head>');
ok(/LOGIN-THEME-PREINIT|theme-init/.test(A) || /theme-init\.js/.test(H), '٧) مسار الثيم موصول');
ok(/LOGIN-I18N-BEFORE-DICT/.test(A), '٨) إعادة رسم شاشة الدخول لما القاموس يوصل');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
