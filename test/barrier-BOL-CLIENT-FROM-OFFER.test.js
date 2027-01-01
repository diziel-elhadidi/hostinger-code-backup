'use strict';
// ============================================================================
// test/barrier-BOL-CLIENT-FROM-OFFER.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦، أمر main)
//   على برود فيه بوليصتين من غير عميل. الجذر: عرض بلا عميل اتحوّل لنقلة، فالبوليصة طلعت بلا صاحب.
//   الصح: التحويل من عرض من غير عميل يترفض عند المصدر — مش تعبئة بإيد.
//   الفحص على الراوت الحقيقي POST /api/operations.
//   node test/barrier-BOL-CLIENT-FROM-OFFER.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('offerclient');
const T = H.harness('BOL-CLIENT-FROM-OFFER');

B.ins('parties', { code: 'CL-OC', name: 'عميل التحويل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-OC', head_plate: 'ط ع ٧', type: 'جامبو', status: 'متاحة', approval: 'معتمد', license_start: '2026-01-01', license_exp: '2027-01-01', head_exp: '2027-01-01', license_owner_name: 'مالك تجربة', gross_kg: 40000, empty_kg: 12000, axle_config: '٣ محاور', insurance_exp: '2027-06-30', insurance_company: 'تأمين', insurance_policy_no: 'POL-OC' });
for (const k of ['التأمين', 'رخصة العربية', 'إثبات ملكية', 'صورة العربية — أمامي']) B.ins('attachments', { entity: 'trucks', ref_code: 'TR-OC', kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد' });
B.ins('drivers', { code: 'DR-OC', name: 'سواق تحويل', phone: '01000000077', license_no: 'LIC-OC', license_exp: '2027-01-01', status: 'نشط', approval: 'معتمد', national_id: '29001011234567' });
// عرض بلا عميل (زي اللي على برود) وعرض بعميل
B.ins('places', { code: 'PL-CAI', name: 'القاهرة' });
B.ins('places', { code: 'PL-ASY', name: 'أسيوط' });
B.ins('offers', { code: 'OF-NOCLIENT', client: '', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('offers', { code: 'OF-WITHCLIENT', client: 'CL-OC', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
// بوابة توثيق العربية (docscore) مش موضوع البند — بنفتحها عشان نقيس اللي إحنا بندرسه
try { B.D.setSetting('docscore', { gates: { trucks: { min: 0 }, drivers: { min: 0 } } }); } catch (e) {}
for (const k of ['صورة وجه', 'بطاقة / سجل تجاري', 'تأمين']) B.ins('attachments', { entity: 'drivers', ref_code: 'DR-OC', kind: k, name: k + '.jpg', mime: 'image/jpeg', size: 1, stored: 'fixture', review: 'معتمد' });
B.ins('attachments', { entity: 'drivers', ref_code: 'DR-OC', kind: 'صورة وجه', name: 'face.jpg', mime: 'image/jpeg', size: 1, stored: 'fixture', review: 'معتمد' });
const CK = 'sid=' + B.sess(B.user('adm-oc', 'admin'));

(async () => {
  const a = await B.call('POST', '/api/operations', { cookie: CK, body: { offer: 'OF-NOCLIENT', from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', truck: 'TR-OC', driver: 'DR-OC', status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP' } });
  T.ok(a.status === 400, 'تحويل عرض بلا عميل لنقلة: مرفوض 400', a.status + ' ' + String(a.body).slice(0, 200));
  // ١ يناير ٢٠٢٧: الفحص كان بيثبّت نص الرسالة حرفيًا («من غير عميل») فأي تعديل مصطلحات بيكسره.
  // المطلوب: سبب مكتوب فعلًا، بيذكر العميل وغيابه — بأي صياغة (بدون/من غير/بلا).
  const _why = String((a.body && (a.body.error || a.body.message)) || a.body || '');
  T.ok(_why.trim().length > 0 && /عميل/.test(_why) && /(بدون|من غير|بلا)/.test(_why), 'والرفض بيقول السبب (العرض من غير عميل)', _why.slice(0, 200));
  const made = B.D.db.prepare("SELECT COUNT(*) c FROM operations WHERE offer='OF-NOCLIENT'").get().c;
  T.ok(made === 0, 'ومفيش نقلة اتعملت من العرض ده', made);

  const b = await B.call('POST', '/api/operations', { cookie: CK, body: { offer: 'OF-WITHCLIENT', from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', truck: 'TR-OC', driver: 'DR-OC', status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP' } });
  T.ok(b.status === 200, 'تحويل عرض بعميل: عدّى (200)', b.status + ' ' + String(b.body).slice(0, 200));
  const made2 = B.D.db.prepare("SELECT COUNT(*) c FROM operations WHERE offer='OF-WITHCLIENT'").get().c;
  T.ok(made2 === 1, 'ونقلة اتعملت فعلًا', made2);
  T.done();
})();
