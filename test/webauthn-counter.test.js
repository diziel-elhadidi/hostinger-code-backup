'use strict';
// test/webauthn-counter.test.js — كشف استنساخ البصمة (٢٢ ديسمبر ٢٠٢٦، أمر main):
// العدّاد لازم يزيد. القديم والجديد مش صفر والجديد ≤ القديم → بصمة مستنسخة. صفر = الجهاز مش بيدعم العدّاد (مسموح).
// التشغيل: node test/webauthn-counter.test.js
const H = require('./_evharness').boot('wacnt');
const W = require('../webauthn');

H.ok('عدّاد زاد (5 → 9) = سليم', W.counterClone(5, 9) === false);
H.ok('عدّاد زي ما هو (7 → 7) = مستنسخ', W.counterClone(7, 7) === true);
H.ok('عدّاد رجع لورا (9 → 4) = مستنسخ', W.counterClone(9, 4) === true);
H.ok('الجهاز بيرجّع صفر (0 → 0) = مسموح', W.counterClone(0, 0) === false);
H.ok('القديم صفر والجديد موجب (0 → 3) = مسموح', W.counterClone(0, 3) === false);
H.ok('الجديد صفر والقديم موجب (3 → 0) = مسموح (مش مدعوم)', W.counterClone(3, 0) === false);
H.ok('counterUnsupported بيقول صفر بس', W.counterUnsupported(0) === true && W.counterUnsupported(4) === false);

// الحارس موصول فعلًا في مسار الدخول (مش دالة ميتة زي mgrdesk.can)
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'webauthn.js'), 'utf8');
H.ok('loginFinish بيرفض بالعدّاد المستنسخ', /counterClone\(row\.sign_count, _newCnt\)/.test(src) && /webauthn_clone_suspected/.test(src));
H.ok('التنبيه لصاحب الحساب موجود', /wa-clon|waclon-/.test(src));
H.ok('الفرع الميت (takeChallenge log:anon:) اتشال', !/takeChallenge\(D, 'log:anon:'/.test(src));

H.done();
