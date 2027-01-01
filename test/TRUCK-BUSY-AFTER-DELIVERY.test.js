'use strict';
// test/TRUCK-BUSY-AFTER-DELIVERY.test.js — TRUCK-BUSY-AFTER-DELIVERY (١ يناير ٢٠٢٧)
// العيب المُبلَّغ: عربية نقلتها «تم التسليم» لسه بترجّع «الشاحنة في عملية جارية أخرى» ⇒ مفيش إعادة استخدام للأسطول.
// القاعدة: «مشغولة» = النقلة في واحدة من ٣ حالات تشغيل بس (جاري التنفيذ · تم التحميل · في الطريق).
//   «تم التسليم» و«مقفلة مالياً» و«ملغاة» مابيمنعوش إسناد العربية لنقلة تانية.
// الفحص بيقيس حارس الإسناد الحقيقي في server.js + خرّيطة المرحلة ١٣ في stages.js + المسند نفسه على حالات حقيقية.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  ✓ ' + l); } else { fail++; console.log('  ✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const STG = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');

// ١) حارس الإسناد: قايمة الحالات المشغولة
const m = SRC.match(/const act = (\[[^\]]*\]); const isAct = act\.includes\(full\.status\);/);
ok(!!m, 'حارس «الشاحنة في عملية جارية أخرى» موجود في مسار حفظ النقلة', m && m[0]);
const ACT = m ? eval(m[1]) : [];
ok(ACT.length === 3, 'قايمة الحالات المشغولة ٣ حالات بالظبط', ACT);
ok(ACT.indexOf('تم التسليم') === -1, '«تم التسليم» مش في قايمة الحالات المشغولة', ACT);
ok(ACT.indexOf('مقفلة مالياً') === -1, '«مقفلة مالياً» مش في قايمة الحالات المشغولة', ACT);
ok(ACT.indexOf('جاري التنفيذ') >= 0 && ACT.indexOf('تم التحميل') >= 0 && ACT.indexOf('في الطريق') >= 0, 'التلاتة اللي فعلًا شغالة موجودين', ACT);

// ٢) الحارس نفسه بيستخدم القايمة دي (مش مقارنة نص تانية)
ok(/comp\.R\.operations\.some\(o => o\.truck === full\.truck && act\.includes\(o\.status\)/.test(SRC), 'الحارس بيفلتر بـact.includes (مصدر واحد للحالات)', '');

// ٣) المرحلة ١٣ بتخلي حالة النقلة «تم التسليم» — يعني بتخرج من القايمة لوحدها
const st13 = STG.match(/const STATUS_OF = \{([^}]*)\};/);
ok(!!st13, 'خريطة المرحلة ← الحالة موجودة في stages.js', st13 && st13[1].slice(0, 80));
const statusOf13 = (() => { try { const o = eval('({' + (st13 ? st13[1] : '') + '})'); return o[13]; } catch (e) { return null; } })();
ok(statusOf13 === 'تم التسليم', 'المرحلة ١٣ (تم التسليم) بتخلي الحالة «تم التسليم»', statusOf13);

// ٤) المسند الحقيقي على حالات فعلية: نفس الشرط اللي في السيرفر
const busy = (ops, truck) => ops.some((o) => o.truck === truck && ACT.includes(o.status));
const TR = 'TR-066';
ok(busy([{ truck: TR, status: 'تم التسليم' }], TR) === false, 'عربية نقلتها «تم التسليم» ⇒ مش مشغولة (تقدر تاخد نقلة تانية)', '');
ok(busy([{ truck: TR, status: 'مقفلة مالياً' }], TR) === false, 'عربية نقلتها «مقفلة مالياً» ⇒ مش مشغولة', '');
ok(busy([{ truck: TR, status: 'ملغاة' }], TR) === false, 'عربية نقلتها «ملغاة» ⇒ مش مشغولة', '');
ok(busy([{ truck: TR, status: 'في الطريق' }], TR) === true, 'عربية في الطريق ⇒ مشغولة (المنع لسه شغال)', '');
ok(busy([{ truck: TR, status: 'تم التحميل' }], TR) === true, 'عربية تم التحميل ⇒ مشغولة', '');
ok(busy([{ truck: TR, status: 'جاري التنفيذ' }], TR) === true, 'عربية جاري التنفيذ ⇒ مشغولة', '');
ok(busy([{ truck: 'TR-OTHER', status: 'في الطريق' }, { truck: TR, status: 'تم التسليم' }], TR) === false, 'شغل عربية تانية مابيشغّلش دي', '');

// ٥) نفس القايمة في حارس ربط المقطورة (اتساق — مش قايمة تانية مكتوبة بالحرف)
ok(/o\.truck === other\.code && \['جاري التنفيذ', 'تم التحميل', 'في الطريق'\]\.includes\(o\.status\)/.test(SRC), 'حارس المقطورة بيستخدم نفس الـ٣ حالات', '');

console.log('\nTRUCK-BUSY-AFTER-DELIVERY: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
