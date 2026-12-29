'use strict';
// test/wizard-desc-not-truck-type.test.js — WIZ-DESC-NOT-TYPE (٢٩ ديسمبر ٢٠٢٦)
// «وصف الشاحنة» مينفعش يبقى فاضي ولا نفس نوع الشاحنة (تريلا/ترلة/جامبو…) بعد التطبيع.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const a = SRC.indexOf('const DESC_NORM =');
const b = SRC.indexOf('const validate = (n) => {');
const src = a > -1 && b > a ? SRC.slice(a, b) : '';
ok(!!src, 'WIZ-DESC-NOT-TYPE: لقيت الدوال');

let build = null;
try { build = new Function('w', 'vehP', src + '\nreturn descIsTypeOnly;'); } catch (e) { }
ok(typeof build === 'function', 'WIZ-DESC-NOT-TYPE: الدوال اتبنت');

const check = (desc, type) => { try { return build({ truck_desc: { value: desc }, truck_type: { value: 'محلي \u203a ' + type } }, { value: type })(); } catch (e) { return 'ERR'; } };
if (typeof build === 'function') {
  ok(check('تريلا', 'ترلة') === true, 'WIZ-DESC-NOT-TYPE: «تريلا» مع نوع «ترلة» = مرفوض');
  ok(check('ترلة', 'ترلة') === true, 'WIZ-DESC-NOT-TYPE: نفس الكلمة بالحرف = مرفوض');
  ok(check(' تريلا ', 'ترلة') === true, 'WIZ-DESC-NOT-TYPE: بمسافات زيادة = مرفوض');
  ok(check('تريلا ستارة', 'ترلة') === false, 'WIZ-DESC-NOT-TYPE: «تريلا ستارة» مقبول');
  ok(check('تريلا 12 متر', 'ترلة') === false, 'WIZ-DESC-NOT-TYPE: «تريلا 12 متر» مقبول');
  ok(check('جامبو', 'ترلة') === false, 'WIZ-DESC-NOT-TYPE: وصف مختلف عن النوع مقبول');
  ok(check('', 'ترلة') === false, 'WIZ-DESC-NOT-TYPE: الفاضي بيتحسب في فحص تاني (مش هنا)');
  ok(check('تريلا', 'تريلا') === true, 'WIZ-DESC-NOT-TYPE: نوع «تريلا» كذلك مرفوض');
}

// الفحص متوصل في validate ورسالته بتقول المطلوب
ok(/else if \(descIsTypeOnly\(\)\) miss\.push\('وصف الشاحنة \(اكتب وصف فعلي للعربية أو الحمولة — مش نفس نوع الشاحنة\)'\)/.test(SRC), 'WIZ-DESC-NOT-TYPE: الفحص متوصل في validate برسالة واضحة');
ok(/if \(!w\.truck_desc\.value\.trim\(\)\) miss\.push\('وصف الشاحنة'\)/.test(SRC), 'WIZ-DESC-NOT-TYPE: الفاضي لسه بيتفحص');

console.log('\nwizard-desc-not-truck-type: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
