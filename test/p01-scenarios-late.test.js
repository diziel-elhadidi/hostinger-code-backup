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
const H = require('./_evharness').boot('p01late');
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
// مجموعة «حالات متأخرة» — الحالات ٢١ · ٢٤ · ٢٩ · ٣٦ · ٣٩ · ٤٣ · ٤٤ من مصفوفة الـ٥٠
// ---------------------------------------------------------------------------
const PIX2 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pts = (code) => { try { return D.db.prepare('SELECT COUNT(*) c FROM track_points WHERE operation=?').get(code).c; } catch (e) { return -1; } };
const probes = [];

(async () => {
  fixture();
  let cl, ord, op, CLEAN_OP = null, CLEAN_PARTY = null;
  await step('L0', 'تجهيز رحلة لحد «تحرك للتسليم»', async () => {
    cl = await makeClient('CD-L1', '29001015555501', '01000005501');
    if (!cl.r.json || !cl.r.json.code) return { ok: false, detail: 'العميل: ' + S(cl.r) };
    ord = await makeOrder(cl.code, 25000);
    if (!ord.ok) return { ok: false, detail: ord.detail };
    op = await makeOp(ord.code, cl.code, 25000, 18000, 'TR-C1-M', 'DR-C1-A');
    if (!op.ok) return { ok: false, detail: op.detail };
    try { for (const t of ['operations', 'offers', 'parties', 'drivers']) D.db.prepare('UPDATE ' + t + ' SET is_test=0').run(); } catch (e) {}
    await H.call('POST', '/api/operations/' + op.code + '/approve', { cookie: ADMIN, body: { reason: 'اعتماد' } });
    for (const n of [3, 4]) { let x = await stage(op.code, n, { reason: 'تشغيل' }); if (x.status !== 200) await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: n, reason: 'تشغيل' } }); }
    await H.call('POST', '/api/ops-accept/' + op.code + '/onbehalf', { cookie: OPS, body: { who: 'all', reason: 'أطراف غير مسجلين' } });
    await pay(op.code, 5000, 'L-DEP');
    const ag = await agreeClient(op.code, cl.code);
    await stage(op.code, 5); await stage(op.code, 7);
    await H.call('POST', '/api/bol/issue', { cookie: ADMIN, body: { op_code: op.code, stall_stage: 'أخرى', reason: 'إصدار بوليصة اختبار متأخرات' } });
    await signWaiver(op.code);
    const s8 = await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: 8, reason: 'تحميل' } });
    for (const n of [9, 10]) await H.call('POST', '/api/driver/stage', { cookie: DRV_A, body: { stage: n } });
    try { D.bump(); } catch (e) {}
    return { ok: ag.status === 200 && s8.status === 200, detail: 'op=' + op.code + ' · agree=' + ag.status + ' s8=' + s8.status };
  });

  await step('S21', 'انقطاع الشبكة ثم إعادة إرسال نفس نقاط التتبع', async () => {
    const batch = { points: [{ lat: 30.1, lng: 31.3, ts: now }, { lat: 30.11, lng: 31.31, ts: now }] };
    const r1 = await H.call('POST', '/api/driver/points', { cookie: DRV_A, body: batch, headers: { 'x-idem-key': 'L21-A' } });
    const n1 = pts(op.code);
    const r2 = await H.call('POST', '/api/driver/points', { cookie: DRV_A, body: batch, headers: { 'x-idem-key': 'L21-A' } });
    const n2 = pts(op.code);
    const r3 = await H.call('POST', '/api/driver/points', { cookie: DRV_A, body: batch, headers: { 'x-idem-key': 'L21-B' } });
    const n3 = pts(op.code);
    return { ok: r1.status === 200 && n2 === n1, detail: 'أول إرسال=' + r1.status + ' نقاط=' + n1 + ' · نفس المفتاح=' + r2.status + ' نقاط=' + n2 + ' · مفتاح جديد=' + r3.status + ' نقاط=' + n3 };
  });

  await step('S23', 'المالك يسأل عن موقع عربيته من بورتاله', async () => {
    let tp = null; try { tp = D.db.prepare('SELECT truck,lat,lng,ts FROM truck_positions WHERE truck=? ORDER BY rowid DESC LIMIT 1').get('TR-C1-M'); } catch (e) { tp = null; }
    const OWN_ID = H.user('c1_lown', 'portal', { party: 'OW-C1' });
    try { D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify({ member: true, fleet: true, owner: true, accounts: true }), OWN_ID); D.bump(); } catch (e) {}
    const own = H.sess(OWN_ID);
    const cands = ['/api/portal/home', '/api/portal/fleet', '/api/portal/vehicles', '/api/portal/my/trucks', '/api/portal/trucks/live'];
    const got = [];
    for (const u2 of cands) { const r = await H.call('GET', u2, { cookie: own }); const j = JSON.stringify(r.json || {}); const hasPos = /"lat"|"lng"/.test(j) && /TR-C1-M/.test(j); got.push(u2.replace('/api/portal', '') + '=' + r.status + (hasPos ? '📍' : '')); }
    return { ok: !!tp && got.some(x => x.includes('📍')), detail: 'truck_positions=' + JSON.stringify(tp) + ' · البورتال: ' + got.join(' · ') };
  });

  await step('S24', 'شركة تأمين تطلب بيانات حادث', async () => {
    try { H.ins('parties', { code: 'INS-C1', name: 'شركة تأمين فيكستشر', type: 'شركة تأمين', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now }); } catch (e) {}
    const s = H.sess(H.user('c1_ins', 'portal', { party: 'INS-C1' }));
    const cands = ['/api/portal/shipments/' + encodeURIComponent(op.code) + '/incident', '/api/ins/claims', '/api/insurance/claims', '/api/portal/claims'];
    for (const u2 of cands) { const r = await H.call('GET', u2, { cookie: s }); probes.push(u2 + '=' + r.status); }
    const okAny = probes.some(x => !x.endsWith('=404'));
    return { ok: okAny, detail: probes.join(' · ') };
  });

  await step('S29', 'العميل يفتح نزاع استلام', async () => {
    const pu = H.sess(H.user('c1_lcli', 'portal', { party: cl.code }));
    const noNote = await H.call('POST', '/api/portal/shipments/' + encodeURIComponent(op.code) + '/dispute', { cookie: pu, body: {} });
    const withNote = await H.call('POST', '/api/portal/shipments/' + encodeURIComponent(op.code) + '/dispute', { cookie: pu, body: { reason: 'البضاعة وصلت ناقصة ٣ طرود', kind: 'أخرى' } });
    const staff = await H.call('POST', '/api/operations/' + op.code + '/dispute', { cookie: OPS, body: { kind: 'أخرى', note: 'نزاع مسجل من التشغيل للاختبار' } });
    return { ok: withNote.status === 200 && staff.status === 200, detail: 'عميل بدون سبب=' + noNote.status + ' · عميل بسبب=' + withNote.status + ' · التشغيل=' + staff.status + ' ' + String((staff.json || {}).error || '').slice(0, 90) };
  });

  await step('S43', 'إلغاء نقلة بعد التحميل', async () => {
    const opsTry = await H.call('POST', '/api/operations/' + op.code + '/cancel', { cookie: OPS, body: { reason: 'محاولة موظف تشغيل' } });

    const noWhy = await H.call('POST', '/api/operations/' + op.code + '/cancel', { cookie: ADMIN, body: {} });
    const withWhy = await H.call('POST', '/api/operations/' + op.code + '/cancel', { cookie: ADMIN, body: { reason: 'العميل ألغى الشحنة بعد التحميل' } });
    // تشخيص: لو السبب محفوظ على الصف قبل النداء، هل الإلغاء بيعدي؟

    // (د) نقلة تانية من غير أي دفعات — الإلغاء لازم يعدي ويسجل السبب
    const c9 = await makeClient('CD-L43', '29001015555443', '01000005443');
    const o9 = await makeOrder(c9.code, 20000);
    const op9 = o9.ok ? await makeOp(o9.code, c9.code, 20000, 15000, 'TR-C1-L', 'DR-C1-C') : { ok: false };
    let clean = { status: 0, json: {} };
    if (op9.ok) await H.call('POST', '/api/operations/' + op9.code + '/approve', { cookie: ADMIN, body: { reason: 'اعتماد قبل الإلغاء' } });
    try { if (op9.ok) { for (const t of ['operations','offers','parties']) D.db.prepare('UPDATE ' + t + ' SET is_test=0').run(); D.bump(); } } catch (e) {}
    if (op9.ok) clean = await H.call('POST', '/api/operations/' + op9.code + '/cancel', { cookie: ADMIN, body: { reason: 'العميل ألغى قبل التحميل' } });
    const cleanRow = op9.ok ? D.db.prepare('SELECT status, cancel_reason FROM operations WHERE code=?').get(op9.code) : null;
    CLEAN_OP = op9.ok ? op9.code : null; CLEAN_PARTY = c9.code;
    const row = D.db.prepare('SELECT status FROM operations WHERE code=?').get(op.code);
    const okAll = opsTry.status === 403 && noWhy.status === 400 && withWhy.status === 400 && clean.status === 200 && cleanRow && cleanRow.status === 'ملغاة';
    return { ok: okAll, detail: 'موظف تشغيل=' + opsTry.status + ' · بسبب=' + withWhy.status + ' «' + String((withWhy.json || {}).error || '').slice(0, 60) + '» · نقلة نضيفة=' + clean.status + ' ' + JSON.stringify(cleanRow) + ' · ' + (row && row.status) + ' · ' + 'موظف تشغيل=' + opsTry.status + ' «' + String((opsTry.json || {}).error || '').slice(0, 40) + '» · بدون سبب=' + noWhy.status + ' ' + String((noWhy.json || {}).error || '').slice(0, 90) + ' · بسبب=' + withWhy.status + ' · ' + JSON.stringify(row) };
  });

  await step('S44', 'العميل يشوف نقلة ملغية في بورتاله', async () => {
    const pu = H.sess(H.user('c1_lcli2', 'portal', { party: CLEAN_PARTY || cl.code }));
    const r = await H.call('GET', '/api/portal/shipment/' + encodeURIComponent(CLEAN_OP || op.code), { cookie: pu });
    const j = r.json || {};
    const st = String(j.status || (j.row && j.row.status) || '');
    let inv = -1; try { inv = D.db.prepare('SELECT COUNT(*) c FROM invoices WHERE op_code=?').get(op.code).c; } catch (e) { inv = 'n/a'; }
    return { ok: r.status === 200 && /ملغاة/.test(JSON.stringify(j)) && /العميل ألغى/.test(JSON.stringify(j)), detail: r.status + ' · status=' + st + ' · ملغاة=' + !!j.cancelled + ' · سبب=' + String(j.cancel_reason || '').slice(0, 40) + ' · فواتير=' + inv };
  });

  await step('S36', 'بند تأمين في الفاتورة (قرار ٢١ ديسمبر: القسط جوه النقل مش سطر مستقل)', async () => {
    // نقلة تانية فيها تأمين بضاعة (مش ملغية) — نشوف هل التأمين بيطلع بند مستقل في الفاتورة
    const c2 = await makeClient('CD-L36', '29001015555536', '01000005536');
    const o2 = await makeOrder(c2.code, 25000);
    const op2 = o2.ok ? await makeOp(o2.code, c2.code, 25000, 18000, 'TR-C1-S', 'DR-C1-B') : { ok: false };
    let lines2 = [];
    if (op2.ok) {
      await H.call('PUT', '/api/operations/' + op2.code, { cookie: ADMIN, body: { ins_price: 500, ins_company: 'شركة تأمين فيكستشر' } });
      await H.call('POST', '/api/operations/' + op2.code + '/approve', { cookie: ADMIN, body: { reason: 'اعتماد فاتورة تأمين' } });
      const iv = await H.call('POST', '/api/invoices/from-op', { cookie: ACC, body: { op_code: op2.code } });
      try { lines2 = D.db.prepare('SELECT * FROM invoice_lines WHERE invoice_no IN (SELECT invoice_no FROM invoices WHERE op_code=?)').all(op2.code); } catch (e) { lines2 = []; }
      var insStatus = iv.status;
    }
    const ins = { status: insStatus || 0, json: {} };
    const insLine = lines2.some(l => /تأمين/.test(JSON.stringify(l)));
    return { ok: ins.status === 200 && !insLine, detail: 'متوافق مع القرار (مفيش سطر مستقل) · فاتورة=' + ins.status + ' · بنود=' + lines2.length + ' · بند تأمين=' + (insLine ? 'أيوه' : 'لأ') + ' · ' + JSON.stringify(lines2).slice(0, 200) };
  });

  await step('S39', 'مزوّد خدمة يصدر مطالبة على نقلة', async () => {
    const s = H.sess(H.user('c1_sup', 'portal', { party: 'OW-C1' }));
    const cands = ['/api/portal/claims', '/api/claims', '/api/workshop/requests'];
    const res2 = [];
    for (const u2 of cands) { const r = await H.call('POST', u2, { cookie: s, body: { op: op.code, amount: 3000, note: 'مطالبة ورشة' } }); res2.push(u2 + '=' + r.status); }
    return { ok: res2.some(x => !x.endsWith('=404')), detail: res2.join(' · ') };
  });

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log('FAILS:'); for (const f of FAILS) console.log('  - ' + f); }
  process.exit(FAILS.length ? 1 : 0);
})();
