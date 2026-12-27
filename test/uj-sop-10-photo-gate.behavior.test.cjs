'use strict';
// needs: empty-db
// ============================================================================
// UJ-SOP-10 / UJ-OWNER-13-4 — العربية ما تتاعتمدش وصورها الناقصة معروفة بالاسم
//   العيب: اعتماد العربية كان بيعدي من غير صور، فشغل قايم بيتقفل ببيانات ناقصة.
//   الإصلاح: بوابة صور على الاعتماد — بتسمّي الناقص، والأدمن بس يقدر يتجاوز بسبب مكتوب.
//   القياس سلوكي: رد الاعتماد + حالة العربية في القاعدة + سطر التدقيق.
//   الإصلاح: 8ec1fd37 · الأب: 8ec1fd37^
//   node test/uj-sop-10-photo-gate.behavior.test.cjs
// ============================================================================
const H = require('./_evharness').boot('sop10photo');
(async () => {
  const adminUid = H.user('qa-adm-photo', 'admin');
  const adminCk = H.sess(adminUid);
  H.D.setSetting('truck_photos_required', true);   // المفتاح اللي بيشغّل بوابة الصور
  // فيكستشر: مستند الرخصة موجود — بوابة المستندات مش موضوع البند، بنقيس بوابة الصور
  H.ins('attachments', { entity: 'trucks', ref_code: 'TR-PH-1', kind: 'رخصة عربية', name: 'lic.pdf', mime: 'application/pdf', at: '2026-12-20', by_user: 'qa', stored: 'lic.pdf', size: 10, path: 'lic.pdf' });
  H.ins('trucks', { code: 'TR-PH-1', head_plate: 'أ ب ج ١٢٣', type: 'ستارة', status: 'نشط', approval: 'بانتظار الموافقة', head_exp: '2027-12-31', insurance_exp: '2027-12-31', owner1: 'OW-1', tons: 20 });
  H.ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك عربية' });
  const state = () => (H.db.prepare("SELECT approval FROM trucks WHERE code='TR-PH-1'").get() || {}).approval;

  // ١) اعتماد من غير صور — لازم يترفض وبيقول الناقص
  let r = await H.call('POST', '/api/approvals/trucks/TR-PH-1/approve', { cookie: adminCk, body: {} });
  H.ok('اعتماد عربية من غير صور بيترفض (400)', r.status === 400, r.status + ' ' + String(r.body || '').slice(0, 160));
  H.ok('والعربية لسه مش معتمدة', String(state()) !== 'معتمد', state());
  const msg = String(r.body || '');
  H.ok('والرد بيسمّي الصور الناقصة', /صورة|صور|photo/i.test(msg), msg.slice(0, 200));

  // ٢) تجاوز الأدمن بسبب مكتوب — بيعدي وبيتسجل
  r = await H.call('POST', '/api/approvals/trucks/TR-PH-1/approve', { cookie: adminCk, body: { photo_override: 'العربية شغالة والصور هتترفع بكرة' } });
  H.ok('الأدمن يقدر يتجاوز بسبب مكتوب (200)', r.status === 200, r.status + ' ' + String(r.body || '').slice(0, 160));
  H.ok('والعربية بقت معتمدة', String(state()) === 'معتمد', state());
  let aud = null; for (const t of ['audit','action_log','nlog','audit_log']) { try { aud = H.db.prepare("SELECT count(*) c FROM " + t + " WHERE action='truck_photos_override'").get(); if (aud) break; } catch (e) {} }
  H.ok('والتجاوز اتسجل في التدقيق', !!(aud && aud.c >= 1), aud);
  process.exit(H.done ? H.done() : (H.fails ? 1 : 0));
})();
