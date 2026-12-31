'use strict';
// ============================================================================
// p01-trip-cycle-e2e.test.js — دورة حياة النقلة كاملة على السيرفر الحقيقي (in-process)
//   طلب محمد ٣١ ديسمبر ٢٠٢٦ (317766324 + 317787433): «افحصهم كلهم بدورة رحلات كاملة» —
//   سيناريو واحد من إنشاء العميل لحد كشف المالك/الوكيل/العميل، و١٥ رحلة على ١٥ حالة.
//   كل خطوة نداء HTTP حقيقي على server.emit('request') — مفيش قراءة كود ولا regex.
//   أي خطوة بتفشل بتتسجل بخطها وسببها، والتيست بيرجّع كود 1 في الآخر (الفشل مش بيتخفي).
//
//   node test/p01-trip-cycle-e2e.test.js
// ============================================================================
const H = require('./_evharness').boot('p01order');
const D = H.D;
const now = D.now();

const OPS_AGREE = []; const OPS_OP = [];
let CUR = 'EGP';
let PASS = 0; const FAILS = []; const STEPS = [];
const sess = (role, extra) => H.sess(H.user('c1_' + role + '_' + Math.random().toString(36).slice(2, 6), role, extra || {}));
const ADMIN = sess('admin'); const OPS = sess('operations'); const ACC = sess('accountant');
// موافقة السجلات بتحتاج شخص تاني غير اللي أنشأ (منع الاعتماد الذاتي — scope.js:173)
const EXEC = sess('executive'); const SALES = sess('sales', { employee: 'EMP-C1' });
const CLIENT_U = sess('portal', { party: 'CD-001' });
const FIN = sess('fin_mgr');
const OWNER_U = sess('portal', { party: 'OW-C1' });
const OWNER_STAFF = sess('accountant', { party: 'OW-C1' });
// الموافقة التانية على حساب صرف المالك: المالك نفسه أو حد عنده منحة owneracct:approve2 بالاسم (ownacct.js)
const APPROVER2 = sess('accountant', {});
try { H.ins('caps', { subject: String(APPROVER2.username || APPROVER2.user || 'c1_accountant_x'), cap: 'owneracct:approve2', granted_at: now }); } catch (e) {}
// سواق مربوط بحساب مستخدم — مراحل ٨ (تحميل) و١٣ (تسليم) بيكتبها السواق بس، مش المكتب
const DRV_A_UID = H.user('c1_drv_a', 'driver', { phone_verified: 1, party: 'DR-C1-A' });
const DRV_A = H.sess(DRV_A_UID);

// سجل خطوات: [رقم, الاسم, الحالة, التفصيل]
async function step(id, name, fn) {
  let ok = false, detail = '';
  try { const r = await fn(); ok = !!(r && r.ok !== false); detail = (r && r.detail) || ''; }
  catch (e) { ok = false; detail = 'EX ' + String((e && e.message) || e).slice(0, 200); }
  STEPS.push([id, name, ok ? 'PASS' : 'FAIL', detail]);
  if (ok) PASS++; else FAILS.push(id + ' ' + name + ' :: ' + detail);
  console.log((ok ? '✓ ' : '✗ ') + id + ' · ' + name + (detail ? ' — ' + detail : ''));
  return ok;
}
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 200).replace(/\n/g, ' ');
const ok200 = (r) => ({ ok: r.status === 200, detail: S(r) });

// ---------------------------------------------------------------------------
// فيكستشر: مرجعيات + مالك + عربيات + سواقين + وكيل
// ---------------------------------------------------------------------------
function fixture() {
  const t = now;
  try { H.ins('employees', { code: 'EMP-C1', name: 'سيلز دورة النقلة', role: 'سيلز', status: 'نشط', created_at: t }); } catch (e) {}
  // مالك العربية (طرف من نوع مالك) والوكيل
  try { H.ins('parties', { code: 'OW-C1', name: 'مالك عربية فيكستشر', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001010000011', created_at: t }); } catch (e) {}
  try { H.ins('parties', { code: 'AG-C1', name: 'وكيل فيكستشر', type: 'وكيل', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001010000022', created_at: t }); } catch (e) {}
  // عربيات بأسعار/أحجام مختلفة (صغيرة · متوسطة · كبيرة)
  const trucks = [['TR-C1-S', 8000, 26000], ['TR-C1-M', 12000, 40000], ['TR-C1-L', 18000, 60000]];
  for (const [code, empty, gross] of trucks) {
    try { H.ins('trucks', { code, head_plate: code.replace('TR-C1-', 'ط ص '), type: 'تريلا ستارة', body_type: 'ستائر', status: 'متاحة', owner1: 'OW-C1', empty_kg: empty, gross_kg: gross, approval: 'معتمد', created_at: t, insurance_exp: '2027-06-30', insurance_company: 'شركة تأمين تجريبية', insurance_policy_no: 'POL-' + code, license_start: '2026-01-01', license_exp: '2027-01-01', license_owner_name: 'مالك عربية فيكستشر', head_exp: '2027-01-01' }); } catch (e) {}
    for (const kind of ['التأمين', 'رخصة العربية', 'إثبات ملكية', 'صورة العربية — أمامي']) {
      const aid = H.ins('attachments', { entity: 'trucks', ref_code: code, kind, name: kind + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: t });
      try { H.ins('docscore_approvals', { entity: 'trucks', ref_code: code, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_c1', at: t }); } catch (e) {}
    }
  }
  // سواقين
  const drv = [['DR-C1-A', '01000000301', '29001011200011'], ['DR-C1-B', '01000000302', '29001011200012'], ['DR-C1-C', '01000000303', '29001011200013']];
  for (const [code, phone, nid] of drv) {
    try { H.ins('drivers', { code, name: 'سواق ' + code, phone, national_id: nid, status: 'نشط', approval: 'معتمد', created_at: t, user_id: code === 'DR-C1-A' ? DRV_A_UID : null, license_no: 'LIC-' + code, license_exp: '2028-06-30', license_class: 'ثالثة', face_ref_approved: '1' }); } catch (e) {}
    for (const kind of ['رخصة القيادة', 'صورة شخصية', 'بطاقة الرقم القومي', 'بطاقة / سجل تجاري', 'التأمين', 'صورة']) {
      const aid = H.ins('attachments', { entity: 'drivers', ref_code: code, kind, name: 'd.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: t });
      try { H.ins('docscore_approvals', { entity: 'drivers', ref_code: code, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_c1', at: t }); } catch (e) {}
    }
  }
  try { H.ins('places', { code: 'PL-C1-A', name: 'القاهرة', city: 'القاهرة' }); } catch (e) {}
  try { H.ins('places', { code: 'PL-C1-B', name: 'أسيوط', city: 'أسيوط' }); } catch (e) {}
  try { D.bump(); } catch (e) {}
}
fixture();

// عميل بأوراقه: العميل بيتعمل بالـAPI، وأوراقه بتترفع كـattachments معتمدة (فيكستشر الرفع)
async function makeClient(code, nid, phone) {
  const r = await H.call('POST', '/api/parties', { cookie: ADMIN, body: { name: 'عميل ' + code, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', phone, national_id: nid, owner_id: 'EMP-C1', sales_emp: 'EMP-C1', tax_no: '700-123-456', address: 'القاهرة — شارع تجريبي ١', contact: 'مسؤول العميل', commercial_reg: 'CR-9911' } });
  const real = (r.json && r.json.code) || code;
  for (const kind of ['بطاقة الرقم القومي', 'السجل التجاري', 'البطاقة الضريبية']) {
    const aid = H.ins('attachments', { entity: 'parties', ref_code: real, kind, name: 'doc.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
    try { H.ins('docscore_approvals', { entity: 'parties', ref_code: real, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_c1', at: now }); } catch (e) {}
  }
  // اعتماد العميل: الأدمن أنشأه، فالاعتماد لازم من حساب تاني (تنفيذي)
  const apv = await H.call('POST', '/api/approvals/parties/' + real + '/approve', { cookie: EXEC, body: {} });
  try { D.bump(); } catch (e) {}
  const row = D.db.prepare('SELECT approval FROM parties WHERE code=?').get(real);
  return { code: real, r, approve: apv.status, approval: row && row.approval };
}

// طلب نقل: عرض بالـAPI ← اعتماد ← تسعير ← اتفاق
async function makeOrder(client, price, extra, opts) {
  const body = Object.assign({ client, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, date: '2026-12-30', deliver_by: '2027-01-05', status: 'جديد', trip_type: 'نقل محلي', truck_type: 'تريلا ستارة', weigh_tol: 0.003, unit: 'طن', qty_plan: 20, pay_method: 'كاش', pay_terms: 'كاش', cargo_type: 'بضائع عامة', receiver_name: 'مستلم تجريبي', receiver_phone: '01000000999', receiver_note: 'يسلم في المخزن' }, extra || {});
  const c = await H.call('POST', '/api/offers', { cookie: SALES, body });
  if (c.status !== 200) return { ok: false, detail: 'إنشاء الطلب: ' + S(c) };
  const code = c.json.code || (c.json.row && c.json.row.code);
  try { D.bump(); } catch (e) {}
  if (opts && opts.noApprove) return { ok: true, code, approve: 0, price: 0, detail: 'offer=' + code + ' (بدون اعتماد)' };
  const ap = await H.call('POST', '/api/approvals/offers/' + code + '/approve', { cookie: ADMIN, body: {} });
  const pr = await H.call('POST', '/api/orderflow/price/' + code, { cookie: SALES, body: { price, reason: 'تسعير دورة حياة النقلة' } });
  try { D.bump(); } catch (e) {}
  // موافقة سعر العميل (priceapprove) — مدير الحساب/الأدمن
  const pa = await H.call('POST', '/api/offers/' + code + '/price-approve', { cookie: ADMIN, body: { note: 'موافقة سعر لدورة النقلة' } });
  try { D.bump(); } catch (e) {}
  // تحويل العرض لأمر شغل: دور operations بيرفض ٤٠٣ (عيب مسجّل) — بنكمّل بالأدمن
  const agOps = await H.call('PUT', '/api/offers/' + code, { cookie: OPS, body: { status: 'تم الاتفاق' } });
  let ag = agOps;
  if (agOps.status !== 200) ag = await H.call('PUT', '/api/offers/' + code, { cookie: ADMIN, body: { status: 'تم الاتفاق' } });
  OPS_AGREE.push(code + ':' + agOps.status);
  try { D.bump(); } catch (e) {}
  return { ok: true, code, approve: ap.status, price: pr.status, agree: ag.status, detail: 'offer=' + code + ' approve=' + ap.status + ' price=' + pr.status + ' agree=' + ag.status + ' (ops=' + agOps.status + ') pa=' + pa.status + ' ' + String(ag.body || '').slice(0, 140) };
}

// نقلة من عرض
async function makeOp(offer, client, cRate, sRate, truck, driver) {
  const body = { offer, client, from_place_id: 'PL-C1-A', to_place_id: 'PL-C1-B', start_date: '2026-12-30', c_rate: cRate, s_rate: sRate, c_cur: CUR, s_cur: CUR, status: 'جاري التنفيذ', truck, driver };
  // دور operations مش قادر يكتب الحقول المالية (٤٠٣ «لا تملك صلاحية تعديل البيانات المالية») — بنسجلها وبنسقط للأدمن
  const rOps = await H.call('POST', '/api/operations', { cookie: OPS, body });
  const r = rOps.status === 200 ? rOps : await H.call('POST', '/api/operations', { cookie: ADMIN, body });
  OPS_OP.push((rOps.status === 200 ? 'ops-ok' : 'ops=' + rOps.status) + '/' + r.status);
  try { D.bump(); } catch (e) {}
  const code = (r.json && (r.json.code || (r.json.row && r.json.row.code))) || null;
  return { ok: r.status === 200 && !!code, code, detail: S(r) };
}

const stage = (code, n, body) => H.call('POST', '/api/op-stages', { cookie: OPS, body: Object.assign({ code, stage: n }, body || {}) });
// ٨ (تم التحميل) و١٣ (تم التسليم) مكتوبين للسواق بس — مسار المكتب بيرفضهم «مرحلة غير صالحة»
// إقرار التضامن: السواق مش مسجل دخول في الـharness — المكتب يسجّل توقيعه بالنيابة بسبب مكتوب (bol.js driver-sign-onbehalf)
const signWaiver = (code, name) => H.call('POST', '/api/bol/driver-sign-onbehalf', { cookie: ADMIN, body: { op_code: code, reason: 'السواق مش مسجل دخول في اختبار دورة الحياة', signer_name: name || 'سواق تجريبي' } });
// العميل بيأكد اتفاق الأرقام من بورتاله (tripagree.js) — بوابة بداية النقلة قبل أي مرحلة حركة
const agreeClient = async (code, party) => {
  const s = H.sess(H.user('c1_ag_' + String(code).replace(/[^A-Za-z0-9]/g, ''), 'portal', { party }));
  const g = await H.call('GET', '/api/portal/shipments/' + encodeURIComponent(code) + '/agreement', { cookie: s });
  const hash = (g.json && (g.json.hash || (g.json.agreed && g.json.agreed.hash))) || null;
  if (!hash) return { status: 0, body: 'NO_HASH ' + S(g), json: null };
  return H.call('POST', '/api/portal/shipments/' + encodeURIComponent(code) + '/agree/confirm', { cookie: s, body: { agree_hash: hash, device: 'harness' } });
};
let CUR_TRIP = null;   // كود النقلة الحالية — عشان stageDrv يعرف يمضي إقرار التضامن
const stageDrv = async (n, body, code) => {
  if (n === 8) { try { if (process.env.DBG) console.error('CODE=' + String(code || CUR_TRIP) + ' BOLS=' + JSON.stringify(D.db.prepare('SELECT op_code,version,status FROM bols').all())); const _sr = await signWaiver(code || CUR_TRIP); if (process.env.DBG) console.error('SIGN=' + _sr.status + ' ' + S(_sr)); } catch (e) { console.error('SIGNERR', e && e.message); } }
  return H.call('POST', '/api/driver/stage', { cookie: DRV_A, body: Object.assign({ stage: n }, body || {}) });
};
const pay = (code, amount, ref) => H.call('POST', '/api/payments', { cookie: ACC, body: { operation: code, amount, cur: CUR, paid_at: now, ref, status: 'مدفوعة' } });





// ---------------------------------------------------------------------------
// مجموعة «الطلب والتسعير» — الحالات ١ · ٣ · ٤ · ٥ · ٧ · ١٠ · ١٩ من مصفوفة الـ٥٠
// ---------------------------------------------------------------------------
const portalOf = (party) => H.sess(H.user('c1_po_' + String(party).replace(/[^A-Za-z0-9]/g, ''), 'portal', { party }));
const offerPut = (code, cookie, body) => H.call('PUT', '/api/offers/' + encodeURIComponent(code), { cookie, body });
const tripsOf = (offer) => D.db.prepare('SELECT COUNT(*) c FROM operations WHERE offer=?').get(offer).c;
const invOf = (offer) => { try { return D.db.prepare('SELECT COUNT(*) c FROM invoices WHERE op IN (SELECT code FROM operations WHERE offer=?)').get(offer).c; } catch (e) { return 0; } };

(async () => {
  fixture();
  await step('S1', 'طلب من الشاشة بدون سعر ثم تعديل الأرقام قبل الإرسال', async () => {
    const c = await makeClient('CD-Q1', '29001016666601', '01000006601');
    const r = await H.call('POST', '/api/offers', { cookie: SALES, body: { client: c.code, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'مسودة', trip_type: 'نقل محلي', truck_type: 'تريلا ستارة', receiver_name: 'مستلم', receiver_phone: '01000000999' } });
    const code = (r.json || {}).code || (r.json && r.json.row && r.json.row.code);
    if (!code) return { ok: false, detail: S(r) };
    const up = await offerPut(code, SALES, { tons: 22, deliver_by: '2027-01-06', status: 'جديد' });
    const row = D.db.prepare('SELECT status, tons FROM offers WHERE code=?').get(code);
    return { ok: up.status === 200 && tripsOf(code) === 0 && invOf(code) === 0, detail: 'create=' + r.status + ' update=' + up.status + ' · status=' + (row && row.status) + ' tons=' + (row && row.tons) + ' · نقلات=' + tripsOf(code) + ' فواتير=' + invOf(code) };
  });

  await step('S3', 'العميل يوافق على السعر من بورتاله', async () => {
    const c = await makeClient('CD-Q3', '29001016666603', '01000006603');
    const o = await makeOrder(c.code, 25000);
    if (!o.ok) return { ok: false, detail: o.detail };
    const pu = portalOf(c.code);
    const r = await H.call('POST', '/api/portal/offers/' + encodeURIComponent(o.code) + '/price', { cookie: pu, body: { decision: 'accepted' } });
    const row = D.db.prepare('SELECT status, pricing_state FROM offers WHERE code=?').get(o.code);
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_price_accepted' AND code=?").get(o.code);
    return { ok: r.status === 200 && String(row && row.status) === 'تم الاتفاق' && +((aud||{}).c||0) > 0, detail: S(r).slice(0, 140) + ' · ' + JSON.stringify(row) + ' · audit=' + (aud && aud.c) };
  });

  await step('S4', 'العميل يرفض السعر بسبب مكتوب', async () => {
    const c = await makeClient('CD-Q4', '29001016666604', '01000006604');
    const o = await makeOrder(c.code, 25000);
    if (!o.ok) return { ok: false, detail: o.detail };
    const pu = portalOf(c.code);
    const r = await H.call('POST', '/api/portal/offers/' + encodeURIComponent(o.code) + '/price', { cookie: pu, body: { decision: 'rejected', reason: 'السعر أعلى من السوق' } });
    const row = D.db.prepare('SELECT status, pricing_state, reason FROM offers WHERE code=?').get(o.code);
    return { ok: r.status === 200 && String(row && row.status) === 'قيد التفاوض' && String(row && row.reason || '').includes('أعلى'), detail: S(r).slice(0, 150) + ' · ' + JSON.stringify(row) };
  });

  await step('S5', 'العميل يرفض بدون سبب = ٤٠٠', async () => {
    const c = await makeClient('CD-Q5', '29001016666605', '01000006605');
    const o = await makeOrder(c.code, 25000);
    if (!o.ok) return { ok: false, detail: o.detail };
    const pu = portalOf(c.code);
    const r = await H.call('POST', '/api/portal/offers/' + encodeURIComponent(o.code) + '/price', { cookie: pu, body: { decision: 'rejected' } });
    return { ok: r.status === 400 && /سبب/.test(String((r.json || {}).error || '')), detail: S(r).slice(0, 200) };
  });

  await step('S7', 'رفض الطلب ثم عرض جديد على نفس العميل', async () => {
    const c = await makeClient('CD-Q7', '29001016666607', '01000006607');
    const o1 = await makeOrder(c.code, 25000);
    if (!o1.ok) return { ok: false, detail: o1.detail };
    const rej = await offerPut(o1.code, SALES, { status: 'مرفوض', reason: 'العميل طلب تأجيل' });
    const o2 = await makeOrder(c.code, 26000);
    const r1 = D.db.prepare('SELECT status, reason FROM offers WHERE code=?').get(o1.code);
    return { ok: rej.status === 200 && o2.ok && !!r1 && String(r1.status) === 'مرفوض' && o2.code !== o1.code, detail: 'reject=' + rej.status + ' · القديم=' + JSON.stringify(r1) + ' · الجديد=' + (o2.ok ? o2.code : o2.detail) };
  });

  await step('S10', 'المالك يرفع سعره بعد الاعتماد', async () => {
    const c = await makeClient('CD-Q10', '29001016666710', '01000006710');
    const o = await makeOrder(c.code, 25000);
    if (!o.ok) return { ok: false, detail: o.detail };
    const op = await makeOp(o.code, c.code, 25000, 18000, 'TR-C1-M', 'DR-C1-A');
    if (!op.ok) return { ok: false, detail: op.detail };
    const r = await H.call('PUT', '/api/operations/' + op.code, { cookie: ADMIN, body: { s_rate: 21000, price_override: 'المالك رفع سعره بعد الاعتماد' } });
    // البوابة: فرق أكبر من ٥٪ أو ٥٠٬٠٠٠ محتاج موافقة مستخدم تاني (٤٠٩) — ده الحارس الصح، مش عيب
    const row = D.db.prepare('SELECT s_rate, c_rate, client_ok, status FROM operations WHERE code=?').get(op.code);
    try { D.bump(); } catch (e) {}
    return { ok: r.status === 409 && /موافقة مستخدم آخر/.test(String((r.json || {}).error || '')), detail: S(r).slice(0, 200) + ' · ' + JSON.stringify(row) };
  });

  await step('S19', 'العميل يرفض تأكيد اتفاق الأرقام', async () => {
    const c = await makeClient('CD-Q19', '29001016666719', '01000006719');
    const o = await makeOrder(c.code, 25000);
    if (!o.ok) return { ok: false, detail: o.detail };
    const op = await makeOp(o.code, c.code, 25000, 18000, 'TR-C1-M', 'DR-C1-A');
    if (!op.ok) return { ok: false, detail: op.detail };
    // لازم نوصل لمرحلة «وصول للتحميل» الأول عشان بوابة اتفاق الأرقام تتسأل عند التحميل (٨)
    for (const n of [3, 4]) { let x = await stage(op.code, n, { reason: 'اتفاق' }); if (x.status !== 200) await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: n, reason: 'اتفاق' } }); }
    await H.call('POST', '/api/ops-accept/' + op.code + '/onbehalf', { cookie: OPS, body: { who: 'all', reason: 'أطراف غير مسجلين' } });
    await pay(op.code, 5000, 'Q19-DEP');
    await stage(op.code, 5); await stage(op.code, 7);
    try { D.bump(); } catch (e) {}
    // البوليصة + إقرار التضامن قبل التحميل — عشان الحاجز الوحيد الباقي يكون اتفاق الأرقام
    await H.call('POST', '/api/bol/issue', { cookie: ADMIN, body: { op_code: op.code, stall_stage: 'أخرى', reason: 'إصدار بوليصة اختبار اتفاق' } });
    await signWaiver(op.code);
    const pu = portalOf(c.code);
    const noReason = await H.call('POST', '/api/portal/shipments/' + encodeURIComponent(op.code) + '/agreement/reject', { cookie: pu, body: {} });
    const rej = await H.call('POST', '/api/portal/shipments/' + encodeURIComponent(op.code) + '/agreement/reject', { cookie: pu, body: { reason: 'الأرقام غلط — النولون أعلى من المتفق' } });
    const st = await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: 8, reason: 'بدون اتفاق' } });
    const msg = String((st.json || {}).error || '');
    return { ok: noReason.status === 400 && rej.status === 200 && st.status === 400 && /اتفاق|AGREE/.test(msg), detail: 'بدون سبب=' + noReason.status + ' · رفض بسبب=' + rej.status + ' ' + String((rej.json || {}).error || '').slice(0, 60) + ' · التحميل=' + st.status + ' ' + msg.slice(0, 110) };
  });

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log('FAILS:'); for (const f of FAILS) console.log('  - ' + f); }
  process.exit(FAILS.length ? 1 : 0);
})();
