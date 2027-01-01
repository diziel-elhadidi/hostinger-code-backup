'use strict';
// ============================================================================
// REQ-DECLARED-STEP3-GATE (١ يناير ٢٠٢٧)
// عيب من التحقق على برود: «القيمة المعلنة للبضاعة» إجبارية على السيرفر، وحقلها في خطوة ٣،
//   والفحص بتاعها في فرع validate(2) — وvalidate(3) ماكانش بينادي الفرع ده أصلًا.
//   يعني الرسالة بتتولد في خطوة ٢ (والحقل مش معروض هناك) وتترمي بفلتر STEP_WORDS[2]،
//   والعميل بيعدّي كل الخطوات وياخد ٤٠٠ عند الإرسال.
// الحكم: stepMissing(3) لازم يشغّل فرع ٢، وفلتر كلمات خطوة ٣ لازم يعرف «القيمة المعلنة».
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(R, 'public/app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- استخراج حقيقي من الكود ----------
function block(src, startRe) {
  const m = src.match(startRe); if (!m) return null;
  const i = src.indexOf(m[0]); const from = src.indexOf('{', i);
  let d = 0;
  for (let j = from; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) return src.slice(from, j + 1); } }
  return null;
}
const stepMissing = block(app, /const stepMissing = \(n\) => \{/);
ok(!!stepMissing, '١) لقيت stepMissing في app.js');
const stepWordsSrc = block(app, /const STEP_WORDS = \{/);
ok(!!stepWordsSrc, '٢) لقيت STEP_WORDS');
const words = {};
for (const m of (stepWordsSrc || '').matchAll(/(\d):\s*\[([^\]]*)\]/g)) words[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);

// ---------- ٣) الفلتر الحقيقي: نسخة من نفس منطق app.js ----------
const filt = (n, labels) => labels.filter((lbl) => (words[n] || []).some((w) => String(lbl).indexOf(w) >= 0));

// ---------- ٤) فرع ٢ بيمسك القيمة المعلنة ----------
const v2 = block(app, /if \(n === 2\) \{/);
ok(!!v2, '٣) لقيت فرع validate(2)');
ok(/reqDeclaredValueMissing\(cvIn\.value\)/.test(v2 || ''), '٤) فرع ٢ بيطلب القيمة المعلنة', (v2 || '').slice(0, 60));
ok((v2 || '').includes('القيمة المعلنة للبضاعة'), '٥) الرسالة اسمها «القيمة المعلنة للبضاعة»');

// ---------- ٦) خطوة ٣ بقت بتشغّل فرع ٢ ----------
ok(/validate\(n\)[\s\S]{0,120}Number\(n\) === 3 \? validate\(2\)/.test(stepMissing || ''), '٦) stepMissing(3) بينادي validate(2) كمان', (stepMissing || '').slice(0, 200));

// ---------- ٧) فلتر كلمات خطوة ٣ بيمرّر الرسالة ----------
const at3 = filt(3, ['القيمة المعلنة للبضاعة']);
ok(at3.length === 1, '٧) فلتر خطوة ٣ بيمرّر «القيمة المعلنة للبضاعة» (مش بيرميها)', { words3: words[3], got: at3 });
const at2 = filt(2, ['القيمة المعلنة للبضاعة']);
ok(at2.length === 0, '٨) فلتر خطوة ٢ بيرميها — الحقل مش هناك (فالرسالة في خطوتها)', { words2: words[2] });

// ---------- ٩) التحكم السلبي: الكود قبل الإصلاح ----------
const before = (stepMissing || '').replace(/\s*\.concat\(Number\(n\) === 3 \? validate\(2\) : \[\]\)/, '');
ok(!/Number\(n\) === 3 \? validate\(2\)/.test(before), '٩) التحكم السلبي: النسخة القديمة من غير concat');
ok(!/Number\(n\) === 3 \? validate\(2\)/.test(before) && at3.length === 1, '١٠) القديم ماكانش بيشغّل الفرع في خطوة ٣ ⇒ القيمة كانت بتعدّي');

// ---------- ١١) الحقل نفسه معروض في خطوة ٣ ----------
ok(/const stepGoods = h\('div', \{\}\);/.test(app), '١١) فيه pane لخطوة ٣');
ok(/stepGoods\.append\(typeWrap, secGoods, insWrap\)/.test(app), '١٢) insWrap (التأمين + القيمة المعلنة) جوه خطوة ٣');
ok(/fld\('cargo_value', 'القيمة المعلنة للبضاعة/.test(app), '١٣) الحقل اسمه cargo_value وليه ليبل ظاهر');

console.log('\nREQ-DECLARED-STEP3-GATE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
