'use strict';
// ============================================================================
// FACE-REF-NOT-LINKED — مرجع صورة الوجه القديم لازم يكون مربوط بمستند موجود
//
// القديم (drvgate.js faceDoc): الفرع القديم كان بيرجّع {id: d.face_ref_doc} بمجرد إن
// النص غير فاضي ومعتمد — من غير أي سؤال عن المستودع. يعني لو المستند اتحذف
// (documents.deleted_at) السواق بيفضل يعدّي بوابة الإسناد على صورة مش موجودة.
// بعد: المرجع لازم يلاقي صف في documents بـdeleted_at فاضي، وإلا البوابة تقول
// «لا توجد صورة وجه معتمدة» (missing: 'face') زي السواق اللي معندوش صورة خالص.
//
//   node test/face-ref-not-linked.test.cjs
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('face-ref');
require('../schemaboot').applyOn(D.db);   // documents جدولها في schema.sql مش في تعريفات الكيانات
const h = H.harness();
const db = D.db;
const s = H.seed(D);
const DV = require('../drvgate');
const K = require('../compute');

const addDoc = (code, deleted) => db.prepare("INSERT INTO documents(code,name,mime,size,stored,section,uploaded_at,deleted_at) VALUES(?,?,?,?,?,?,?,?)")
  .run(code, 'صورة ' + code, 'image/jpeg', 10, 'doc/' + code, 'other', D.now(), deleted ? D.now() : null); D.bump();
const setFace = (driver, doc, approved) => { db.prepare('UPDATE drivers SET face_ref_doc=?, face_ref_approved=? WHERE code=?').run(doc, approved, driver); D.bump(); };   // computeAll من نسخة مخزّنة — لازم bump
const faceMissing = () => { const c = K.computeAll(); const g = DV.gate({ driver: s.driver }, c); return g.missing.indexOf('face') >= 0; };

// (١) مرجع لمستند مش موجود في المستودع أصلاً
setFace(s.driver, 'DOC-GHOST', 'مدير — 2026-12-20');
h.ok(faceMissing(), '(١) مرجع لمستند غير موجود = البوابة ترفض (face في الناقص)');

// (٢) مرجع لمستند موجود فعلاً
addDoc('DOC-ALIVE', false);
setFace(s.driver, 'DOC-ALIVE', 'مدير — 2026-12-20');
h.ok(!faceMissing(), '(٢) مرجع لمستند موجود = البوابة تعدّي (face مش في الناقص)');

// (٣) المستند اتحذف بعد الاعتماد = مرجع ميت
db.prepare('UPDATE documents SET deleted_at=? WHERE code=?').run(D.now(), 'DOC-ALIVE'); D.bump();
h.ok(faceMissing(), '(٣) مستند محذوف (deleted_at) = البوابة ترفض');

// (٤) سواق من غير مرجع خالص = زي ما هو
setFace(s.driver, null, null);
h.ok(faceMissing(), '(٤) سواق من غير مرجع = البوابة ترفض');

// (٥) مرفق معتمد من نوع «صورة» بيفضّل على الرقم القديم (السلوك القديم متكسرش)
addDoc('DOC-ALIVE2', false);
setFace(s.driver, 'DOC-GHOST', 'مدير — 2026-12-20');
db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored,review,created_at,created_by) VALUES('drivers',?,?,?,?,?,?,?)")
  .run(s.driver, 'صورة وجه', 'وجه.jpg', 'att/' + s.driver + '.jpg', 'معتمد', D.now(), 'test');
h.ok(!faceMissing(), '(٥) مرفق «صورة وجه» معتمد بيعدّي حتى لو الرقم القديم ميت');

h.done();
