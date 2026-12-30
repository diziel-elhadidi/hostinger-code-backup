'use strict';
// schemafail.js — SILENT-CATCH-MASKS-SCHEMA (2026-12-25)
//
// العيب: كتير من القراءات بتعمل `try { SELECT ... } catch (e) { return null; }`.
// لو الجدول أو العمود مش موجود (سكيما ناقصة)، الكود مش بيرمي ولا بيسجّل: بيرجّع
// `null` أو `[]` أو `0`، واللي بيقراها بيفهمها «مفيش صف» بدل «السكيما مكسورة».
// يعني قاعدة جديدة ناقصة عمود كانت بتشتغل بقيم فاضية بدل ما تقول إنها ناقصة.
//
// الحل هنا: `warn()` بتسجّل خطأ السكيما بصوت عالي (سطر `[schema-fail]` على stderr)
// وبترجع `true` لو ده خطأ سكيما. أي خطأ تاني (تكرار، قفل قاعدة) مبيتغيّرش سلوكه.
// القيمة المرجّعة للقارئ **مش** بتتغير: اللي كان بيرجّع null لسه بيرجّع null —
// اللي بيتغير إنه مبقاش صامت.
function isSchema(e) {
  const m = String((e && e.message) || e || '');
  return /no such table|no such column|has no column named|no such index|duplicate column name/i.test(m);
}

function warn(e, where) {
  if (!isSchema(e)) return false;
  const w = where || '?';
  console.error('[schema-fail] ' + w + ': ' + String((e && e.message) || e));
  return true;
}

module.exports = { isSchema, warn };
