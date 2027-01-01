'use strict';
// ============================================================================
// test/CHANGING-UNIT-KEEPS-INSURANCE.test.js — ١ يناير ٢٠٢٧
//   المستخدم اختار «Insured» ⇒ غيّر الوحدة/نوع الشاحنة ⇒ رجع خطوة ٣ لقى «غير مؤمن».
//   الاختيار كان عايش في الـDOM بس، وأي إعادة بناء للفورم بتفقد القيمة ⇒ تغيير صامت
//   في تغطية تأمين. الحارس: الاختيار في الموديل وبيترجع، والتبديل بقاعدة معلنة بس.
//   التشغيل: node test/CHANGING-UNIT-KEEPS-INSURANCE.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 220) : ''))); };

t('١) فيه موديل لاختيار التأمين (insPicked)', /let insPicked = '';/.test(src));
t('٢) الاختيار بيتسجل عند التغيير', /w\.ins_type\.addEventListener\('change', insKeep\)/.test(src));
t('٣) الاختيار بيترجع لو الحقل اتفضّى', /else if \(w\.ins_type && insPicked\) w\.ins_type\.value = insPicked;/.test(src));
t('٤) الاسترجاع بعد كل إعادة رسم', /_restoreFields\(_keep\);\s*\/\/[^\n]*\n\s*insKeep\(\);/.test(src));
t('٥) مفيش إسناد لـins_type غير في الاسترجاع وقاعدة أساس السعر', (src.match(/w\.ins_type\.value\s*=/g) || []).length === 2, String((src.match(/w\.ins_type\.value\s*=/g) || []).length));
t('٦) قاعدة «غير شامل» لسه معلنة (سطر للمستخدم)', /أساس السعر «غير شامل» ⇒ التأمين على البضاعة غير متاح/.test(src));

// REEFER-TEMP-ASKED-LATE
t('٧) درجة الحرارة بوابة في الخطوة نفسها', /مبردة\|براد\|تبريد\|reefer/.test(src) && /miss\.push\('درجة الحرارة المطلوبة'\)/.test(src));

// INSURANCE-NOT-ON-ORDER-PAGE
t('٨) صفحة الطلب بتعرض التأمين', /row\('التأمين',/.test(src));
t('٩) صفحة الطلب بتعرض قيمة الشحنة المعلنة', /قيمة الشحنة المعلنة/.test(src));

console.log('\nCHANGING-UNIT-KEEPS-INSURANCE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
