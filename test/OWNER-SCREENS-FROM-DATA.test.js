'use strict';
// test/OWNER-SCREENS-FROM-DATA.test.js — ٣٠/١٢/٢٠٢٦
// العيب: كل الـ٢٥ حساب مالك على برود عندهم role='portal'، فحارس البوابة في server.js كان
//   بيرفض شاشات المالك (maint-orders · truck-maint · workshop-quotes · workorders) بـ403
//   «الشاشة مش متاحة لنوع حسابك». الإصلاح: الملكية تتحدد من الداتا (truck_owner_links النشط،
//   وإلا طرف OW-% مربوط بالحساب) — زي إصلاح الوكيل (UJ-PRICE-11) بالحرف.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };
const P = (f) => path.join(__dirname, '..', f);
const SRC = fs.readFileSync(P('server.js'), 'utf8');

// ١) الاستثناء موجود في حارس البوابة، ومحدود بأربع شاشات
ok(/_OWN_SCREENS = \['maint-orders', 'truck-maint', 'workshop-quotes', 'workorders'\]/.test(SRC), '١) الاستثناء محدود بالشاشات الأربع');
ok(/u\.role === PT\.ROLE && _OWN_SCREENS\.includes\(String\(p\[0\] \|\| ''\)\) && require\('\.\/ownerself'\)\.ownerSelf\(u\)/.test(SRC), '٢) الشرط بيستخدم ownerSelf من الداتا');
// ٣١ ديسمبر ٢٠٢٦: الحارس اتغيّر شكله (بقى فيه _sideOk وcarOwner قبله)، فالنمط القديم بقى يفشل على برود
// رغم إن السلوك صح. الفحص بقى على سطر الرفض نفسه: الشرط اللي بيرمي permErr لازم يكون فيه !_isOwnerAcct.
const PERM_LINE = (SRC.split('\n').find((l) => /throw permErr\(p, u\.role\)/.test(l)) || '');
ok(/u\.role === PT\.ROLE && !_isOwnerAcct/.test(PERM_LINE), '٣) الحارس بقى بيعدّي _isOwnerAcct', PERM_LINE.slice(0, 120));

// ٤) وحدة ownerSelf: مصدرها الداتا مش الدور
const OS = require('../ownerself');
ok(typeof OS.ownerSelf === 'function', '٤) ownerSelf دالة');
ok(OS.ownerSelf({ role: 'portal', party: '' }) === false, '٥) حساب بلا طرف ⇒ مش مالك');
ok(OS.ownerSelf({ role: 'portal', party: 'CD-001' }) === false, '٦) طرف عميل ⇒ مش مالك');
ok(OS.ownerSelf({ role: 'portal', party: 'SU-001' }) === false, '٧) طرف مورد ⇒ مش مالك');

// ٨) الدالة بتبص على الدور؟ لأ — نفس الطرف بيرجّع نفس النتيجة بأي دور
const asPortal = OS.ownerSelf({ role: 'portal', party: 'OW-023' });
const asAdmin = OS.ownerSelf({ role: 'admin', party: 'OW-023' });
ok(asPortal === asAdmin, '٨) القرار مش متأثر بالدور', asPortal + ' vs ' + asAdmin);

// ٩) الملف متوصّل فعلاً (مش كود ميت)
ok(/require\('\.\/ownerself'\)/.test(SRC), '٩) ownerself متستدعى من السيرفر');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
