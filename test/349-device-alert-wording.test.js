'use strict';
// 349 — عيب: إشعار «جهاز جديد بيحاول يدخل حسابك» ممكن يقلق المالك وهو نفسه اللي بيحاول من جهاز تاني.
// القرار (محمد، ١٨ ديسمبر ٢٠٢٦): خفف نص التنبيه بس — السلوك (متى يتبعت التنبيه) يفضل زي ما هو.
//   node test/349-device-alert-wording.test.js
'use strict';
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => {
  if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); }
};

const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const dev = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');

// 1) النص المقلق القديم اتشال من الاتنين نداء NT.notify في server.js
const OLD_TITLE = 'جهاز جديد بيحاول يدخل حسابك';
const titleHits = srv.split(OLD_TITLE).length - 1;
ok(titleHits === 0, 'النص القديم المقلق («' + OLD_TITLE + '») اتشال من server.js بالكامل', 'لسه موجود ' + titleHits + ' مرة');

// 2) النص الجديد الأهدأ موجود بدل منه، في نفس نداءات NT.notify بتاعة ownerGate (مش أي مكان تاني)
const NEW_TITLE = 'طلب جهاز جديد الدخول إلى حسابك';
const notifyCallRe = /NT\.notify\(\[u\.id\], \{ title: '([^']*)', body: og\.msg,/g;
const titlesUsed = [...srv.matchAll(notifyCallRe)].map((m) => m[1]);
ok(titlesUsed.length === 2, 'لقيت نداءين NT.notify مرتبطين بـownerGate في server.js', 'لقيت ' + titlesUsed.length);
ok(titlesUsed.length > 0 && titlesUsed.every((t) => t === NEW_TITLE), 'العنوان الجديد المستخدم في الاتنين هو النص الأهدأ المتفق عليه', JSON.stringify(titlesUsed));

// 3) فصحى مش عامية: الكلمة العامية "بيحاول" اتشالت من العنوان الجديد
ok(!NEW_TITLE.includes('بيحاول'), 'العنوان الجديد مكتوب بالفصحى (من غير «بيحاول»)');

// 4) السلوك (شرط الإرسال og.notify ومحتوى الرسالة og.msg) ما اتغيرش — الإصلاح في النص بس
//    بنتأكد إن السطرين اللي فيهم النداء لسه فيهم نفس البنية: if (og.notify) NT.safe(() => NT.notify([u.id], { ... body: og.msg ...
const guardRe = /if \(og\.notify\) NT\.safe\(\(\) => NT\.notify\(\[u\.id\], \{ title: '[^']*', body: og\.msg, url: '\/staff\/', tag: 'ownerdev-' \+ String\(did\)\.slice\(0, 8\) \}\)\);/g;
const guardHits = (srv.match(guardRe) || []).length;
ok(guardHits === 2, 'شرط الإرسال (og.notify) ومحتوى الرسالة (og.msg) وبقية النداء زي ما هم من غير أي تغيير في المنطق، في مكانين', 'لقيت ' + guardHits);

// 5) منطق "امتى يتبعت التنبيه" في devices.js (notify = IP مش من أجهزة معتمدة + مفيش جلسة سارية) لسه موجود زي ما هو —
//    يعني لسه ممكن يتبعت للمالك نفسه لو جاله جهاز جديد حقيقي، بس دلوقتي بنص أهدأ (قرار محمد: خفف النص بس، منغيرش الشرط)
ok(/const notify = !approvedIps\.has\(ip45\) && !liveSession;/.test(dev), 'شرط إرسال التنبيه في devices.js (ownerGate) لسه زي ما هو — منغيرش السلوك، خففنا النص بس');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK 349 — ' + (titlesUsed.length + 4) + ' فحوصات نجحت');
