'use strict';
// test/ui-190-whatsapp-number.test.js — UI-190
//   الزرار والملاحظة بيقولوا «بيفتح واتساب»، والكود كان بيفتح mailto. اتصلح لـwa.me،
//   بس على برود اللينك طلع `https://wa.me/` بلا رقم لأن الإعداد فاضي. الفحص ده بيثبت إن
//   الافتراضي بقى رقم الشركة (201000192313) وإن الواجهة بتقراه من الإعدادات مش مكتوب فيها.
const path = require('path'), fs = require('fs');
const M = require(path.join(__dirname, '..', 'meta.js'));
const URL = 'https://wa.me/201000192313';
let ok = 0, bad = 0;
const t = (c, l, x) => { if (c) { ok++; console.log('✓ ' + l); } else { bad++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const v = M.DEFAULT_SETTINGS.contact_whatsapp_url;
t(v === URL, 'الافتراضي contact_whatsapp_url = ' + URL, v);
t(/^https:\/\/wa\.me\/\d{10,15}$/.test(String(v || '')), 'اللينك بصيغة wa.me + رقم');
t(String(v || '').indexOf('201000192313') >= 0, 'رقم الشركة 201000192313 جوه اللينك');

const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
t(/contact_whatsapp_url:\s*\(S\.contact && S\.contact\.whatsapp_url\) \|\| S\.contact_whatsapp_url/.test(S), 'السيرفر بيبعت contact_whatsapp_url من الإعدادات للواجهة');

const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const co = (A.match(/function coWa\(src\) \{[^\n]*\}/) || [''])[0];
t(!!co && /contact_whatsapp_url/.test(co), 'الواجهة بتقرا contact_whatsapp_url من الإعدادات');
t(A.indexOf('201000192313') < 0, 'الرقم مش مكتوب في الواجهة (بييجي من الإعدادات)');

// ٤) الودجت العايم في الصفحة الرئيسية: كان بيبني https://wa.me/ فاضي لأن data-wa مكانش بيتحط
const W = fs.readFileSync(path.join(__dirname, '..', 'public', 'landing-widget.js'), 'utf8');
t(/var WA = \(SELF && SELF\.dataset && SELF\.dataset\.wa\) \|\| ''/.test(W), 'الودجت بيقرا data-wa من تاج السكريبت');
t(/href="https:\/\/wa\.me\/' \+ WA/.test(W), 'الودجت بيبني لينك واتساب من WA');
t(/homeBody\.replace\(\/\(<script\)\(\[\^>\]\*src="\\\/landing-widget/.test(S), 'السيرفر بيحط data-wa جوه تاج landing-widget');
t(/data-wa="'\s*\+\s*_wa/.test(S), 'قيمة data-wa بتيجي من إعدادات الشركة');
t(/contact_whatsapp_url \|\| S0\.emergency_whatsapp/.test(S), 'نفس مصدر الرقم في السيرفر = نفس الإعداد');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
