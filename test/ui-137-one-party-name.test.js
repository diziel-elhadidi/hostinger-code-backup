'use strict';
// test/ui-137-one-party-name.test.js — UI-137
// العيب: نفس الطرف اسمه «المورد» في سطر و«الوكيل» في السطر اللي بعده في نفس شاشة العروض
// («المورد الذي اخترت عرضه اعتذر» / «عروض الوكلاء» / «أطلب تسعير من الوكلاء»).
// المطلوب: اسم واحد للطرف في كل النصوص اللي العميل بيشوفها.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(!/'أطلب تسعير من الوكلاء'/.test(SRC), 'زرار «أطلب تسعير من الوكلاء» بقى «الموردين»');
ok(/أطلب تسعير من الموردين/.test(SRC), 'الاسم الموحّد مستخدم في الزرار');
ok(!/عروض الوكلاء على طلباتك/.test(SRC), 'نص شاشة العروض بقى «الموردين»');
ok(/عروض الموردين/.test(SRC), 'عنوان/وصف الشاشة بيقول «الموردين»');
ok(/المورد الذي اخترت عرضه اعتذر/.test(SRC), 'رسالة اعتذار المورد زي ما هي');
ok(/miss\.push\('ردّك على السعر[^']*الموردين/.test(SRC), 'رسالة «لازم تكمل» بقت بنفس الاسم');
console.log('\nui-137: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
