'use strict';
// ============================================================================
// test/REQ-DECLARED-REQ-38-NEXT-GATE.test.js — ١ يناير ٢٠٢٧
// البند: «القيمة المعلنة للبضاعة» إجبارية على **كل** طلب — السيرفر بيرفض الطلب من غيرها
//   (portal.js:2864)، وفورم الويب كان بيطلبها بس لما «مؤمن» + «أساس السعر ≠ غير شامل»،
//   فالعميل كان بيكمّل كل الخطوات وياخد ٤٠٠ في الآخر.
// الإصلاح (واجهة بس، صفر تغيير على السيرفر): حكم واحد `reqDeclaredValueMissing` بيستخدمه
//   شرط «التالي» وحارس زر الإرسال، والرسالة المضلّلة «قبل ما الطلب يروح للتسعير» اتشالت
//   من حقل التأمين، وحقل القيمة بقى عليه نص مطابق لكلام السيرفر.
// التيست بيقرا الدالة **من الملف اللي بيتنفّذ في المتصفح** وينفّذها — مش نسخة منها هنا.
//   node test/REQ-DECLARED-REQ-38-NEXT-GATE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

// ---- ١) الدالة الحقيقية من الملف ----
const m = APP.match(/const reqDeclaredValueMissing = (\(raw\)[^;]*;)/);
ok(!!m, '١) الفورم فيه حكم واحد للقيمة المعلنة (reqDeclaredValueMissing)', m ? '' : 'مش موجود');
let missing = null;
if (m) { try { missing = new Function('return (' + m[1].replace(/;$/, '') + ');')(); } catch (e) { ok(false, '١) الدالة اتقرأت وتنفّذت', e.message); } }
if (missing) {
  ok(missing('') === true, '٢) فاضي ⇒ ناقص');
  ok(missing('   ') === true, '٢) مسافات ⇒ ناقص');
  ok(missing(null) === true, '٢) null ⇒ ناقص');
  ok(missing('0') === true, '٢) صفر ⇒ ناقص (مش قيمة معلنة)');
  ok(missing('0.0') === true, '٢) ٠٫٠ ⇒ ناقص');
  ok(missing('abc') === true, '٢) نص مش رقم ⇒ ناقص');
  ok(missing('-5000') === true, '٢) سالب ⇒ ناقص');
  ok(missing('50000') === false, '٣) رقم موجب ⇒ تمام');
  ok(missing('50,000') === false, '٣) بفاصلة ⇒ تمام');
  ok(missing('٥٠٠٠٠') === false, '٣) أرقام عربية ⇒ تمام');
  ok(missing('250000.5') === false, '٣) عشري ⇒ تمام');
}

// ---- ٤) شرط «التالي» في الخطوة ٢ بيستخدمه من غير شرط «مؤمن» ----
const gateBlock = (APP.match(/if \(n === 2\) \{([\s\S]*?)\n    \}/) || [])[1] || '';
ok(!!gateBlock, '٤) بلوك شرط «التالي» للخطوة ٢ موجود', gateBlock.slice(0, 80));
ok(/reqDeclaredValueMissing\(cvIn\.value\)/.test(gateBlock), '٤) شرط «التالي» بيطلب القيمة المعلنة', gateBlock.slice(0, 200));
ok(!/ins_type\.value === 'مؤمن' && !insOk\(\)/.test(gateBlock), '٤) مابقاش مربوط بحالة «مؤمن»');
ok(!/basisSel\.value\) !== 'غير شامل'\) \{ if \(!w\.ins_type\.value\) miss\.push\('التأمين على البضاعة'\); else if/.test(gateBlock), '٤) القيمة مش جوه شرط «أساس السعر»');

// ---- ٥) حارس زر الإرسال في خطوة السداد بيستخدم نفس الحكم ----
const whyBlock = (APP.match(/const insWhy = \(\) => \{([\s\S]*?)\n  \};/) || [])[1] || '';
ok(!!whyBlock, '٥) حارس زر الإرسال موجود');
ok(/reqDeclaredValueMissing\(cvIn\.value\)/.test(whyBlock), '٥) حارس الإرسال بيطلب القيمة المعلنة في كل الحالات', whyBlock.slice(0, 200));
ok(!/ins_type\.value === 'مؤمن' && !\(Number/.test(whyBlock), '٥) مابقاش «مؤمن» بس');

// ---- ٦) الرسالة المضلّلة اتشالت، والنص الصح اتحط على الحقل الصح ----
ok(!/لازم تحدد قبل ما الطلب يروح للتسعير\./.test(APP), '٦) جملة «قبل ما الطلب يروح للتسعير» اتشالت من الفورم');
ok(/fld\('cargo_value', 'القيمة المعلنة للبضاعة \(ج\.م\) \*', cvIn, false, 'اكتب القيمة المعلنة للبضاعة قبل إرسال الطلب\.'\)/.test(APP), '٦) حقل القيمة عليه «اكتب القيمة المعلنة للبضاعة قبل إرسال الطلب»');
ok(/fld\('ins_type', 'التأمين على البضاعة \*', sel\(\['مؤمن', 'غير مؤمن'\], '— اختار —'\)\)/.test(APP), '٦) حقل التأمين من غير الجملة المضلّلة');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
