'use strict';
// ITEM: ORDER-DRAFT-LOCKOUT
// test/order-draft-lockout-limit.test.js — رسالة حد المسودات لازم تدّي طريق.
// العيب الأصلي: عند ٥ مسودات الطلب بيرد رسالة عامة من غير أي طريقة يوصل للمسودة،
// فالعميل يقف عند سد من غير مخرج. الرد بقى فيه كود الخطأ وأكواد مسوداته نفسه.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(/code: 'TOO_MANY_DRAFTS'/.test(SRC), 'الرد بيحمل كود TOO_MANY_DRAFTS');
ok(/drafts: _drafts/.test(SRC), 'الرد بيحمل أكواد المسودات نفسها');
ok(/const _drafts = [\s\S]{0,220}?\.filter\(r => String\(r\.client \|\| ''\) === String\(party\.code\)/.test(SRC),   // مصدر القراءة اتغيّر (withTest) — الشرط نفسه هو اللي بيتقاس
  'قايمة المسودات بتتحسب على العميل نفسه');
ok(!/waiting\('offers', r => r\.client === party\.code && r\.status === STG\.OFFER_DRAFT\) >= 5\) throw/.test(SRC),
  'الفحص القديم اللي بيرمي رسالة من غير طريق اتشال');
ok(/error_en: 'You have too many open drafts/.test(SRC), 'في نسخة إنجليزية للرسالة');

ok(/e\.data\.drafts/.test(APP) && /#\/requests\/' \+ encodeURIComponent\(_c\) \+ '\/edit'/.test(APP), 'الشاشة بتحوّل أكواد المسودات لينكات مباشرة للتعديل');

console.log('\norder-draft-lockout-limit: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
