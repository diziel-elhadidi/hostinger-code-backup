'use strict';
// test/uj-new-17-ui.test.js — UJ-NEW-17 (الواجهة): بطاقة التقييم الائتماني على شاشة العميل
//   node test/uj-new-17-ui.test.js
// المطلوب: ميزة على السيرفر من غير شاشة = مش موجودة. الشاشة لازم تعرض: المصدر (I-Score آلي / إدخال يدوي / مفيش)،
// آخر رقم وتاريخه، وزر «تحديث من I-Score» — وتتعرض مقفولة لما التعاقد مش موجود، مش خطأ.
// ولو السيرفر لسه مش فيه الربط الآلي (نشر ناقص) البطاقة تقول كده صراحة، ما تقعش.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const I18N = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');

ok(/function iscoreCard\(code\)/.test(APP), 'البطاقة موجودة: iscoreCard(code)');
ok(/if \(d\.is_client\) main\.appendChild\(iscoreCard\(p\.code\)\)/.test(APP), 'بتظهر على شاشة العميل بس (d.is_client)');
ok(/api\('credit-score\?client=' \+ encodeURIComponent\(code\)\)/.test(APP), 'بتقرا حالة التقييم من السيرفر');
ok(/api\('credit-score\/iscore-refresh', \{ method: 'POST', body: \{ client: code \} \}\)/.test(APP), 'زر التحديث بينادي مسار السحب (POST)');
ok(/تحديث من I-Score/.test(APP), 'الزر مكتوب عليه «تحديث من I-Score»');
ok(/I-Score آلي/.test(APP) && /إدخال يدوي/.test(APP) && /'مفيش'/.test(APP), 'التلات حالات للمصدر موجودة (آلي / يدوي / مفيش)');
ok(/آخر نتيجة:/.test(APP), 'بيعرض آخر رقم وتاريخه');
ok(/if \(!a\.available\) \{ btn\.disabled = true; kids\.push\(h\('div', \{ class: 'err' \}, gate\.message_ar/.test(APP), 'مقفول = الزر معطّل ورسالة السيرفر («مش متاحة دلوقتي») معروضة');
ok(/else if \(!a\.configured\)/.test(APP) && /الربط ناقص:/.test(APP), 'مفتوح بلا تعاقد = بيقول الناقص بالاسم');
ok(/if \(!a\) \{ kids\.push\(h\('div', \{ class: 'muted' \}, 'الربط الآلي مش منشور على السيرفر ده بعد/.test(APP), 'سيرفر لسه مش فيه الربط → رسالة صريحة، مفيش وقوع');
ok(/catch \(e\) \{ body\.replaceChildren\(h\('div', \{ class: 'err' \}, tr\(e\.message\)\)\); \}/.test(APP), 'أي فشل بيتعرض كرسالة، مش استثناء بيكسر الشاشة');

for (const [ar, en] of [['التقييم الائتماني — I-Score', 'Credit assessment — I-Score'], ['تحديث من I-Score', 'Refresh from I-Score'], ['مصدر التقييم:', 'Assessment source:'], ['آخر نتيجة:', 'Last result:'], ['الربط ناقص:', 'Link is incomplete:']]) {
  ok(I18N.indexOf('"' + ar + '":"' + en + '"') >= 0, 'نص إنجليزي للواجهة: ' + ar);
}

console.log(fails ? '\nFAILED uj-new-17-ui — ' + fails + '/' + checks : '\nOK uj-new-17-ui — ' + checks + '/' + checks + ' فحص: بطاقة I-Score على شاشة العميل — المصدر والرقم والتاريخ وزر التحديث، ومقفولة برسالة واضحة');
process.exit(fails ? 1 : 0);
