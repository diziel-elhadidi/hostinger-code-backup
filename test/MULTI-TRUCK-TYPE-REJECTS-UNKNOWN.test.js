'use strict';
// ============================================================================
// test/MULTI-TRUCK-TYPE-REJECTS-UNKNOWN.test.js — ١ يناير ٢٠٢٧
//   في «طلبات متعددة»: كتابة «Flatbed trailer» في نوع الشاحنة ⇒ الإرسال بيسكت تمامًا
//   (٣ محاولات، مفيش توست ولا رسالة ولا تنقّل)، و«تريلا» ⇒ الطلب بيتعمل فورًا.
//   السبب: الخانة كانت **نص حر**، والقيمة الغريبة بتترفض في السيرفر (typeGuard) بصمت.
//   الحارس: الخانة قايمة من مصدر السيرفر · مفيش نص حر · والقيمة الغريبة بتتعرض برسالة.
//   التشغيل: node test/MULTI-TRUCK-TYPE-REJECTS-UNKNOWN.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const TU = require(path.join(__dirname, '..', 'truckunit.js'));
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

const cStart = src.indexOf('async function contractForm(kind)');
const cBody = cStart >= 0 ? src.slice(cStart, src.indexOf('function ctrPrintCss()', cStart)) : '';
t('١) contractForm موجودة', !!cBody);

t('٢) نوع الشاحنة بقى قايمة مش نص حر', /const truckTypeC = h\('div', \{ class: 'field' \}, h\('label', \{\}, 'نوع الشاحنات \*'\),\s*h\('select'/.test(cBody));
t('٣) القايمة من مصدر السيرفر', /L\.truck_type_allowed/.test(cBody));
t('٤) احتياطي الأنواع المعتمدة التلاتة', /\['جامبو', 'تريلا', 'جرار'\]/.test(cBody));
t('٥) مفتاح الإرسال مربوط بالـselect', /f\.truck_type = truckTypeC\.querySelector\('select'\)/.test(cBody));
t('٦) الخانة النصية القديمة اتشالت', !/row\('truck_type', 'نوع الشاحنات \*', 'مثال/.test(cBody));
t('٧) قيمة مش معروفة ⇒ رسالة فيها المتاح', /trf\('النوع «\{t\}» مش معروف — الأنواع المتاحة: \{l\}', \{ t: b\.truck_type, l: _ttList\.join/.test(cBody));
t('٨) الرسالة بتطلع كمان كتوست (مش في الحقل بس)', /toast\(err\.textContent, true\)/.test(cBody));
t('٩) النوع الفاضي بيتوقف برسالة', /اختار نوع الشاحنات — إجباري/.test(cBody));
t('١٠) كل قيمة في القايمة الاحتياطية مقبولة من السيرفر', ['جامبو', 'تريلا', 'جرار'].every((x) => TU.typeGuard(x).ok));

console.log('\nMULTI-TRUCK-TYPE-REJECTS-UNKNOWN: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
