'use strict';
// ============================================================================
// test/trip-stages-mount.test.js (٢٨ ديسمبر ٢٠٢٦ — TRIP-STAGES-WITH-VALUES · تركيب الدفعة ٧)
//   الموديول stagevalues.js كان موجود في الشجرة ومش مركّب في راوتر واحد ⇒ صفر راوت.
//   الفحص هنا على الراوترين الحقيقيين:
//     · العميل صاحب النقلة: GET /api/portal/trip/<code>/stages
//     · طرف بره النقلة: نفس الراوت ⇒ 403 (ومش بيشوف بيانات نقلة مش بتاعته)
//     · الستاف: POST /api/trips/<code>/values (قيمة البضاعة + تقدير النولون)
//     · غير الستاف على مسار الستاف ⇒ 403
//   node test/trip-stages-mount.test.js
// ============================================================================
const H = require('./_evharness').boot('trip-stages-mount');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-SV', name: 'عميل مراحل', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-OT', name: 'عميل بره النقلة', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-SV', head_plate: 'س ف ن 1', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-SV', client: 'CL-SV', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-SV', offer: 'OF-SV', client: 'CL-SV', status: 'جاري التنفيذ', truck: 'TRK-SV', driver: 'DR-SV', start_date: today, approval: 'معتمد', c_rate: 5000, c_cur: 'EGP' });
  H.D.bump();

  const ckMine = H.sess(H.user('sv_client', 'portal', { party: 'CL-SV', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const ckOther = H.sess(H.user('sv_other', 'portal', { party: 'CL-OT', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const staff = H.sess(H.user('sv_staff', 'operations'));

  // ١) العميل صاحب النقلة يقرا مراحلها
  const rMine = await H.call('GET', '/api/portal/trip/OP-SV/stages', { cookie: ckMine, headers: CH });
  ok(rMine.status === 200, '١) صاحب النقلة بيقرا المراحل (الراوت مركّب فعلًا)', rMine.status + ' ' + String(rMine.body).slice(0, 140));
  const states = (rMine.json || {}).states || [];
  ok(Array.isArray(states) && states.length > 0, '١) والرد فيه مراحل النقلة مش فاضي', JSON.stringify(rMine.json || {}).slice(0, 180));
  ok(String((rMine.json || {}).operation) === 'OP-SV', '١) والرد على النقلة الصح', (rMine.json || {}).operation);
  ok('goods_value' in (rMine.json || {}), '١) والرد فيه حقل قيمة البضاعة', Object.keys(rMine.json || {}).join(','));

  // ٢) طرف بره النقلة ⇒ ٤٠٣
  const rOther = await H.call('GET', '/api/portal/trip/OP-SV/stages', { cookie: ckOther, headers: CH });
  ok(rOther.status === 403, '٢) طرف بره النقلة ⇒ ٤٠٣', rOther.status + ' ' + String(rOther.body).slice(0, 140));
  ok(!/استلام|تسليم/.test(String(rOther.body || '')), '٢) وردّه مافيهوش أي بيانات من النقلة', String(rOther.body).slice(0, 120));

  // ٣) الستاف يسجل قيمة البضاعة وتقدير النولون
  const rVal = await H.call('POST', '/api/trips/OP-SV/values', { cookie: staff, body: { goods_value: 250000, freight_estimate: 18000, cur: 'EGP' } });
  ok(rVal.status === 200, '٣) الستاف بيسجل القيم (مسار الستاف مركّب)', rVal.status + ' ' + String(rVal.body).slice(0, 140));
  const row = D.db.prepare('SELECT goods_value, freight_estimate, goods_value_by FROM operations WHERE code=?').get('OP-SV');
  ok(Number(row && row.goods_value) === 250000 && Number(row && row.freight_estimate) === 18000, '٣) والقيم اتخزنت على النقلة', JSON.stringify(row));
  ok(String(row && row.goods_value_by) === 'sv_staff', '٣) ومسجّل مين كتبها', row && row.goods_value_by);

  // ٣ب) العميل يشوف القيمة اللي سجلها الستاف من نفس الراوت
  const rMine2 = await H.call('GET', '/api/portal/trip/OP-SV/stages', { cookie: ckMine, headers: CH });
  ok(Number((rMine2.json || {}).goods_value) === 250000, '٣ب) العميل شايف قيمة البضاعة اللي سجلها الستاف', (rMine2.json || {}).goods_value);

  // ٤) غير الستاف على مسار الستاف ⇒ ٤٠٣
  const rNotStaff = await H.call('POST', '/api/trips/OP-SV/values', { cookie: ckMine, headers: CH, body: { goods_value: 1 } });
  ok(rNotStaff.status === 403, '٤) العميل على مسار الستاف ⇒ ٤٠٣', rNotStaff.status + ' ' + String(rNotStaff.body).slice(0, 140));

  // ٥) الراوت مش بتاع الموديول ⇒ بيرجع لغيره (مش بيبلع المسار)
  const rUnknown = await H.call('GET', '/api/portal/trip/OP-SV/unknown-act', { cookie: ckMine, headers: CH });
  ok(rUnknown.status === 404 || rUnknown.status === 400, '٥) فعل مش معروف على نفس المسار مش بيتاكل بصمت', rUnknown.status);

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
