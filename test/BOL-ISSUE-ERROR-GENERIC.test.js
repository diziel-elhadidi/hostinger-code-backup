'use strict';
// ============================================================================
// test/BOL-ISSUE-ERROR-GENERIC.test.js — البند: BOL-ISSUE-ERROR-GENERIC
//   الشرط: إصدار البوليصة لما يفشل مايرجعش «خطأ عام» — بيرجّع أسباب القفل بالعربي (اسم كل شرط
//   ناقص) وكود PRINT_GATE وقايمة reasons جاهزة للشاشة (bol.js:1637-1660).
//   الفحص على الراوت الحقيقي POST /api/bol/issue بجلسة تشغيل.
//   node test/BOL-ISSUE-ERROR-GENERIC.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolerr');
const T = H.harness('BOL-ISSUE-ERROR-GENERIC');

B.ins('parties', { code: 'CD-ER', name: 'عميل رسالة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-ER', head_plate: 'ر س ٨٨', type: 'تريلا', status: 'متاحة' });
B.ins('drivers', { code: 'DR-ER', name: 'سواق رسالة', phone: '01000000999', license_no: 'LIC-ER', status: 'نشط' });
B.ins('offers', { code: 'ORD-ER', client: 'CD-ER', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
// نقلة ناقصة عن قصد: مفيش مستلم ولا وعاء ضريبة ولا إقرار شروط — لازم البوابة تقفل وتقول السبب
B.ins('operations', {
  code: 'OP-ER', driver: 'DR-ER', offer: 'ORD-ER', truck: 'TR-ER', status: 'جاري التنفيذ',
  start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, qty_actual: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا',
});

const TOK = B.sess(B.user('ops-er', 'operations', {}));
const CK = 'sid=' + TOK + '; csid=' + TOK;   // مسار الستاف بيقرا sid

(async () => {
  const r = await B.call('POST', '/api/bol/issue', { cookie: CK, body: { op_code: 'OP-ER' } });
  const body = r.body && typeof r.body === 'object' ? r.body : (() => { try { return JSON.parse(String(r.body)); } catch (e) { return {}; } })();
  T.ok(r.status === 400, 'BOL-ISSUE-ERROR-GENERIC: إصدار بوليصة ناقصة بيرجع ٤٠٠ (مش ٥٠٠ ولا ٢٠٠)', r.status);
  T.ok(body.code === 'PRINT_GATE', 'BOL-ISSUE-ERROR-GENERIC: الرد بكود PRINT_GATE (الشاشة تعرف تعرضه)', String(body.code));
  T.ok(Array.isArray(body.reasons) && body.reasons.length > 0, 'BOL-ISSUE-ERROR-GENERIC: فيه قايمة أسباب مش رسالة عامة', JSON.stringify(body.reasons || []).slice(0, 120));
  const err = String(body.error || '');
  T.ok(err.length > 20 && /شرط ناقص/.test(err), 'BOL-ISSUE-ERROR-GENERIC: الرسالة بتقول عدد الشروط الناقصة', err.slice(0, 120));
  T.ok(!/^(خطأ|حدث خطأ|error)$/i.test(err.trim()), 'BOL-ISSUE-ERROR-GENERIC: مش رسالة عامة', err.slice(0, 60));
  // الرسالة لازم تسمّي أسباب حقيقية من البوابة، مش نص ثابت
  const named = (body.reasons || []).filter((x) => /[\u0600-\u06FF]/.test(String(x)));
  T.ok(named.length >= 3, 'BOL-ISSUE-ERROR-GENERIC: الأسباب بالعربي وبتسمّي الشرط (٣ على الأقل)', JSON.stringify(named).slice(0, 200));
  // ملاحظة مسجّلة (مش شرط البند): فيه أسباب لسه بتطلع بمفتاح الحقل الخام زي route.distance_km
  const raw = (body.reasons || []).filter((x) => /^[a-z]+(\.[a-z_]+)+/.test(String(x).trim()));
  T.ok(raw.length === 0, 'BOL-ISSUE-ERROR-GENERIC: مفيش سبب بيطلع بمفتاح حقل خام (route.distance_km/parties.*)', JSON.stringify(raw).slice(0, 200));
  T.ok(body.can_fix === true, 'BOL-ISSUE-ERROR-GENERIC: الرد بيقول للشاشة إن فيه تصليح (can_fix)', String(body.can_fix));
  // ومفيش بوليصة اتصدرت بالغلط
  const cnt = B.D.db.prepare("SELECT COUNT(*) c FROM bols WHERE op_code='OP-ER'").get().c;
  T.ok(cnt === 0, 'BOL-ISSUE-ERROR-GENERIC: مفيش بوليصة اتصدرت والنقلة ناقصة', String(cnt));
  T.done();
})();
