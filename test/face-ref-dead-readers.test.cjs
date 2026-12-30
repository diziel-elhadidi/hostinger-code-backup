'use strict';
// ============================================================================
// FACE-REF-DEAD-READERS — مرجع صورة الوجه الميت في التلات قُرّاء التانيين
//
// بعد ما drvgate اتصلّح (FACE-REF-NOT-LINKED)، فضل تلات قُرّاء بيعتبروا أي
// `drivers.face_ref_doc` نصه غير فاضي = صورة معتمدة موجودة، من غير أي سؤال عن المستودع:
//   · assigngate.js faceCheck()  — بوابة إسناد السواق للنقلات
//   · datagaps.js build()        — قايمة «بيانات ناقصة»
//   · entrypermits.js checks()   — تحذيرات تصريح الدخول
// بعد: التلاتة بيسألوا faceref.alive() — مرجع لمستند محذوف/غير موجود = «لا صورة وجه معتمدة»،
// ومستند حي = زي الأول بالحرف. جدول المستودع نفسه مش متاح = السلوك القديم (القفل على دليل).
//
//   node test/face-ref-dead-readers.test.cjs
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('face-dead-readers');
require('../schemaboot').applyOn(D.db);   // documents في schema.sql
const h = H.harness();
const db = D.db;
const s = H.seed(D);
const K = require('../compute');
const AG = require('../assigngate');
const DG = require('../datagaps');
const EP = require('../entrypermits');

const addDoc = (code, deleted) => { db.prepare("INSERT INTO documents(code,name,mime,size,stored,section,uploaded_at,deleted_at) VALUES(?,?,?,?,?,?,?,?)")
  .run(code, 'صورة ' + code, 'image/jpeg', 10, 'doc/' + code, 'other', D.now(), deleted ? D.now() : null); D.bump(); };
const setFace = (doc, approved) => { db.prepare('UPDATE drivers SET face_ref_doc=?, face_ref_approved=? WHERE code=?').run(doc, approved, s.driver); D.bump(); };
const drv = () => K.computeAll().maps.drv.get(s.driver);

// ---------- (١) مرجع لمستند غير موجود: التلاتة لازم يشتكوا
setFace('DOC-GHOST', 'مدير — 2026-12-20');
h.ok(AG.faceCheck(drv(), null, false).ok === false, '(١) assigngate.faceCheck: مرجع ميت = مش معتمدة');
h.ok(AG.faceCheck(drv(), null, false).code === 'missing', '(١) assigngate: الحكم «missing» مش «pending»');
const g1 = DG.build(K.computeAll());
const row1 = (g1.drivers || []).find((r) => r.code === s.driver) || null;
h.ok(!!row1 && (row1.missing || []).indexOf('face') >= 0, '(١) datagaps: السواق في القايمة وناقصه face');
const e1 = EP.checks(s.op, K.computeAll());
h.ok((e1.warnings || []).some((w) => /صورة وجه/.test(w)), '(١) entrypermits: تحذير صورة الوجه موجود');

// ---------- (٢) مستند حي: التلاتة يعدّوا
addDoc('DOC-ALIVE', false);
setFace('DOC-ALIVE', 'مدير — 2026-12-20');
h.ok(AG.faceCheck(drv(), null, false).ok === true, '(٢) assigngate: مرجع حي = معتمدة');
const g2 = DG.build(K.computeAll());
const row2 = (g2.drivers || []).find((r) => r.code === s.driver) || null;
h.ok(!row2 || (row2.missing || []).indexOf('face') < 0, '(٢) datagaps: face مش في الناقص');
const e2 = EP.checks(s.op, K.computeAll());
h.ok(!(e2.warnings || []).some((w) => /صورة وجه/.test(w)), '(٢) entrypermits: مفيش تحذير صورة وجه');

// ---------- (٣) المستند اتحذف بعد الاعتماد: التلاتة يشتكوا تاني
db.prepare('UPDATE documents SET deleted_at=? WHERE code=?').run(D.now(), 'DOC-ALIVE'); D.bump();
h.ok(AG.faceCheck(drv(), null, false).ok === false, '(٣) assigngate: مستند محذوف = مش معتمدة');
const g3 = DG.build(K.computeAll());
const row3 = (g3.drivers || []).find((r) => r.code === s.driver) || null;
h.ok(!!row3 && (row3.missing || []).indexOf('face') >= 0, '(٣) datagaps: face رجع في الناقص');
const e3 = EP.checks(s.op, K.computeAll());
h.ok((e3.warnings || []).some((w) => /صورة وجه/.test(w)), '(٣) entrypermits: التحذير رجع');

// ---------- (٤) سواق من غير مرجع خالص: زي ما هو
setFace(null, null);
h.ok(AG.faceCheck(drv(), null, false).ok === false, '(٤) سواق من غير مرجع = مش معتمدة (زي الأول)');

// ---------- (٥) مرفق معتمد من نوع «صورة» بيفضّل على الرقم القديم (مفيش كسر للسلوك القديم)
addDoc('DOC-ALIVE2', false);
setFace('DOC-GHOST', 'مدير — 2026-12-20');
db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored,review,created_at,created_by) VALUES('drivers',?,?,?,?,?,?,?)")
  .run(s.driver, 'صورة وجه', 'وجه.jpg', 'att/' + s.driver + '.jpg', 'معتمد', D.now(), 'test');
h.ok(AG.faceCheck(drv(), { id: 1, kind: 'صورة وجه', stored: 'att/x.jpg' }, true).ok === true, '(٥) مرفق معتمد = معتمدة حتى لو الرقم القديم ميت');

h.done();
