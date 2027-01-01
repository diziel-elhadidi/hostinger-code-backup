'use strict';
// ============================================================================
// test/INSURANCE-SURVIVES-REVIEW.test.js — ١ يناير ٢٠٢٧
//   اختار «مؤمن» ⇒ المراجعة: «Not insured (price basis "not inclusive")».
//   السبب: paintBasis كان بيفرض «غير مؤمن» ويخفي الحقل لما أساس السعر «غير شامل» —
//   **والسيرفر مابيمنعش «مؤمن» مع «غير شامل»** (بيتحقق بس إن القيمة insured/uninsured).
//   القاعدة دي كانت اختراع في الشاشة. الحارس: ins_type بيتكتب في مكان واحد بس (اختيار العميل)،
//   ومفيش أي مسار بيصفّره، وسطر الوزن في المراجعة بيظهر بالوحدة.
//   التشغيل: node test/INSURANCE-SURVIVES-REVIEW.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

const writes = src.match(/w\.ins_type\.value\s*=\s*[^;]+;/g) || [];
t('١) إسناد واحد بس لاختيار التأمين (الاسترجاع)', writes.length === 1, writes.join(' | '));
t('٢) الإسناد الوحيد بيرجّع اختيار العميل المحفوظ', /insPicked/.test(writes[0] || ''));
t('٣) مفيش فرض «غير مؤمن» من أساس السعر', !/'غير مؤمن';/.test(src) || !/v === 'غير شامل' && w\.ins_type/.test(src));
t('٤) الحقل مش بيتخفي مع أساس السعر', !/insWrap\.style\.display = v === 'غير شامل' \? 'none' : ''/.test(src));
t('٥) سطر الوزن في المراجعة بيقرا الحقلين', /const _raw = \(_isTon \? domV\('tons', tons\) : domV\('weightIn', weightIn\)\) \|\| domV\('weightIn', weightIn\) \|\| domV\('tons', tons\);/.test(src));

// طريقة الحساب تتبع الوحدة
const i = src.indexOf('const CALC_CANON = (v) => {');
const j = src.indexOf('return "بالعدد";', i) + 'return "بالعدد";'.length;
const fn = i >= 0 ? new Function('return (' + src.slice(i, j).replace('const CALC_CANON = ', '') + '})')() : null;
t('٦) CALC_CANON موجودة', !!fn);
if (fn) {
  t('٧) كيلو ⇒ بالوزن (طن)', fn('كيلو') === 'بالوزن (طن)', fn('كيلو'));
  t('٨) Kilogram ⇒ بالوزن (طن)', fn('Kilogram') === 'بالوزن (طن)', fn('Kilogram'));
  t('٩) طن ⇒ بالوزن (طن)', fn('طن') === 'بالوزن (طن)', fn('طن'));
  t('١٠) عربية ⇒ بالعدد', fn('عربية') === 'بالعدد', fn('عربية'));
}

console.log('\nINSURANCE-SURVIVES-REVIEW: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
