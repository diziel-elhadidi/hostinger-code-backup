'use strict';
// ============================================================================
// test/def-061-owner-class-create.test.js — DEF-061 (٣١ ديسمبر ٢٠٢٦)
//   العيب: مفيش مالك جديد يتعمل — POST /api/parties بنوع «مالك فرد» بيرجّع 400
//   PARTY_CLASS_REQUIRED «تصنيف الطرف إجباري»، وowner_class مش في meta.entities.parties.fields
//   وowner_classes مش معرّفة ⇒ الفورم مش فيه الحقل والقيمة بتتشال قبل البوابة.
//   الأثر: مفيش مالك ⇒ مفيش عربية ⇒ مفيش نقلة.
//   الفحص: إنشاء حقيقي من الـAPI (زي ما المستخدم بيعمل) + قراءة الصف من القاعدة.
//   التشغيل: node test/def-061-owner-class-create.test.js
// ============================================================================
const H = require('./_evharness').boot('def061');
const M = require('../meta');

(async () => {
  // ١) القايمة والحقل موجودين في الميتا (اللي الفورم والبوابة بيقروا منها)
  H.ok(Array.isArray(M.FIXED.owner_classes) && M.FIXED.owner_classes.length >= 2, '١) owner_classes معرّفة في meta', JSON.stringify(M.FIXED.owner_classes));
  const pf = (M.entities.parties.fields || []).find((f) => f.k === 'owner_class');
  H.ok(!!pf, '٢) حقل owner_class موجود في fields بتاع parties', pf ? JSON.stringify({ l: pf.l, opts: pf.opts, dep: pf.dep }) : 'مفيش حقل');
  H.ok(!!pf && pf.opts === 'owner_classes', '٣) الحقل بياخد قايمة owner_classes', pf && pf.opts);

  const admin = H.user('qa.admin61', 'admin');
  const ck = H.sess(admin);

  // ٤) بدون تصنيف ⇒ ٤٠٠ بالكود (البوابة لسه شغالة ومش اتفتحت)
  const r0 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مالك بدون تصنيف', type: 'مالك فرد', national_id: '29501011234561', phone: '01000000061' } });
  const j0 = (() => { try { return JSON.parse(r0.body); } catch (e) { return {}; } })();
  H.ok(r0.status === 400 && /PARTY_CLASS_REQUIRED/.test(r0.body || ''), '٤) مالك من غير تصنيف لسه مرفوض 400 PARTY_CLASS_REQUIRED', r0.status + ' ' + String(r0.body).slice(0, 120));

  // ٥) تصنيف مش في القايمة ⇒ ٤٠٠ PARTY_CLASS_INVALID
  const rBad = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مالك تصنيف غلط', type: 'مالك فرد', owner_class: 'كيان فضائي', national_id: '29501011234563', phone: '01000000063' } });
  H.ok(rBad.status === 400 && /تصنيف المالك/.test(rBad.body || ''), '٥) تصنيف مش في القايمة مرفوض 400', rBad.status + ' ' + String(rBad.body).slice(0, 120));

  // ٦) مالك فرد + تصنيف «فرد» ⇒ ٢٠٠ والصف موجود في القاعدة بالتصنيف
  const r1 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مالك فرد تجربة', type: 'مالك فرد', owner_class: 'فرد', national_id: '29501011234562', phone: '01000000062' } });
  const j1 = (() => { try { return JSON.parse(r1.body); } catch (e) { return {}; } })();
  H.ok(r1.status === 200 || r1.status === 201, '٦) إنشاء مالك فرد بتصنيف ⇒ ٢٠٠ (كان ٤٠٠)', r1.status + ' ' + String(r1.body).slice(0, 160));
  const code = (j1 && (j1.code || (j1.row && j1.row.code) || (j1.party && j1.party.code))) || '';
  H.ok(!!code, '٧) الرد فيه كود الطرف الجديد', JSON.stringify(j1).slice(0, 160));
  const row = code ? H.db.prepare('SELECT code,name,type,owner_class FROM parties WHERE code=?').get(code) : null;
  H.ok(!!row, '٨) الصف موجود فعلًا في جدول parties (قراءة مباشرة)', code || 'مفيش كود');
  H.ok(!!row && String(row.owner_class || '') === 'فرد', '٩) owner_class متخزن «فرد» على الصف', row ? String(row.owner_class) : 'مفيش صف');

  // ١٠) نفس الحقل على «مكتب» و«شريك» كمان (نفس نوع التصنيف)
  const r2 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مالك شركة تجربة', type: 'مالك فرد', owner_class: 'شركة', national_id: '29501011234564', phone: '01000000064' } });
  H.ok(r2.status === 200 || r2.status === 201, '١٠) مالك بتصنيف «شركة» بيتعمل كمان (نفس البوابة)', r2.status + ' ' + String(r2.body).slice(0, 120));

  H.done();
})();
