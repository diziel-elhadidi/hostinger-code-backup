'use strict';
// test/docscore-requires-unuploadable-kinds.test.js — DOCSCORE-REQUIRES-UNUPLOADABLE-KINDS
//
// البند: «docscore بيطلب أنواع مرفق مرفوضة بـKIND_NOT_ALLOWED».
// العيب: رفع مستندات السواق بيقبل: رخصة قيادة · بطاقة / سجل تجاري · صورة · شهادة تحليل مخدرات ·
// فيش جنائي · تصريح دخول · تأشيرة. بينما docscore بيدوّر على: بطاقة الرقم القومي ·
// صحيفة الحالة الجنائية · فحص طبي. فالمستند المرفوع مايتحسبش أبدًا والبند يفضل «ناقص».
//
// بيفشل على الكود القديم (المطابقة الحرفية) وبينجح بعد إضافة التطبيع في attachkinds.js.
const H = require('./_evharness').boot('dskinds2');
const DS = require('../docscore');
const AK = require('../attachkinds');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) التطبيع نفسه
ok(AK.canonKind('فيش جنائي', null) === 'صحيفة الحالة الجنائية', '١) «فيش جنائي» = صحيفة الحالة الجنائية');
ok(AK.canonKind('شهادة تحليل مخدرات', null) === 'فحص طبي', '٢) «شهادة تحليل مخدرات» = فحص طبي');
// PERMS/DOC-17 (٣٠ ديسمبر ٢٠٢٦): «بطاقة / سجل تجاري» بقت نوع مستقل (السجل التجاري مش رقم قومي).
// التوقع القديم كان بيخلط النوعين؛ التغطية بقت من قايمة بنود docscore (البند بيقبل النوعين) — الحالة ٨ بتثبتها.
ok(AK.canonKind('بطاقة / سجل تجاري', null) === 'بطاقة / سجل تجاري', '٣) «بطاقة / سجل تجاري» نوع مستقل (PERMS/DOC-17)');
ok(AK.canonKind('رخصة قيادة', null) === 'رخصة قيادة', '٤) المطابق أصلًا مااتغيّرش');

// ٢) السلوك: مرفق مرفوع بالنوع اللي الرفع بيقبله بيتحسب في البند
H.ins('drivers', { code: 'DRV-K1', name: 'سواق', status: 'نشط' });
const ins = (kind) => H.ins('attachments', { entity: 'drivers', ref_code: 'DRV-K1', kind, name: kind + '.jpg', stored: 'x', created_at: new Date().toISOString() });
const before = DS.compute('drivers', 'DRV-K1');
const crimBefore = (before.items || []).find((i) => i.k === 'criminal') || {};
ok(crimBefore.state === 'missing', '٥) قبل الرفع: صحيفة الحالة ناقصة', crimBefore.state);

const a1 = ins('فيش جنائي');
const a2 = ins('شهادة تحليل مخدرات');
const a3 = ins('بطاقة / سجل تجاري');
for (const [id, kind] of [[a1, 'صحيفة الحالة الجنائية'], [a2, 'فحص طبي'], [a3, 'بطاقة الرقم القومي']]) {
  H.ins('docscore_approvals', { entity: 'drivers', ref_code: 'DRV-K1', kind, attachment_id: id, state: 'معتمد', by_user: 'qa', at: new Date().toISOString() });
}
const after = DS.compute('drivers', 'DRV-K1');
const crim = (after.items || []).find((i) => i.k === 'criminal') || {};
const med = (after.items || []).find((i) => i.k === 'medical') || {};
const nid = (after.items || []).find((i) => i.k === 'national_id') || {};
ok(crim.state === 'ok', '٦) «فيش جنائي» المرفوع بيغطي «صحيفة الحالة الجنائية»', crim.state);
ok(med.state === 'ok', '٧) «شهادة تحليل مخدرات» بتغطي «فحص طبي»', med.state);
ok(nid.state === 'ok', '٨) «بطاقة / سجل تجاري» بتغطي «بطاقة الرقم القومي»', nid.state);
ok(Number(after.score) > Number(before.score), '٩) النسبة زادت بعد الرفع', before.score + ' → ' + after.score);

H.done();
