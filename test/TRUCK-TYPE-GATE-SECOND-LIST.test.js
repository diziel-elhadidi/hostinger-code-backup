'use strict';
// ============================================================================
// TRUCK-TYPE-GATE-SECOND-LIST — بوابة النوع التانية في truckunit
// ----------------------------------------------------------------------------
// العيب: truckunit.allowedType كانت بتقارن على قايمة محلية TYPES (جامبو · تريلا · جرار)، فأسماء
// الجسم اللي في الأسطول (جوانب · ستائر · مسطح) كانت بتترفض عند تشغيل العربية برسالة
// «مش من الأنواع المعتمدة (جامبو · تريلا · جرار)» — قايمة تانية غير typecode.
// الإصلاح (قرار main): القبول من المصدر الواحد (typecode). canonType/needsTrailer ما اتلمسوش —
// متطلبات المقطورة زي ما هي.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const TU = require('../truckunit');
const TC = require('../typecode');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'truckunit.js'), 'utf8');

console.log('\n=== ١) القبول من المصدر الواحد');
ok(/require\('\.\/typecode'\)\.codeOf\(type\)/.test(src), 'allowedType بيقرا typecode.codeOf');
ok(/TYPES\.map\(norm\)\.includes\(norm\(canonType\(type\)\)\)/.test(src), 'القايمة المحلية فضلت كاحتياطي مش كأساس');

console.log('\n=== ٢) الأنواع اللي كانت بتترفض بقت معروفة');
for (const v of ['جوانب', 'ستائر', 'مسطح', 'مبردة', 'جامبو', 'تريلا', 'جرار', 'تريلا ستارة']) {
  ok(!!TC.codeOf(v), '«' + v + '» نوع معروف');
}

console.log('\n=== ٣) ضابط سالب: نص مش نوع لسه مرفوض');
ok(!TC.codeOf('حاجة غريبة') && !TC.codeOf('123'), 'النص المجهول مازال مرفوض');

console.log('\n=== ٤) متطلبات المقطورة ما اتغيّرتش');
ok(/const needsTrailer = \(type\) => NEEDS_TRAILER\.map\(norm\)\.includes\(norm\(canonType\(type\)\)\)/.test(src), 'needsTrailer لسه على canonType (زي ما كان)');
ok(/if \(n === norm\('جامبو'\)\) return 'جامبو'/.test(src), 'canonType ما اتلمسش');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
