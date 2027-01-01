'use strict';
// ============================================================================
// faceref.js — مرجع صورة الوجه القديم (drivers.face_ref_doc): حيّ ولا ميت؟
//
// ٢٥ ديسمبر ٢٠٢٦ (FACE-REF-NOT-LINKED + FACE-REF-DEAD-READERS): المرجع القديم رقم مستند
// في مستودع `documents`. الكاتب الوحيد (faceapprove.js) بيتأكد إن المستند موجود وقت الكتابة،
// لكن القُرّاء كانوا بيعتبروا أي نص غير فاضي = صورة معتمدة موجودة — فمستند اتحذف بعدها
// (documents.deleted_at) بيسيب السواق بيعدّي البوابة على صورة مش موجودة.
//
// alive(): المرجع حيّ لو فيه صف في documents بـdeleted_at فاضي.
// لو جدول المستودع نفسه مش متاح، بنرجّع true (السلوك القديم) — القفل على دليل، مش على غياب جدول.
// ============================================================================
const D = require('./db');

function alive(code) {
  const c = String(code || '').trim();
  if (!c) return false;
  try { return !!D.db.prepare('SELECT 1 FROM documents WHERE code=? AND deleted_at IS NULL').get(c); }
  catch (e) { return true; }
}

module.exports = { alive };
