'use strict';
// M4 (فحص ساكن): callback الدفع الموقّع اللي applyCallback رمى عليه خطأ لازم يرد 5xx مش 200. الفحص الحي: callback موقّع بمرجع غلط على التيست.
const fs = require('fs'), path = require('path'); const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const fail = [];
if (/payment_callback_error[^\n]*\n?[^\n]*send\(res, 200, \{ ok: false/.test(src) || /send\(res, 200, \{ ok: false, code: \(e && e\.code\)/.test(src)) fail.push('لسه بيرد 200 {ok:false} على خطأ التطبيق');
if (!/send\(res, 500, \{ ok: false, code: \(e && e\.code\) \|\| 'ERR', retry: true \}\)/.test(src)) fail.push('مفيش رد 500 للخطأ');
if (!/دفعة EasyKash موقّعة ما اتطبقتش/.test(src)) fail.push('مفيش تنبيه');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK m4 3 static checks');
