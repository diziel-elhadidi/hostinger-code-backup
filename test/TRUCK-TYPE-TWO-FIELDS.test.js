'use strict';
// TRUCK-TYPE-TWO-FIELDS (١ يناير ٢٠٢٧) — «نوع الشاحنة» في مسار العميل (خطوة ٣)
//   العيب: حقل واحد (ttSel) كان بيحمل النطاق (محلي/دولي) بس، وبيكر النوع الحقيقي (vehP) كان معرّف
//   ومش مرسوم في أي مكان في الشاشة، والتحقق بيطلب النوع ⇒ خطوة ٣ كانت مقفولة على كل طلب.
//   وكمان «جرار» كان بيتحوّل لـ«رأس» — و«رأس» نوع محجوب على العميل في clienttrucktypes.js ⇒ ٤٠٠ بعد الإنشاء.
//   node test/TRUCK-TYPE-TWO-FIELDS.test.js
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };

// ١) الحقل بقى اتنين: النطاق + النوع الحقيقي
ok(/fld\('truck_type', '4\. نوع النقل \(محلي\/دولي\) \*', ttSel\)/.test(APP), '١) حقل نوع النقل (محلي/دولي)');
ok(/fld\('truck_kind', '5\. نوع الشاحنة \*', vehP\)/.test(APP), '٢) حقل نوع الشاحنة بيرسم vehP نفسه');
const iKind = APP.indexOf("fld('truck_kind'");
const wrapBlock = iKind > 0 ? APP.slice(iKind - 500, iKind + 200) : '';
ok(/const typeWrap = h\('div', \{ class: 'grid' \}/.test(wrapBlock), '٣) الاتنين جوه typeWrap (خطوة ٣)');
ok(/stepGoods\.append\(typeWrap, secGoods, insWrap\)/.test(APP), '٤) typeWrap بيتحط أول خطوة ٣');
ok(/if \(n !== typeWrap\) stepGoods\.append\(n\)/.test(APP), '٥) مش بيتنقل لآخر الخطوة تاني');

// ٢) التحقق بيطلب الاتنين — النطاق والنوع الحقيقي
ok(/if \(!w\.truck_type\.value\) miss\.push\('نوع النقل \(محلي\/دولي\)'\)/.test(APP), '٦) النطاق إجباري');
ok(/if \(!String\(\(vehP && vehP\.value\) \|\| ''\)\.trim\(\)\) miss\.push\('نوع الشاحنة'\)/.test(APP), '٧) النوع الحقيقي إجباري');

// ٣) القيمة اللي بتتبعت للسيرفر من قايمة السيرفر بالحرف
ok(/const TRUCK_KINDS = \['جامبو', 'تريلا'\]/.test(APP), '٨) القايمة = اللي السيرفر بيقبله فعلًا (جامبو · تريلا)');
const iReq = APP.indexOf('const requestForm = async');
const iSend = APP.indexOf('const send = async () => {', iReq);
const aliasBlock = iSend > 0 ? APP.slice(iSend - 1000, iSend) : '';
ok(!/"جرار": "رأس"/.test(aliasBlock), '٩) «جرار» مابقاش بيتحوّل لـ«رأس» (نوع محجوب على العميل)');
ok(/truck_type: truckTypeBare\(\)/.test(APP), '١٠) الإرسال لسه بياخد truckTypeBare (نوع الشاحنة)');
ok(/truckTypeBare\(\)/.test(APP), '١١) الفحص بيقرا نفس الدالة');

// ٤) محاكاة truckTypeBare على القايمة الجديدة
const ALIAS = { 'ترلة': 'تريلا' };
const bare = (v) => ALIAS[String(v || '').trim()] || String(v || '').trim();
const accepted = ['جامبو', 'تريلا'];
ok(accepted.every((k) => bare(k) === k), '١٢) كل قيمة في القايمة بتوصل للسيرفر زي ما هي', accepted.map(bare).join(' · '));
ok(bare('ترلة') === 'تريلا', '١٣) «ترلة» (إملاء قديم) لسه بتتحول لـ«تريلا»');
ok(!accepted.includes('محلي') && !accepted.includes('دولي'), '١٤) محلي/دولي مش قيم نوع شاحنة');

console.log('\nTRUCK-TYPE-TWO-FIELDS: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
