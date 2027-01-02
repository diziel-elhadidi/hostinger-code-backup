'use strict';
// ============================================================================
// TRUCK-TYPE-LIST — أنواع الأسطول الفعلية كانت بتترفض عند إنشاء النقلة
// ----------------------------------------------------------------------------
// القاعدة (٢ يناير ٢٠٢٧): جوانب ٣ · مسطح ٢ · مبردة ٢ · ستائر ٢ · جامبو ٢ · تريلا ستارة ١.
// البوابة typecode.codeOf كانت بترفض أسماء الجسم اللي مش بتبدأ بـ«تريلا» ومش في الأكواد
// (جوانب · مسطح · ستائر) ⇒ ٩ من ١٢ عربية مرفوضة. الإصلاح تطبيع — مفيش نوع جديد ومفيش توسيع قايمة.
//
// node test/TRUCK-TYPE-LIST-ALIASES.test.js
// ============================================================================
const TC = require('../typecode');
const TT = require('../trucktype');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

console.log('\n=== ١) الأنواع الفعلية في الأسطول كلها بتعدّي');
for (const [v, want] of [['جوانب', 'box'], ['مسطح', 'flatbed'], ['ستائر', 'curtain'], ['مبردة', 'reefer'], ['جامبو', 'jumbo'], ['تريلا ستارة', 'curtain']]) {
  const r = TT.check(v);
  ok(r.ok === true && r.code === want, '«' + v + '» ⇒ ' + want, r);
}

console.log('\n=== ٢) ضابط سالب: نص مش نوع لسه بيترفض');
for (const v of ['حاجة غريبة', 'عربية كبيرة', '123']) {
  const r = TT.check(v);
  ok(r.ok === false && r.why === 'NOT_A_TYPE', '«' + v + '» مرفوض', r);
}
const e = (() => { try { TT.assert('حاجة غريبة'); return null; } catch (x) { return x; } })();
ok(!!e && e.status === 400 && /مش نوع معروف/.test(e.message), 'الرفض ٤٠٠ برسالة بتسمّي المتاح', e && e.message && e.message.slice(0, 80));

console.log('\n=== ٣) مفيش نوع جديد اتضاف للقايمة');
ok(TC.codeOf('جوانب') === 'box' && TC.codeOf('مسطح') === 'flatbed' && TC.codeOf('ستائر') === 'curtain', 'التلاتة بيوصلوا لأكواد موجودة');
ok(TT.allowedCodes().length === Object.keys(TC.LABELS).length, 'عدد الأكواد ما اتغيّرش', TT.allowedCodes().length);

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
