'use strict';
// ============================================================================
// GATES-KEYED-ON-FREE-TEXT — المواضع التلاتة الأخيرة
//
// المانع «GATES-KEYED-ON-FREE-TEXT» كان فيه ٣ مقارنات نص عربي فاضلة:
//   credit-gate.js:134  «فرد» على نوع الطرف/تصنيفه الضريبي
//   licgate.js:237      اعتماد المستند بنص «معتمد»
//   warngate.js:40      كلمة وضع البوابة «تحذير»
// كل واحدة بقت دالة في gates.js، والفحوص تحت بتغطي المسندات كلها + الحالة غير المعروفة.
//
// التشغيل: node test/gates-credit-lic-warn.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const indiv = (p) => (G && typeof G.isIndividualParty === 'function' ? G.isIndividualParty(p) : null);
const docOk = (r) => (G && typeof G.isApprovedDoc === 'function' ? G.isApprovedDoc(r) : null);
const mode = (w) => (G && typeof G.modeWord === 'function' ? G.modeWord(w) : null);
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

console.log('== credit-gate: نوع الطرف ==');
ok('credit-gate الدوال التلاتة مصدَّرة', !!G && typeof G.isIndividualParty === 'function' && typeof G.isApprovedDoc === 'function' && typeof G.modeWord === 'function');
ok('credit-gate «عميل فرد» = فرد', indiv({ type: 'عميل فرد' }) === true);
ok('credit-gate tax_class = فرد = فرد', indiv({ tax_class: 'فرد' }) === true);
ok('credit-gate «عميل مباشر» = مش فرد', indiv({ type: 'عميل مباشر' }) === false);
ok('credit-gate طرف فاضي = مش فرد (فشل مغلق على الرصيد)', indiv({}) === false && indiv(null) === false);
ok('credit-gate الفحص مش بنص حر في الملف', !/includes\('فرد'\)/.test(src('credit-gate.js')));

console.log('== licgate: اعتماد المستند ==');
ok('licgate «معتمد» = معتمد', docOk({ review: 'معتمد' }) === true);
ok('licgate «تمت الموافقة» = معتمد (نص قديم)', docOk({ review: 'تمت الموافقة' }) === true);
ok('licgate «مرفوض» = مش معتمد', docOk({ review: 'مرفوض' }) === false);
ok('licgate مستند من غير مراجعة = مش معتمد (فشل مغلق)', docOk({}) === false && docOk(null) === false);
ok('licgate الفحص مش بنص حر في الملف', !/=== 'معتمد'/.test(src('licgate.js')));

console.log('== warngate: كلمة الوضع ==');
ok('warngate «تحذير» = warn', mode('تحذير') === 'warn');
ok('warngate «منع» = block', mode('منع') === 'block');
ok('warngate «إيقاف» = off', mode('إيقاف') === 'off');
ok('warngate كلمة غير معروفة = فاضي (فشل مغلق على الوضع الافتراضي)', mode('كلام') === '' && mode('') === '');
ok('warngate الفحص مش بنص حر في الملف', !/=== 'تحذير'/.test(src('warngate.js')));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
