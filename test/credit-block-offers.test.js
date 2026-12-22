'use strict';
// ============================================================================
// CREDIT-BLOCK-OFFERS — حاجز حد الائتمان على مسار إنشاء العرض (بند ٥)
//   node test/credit-block-offers.test.js
// قبل الإصلاح: server.js:1013 كان بينادي collect.blockReason (دالة مش موجودة) جوه try/catch
// بيرجّع {blocked:false} — يعني الحاجز عمره ما اشتغل وعرض السعر بيتعمل لعميل موقوف.
// ============================================================================
const H = require('./_evharness').boot('creditblock');
const D = H.D;
const C = require('../collect');

(async () => {
  const uid = H.user('cb-admin', 'admin');
  const cookie = H.sess(uid);
  const tryIns = (t, o) => { try { return H.ins(t, o); } catch (e) { console.log('FAILED_INSERT ' + t + ' :: ' + (e && e.message)); throw e; } };
  tryIns('parties', { code: 'CL-CB', name: 'عميل متأخر', type: 'عميل مباشر', tax_class: 'شركة' });
  tryIns('parties', { code: 'CL-CB2', name: 'عميل منتظم', type: 'عميل مباشر', tax_class: 'شركة' });

  // فاتورة متأخرة ٦٠ يوم على CL-CB
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS invoices(invoice_no TEXT, party_code TEXT, party_name TEXT, issue_date TEXT, due_date TEXT, total REAL, status TEXT)");
    D.db.exec("CREATE TABLE IF NOT EXISTS invoice_payments(invoice_no TEXT, amount REAL, voided_at TEXT)");
  } catch (e) { /* موجودة في قالب التدريب */ }
  const back = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  tryIns('invoices', { invoice_no: 'INV-CB1', party_code: 'CL-CB', party_name: 'عميل متأخر', issue_date: back, due_date: back, total: 5000, status: 'صادرة', created_at: D.now() });
  D.setSetting('collect', Object.assign({}, C.cfg(), { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 0 }));

  const base = { unit: 'طن', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22' };
  const post = (body) => H.call('POST', '/api/offers', { cookie, body });

  const st = C.status('CL-CB');
  const me = (st.clients || []).find((x) => x.party === 'CL-CB');
  H.ok('١) العميل المتأخر اتعلّم موقوف', !!(me && me.suspended), JSON.stringify(me && { suspended: me.suspended, overdue: me.overdue }));

  const r1 = await post(Object.assign({}, base, { client: 'CL-CB' }));
  H.ok('٢) عرض سعر لعميل موقوف → مرفوض (SERVICE_STOP)', r1.status === 400 && /موقوفة|SERVICE_STOP/.test(String(r1.body || '')), r1.status + ' · ' + String(r1.body).slice(0, 160));
  H.ok('٢) الرفض اتسجل في التدقيق', !!D.db.prepare("SELECT 1 AS x FROM audit WHERE action='credit_block' ORDER BY id DESC LIMIT 1").get(), 'مفيش صف audit');

  const r2 = await post(Object.assign({}, base, { client: 'CL-CB2' }));
  H.ok('٣) عميل منتظم → العرض بيتعمل عادي (الحاجز مش بيقفل الكل)', r2.status === 200 || r2.status === 201, r2.status + ' · ' + String(r2.body).slice(0, 160));

  D.setSetting('collect', Object.assign({}, C.cfg(), { service_stop_mode: 'off' }));
  const r3 = await post(Object.assign({}, base, { client: 'CL-CB' }));
  H.ok('٤) الوضع off → العميل الموقوف بيعدي (السلوك القديم لما الحاجز مقفول)', r3.status === 200 || r3.status === 201, r3.status + ' · ' + String(r3.body).slice(0, 160));

  H.done();
})();
