'use strict';
// ============================================================================
// test/INSURANCE-SELECTION-LOST.test.js — ١ يناير ٢٠٢٧
//   العميل اختار «Insured» والمراجعة قالت «Not insured».
//   السبب: أساس السعر «غير شامل» بيفرض «غير مؤمن» ويخفي الحقل **من غير إعلان**
//   (paintBasis)، فاختيار العميل بيتبدّل بصمت.
//   الحارس: التبديل يفضل (قاعدة المنتج) بس يبقى معلن — سطر عند أساس السعر،
//   والمراجعة تقول إن السبب أساس السعر. ومفيش مكان تاني بيصفّر ins_type.
//   التشغيل: node test/INSURANCE-SELECTION-LOST.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 200) : ''))); };

t('١) فيه سطر بيعلن إن أساس السعر شال التأمين', /أساس السعر «غير شامل» ⇒ التأمين على البضاعة غير متاح/.test(src));
t('٢) السطر بيظهر مع أساس السعر (نفس عنصر paintBasis)', /insBasisNote\.style\.display = v === 'غير شامل' \? 'block' : 'none'/.test(src));
t('٣) السطر مركّب تحت حقل أساس السعر', /basisSel, insBasisNote/.test(src));
t('٤) المراجعة بتقول السبب مش بتدّعي إنه اختيار العميل', /أساس السعر «غير شامل»\)/.test(src) && /_insBasis \? trf\('\{v\} \(أساس السعر/.test(src));
t('٥) مفيش تبديل صامت: إسنادان بس — قاعدة أساس السعر + استرجاع الاختيار المحفوظ', (() => {
  const all = src.match(/w\.ins_type\.value\s*=\s*[^;]+;/g) || [];
  return all.length === 2 && all.some((x) => /insPicked/.test(x)) && all.some((x) => /'غير مؤمن'/.test(x));
})());
t('٦) الـbody بيبعت insured لما الاختيار «مؤمن»', /\(\/\^\(مؤمن\|insured/.test(src) || /_ins\b/.test(src));
t('٧) ins_type ليه name فبيتحفظ مع إعادة الرسم', /if \(!c\.name\) c\.name = k;/.test(src));

console.log('\nINSURANCE-SELECTION-LOST: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
