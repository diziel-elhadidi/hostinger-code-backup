'use strict';
// test/ui-190-whatsapp-number.test.js — UI-190 (معاد كتابته ١ يناير ٢٠٢٧)
//   قرار محمد ١ يناير ٢٠٢٧ (رسالة 333883798): «رقم الشكاوي وفون لكبار العملاء فقط» — مفيش رقم عام.
//   قبل كده (UI-190، ٢٩ ديسمبر) كان الافتراضي رقم الشركة 201000192313 على زرار «كلّمنا على واتساب».
//   الفحص دلوقتي بيثبت **غياب** الرقم: مفيش افتراضي في الكود، مفيش fallback لرقم الطوارئ،
//   وويدجت الصفحة الرئيسية مايعرضش سطر واتساب خالص لما مفيش رقم.
const path = require('path'), fs = require('fs');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const M = require(path.join(__dirname, '..', 'meta.js'));
let ok = 0, bad = 0;
const t = (c, l, x) => { if (c) { ok++; console.log('✓ ' + l); } else { bad++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) مفيش افتراضي رقم في الإعدادات الافتراضية
t(M.DEFAULT_SETTINGS.contact_whatsapp_url === '', 'الافتراضي contact_whatsapp_url فاضي', M.DEFAULT_SETTINGS.contact_whatsapp_url);
t(String(M.DEFAULT_SETTINGS.emergency_whatsapp || '') === '', 'الافتراضي emergency_whatsapp فاضي', M.DEFAULT_SETTINGS.emergency_whatsapp);

// ٢) الرقم مش مكتوب في أي كود
const files = ['meta.js', 'server.js', 'docprint.js', 'accountdel.js', 'landing-rfq.js', 'public/app.js', 'public/landing-widget.js'];
for (const f of files) t(R(f).indexOf('201000192313') < 0, 'الرقم مش مكتوب في ' + f);

// ٣) السيرفر مابيرجعش لرقم الطوارئ كرقم عام
const S = R('server.js');
t(!/contact_whatsapp_url:[^\n]*emergency_whatsapp/.test(S), 'contact_whatsapp_url مابياخدش رقم الطوارئ بديل');
t(/contact_whatsapp_url: \(S0\.contact && S0\.contact\.whatsapp_url\) \|\| S0\.contact_whatsapp_url \|\| ''/.test(S), 'data-wa بياخد رقم عام من الإعدادات بس');

// ٤) المستندات المطبوعة: رقم الشركة وبس
t(/phone: S\.company_phone \|\| '',/.test(R('docprint.js')), 'المستندات: رقم الشركة وبس (مفيش بديل طوارئ)');

// ٥) نص حذف الحساب: رقم الشركة وبس
t(/const line = S\.company_phone \|\| '';/.test(R('accountdel.js')), 'نص حذف الحساب: رقم الشركة وبس');

// ٦) الويدجت: مفيش رقم ⇒ مفيش سطر واتساب، ومفيش appendChild من غير حماية
const W = R('public/landing-widget.js');
t(/if \(WA\) \{ waLine = document\.createElement/.test(W), 'الويدجت بيعمل سطر الواتساب بس لو فيه رقم');
t(/if \(waLine\) panel\.appendChild\(waLine\);/.test(W), 'الويدجت مايتكسرش لما مفيش رقم');
t(!/waNumber = \(\) => \{[^\n]*return '20' \+ p;/.test(R('landing-rfq.js')), 'waNumber مابيرجعش رقم فاضي مصطنع');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
