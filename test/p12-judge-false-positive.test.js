'use strict';
// p12-judge-false-positive.test.js — بند الشيت RUNNER-FALSE-POSITIVE (P12)
// البند: حكم الـrunner على أي ✗ في النص كان بيمسك ملفات سليمة — الحكم الصح: سطر بيبدأ بـ✗
// أو عدّاد ✗ أكبر من صفر. التيست بيقيس الحكم (test/_marks.js) على مدخلات مصنوعة.
const M = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) علامة في نص السطر مش فشل — دي بيانات
const inline = M.judge('✓ البيانات اتقرأت\nالقيمة x = 5 والفارق 0 ✗ 0\nكله نجح\n', 0);
ok(inline.status === 'OK' && inline.fail === 0, '١) «x = 5» و«0 ✗ 0» جوه السطر ⇒ مش فشل', inline);

// ٢) حرف x في أول السطر لكنه بيانات (x = 12) مش علامة
const eq = M.judge('✓ فحص\nx = 12\n', 0);
ok(eq.status === 'OK', '٢) سطر «x = 12» ⇒ بيانات مش علامة فشل', eq);

// ٣) سطر بيبدأ بـ✗ = فشل حقيقي
const real = M.judge('✓ فحص\n✗ فحص تاني\n', 0);
ok(real.status === 'FAIL' && real.fail === 1, '٣) سطر بيبدأ بـ✗ ⇒ FAIL', real);

// ٤) عدّاد «٢ ✗» = فشل حتى لو مفيش سطر بيبدأ بالعلامة
const counter = M.judge('النتيجة: ١٢ ✓ / ٢ ✗\n', 0);
ok(counter.status === 'FAIL', '٤) عدّاد «٢ ✗» ⇒ FAIL', counter);

// ٥) «0 ✗» = نجاح مش فشل
const zero = M.judge('٩ ✓ / 0 ✗\n', 0);
ok(zero.status === 'OK' && zero.fail === 0, '٥) «0 ✗» ⇒ نجاح (مش فشل بالعدّاد)', zero);

// ٦) لهجة إنجليزية: سطر بيبدأ بـ«x » فشل و«ok » نجاح
const en = M.judge('ok فحص\nx فحص تاني\n', 0);
ok(en.status === 'FAIL', '٦) لهجة إنجليزية: «x » في أول السطر ⇒ FAIL', en);

console.log('\np12-judge-false-positive: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
