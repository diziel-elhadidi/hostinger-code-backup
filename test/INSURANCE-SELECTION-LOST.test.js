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

// INSURANCE-SURVIVES-REVIEW (١ يناير ٢٠٢٧): السطر التحذيري اتشال مع الفرض نفسه — بقى اختيار العميل
//   هو المصدر الوحيد، ومفيش قاعدة شاشة بتلغي التأمين.
t('١) مفيش فرض «غير مؤمن» من أساس السعر', !/v === 'غير شامل' && w\.ins_type/.test(src));
t('٢) مفيش سطر تحذيري معلّق على أساس السعر', !/insBasisNote/.test(src));
t('٣) اختيار العميل بيتحفظ في الموديل', /let insPicked/.test(src) && /insKeep\(\)/.test(src));
// INSURANCE-SURVIVES-REVIEW (١ يناير ٢٠٢٧): سطر «أساس السعر «غير شامل»» اتشال مع الفرض نفسه،
//   فالبند بقى بيتأكد إن المراجعة بتقرا اختيار العميل من الموديل (مش من DOM مش مركّب) — نفس مصدر الجسم.
t('٤) المراجعة بتقرا التأمين من الموديل (نفس مصدر الجسم)', /const _insV = String\(insPicked \|\| \(w\.ins_type && domV\('ins_type', w\.ins_type\)\) \|\| ''\)/.test(src));
t('٥) مفيش تبديل صامت: إسناد واحد بس — استرجاع اختيار العميل', (() => {
  const all = src.match(/w\.ins_type\.value\s*=\s*[^;]+;/g) || [];
  return all.length === 1 && /insPicked/.test(all[0] || '');
})());
t('٦) الـbody بيبعت insured لما الاختيار «مؤمن»', /\(\/\^\(مؤمن\|insured/.test(src) || /_ins\b/.test(src));
t('٧) ins_type ليه name فبيتحفظ مع إعادة الرسم', /if \(!c\.name\) c\.name = k;/.test(src));

console.log('\nINSURANCE-SELECTION-LOST: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
