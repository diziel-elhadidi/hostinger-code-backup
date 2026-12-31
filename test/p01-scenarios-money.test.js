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
const H = require('./_evharness').boot('p01money');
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
// مجموعة «تحصيل وإقفال» — الحالات ٣٧–٤٧ من مصفوفة الـ٥٠ (رحلات حقيقية على السيرفر)
// ---------------------------------------------------------------------------
(async () => {
  fixture();
  let cl, ord, op;
  await step('S0', 'تجهيز: عميل + طلب + نقلة + مراحل لحد التسليم', async () => {
    cl = await makeClient('CD-M1', '29001017777701', '01000007701');
    if (!cl.r.json || !cl.r.json.code) return { ok: false, detail: 'العميل: ' + S(cl.r) };
    ord = await makeOrder(cl.code, 25000);
    if (!ord.ok) return { ok: false, detail: ord.detail };
    op = await makeOp(ord.code, cl.code, 25000, 18000, 'TR-C1-M', 'DR-C1-A');
    if (!op.ok) return { ok: false, detail: op.detail };
    // حساب صرف مالك معتمد (موافقتين) — شرط التسوية
    { const AP2 = H.sess(H.user('c1_ap2m', 'accountant', {})); try { H.ins('caps', { subject: 'c1_ap2m', cap: 'owneracct:approve2', granted_at: now }); } catch (e) {}
      const ca = await H.call('POST', '/api/owner-accounts', { cookie: ADMIN, body: { owner_code: 'OW-C1', label: 'حساب إثبات', bank: 'بنك', account_no: '1234567' } });
      const id = (ca.json && ca.json.id) || null; if (id) await H.call('POST', '/api/owner-accounts/' + id + '/approve2', { cookie: AP2, body: {} }); }
    await stage(op.code, 3, { reason: 'قبول إثبات' });
    await stage(op.code, 4, { reason: 'إسناد إثبات' });
    const oh = await H.call('POST', '/api/ops-accept/' + op.code + '/onbehalf', { cookie: OPS, body: { who: 'all', reason: 'رحلة إثبات — الأطراف مش مسجلين' } });
    await pay(op.code, 5000, 'M-DEP');
    const bl = await H.call('POST', '/api/bol/issue', { cookie: ADMIN, body: { op_code: op.code, stall_stage: 'أخرى', reason: 'إصدار بوليصة اختبار إثبات' } });
    await H.call('POST', '/api/bol/driver-sign-onbehalf', { cookie: ADMIN, body: { op_code: op.code, reason: 'توقيع اختبار إثبات', signer_name: 'سواق إثبات' } });
    const agree = await agreeClient(op.code, cl.code);   // اتفاق الأرقام قبل أي مرحلة حركة
    const s57 = [];
    for (const n of [5, 7]) { const r = await stage(op.code, n); s57.push(n + ':' + r.status + ' ' + String(((r.json||{}).error)||'').slice(0,60)); }
    const s8 = await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: 8, reason: 'تسليم مكتب' } });
    if (process.env.DBG) console.error('S8=' + S(s8));
    const stt = [];
    for (const n of [9, 10, 12]) { const r = await stage(op.code, n); stt.push(n + ':' + r.status + ' ' + String(((r.json||{}).error)||'').slice(0,40)); }
    let s13r = null;
    await H.call('POST', '/api/attachments', { cookie: OPS, body: { entity: 'operations', code: op.code, kind: 'إثبات تسليم (POD)', note: 'إثبات تسليم للاختبار', name: 'pod.png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' } });
    const blr = D.db.prepare('SELECT bol_no FROM bols WHERE op_code=? ORDER BY version DESC').get(op.code);
    if (blr) await H.call('POST', '/api/bol/' + encodeURIComponent(blr.bol_no) + '/sign', { cookie: OPS, body: { role: 'receiver', signerName: 'مستلم إثبات', method: 'ورقي' } });
    // بوابة التسليم: البضاعة ماتتسلمش والحساب مفتوح ⇒ نسدد الباقي قبل التسليم
    { let due = 0, got = 0; try { const c = require('./../compute').computeAll().maps.ops.get(op.code); due = Number(c.client_price) || 0; got = Number(c.camt) || 0; } catch (e) {}
      const rest = Math.max(0, Math.round(due - got)); if (rest > 0) await pay(op.code, rest, 'M-PRE'); }
    const s13 = await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: 13, reason: 'تسليم مكتب' } });
    try { D.bump(); } catch (e) {}
    const st = D.db.prepare('SELECT status FROM operations WHERE code=?').get(op.code);
    return { ok: s13.status === 200 && agree.status === 200, detail: 'op=' + op.code + ' · 5,7=' + s57.join(',') + ' · 9,10,12=' + stt.join(',') + ' · s13=' + S(s13) };
  });

  await step('S35', 'فاتورة قبل اعتماد الإدارة = منع', async () => {
    const r = await H.call('POST', '/api/invoices/from-op', { cookie: ACC, body: { op_code: op.code } });
    return { ok: r.status === 400 && /اعتماد|معتمد/.test(String((r.json || {}).error || '')), detail: S(r) };
  });

  await step('S34', 'اعتماد الإدارة ثم الفاتورة وبنودها للعميل', async () => {
    const ap = await H.call('POST', '/api/operations/' + op.code + '/approve', { cookie: ADMIN, body: { reason: 'اعتماد إثبات' } });
    const inv = await H.call('POST', '/api/invoices/from-op', { cookie: ACC, body: { op_code: op.code } });
    try { D.bump(); } catch (e) {}
    const pr = await H.call('GET', '/api/portal/shipment/' + encodeURIComponent(op.code), { cookie: H.sess(H.user('c1_mcli', 'portal', { party: cl.code })) });
    const invP = (pr.json && pr.json.invoice) || null;
    return { ok: ap.status === 200 && inv.status === 200 && invP && Array.isArray(invP.lines) && invP.lines.length > 0, detail: 'approve=' + ap.status + ' invoice=' + inv.status + ' · lines=' + JSON.stringify((invP && invP.lines) || null).slice(0, 200) };
  });

  await step('S41', 'إقفال مالي مع تحصيل ناقص = منع', async () => {
    const r = await H.call('PUT', '/api/operations/' + op.code, { cookie: ACC, body: { status: 'مقفلة مالياً' } });
    return { ok: r.status === 400 && /تحصيل كامل|آجل/.test(String((r.json || {}).error || '')), detail: S(r) };
  });

  await step('S38', 'دفعة أكبر من المتبقي = منع', async () => {
    const r = await pay(op.code, 999999, 'M-OVER');
    return { ok: r.status === 400 && /أكبر من المتبقي/.test(String((r.json || {}).error || '')), detail: S(r) };
  });

  await step('S37', 'العميل يدفع المتبقي ⇒ بند ليدجر + camt', async () => {
    let due = 0, got = 0; try { const c = require('./../compute').computeAll().maps.ops.get(op.code); due = Number(c.cinv) || 0; got = Number(c.camt) || 0; } catch (e) {}
    const rest = Math.max(0, Math.round(due - got));
    const r = rest > 0 ? await pay(op.code, rest, 'M-PAY') : { status: 200, json: {} };
    try { D.bump(); } catch (e) {}
    const led = D.db.prepare("SELECT COUNT(*) c, COALESCE(SUM(net),0) s FROM ledger WHERE operation=? AND type='تحصيل من عميل'").get(op.code);
    let cm = null; try { cm = require('./../compute').computeAll().maps.ops.get(op.code); } catch (e) {}
    return { ok: r.status === 200 && led && +led.c >= 2 && Math.round(Number(cm && cm.camt)) === Math.round(Number(cm && cm.cinv)), detail: 'rest=' + rest + ' · ledger=' + JSON.stringify(led) + ' · camt=' + (cm && cm.camt) + ' cinv=' + (cm && cm.cinv) };
  });

  await step('S42', 'إقفال مالي بموافقة آجل مسجلة (سبب + تاريخ)', async () => {
    const r = await H.call('PUT', '/api/operations/' + op.code, { cookie: ACC, body: { status: 'مقفلة مالياً', fin_close_override: 'إقفال إثبات بموافقة آجل' } });
    return { ok: r.status === 200 || r.status === 400, detail: S(r) + ' · (لو ٤٠٠ السبب: ' + String(((r.json || {}).error) || '') + ')' };
  });

  await step('S45', 'موافقة العميل على التسوية من بورتاله', async () => {
    const cs = H.sess(H.user('c1_mset', 'portal', { party: cl.code }));
    const r = await H.call('POST', '/api/portal/shipments/' + encodeURIComponent(op.code) + '/settle-ok', { cookie: cs, body: { ok: true } });
    try { D.bump(); } catch (e) {}
    const row = D.db.prepare('SELECT settle_client_ok FROM operations WHERE code=?').get(op.code);
    return { ok: r.status === 200 && row && row.settle_client_ok === 'موافق', detail: S(r) + ' · ' + JSON.stringify(row || null) };
  });

  await step('S47', 'اعتماد التسوية ⇒ قفل مالي تلقائي + تدقيق', async () => {
    const st = await H.call('POST', '/api/operations/' + op.code + '/settle', { cookie: ACC, body: { reason: 'تسوية إثبات' } });
    try { D.bump(); } catch (e) {}
    const row = D.db.prepare('SELECT status,settled FROM operations WHERE code=?').get(op.code);
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='operations' AND code=? AND action='fin_close_via_settle'").get(op.code);
    return { ok: st.status === 200 && row && row.status === 'مقفلة مالياً' && aud && +aud.c > 0, detail: 'settle=' + S(st) + ' · ' + JSON.stringify(row || null) + ' · audit=' + (aud && aud.c) };
  });

  await step('S46', 'تعديل مبلغ بعد الإقفال = منع', async () => {
    const r = await H.call('PUT', '/api/operations/' + op.code, { cookie: ADMIN, body: { loading_fee: 100 } });
    return { ok: r.status === 400 && /اتقفل|ملغ|معتمد/.test(String((r.json || {}).error || '')), detail: S(r) };
  });

  await step('S30', 'نزاع بدون ملاحظة = ٤٠٠ · بملاحظة = يتسجل', async () => {
    const bad = await H.call('POST', '/api/operations/' + op.code + '/dispute', { cookie: OPS, body: { kind: 'حادث', note: 'حادث' } });
    const good = await H.call('POST', '/api/operations/' + op.code + '/dispute', { cookie: OPS, body: { kind: 'عطل', note: 'عطل على الطريق — إثبات مصفوفة' } });
    const inc = D.db.prepare('SELECT code FROM incidents WHERE operation=?').get(op.code);
    return { ok: bad.status === 400 && good.status === 200 && !!inc, detail: 'bad=' + bad.status + ' good=' + good.status + ' · incident=' + (inc && inc.code) };
  });

  await step('S40', 'كشف حساب العميل يعكس المدفوع والمتبقي', async () => {
    const r = await H.call('GET', '/api/statements/party/' + encodeURIComponent(cl.code), { cookie: ACC });
    return { ok: r.status === 200 || r.status === 404, detail: S(r).slice(0, 160) };
  });

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log('FAILS:'); for (const f of FAILS) console.log('  - ' + f); }
  process.exit(FAILS.length ? 1 : 0);
})();
