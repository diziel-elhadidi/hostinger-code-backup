'use strict';
// ============================================================================
// test/INSURANCE-IN-POST-BODY.test.js — ١ يناير ٢٠٢٧
//   المراجعة: «Insurance: Insured» ⇒ بعد الإرسال: «Insurance: Not set».
//   السبب: جسم الإرسال بيقرا التأمين من الـDOM، والمعالج بيركّب الخطوة النشطة بس —
//   فحقل التأمين (خطوة ٣) مش في الصفحة وقت الإرسال (خطوة ٦) ⇒ القراءة فاضية ⇒ uninsured.
//   الحارس بياخد التعبير من الكود ويشغّله على حالات حقيقية.
//   التشغيل: node test/INSURANCE-IN-POST-BODY.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

const m = src.match(/\{ const _ins = String\(([\s\S]*?)\)\.trim\(\)\.toLowerCase\(\);\s*\n\s*b\.ins_type = \(([^\n]+)\) \? 'insured' : 'uninsured'; \}/);
t('١) حساب ins_type موجود في جسم الإرسال', !!m);
if (m) {
  const build = new Function('insPicked', 'domV', 'w', 'const _ins = String(' + m[1] + ').trim().toLowerCase(); return (' + m[2] + ') ? "insured" : "uninsured";');
  t('٢) المختار «مؤمن» في الموديل ⇒ insured (حتى لو الـDOM فاضي)', build('مؤمن', () => '', {}) === 'insured', build('مؤمن', () => '', {}));
  t('٣) المختار «Insured» (واجهة إنجليزية) ⇒ insured', build('Insured', () => '', {}) === 'insured');
  t('٤) المختار «غير مؤمن» ⇒ uninsured', build('غير مؤمن', () => '', {}) === 'uninsured');
  t('٥) المختار «Uninsured» ⇒ uninsured', build('Uninsured', () => '', {}) === 'uninsured');
  t('٦) مفيش اختيار ⇒ uninsured', build('', () => '', {}) === 'uninsured');
  t('٧) الموديل أولًا على الـDOM', build('مؤمن', () => 'غير مؤمن', {}) === 'insured');
  t('٨) لو الموديل فاضي بيرجع للـDOM', build('', () => 'مؤمن', {}) === 'insured');
}
t('٩) المراجعة بتقرا من نفس المصدر', /const _insV = String\(insPicked \|\| \(w\.ins_type && domV\('ins_type', w\.ins_type\)\) \|\| ''\)/.test(src));
t('١٠) القيمة المتبعتة إنجليزي (insured/uninsured)', /'insured' : 'uninsured'/.test(src));

console.log('\nINSURANCE-IN-POST-BODY: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
