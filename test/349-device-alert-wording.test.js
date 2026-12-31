'use strict';
// 349 — تخفيف نص تنبيه «الجهاز الجديد» (قرار محمد، ١٨ ديسمبر ٢٠٢٦): النص بس، من غير أي تغيير في السلوك.
// الفحص بيوصف السلوك: عدد مواضع التنبيه بيتحسب من الكود نفسه (body: og.msg أو body: G.msg)،
// مش رقم ثابت — عشان يفضل صح لو اتضاف مسار تنبيه تالت بعدين.
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l + (x ? ' — ' + x : '')); } };

const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const dev = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');

const OLD = 'جهاز جديد بيحاول يدخل حسابك';
const NEW = 'طلب جهاز جديد الدخول إلى حسابك';

// ١) النص القديم مش موجود في أي مكان
ok(!srv.includes(OLD), 'النص القديم «' + OLD + '» مش موجود في server.js خالص');
ok(!dev.includes(OLD), 'النص القديم مش موجود في devices.js خالص');

// ٢) كل موضع بيبعت جسم رسالة الجهاز الجديد (og.msg أو G.msg) — العدد من الكود
//    UJ-NOTIF-TYPES (478443a8) ضاف type: لكل نداء notify، فالنمط بقى بيسمح بأي حقول
//    زيادة بعد الـtag بدل ما يشترط إن الكائن يتقفل فورًا بعد slice(0, 8) — الشرط اللي
//    بيهمنا (العنوان + الجسم + المسار + الـtag) لسه إلزامي.
const siteRe = /NT\.notify\(\[u\.id\], \{ title: '([^']*)', body: (og|G)\.msg, url: '\/staff\/', tag: 'ownerdev-' \+ String\(_?did\)\.slice\(0, 8\)[^}]*\}\)/g;
const sites = [...srv.matchAll(siteRe)].map((m) => ({ title: m[1], body: m[2], idx: m.index, line: srv.slice(0, m.index).split('\n').length, text: m[0] }));
ok(sites.length > 0, 'عدد مواضع تنبيه الجهاز الجديد محسوب من الكود', String(sites.length) + ' موضع');
sites.forEach((s) => console.log('   • سطر ' + s.line + ' · body: ' + s.body + '.msg · title: ' + s.title));

// ٣) كلهم بالنص الجديد
const wrong = sites.filter((s) => s.title !== NEW);
ok(wrong.length === 0, 'كل مواضع تنبيه الجهاز الجديد بتستخدم النص الأهدأ', wrong.map((s) => 'سطر ' + s.line + ': ' + s.title).join(' · ') || (sites.length + ' موضع'));

// ٤) شرط الإرسال زي ما هو: og.notify أو (G.status && G.notify)
const guardOk = sites.every((s) => {
  const before = srv.slice(Math.max(0, s.idx - 500), s.idx);
  return s.body === 'og' ? /if \(og\.notify\) NT\.safe/.test(before) : /if \(G\.notify\) NT\.safe/.test(before);
});
ok(guardOk, 'شرط الإرسال في كل موضع زي ما هو (og.notify / G.notify) — مفيش منطق اتغير');

// ٥) الجسم نفسه لسه og.msg / G.msg
ok(sites.every((s) => s.text.includes('body: ' + s.body + '.msg')), 'جسم الرسالة لسه body: og.msg / body: G.msg زي ما هو');

// ٦) منطق «امتى يتبعت» في devices.js ما اتلمسش
ok(/const notify = !approvedIps\.has\(ip45\) && !liveSession;/.test(dev), 'شرط إرسال التنبيه في devices.js (ownerGate) زي ما هو — خففنا النص بس');

// ٧) النص الجديد فصحى
ok(!NEW.includes('بيحاول'), 'النص الجديد بالفصحى من غير «بيحاول»');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK 349 — ' + (7 - fails) + ' فحوصات نجحت · ' + sites.length + ' موضع تنبيه');
