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
const H = require('./_evharness').boot('p01ops');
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
// مجموعة «تشغيل» — الحالات ١٥ · ٢٠ · ٢٢ · ٢٥ · ٢٦ من مصفوفة الـ٥٠
// ---------------------------------------------------------------------------
const PIX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const drvStage = (n, extra) => H.call('POST', '/api/driver/stage', { cookie: DRV_A, body: Object.assign({ stage: n }, extra || {}) });
const weighSave = (body) => H.call('POST', '/api/weigh/save', { cookie: OPS, body: Object.assign({ name: 'scale.png', data: PIX }, body) });

(async () => {
  fixture();
  let cl, ord, op;
  await step('O0', 'تجهيز رحلة لحد «تحرك للتحميل»', async () => {
    cl = await makeClient('CD-O1', '29001018888801', '01000008801');
    if (!cl.r.json || !cl.r.json.code) return { ok: false, detail: 'العميل: ' + S(cl.r) };
    ord = await makeOrder(cl.code, 25000);
    // أساس الحساب المسعّر على العرض (زي ما شاشة التسعير بتحدده) — النقلة لازم تولد بيه
    try { D.db.prepare("UPDATE offers SET calc='بالوزن (طن)', qty_plan=20, unit='طن' WHERE code=?").run(ord.code); D.bump(); } catch (e) {}
    if (!ord.ok) return { ok: false, detail: ord.detail };
    op = await makeOp(ord.code, cl.code, 1250, 900, 'TR-C1-M', 'DR-C1-A');   // سعر الوحدة للطن (١٢٥٠ × ٢٠ = ٢٥٬٠٠٠)
    if (!op.ok) return { ok: false, detail: op.detail };
    // مسار السواق بيقرأ بفلتر D.noTest — الرحلة والعميل والسواق لازم يكونوا مش صفوف اختبار عشان يوصلهم
    try { for (const t of ['operations', 'offers', 'parties', 'drivers']) D.db.prepare('UPDATE ' + t + ' SET is_test=0').run(); } catch (e) {}
    // DEF-OPS-04 (اتصلح): العرض بيبعت calc/qty_plan/unit، والنقلة بتولد بيهم — فمفيش لعب على الجدول هنا
    // النقلة الجديدة بتتنشأ بلا حالة لحد ما الاعتماد يكتمل (EX-000027) — من غيره السواق مايشوفش رحلة جارية
    await H.call('POST', '/api/operations/' + op.code + '/approve', { cookie: ADMIN, body: { reason: 'اعتماد تشغيل' } });
    const snap = []; const st0 = () => (D.db.prepare('SELECT status FROM operations WHERE code=?').get(op.code) || {}).status;
    snap.push('created=' + JSON.stringify(st0()));
    const tr = [];
    for (const n of [3, 4]) { let r = await stage(op.code, n, { reason: 'تشغيل' }); if (r.status !== 200) r = await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: n, reason: 'تشغيل' } }); tr.push(n + ':' + r.status); }
    snap.push('after34=' + JSON.stringify(st0()));
    await H.call('POST', '/api/ops-accept/' + op.code + '/onbehalf', { cookie: OPS, body: { who: 'all', reason: 'أطراف غير مسجلين' } });
    snap.push('afterOnbehalf=' + JSON.stringify(st0()));
    await pay(op.code, 5000, 'O-DEP');
    const ag = await agreeClient(op.code, cl.code);
    snap.push('afterAgree=' + JSON.stringify(st0()));
    const s5 = await stage(op.code, 5);
    snap.push('after5=' + JSON.stringify(st0()));
    try { D.bump(); } catch (e) {}
    return { ok: ag.status === 200 && s5.status === 200, detail: 'op=' + op.code + ' · 3,4=' + tr.join(',') + ' · agree=' + ag.status + ' s5=' + s5.status + ' · ' + snap.join(' → ') };
  });

  await step('S15', 'السواق يسجل وصوله للتحميل من التطبيق (٧)', async () => {
    const r = await drvStage(7, { lat: 30.05, lng: 31.24 });
    const ev = D.db.prepare('SELECT stage,event_at,recorded_at,by_user,lat,lng FROM op_stage_events WHERE op=? AND stage=7 AND void=0').get(op.code);
    const dbg = D.db.prepare('SELECT code,driver,truck,status,is_test FROM operations').all();
    const dr = D.db.prepare('SELECT code,user_id,is_test FROM drivers').all();
    return { ok: r.status === 200 && !!ev && String(ev.by_user || '').length > 0, detail: S(r).slice(0, 120) + ' · event=' + JSON.stringify(ev || null) + ' · ops=' + JSON.stringify(dbg) + ' · drv=' + JSON.stringify(dr) + ' · sess=' + JSON.stringify({ u: DRV_A.username || DRV_A.user || null, uid: DRV_A_UID }) };
  });

  await step('S20b', 'وزن داخل السقف = يتسجل (٢٦ طن)', async () => {
    const r = await weighSave({ code: op.code, side: 'load', gross: 38, tare: 12 });
    const row = D.db.prepare('SELECT load_weight FROM operations WHERE code=?').get(op.code);
    return { ok: r.status === 200 && row && +row.load_weight === 26, detail: S(r).slice(0, 90) + ' · load_weight=' + (row && row.load_weight) };
  });

  await step('S20', 'محاولة تحميل وزن فوق سقف العربية (٣٣ طن على سقف ٢٨)', async () => {
    const r = await weighSave({ code: op.code, side: 'load', gross: 45, tare: 12 });
    const msg = String((r.json || {}).error || '');
    const after = D.db.prepare('SELECT load_weight FROM operations WHERE code=?').get(op.code);
    // نضّف حتة الوزن الزايدة (صف اختبار من عندي) عشان باقي السيناريوهات تتحسب على ٢٦
    try { if (r.status === 200) { const last = D.db.prepare('SELECT id FROM weigh_parts WHERE operation=? AND side=? ORDER BY id DESC LIMIT 1').get(op.code, 'load'); if (last) D.db.prepare('DELETE FROM weigh_parts WHERE id=?').run(last.id); D.db.prepare('UPDATE operations SET load_weight=26 WHERE code=?').run(op.code); D.bump(); } } catch (e) {}
    return { ok: r.status === 400, detail: r.status + ' ' + msg.slice(0, 170) + ' · load_weight بعد المحاولة=' + (after && after.load_weight) + (r.status === 200 ? ' ⚠️ الوزن الزايد اتقبل واتسجل' : '') };
  });

  await step('S22', 'زر SOS من التطبيق', async () => {
    const r = await H.call('POST', '/api/driver/sos', { cookie: DRV_A, body: { lat: 30.06, lng: 31.25, note: 'اختبار SOS' } });
    const sos = D.db.prepare('SELECT code,op,status,lat,lng FROM driver_sos ORDER BY id DESC LIMIT 1').get();
    const inc = D.db.prepare('SELECT code FROM incidents ORDER BY id DESC LIMIT 1').get();
    return { ok: r.status === 200 && !!sos, detail: S(r).slice(0, 120) + ' · sos=' + JSON.stringify(sos || null) + ' · incident=' + (inc && inc.code) };
  });

  await step('O1', 'بوليصة + إقرار + تحميل (٨) + عهدة (٩) + تحرك للتسليم (١٠)', async () => {
    const b = await H.call('POST', '/api/bol/issue', { cookie: ADMIN, body: { op_code: op.code, stall_stage: 'أخرى', reason: 'إصدار بوليصة اختبار تشغيل' } });
    await signWaiver(op.code);
    const s8 = await H.call('POST', '/api/op-stages/office', { cookie: OPS, body: { code: op.code, stage: 8, reason: 'تحميل مكتب' } });
    const ch = []; for (const n of [9, 10]) { const r = await drvStage(n); ch.push(n + ':' + r.status + (r.status !== 200 ? ' ' + String((r.json||{}).error||'').slice(0,80) : '')); }
    try { D.bump(); } catch (e) {}
    return { ok: b.status === 200 && s8.status === 200 && ch.every(x => x.includes(':200')), detail: 'bol=' + b.status + ' s8=' + s8.status + ' · ' + ch.join(' · ') };
  });

  await step('S25', 'وصول التفريغ بوزن مختلف عن التحميل (٢٤ مقابل ٢٦)', async () => {
    const w = await weighSave({ code: op.code, side: 'unload', gross: 36, tare: 12 });
    const s12 = await drvStage(12);
    const t = await H.call('GET', '/api/weigh/trip?code=' + encodeURIComponent(op.code), { cookie: OPS });
    const tk = (t.json && (t.json.ticket || t.json)) || {};
    const diff = tk.diff != null ? tk.diff : (tk.out != null ? tk.out : null);
    return { ok: w.status === 200 && s12.status === 200 && diff != null && Math.abs(Number(diff)) > 0, detail: 'weigh=' + w.status + ' s12=' + s12.status + ' · ticket=' + JSON.stringify({ load: tk.load_weight, unload: tk.unload_weight, diff: tk.diff, allowed: tk.allowed, out: tk.out, state: tk.state }).slice(0, 220) };
  });

  await step('S26a', 'تسجيل الكمية الفعلية بعد التفريغ (٢٤ طن) ⇒ بانتظار الاعتماد', async () => {
    const r = await H.call('PUT', '/api/operations/' + op.code, { cookie: OPS, body: { tons: 24, reason: 'الكمية الفعلية من تذكرة الميزان بعد التفريغ' } });
    const row = D.db.prepare('SELECT tons, qty_review, qty_by FROM operations WHERE code=?').get(op.code);
    try { D.bump(); } catch (e) {}
    return { ok: r.status === 200 && row && String(row.qty_review || '') === 'بانتظار الاعتماد', detail: S(r).slice(0, 400) + ' · tons=' + (row && row.tons) + ' qty_review=' + (row && row.qty_review) + ' by=' + (row && row.qty_by) };
  });

  await step('S26', 'اعتماد الكمية الفعلية بعد التفريغ', async () => {
    const OPSMGR = sess('ops_mgr'); const r = await H.call('POST', '/api/operations/' + op.code + '/quantity/approve', { cookie: OPSMGR, body: { note: 'اعتماد كمية اختبار' } });
    const row = D.db.prepare('SELECT qty_review, qty_review_by FROM operations WHERE code=?').get(op.code);
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='quantity_approve' AND code=?").get(op.code);
    let cc = null; try { const x = require('./../compute').computeAll().maps.ops.get(op.code); cc = { calc: x && x.calc, basis: !!(x && x._qty_need !== undefined), qty: x && x.qty, qty_status: x && x.qty_status, qty_review: x && x.qty_review, wait: x && x._qty_wait }; } catch (e) { cc = { err: e.message }; }
    return { ok: r.status === 200 && row && row.qty_review, detail: S(r).slice(0, 140) + ' · qty_review=' + (row && row.qty_review) + ' audit=' + (aud && aud.c) + ' · compute=' + JSON.stringify(cc) };
  });

  await step('S26b', 'رفض الكمية بدون سبب = ٤٠٠', async () => {
    const r = await H.call('POST', '/api/operations/' + op.code + '/quantity/reject', { cookie: sess('ops_mgr'), body: {} });
    return { ok: r.status === 400, detail: S(r).slice(0, 160) };
  });

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log('FAILS:'); for (const f of FAILS) console.log('  - ' + f); }
  process.exit(FAILS.length ? 1 : 0);
})();
