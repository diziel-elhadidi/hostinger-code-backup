'use strict';
// test/ui-121-owner-hub-escape.test.js — UI-121
// العيب: اسم السواق ورقمه ولوحة العربية واسم الطرف (بيكتبهم المستخدم بنفسه) كانوا بيتحطوا
// في innerHTML من غير escape ⇒ أي نص فيه < أو " بيتنفذ كسكريبت جوه صفحة المالك.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
// SEC-PRIV-PAGES-403 (١ يناير ٢٠٢٧): النسخة الشغالة بقت private/owner-hub/index.html بس (شيلنا نسخة public/)
for (const f of ['private/owner-hub/index.html']) {
  const SRC = fs.readFileSync(path.join(ROOT, f), 'utf8');
  ok(/const esc = \(/.test(SRC), f + ': دالة esc موجودة');
  ok(/&amp;/.test(SRC) && /&lt;/.test(SRC) && /&quot;/.test(SRC), f + ': esc بتغطي & < "');
  ok(/dashE/.test(SRC), f + ': في نسخة مُنقّاة dashE');
  ok(/dashE\(x\.driver_name\)/.test(SRC), f + ': اسم السواق بيتنضف قبل الحقن');
  ok(/dashE\(x\.driver_phone\)/.test(SRC), f + ': رقم السواق بيتنضف');
  ok(/dashE\(x\.plate\)/.test(SRC), f + ': لوحة العربية بتتنضف');
  ok(/dashE\(x\.party_name\)/.test(SRC), f + ': اسم الطرف بيتنضف');
  ok(!/\$\{dash\(x\.driver_name\)\}/.test(SRC), f + ': مفيش حقن خام لاسم السواق');
  ok(!/\$\{dash\(x\.driver_phone\)\}/.test(SRC), f + ': مفيش حقن خام لرقم السواق');
  ok(/esc\(/.test(SRC), f + ': esc مستخدمة فعلاً في القوالب');
}
console.log('\nui-121: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
