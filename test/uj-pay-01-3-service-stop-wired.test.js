'use strict';
// test/uj-pay-01-3-service-stop-wired.test.js — UJ-PAY-01-3 (سلوك مش نص)
// البند: حارس «إيقاف الخدمة عند التأخر» (collect.guard) كان مكتوب ومش متنادي من أي مسار.
// الإثبات: عميل عليه فاتورة صادرة متأخرة، والوضع block — فتح نقلة جديدة من عرض «تم الاتفاق»
// لازم يترفض 400 بسبب الخدمة الموقوفة. وفي وضع warn النقلة بتتعمل ويتكتب سطر تدقيق.
// على أب الكوميت 028b85d8 النقلة بتتعمل في الحالتين (الحارس مش موصول).
const H = require('./_evharness').boot('pay013');
let pass = 0, fail = 0;
const okl = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

(async () => {
  const iso = (d) => new Date(d).toISOString().slice(0, 10);
  const today = iso(Date.now());
  const later = iso(Date.now() + 3 * 864e5);
  const oldIssue = iso(Date.now() - 40 * 864e5);
  const oldDue = iso(Date.now() - 30 * 864e5);

  H.ins('parties', { code: 'CL-ST', name: 'عميل متأخر', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', phone: '01000000099', credit_limit: 1000000, pay_terms: 'آجل ٣٠ يوم', credit_days: 30 });
  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', gov: 'القاهرة', lat: 30.0444, lng: 31.2357, active: 1 });
  H.ins('places', { code: 'PL-ASY', name: 'أسيوط', gov: 'أسيوط', lat: 27.1809, lng: 31.1837, active: 1 });
  H.ins('drivers', { code: 'DR-ST', name: 'سواق اختبار', status: 'نشط', phone: '01000000066', license_exp: '2027-12-31', license_no: 'LIC-ST', national_id: '29001011234568' });
  for (const k of ['صورة', 'السجل التجاري', 'رخصة القيادة', 'الرقم القومي', 'التأمين', 'حساب السواق', 'بطاقة / سجل تجاري']) {
    try {
      H.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES('drivers','DR-ST',?,'doc.pdf','application/pdf',1024,'x',?)").run(k, new Date().toISOString());
      try { H.db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='drivers' AND ref_code='DR-ST' AND kind=?").run(k); } catch (e) {}
    } catch (e) { console.log('INS_FAIL', k, String(e.message)); }
  }
  H.ins('trucks', { code: 'TR-ST', plate: 'ST-1', status: 'نشط' });
  try { H.D.setSetting('docs_gate_enforce', false); H.D.setSetting('licgate_allow', true); const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) {}

  for (const k of ['رخصة', 'تأمين', 'رخصة العربية', 'تأمين العربية', 'ترخيص', 'صور العربية']) {
    try { H.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES('trucks','TR-ST',?,'doc.pdf','application/pdf',1024,'x',?)").run(k, new Date().toISOString()); } catch (e) { console.log('INS_TRUCK_FAIL', k, String(e.message)); }
  }

  try { H.db.prepare("UPDATE trucks SET head_exp='2028-12-31', insurance_exp='2028-12-31' WHERE code='TR-ST'").run(); } catch (e) { console.log('TRUCK_UPD_FAIL', String(e.message)); }

  // فاتورة صادرة متأخرة ٣٠ يوم على العميل
  H.ins('invoices', { invoice_no: 'INV-ST-1', party_code: 'CL-ST', party_name: 'عميل متأخر', issue_date: oldIssue, due_date: oldDue, total: 5000, status: 'صادرة', created_at: new Date().toISOString(), currency: 'EGP' });
  H.ins('offers', { code: 'OF-ST', client: 'CL-ST', status: 'تم الاتفاق', approval: 'معتمد', client_ok: 'موافق', price_confirm: 'نعم', date: today, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', price: 10000, trucks_needed: 1, currency: 'EGP', deliver_by: later, weigh_tol: 0.003, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });

  H.ins('offers', { code: 'OF-ST2', client: 'CL-ST', status: 'تم الاتفاق', approval: 'معتمد', client_ok: 'موافق', price_confirm: 'نعم', date: today, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', price: 9000, trucks_needed: 1, currency: 'EGP', deliver_by: later, weigh_tol: 0.003, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });

  const setCollect = (mode) => { try { H.D.setSetting('collect', { service_stop_mode: mode, service_stop_days: 1, service_stop_min_amount: 0 }); H.D.bump(); } catch (e) {} };
  const body = () => ({ offer: 'OF-ST', date: today, start_date: today, from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', cargo: 'حديد', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1, deliver_by: later, weigh_tol: 0.003, driver: 'DR-ST', truck: 'TR-ST' });
  const ck = H.sess(H.user('qa-st-admin', 'admin', { email_verified: 1 }));

  // ٠) الفيكستشر: العميل بيتحسب موقوف
  setCollect('block');
  let st0 = null; try { st0 = require('../collect').status('CL-ST'); } catch (e) { st0 = { err: String(e.message) }; }
  const sus = !!(st0 && (st0.clients || []).find((x) => String(x.party) === 'CL-ST' && x.suspended));
  okl(sus, '٠) الفيكستشر: العميل متأخر وموقوف', JSON.stringify(st0 && (st0.clients || []).map((x) => ({ p: x.party, od: x.overdue, sus: x.suspended }))).slice(0, 200));

  // ١) block: لازم يترفض بسبب الخدمة الموقوفة
  const r1 = await H.call('POST', '/api/operations', { cookie: ck, body: body() });
  const m1 = String((r1.json && r1.json.error) || r1.body || '');
  okl(r1.status === 400, '١) وضع block: فتح نقلة لعميل متأخر = ٤٠٠', r1.status + ' ' + m1.slice(0, 200));
  okl(/موقوفة|SERVICE_STOP|متأخر/.test(m1), '١) الرفض سببه إيقاف الخدمة (مش حاجة تانية)', m1.slice(0, 200));

  // ٢) warn: النقلة بتتعمل + سطر تدقيق
  setCollect('warn');
  const r2 = await H.call('POST', '/api/operations', { cookie: ck, body: Object.assign(body(), { offer: 'OF-ST2' }) });
  const m2 = String((r2.json && r2.json.error) || r2.body || '');
  okl(!/موقوفة|SERVICE_STOP/.test(m2), '٢) وضع warn: مفيش رفض بسبب الخدمة', r2.status + ' ' + m2.slice(0, 160));
  let warns = [];
  try { warns = H.db.prepare("SELECT action FROM audit WHERE action IN ('service_stop_warn','service_stop_override')").all().map((r) => r.action); } catch (e) {}
  okl(warns.includes('service_stop_warn'), '٢) وضع warn بيسجل سطر تدقيق service_stop_warn', JSON.stringify(warns));

  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
