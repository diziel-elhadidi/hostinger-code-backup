'use strict';
// test/ui-126-order-form-numbering.test.js — UI-126
// العيب: ترقيم أقسام فورم الطلب كان فيه تكرار: ١–١٢، بعدين «٩. المصروف» و«١٠. التأمين» تاني،
// و«١٧. مصروف الطريق» مع «١٧. البوليصة». العميل بيتلخبط والرسالة «لازم تكمل» مش بتطابق الأرقام.
// المطلوب: مفيش رقم قسم مكرر جوه الفورم.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(!/'9\. المصروف/.test(SRC), 'مفيش قسم تاني برقم ٩');
ok(!/'10\. التأمين/.test(SRC), 'مفيش قسم تاني برقم ١٠');
ok(!/'17\. مصروف الطريق/.test(SRC), 'مفيش قسم تاني برقم ١٧');
// ٣١ ديسمبر ٢٠٢٦: قسم «المصروف (نوع + مبلغ)» اتشال من فورم الطلب خلاص — مصروف الطريق بقى محسوب
// من المسافة × سعر الكيلو (إعداد) ومش حقل للعميل. الشرط الصح دلوقتي: مفيش قسم مصروف مرقّم في الفورم.
ok(!/'\s*\d+\.\s*المصروف/.test(SRC), 'قسم المصروف مابقاش في الفورم برقم — مفيش تكرار');
ok(/'التأمين على البضاعة'/.test(SRC), 'قسم التأمين بقى بلا رقم مكرر');
const a = SRC.indexOf("fld('truck_type', '4. نوع النقل *'");
const b = SRC.indexOf('insWrap);', a);
const region = a > 0 && b > a ? SRC.slice(a, b) : '';
const nums = [...region.matchAll(/'(\d{1,2})\. /g)].map(m => m[1]);
const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
ok(dup.length === 0, 'مفيش رقم قسم متكرر في الفورم', dup);
ok(nums.length >= 8, 'الأقسام المرقّمة لسه موجودة', nums.length);
console.log('\nui-126: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
