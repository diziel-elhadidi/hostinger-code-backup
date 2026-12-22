'use strict';
// test/uj-client-06-partner-preview-deliver-by.test.js — 2026-12-22 · UJ-CLIENT-06 (باندل المعاينة)
// باندل «ديزل شريك» المترجم بيعمل POST portal/requests من غير deliver_by، والسيرفر بيرفض (reqNew).
// الإصلاح: شيم في index.html بيسأل المستخدم ويضيف القيمة بعد التحقق — ومش بيألّف تاريخ.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public/partner-preview/index.html'), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

ok(html.indexOf('UJ-CLIENT-06') > 0, 'الشيم معلّم بكود البند');
ok(/\/\\\/api\\\/portal\\\/requests/.test(html) || html.indexOf('/api/portal/requests') > 0, 'الشيم بيستهدف POST portal/requests');
ok(html.indexOf("window.prompt('آخر ميعاد تسليم") > 0, 'بيسأل المستخدم عن آخر ميعاد تسليم');
ok(html.indexOf('^\\d{4}-\\d{2}-\\d{2}$') > 0, 'تحقق الصيغة YYYY-MM-DD');
ok(html.indexOf('if (v < today)') > 0, 'بيرفض تاريخ في الماضي');
ok(html.indexOf('o.deliver_by = d') > 0, 'بيضيف القيمة على جسم الطلب');
ok(html.indexOf('window.fetch = function') > 0, 'بيغطي fetch');
ok(html.indexOf('X.prototype.send = function') > 0, 'بيغطي XMLHttpRequest');
ok(html.indexOf('if (!d) throw new Error') > 0, 'لو المستخدم ألغى: مفيش إرسال طلب ناقص');
ok(html.indexOf('diziel-apps') > 0, 'تعليق: المصدر في diziel-apps محتاج نفس الحقل');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
