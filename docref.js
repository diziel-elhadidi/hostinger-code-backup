'use strict';
// docref.js — 2026-12-22 (أمر main): مرجع المستند لازم يتحل لصف حقيقي في مستودع المستندات.
// أي خطأ في الاستعلام (عمود ناقص، جدول مش موجود، انحراف مخطط) = «مش موجود» — مش «مقبول».
// الحارس اللي بيرجع «مقبول» لما الاستعلام يفشل مش حارس؛ ده اللي اتصلح في faceapprove وdrvgate وassigngate.

function docRefExists(code) {
  const ref = String(code == null ? '' : code).trim();
  if (!ref) return false;
  try {
    const D = require('./db');   // lazy: الاختبارات بتستبدل ./db في require.cache بعد التحميل
    return !!D.db.prepare('SELECT 1 FROM documents WHERE code=? AND deleted_at IS NULL').get(ref);
  } catch (e) { return false; }
}

module.exports = { docRefExists };
