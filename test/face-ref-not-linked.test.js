'use strict';
// test/face-ref-not-linked.test.js — FACE-REF-NOT-LINKED
//
// البند: «صورة وجه معتمدة ومش مربوطة بصف السواق — عيب ربط مش امتثال».
// العيب: الاعتماد من شاشة صور الوجه بيكتب drivers.face_ref_doc/face_ref_approved، لكن
// الصورة اللي بتتعتمد من «مستندات السواق» (attachments.review='معتمد') عمرها ما بتوصل للصف —
// فبوابة الوجه ونسبة التوثيق بيقولوا «مفيش صورة معتمدة» وهي معتمدة فعلًا.
//
// الإصلاح: linkApprovedFaces() بتزامن الصف من المرفق المعتمد.
const H = require('./_evharness').boot('faceref');
const FA = require('../faceapprove');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

H.ins('drivers', { code: 'DRV-F1', name: 'سواق صورة', status: 'نشط' });
H.ins('drivers', { code: 'DRV-F2', name: 'سواق بلا صورة', status: 'نشط' });

const att = H.ins('attachments', { entity: 'drivers', ref_code: 'DRV-F1', kind: 'صورة', name: 'face.jpg', stored: 'x', review: 'معتمد', review_by: 'admin', review_at: '2026-12-24T10:00:00Z', created_at: new Date().toISOString() });
H.ins('attachments', { entity: 'drivers', ref_code: 'DRV-F2', kind: 'صورة', name: 'face2.jpg', stored: 'y', review: '', created_at: new Date().toISOString() });

const before = H.db.prepare("SELECT face_ref_doc, face_ref_approved FROM drivers WHERE code='DRV-F1'").get() || {};
ok(!before.face_ref_doc, '١) قبل الإصلاح: الصف مش مربوط بالمرفق', JSON.stringify(before));

const n = FA.linkApprovedFaces();
ok(n === 1, '٢) اتزامن سواق واحد بس (المعتمد)', n);

const after = H.db.prepare("SELECT face_ref_doc, face_ref_approved FROM drivers WHERE code='DRV-F1'").get() || {};
ok(String(after.face_ref_doc) === String(att), '٣) رقم المرفق اتكتب على صف السواق', after.face_ref_doc);
ok(/اعتماد من مستندات السواق/.test(String(after.face_ref_approved || '')), '٤) مين اعتمد وامتى مسجلين', after.face_ref_approved);
ok(FA.stateOf(after) === 'approved', '٥) حالة السواق بقت approved', FA.stateOf(after));

const linked = H.db.prepare("SELECT face_ref_doc FROM drivers WHERE code='DRV-F1'").get() || {};
ok(!!String(linked.face_ref_doc || '').trim(), '٦) face_ref_doc بقى مقروء لبوابة الوجه', linked.face_ref_doc);

const other = H.db.prepare("SELECT face_ref_doc FROM drivers WHERE code='DRV-F2'").get() || {};
ok(!other.face_ref_doc, '٧) المرفق غير المعتمد مابيربطش', other.face_ref_doc);

const aud = H.db.prepare("SELECT count(*) n FROM audit WHERE action='face_ref_linked'").get() || { n: 0 };
ok(Number(aud.n) > 0, '٨) الربط اتسجل في التدقيق', aud.n);

H.done();
