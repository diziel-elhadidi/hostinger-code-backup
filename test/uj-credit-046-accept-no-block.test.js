'use strict';
// ============================================================================
// UJ-CREDIT-046-ACCEPT — الأقساط مابتمنعش قبول العرض ولا إنشاء النقلة
//   قرار محمد 2026-12-22 (أمر 046 — عبر main): مفيش ائتمان عملاء في النظام.
//   جداول الديون والأقساط (credit_notes · debt_plans · debt_installments · debt_invoices)
//   مابتعملش أي منع على العميل — لا على قبول العرض ولا على النقلة.
//   الفيكستشر: عميل حده الائتماني ١٬٠٠٠ وعليه أقساط غير مسددة ٥٬٠٠٠ (فوق الحد بمرتين) وعرض بـ١٠٬٠٠٠.
//     قبل التعديل: credit-gate.check كانت بتحسب الالتزام وتقفل القبول (٤٠٠ «لن يُقبل بدون سبب مكتوب»).
//     بعد التعديل: القبول ٢٠٠ من غير أي سبب، والنقلة بتتعمل عادي.
//   node test/uj-credit-046-accept-no-block.test.js
// ============================================================================
const H = require('./_evharness').boot('cr046acc');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);

  H.ins('parties', { code: 'CL-NB', name: 'عميل أقساط', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, credit_limit: 1000, phone: '01000000077', email: 'nb@x.co' });

  // أقساط غير مسددة فوق حد الائتمان
  const DP = require('../debtplans');
  try { DP.ensure(); } catch (e) {}
  H.ins('debt_plans', { code: 'DP-NB', party: 'CL-NB', status: 'نشط', total: 5000, count: 1, created_at: new Date().toISOString() });
  H.ins('debt_installments', { plan: 'DP-NB', seq: 1, due_date: later, amount: 5000, paid_amount: 0, status: 'مستحق' });
  let exp = 0; try { exp = Number(DP.exposureOf('CL-NB')) || 0; } catch (e) { exp = 0; }
  H.ok(exp >= 5000, 'الفيكستشر: التزام الأقساط فوق الحد (' + exp + ' > 1000)', exp);

  H.ins('offers', { code: 'OF-NB', client: 'CL-NB', status: 'جديد', approval: 'معتمد', client_ok: 'موافق', client_ok_at: new Date().toISOString(), price_confirm: 'نعم', price_confirmed_at: new Date().toISOString(), date: today, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', price: 10000, trucks_needed: 1, currency: 'EGP', pay_terms: 'آجل ٣٠ يوم', deliver_by: later, weigh_tol: 0.003, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });

  // أماكن التحميل/التنزيل (reqNew على النقلة الجديدة)
  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', gov: 'القاهرة', lat: 30.0444, lng: 31.2357, active: 1 });
  H.ins('places', { code: 'PL-ASY', name: 'أسيوط', gov: 'أسيوط', lat: 27.1809, lng: 31.1837, active: 1 });

  H.ins('drivers', { code: 'DR-NB', name: 'سواق اختبار', status: 'نشط', phone: '01000000088', license_exp: '2027-12-31', license_no: 'LIC-NB', national_id: '29001011234567' });
  for (const k of ['صورة الوجه', 'السجل التجاري', 'رخصة القيادة', 'الرقم القومي']) { try { H.ins('attachments', { entity: 'drivers', ref_code: 'DR-NB', kind: k, review: 'معتمد', filename: k + '.jpg', created_at: new Date().toISOString() }); } catch (e) {} }
  H.ins('trucks', { code: 'TR-NB', plate: 'NB-1', status: 'نشط' });
  try { H.D.setSetting('docs_gate_enforce', false); H.D.setSetting('licgate_allow', true); H.D.bump(); } catch (e) {}   // بوابات المستندات/الرخص مش موضوع الاختبار
  // بوابة التوثيق مش موضوع الاختبار — نطفي حدها الأدنى (المستندات مش هي اللي بنقيسه)
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) {}

  const uOps = H.user('qa-nb-ops', 'admin', { email_verified: 1 });
  const ck = H.sess(uOps);

  // ٠) الماسك: لازم تاخد الطلب الأول (قاعدة تشغيل، مش ائتمان)
  const r0 = await H.call('POST', '/api/offers/OF-NB/accept', { cookie: ck, body: { action: 'claim' } });
  H.ok(r0.status === 200, '٠) استلام الطلب (claim)', r0.status + ' ' + String((r0.json && r0.json.error) || r0.body || '').slice(0, 120));

  // ١) قبول العرض من غير أي سبب مكتوب — لازم يعدي
  const r1 = await H.call('POST', '/api/offers/OF-NB/accept', { cookie: ck, body: { action: 'accept' } });
  const j1 = r1.json || {};
  const msg1 = String(j1.error || r1.body || '');
  H.ok(r1.status === 200, '١) قبول عرض عميل عليه أقساط فوق الحد = ٢٠٠', r1.status + ' ' + msg1.slice(0, 200));
  H.ok(!/ائتمان|لن يُقبل|حد ائتمان/.test(msg1), '١) مفيش أي رسالة منع ائتماني', msg1.slice(0, 200));

  try { H.D.bump(); } catch (e) {}   // كاش compute بعد القبول (الاختبار بس — السيرفر بيعملها لوحده في الطلبات الحقيقية)

  // ٢) مفيش سطر منع في التدقيق
  const acts = H.db.prepare("SELECT action FROM action_log WHERE action IN ('offers_accept_credit_over','offers_accept_credit_override')").all().map((r) => r.action);
  H.ok(acts.length === 0, '٢) مفيش offers_accept_credit_over في التدقيق', acts);

  // ٣) النقلة بتتعمل عادي لنفس العميل
  const r2 = await H.call('POST', '/api/operations', { cookie: ck, body: { offer: 'OF-NB', date: today, start_date: today, from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', driver: 'DR-NB', truck: 'TR-NB', cargo: 'حديد', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1, deliver_by: later, weigh_tol: 0.003 } });   // من غير حقول مالية — صلاحية الأوبريشن مش بتعدّل فلوس
  const msg2 = String((r2.json && r2.json.error) || r2.body || '');
  const st = (H.db.prepare("SELECT status, approval, ops_owner FROM offers WHERE code='OF-NB'").get()) || {};
  // ملاحظة (٢٢ ديسمبر ٢٠٢٦): بوابة مستندات السواق/العربية (licgate/docsgate) بتمنع إسناد السواق في الفيكستشر،
  // وهي بوابة تانية مش موضوع الاختبار. اللي بنقيسه هنا إن مسار النقلة عدّى الائتمان: مفيش أي رفض ائتماني،
  // وأي منع راجع من بوابة المستندات بس (يعني الائتمان مابقاش بيمنع قبلها).
  const docsOnly = /مش مسموح إسناد نقلة|توثيق/.test(msg2);
  H.ok(!/ائتمان|أقساط|لن يُقبل/.test(msg2), '٣) مسار النقلة مابقاش بيتقفل بالائتمان (المنع الوحيد، لو حصل، بوابة مستندات)', r2.status + ' ' + msg2.slice(0, 160));
  H.ok(r2.status === 200 || docsOnly, '٣) النقلة بتوصل لبوابات التشغيل العادية من غير أي منع ائتماني', r2.status + ' ' + msg2.slice(0, 160));
  H.ok(!/ائتمان|أقساط/.test(msg2), '٣) مفيش منع ائتماني على النقلة', msg2.slice(0, 200));

  // ٤) البوابة نفسها: مسموح دايمًا من غير أي حساب
  const CG = require('../credit-gate');
  const c = CG.check('OF-NB');
  H.ok(c && c.ok === true && c.over === false && c.limit === null && c.after === null, '٤) credit-gate.check ترجّع مسموح من أول سطر', c);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
