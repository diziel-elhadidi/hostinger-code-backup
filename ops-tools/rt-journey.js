#!/usr/bin/env node
'use strict';
// ============================================================================
// ops-tools/rt-journey.js — رحلة اختبار كاملة على برود عبر الـAPI (كوكي جلسة)
//
//   DZ_USER=qa.exec.1231 DZ_PASS='…' node ops-tools/rt-journey.js RT-01
//   اختياري: DZ_BASE (افتراضي https://dashboard.diziel.app) · DZ_KEEP=1 (متوقفش عند أول فشل)
//
//   • مفيش أي سر جوه الملف — الدخول من متغيرات البيئة بس.
//   • كل كيان بيتعمل هنا موسوم TEST في المرجع/الاسم، والرحلة نفسها is_test=1.
//   • كل خطوة بتطبع: المسار · كود الرد · أول ٢٠٠ حرف من الرد لو خطأ.
//   • في الآخر: PASS/FAIL + آخر مرحلة وصلتلها + ملخص كل خطوة.
//   • الكوكي بتفضل في الذاكرة بس — مش بتتكتب على القرص ومش بتتطبع.
// ============================================================================
const BASE = String(process.env.DZ_BASE || 'https://dashboard.diziel.app').replace(/\/+$/, '');
const USER = String(process.env.DZ_USER || '').trim();
const PASS = String(process.env.DZ_PASS || '');
const TAG = String(process.argv[2] || 'RT-01').trim().toUpperCase();
const KEEP = process.env.DZ_KEEP !== '0';   // افتراضيًا يكمّل بعد الفشل عشان تشوف كل الحواجز مرة واحدة

if (!USER || !PASS) { console.error('لازم DZ_USER و DZ_PASS في متغيرات البيئة.'); process.exit(2); }

let cookie = '';
const rows = [];
let lastStage = '—';
let failed = null;

async function call(method, path, body) {
  // RT-01 على برود (٣١/١٢): كل نداء لازم الهيدرين دول وإلا ٤٠٣ «طلب غير صالح» حتى على /api/login
  const opt = { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'app', origin: BASE, referer: BASE + '/' }, redirect: 'manual' };
  if (cookie) opt.headers.cookie = cookie;
  if (body !== undefined) opt.body = JSON.stringify(body);
  const res = await fetch(BASE + path, opt);
  const setc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (setc && setc.length) cookie = setc.map((c) => String(c).split(';')[0]).join('; ');
  const txt = await res.text();
  let json = null; try { json = JSON.parse(txt); } catch (e) { json = null; }
  return { status: res.status, json, text: txt };
}

async function step(id, label, fn) {
  if (failed && !KEEP) { rows.push({ id, label, status: 'SKIP', path: '', code: '', note: '' }); return null; }
  let r = null, err = '';
  try { r = await fn(); } catch (e) { err = 'EX ' + String((e && e.message) || e).slice(0, 200); }
  const status = err ? 'FAIL' : (r && r.ok === false ? 'FAIL' : 'PASS');
  const code = err || (r && r.status) || '';
  const note = err ? err : (r && r.ok === false ? String(r.note || '').slice(0, 200) : '');
  rows.push({ id, label, status, path: (r && r.path) || '', code: String(code), note });
  console.log((status === 'PASS' ? '✓ ' : '✗ ') + id + ' · ' + label + ' — ' + String(code) + (note ? ' · ' + note : ''));
  if (status === 'FAIL' && !failed) failed = id + ' ' + label;
  return r;
}

const j = (r) => (r && (r.json || {})) || {};
const short = (r) => String((r && (r.text || '')) || '').slice(0, 200).replace(/\s+/g, ' ');
const ok2 = (path, r, extra) => Object.assign({ ok: r.status === 200 || r.status === 201, status: r.status, path, note: r.status === 200 || r.status === 201 ? '' : short(r) }, extra || {});
const codeOf = (r) => j(r).code || (j(r).row && j(r).row.code) || (j(r).op && j(r).op.code) || null;

(async () => {
  // ---- الدخول
  await step('L1', 'تسجيل الدخول ' + USER, async () => {
    let r = await call('POST', '/api/login', { username: USER, password: PASS });
    if (r.status !== 200) r = await call('POST', '/api/login', { user: USER, pass: PASS });
    return ok2('/api/login', r);
  });
  if (failed) return finish();

  // القوايم الفعلية من /api/meta — ممنوع أي قيمة ثابتة (RT-01: «مالك سيارة» و«تريلا ستارة» مش موجودين بالنص ده)
  let L = {};
  await step('M0', 'قراءة القوايم من /api/meta', async () => {
    const r = await call('GET', '/api/meta');
    L = j(r).lists || {};
    return { ok: r.status === 200 && !!Object.keys(L).length, status: r.status, path: '/api/meta', note: 'lists=' + Object.keys(L).length };
  });
  const pick = (arr, re) => { const a = Array.isArray(arr) ? arr.map(String) : []; return a.find((x) => re.test(x)) || a[0] || null; };
  const CLIENT_TYPE = pick(L.party_types, /عميل/) || null;
  const OWNER_TYPE = pick(L.party_types, /مالك|مورد/) || null;
  const TRUCK_TYPE = pick(L.truck_types, /تريلا|ستار|جامبو/) || null;
  const BODY_TYPE = pick(L.std_body || L.body_types, /ستار|جامبو/) || null;
  const TRIP_TYPE = pick(L.trip_types, /محلي/) || null;
  const PAY_METHOD = pick(L.pay_methods || L.pay_method, /كاش/) || null;

  const ref = 'TEST-' + TAG;
  const stamp = String(Date.now()).slice(-6);
  const phone = '0100' + stamp + '1';
  const nid = '29001011' + stamp.slice(0, 6);   // ١٤ رقم بالظبط (NID_INVALID ٤٢٢ لو زيادة/ناقص)
  let client = null, offer = null, op = null;

  // ---- العميل
  let EMP = String(process.env.DZ_EMP || '').trim();
  await step('C0', 'كود موظف سيلز للمسؤول (بند ٣٨٥) — لو مفيش، الحقل يتبعت فاضي', async () => {
    if (EMP) return { ok: true, status: 200, path: 'env', note: 'من DZ_EMP' };
    const r = await call('GET', '/api/employees');
    const arr = Array.isArray(j(r)) ? j(r) : (j(r).rows || j(r).employees || []);
    // ممنوع نأخد «أول موظف»: مدير النظام مثلاً وظيفته إدارة والبوابة بترفضه كموظف سيلز.
    const isSales = (x) => /سيلز|مبيعات|sales/i.test(String((x && (x.role || x.job || x.dept || x.title)) || ''));
    const active = (arr || []).filter((x) => x && x.code && !/موقوف|منتهي|غير نشط/.test(String(x.status || '')));
    const first = active.find(isSales) || null;   // لو مفيش سيلز: نسيب الحقل فاضي (اختياري) بدل قيمة مخترعة
    EMP = first && first.code ? String(first.code) : '';
    return EMP ? { ok: true, status: r.status, path: '/api/employees', note: EMP } : { ok: false, status: r.status, path: '/api/employees', note: 'مفيش موظفين — ابعت DZ_EMP' };
  });

  await step('C1', 'إنشاء عميل TEST', async () => {
    const r = await call('POST', '/api/parties', {
      name: 'عميل ' + ref, ...(CLIENT_TYPE ? { type: CLIENT_TYPE } : {}), status: 'نشط', client_class: 'شركة', phone, national_id: nid,
      address: 'القاهرة — عنوان اختبار', contact: 'مسؤول ' + ref, commercial_reg: 'CR-' + stamp, tax_no: '700-' + stamp,
      is_test: 1, notes: ref, ...(EMP ? { owner_id: EMP, sales_emp: EMP, owner: EMP } : {}),
    });
    client = codeOf(r);
    return ok2('/api/parties', r, { client });
  });

  // ---- الطلب
  await step('O1', 'إنشاء طلب نقل TEST', async () => {
    const r = await call('POST', '/api/offers', {
      client, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, date: new Date().toISOString().slice(0, 10),
      status: 'جديد', ...(TRIP_TYPE ? { trip_type: TRIP_TYPE } : {}), ...(TRUCK_TYPE ? { truck_type: TRUCK_TYPE } : {}), ...(PAY_METHOD ? { pay_method: PAY_METHOD, pay_terms: PAY_METHOD } : {}),
      cargo_type: 'بضائع عامة', receiver_name: 'مستلم ' + ref, receiver_phone: phone, client_ref: ref, is_test: 1,
      deliver_by: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), unit: 'طن', qty_plan: 20, weigh_tol: 0.003,
    });
    offer = codeOf(r);
    return ok2('/api/offers', r, { offer });
  });

  await step('O2', 'اعتماد الطلب', async () => ok2('/api/approvals/offers/' + offer + '/approve', await call('POST', '/api/approvals/offers/' + offer + '/approve', {})));

  await step('O3', 'تسعير الطلب (٩٠٠٠)', async () => ok2('/api/orderflow/price/' + offer, await call('POST', '/api/orderflow/price/' + offer, { price: 9000, note: ref })));

  await step('O4', 'موافقة الإدارة على السعر', async () => ok2('/api/offers/' + offer + '/price-approve', await call('POST', '/api/offers/' + offer + '/price-approve', { note: ref })));

  await step('O5', 'حالة «تم الاتفاق»', async () => ok2('/api/offers/' + offer, await call('PUT', '/api/offers/' + offer, { status: 'تم الاتفاق', reason: ref })));

  // ---- عربية وسواق TEST (قبل تحويل الطلب لنقلة)
  let truck = null, driver = null, owner = null;
  await step('T1', 'مالك عربية TEST', async () => {
    const r = await call('POST', '/api/parties', { name: 'مالك ' + ref, ...(OWNER_TYPE ? { type: OWNER_TYPE } : {}), status: 'نشط', client_class: 'فرد', phone: '0110' + stamp + '1', national_id: '29001012' + stamp.slice(0, 6), is_test: 1, notes: ref });
    owner = codeOf(r);
    return ok2('/api/parties', r, { owner });
  });
  await step('T2', 'عربية TEST', async () => {
    const r = await call('POST', '/api/trucks', {
      head_plate: 'TEST-' + stamp, ...(TRUCK_TYPE ? { type: TRUCK_TYPE } : {}), ...(BODY_TYPE ? { body_type: BODY_TYPE } : {}), status: 'متاحة', owner1: owner,
      empty_kg: 12000, gross_kg: 40000, is_test: 1, notes: ref,
      insurance_exp: new Date(Date.now() + 300 * 864e5).toISOString().slice(0, 10),
      license_exp: new Date(Date.now() + 300 * 864e5).toISOString().slice(0, 10),
    });
    truck = codeOf(r);
    return ok2('/api/trucks', r, { truck });
  });
  await step('T3', 'سواق TEST', async () => {
    const r = await call('POST', '/api/drivers', {
      name: 'سواق ' + ref, phone: '0120' + stamp + '1', national_id: '29001013' + stamp.slice(0, 6),
      status: 'نشط', license_no: 'LIC-TEST-' + stamp, license_exp: new Date(Date.now() + 300 * 864e5).toISOString().slice(0, 10),
      is_test: 1, notes: ref,
    });
    driver = codeOf(r);
    return ok2('/api/drivers', r, { driver });
  });

  // ---- النقلة
  await step('P1', 'تحويل الطلب لنقلة', async () => {
    const r = await call('POST', '/api/operations', Object.assign({ offer, client, price: 9000, is_test: 1, notes: ref, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20 }, truck ? { truck } : {}, driver ? { driver } : {}));
    op = codeOf(r);
    return ok2('/api/operations', r, { op });
  });
  if (!op) return finish();

  await step('P2', 'مرحلة ٣ (قبول)', async () => ok2('/api/op-stages', await call('POST', '/api/op-stages', { code: op, stage: 3, reason: ref })));
  await step('P3', 'مرحلة ٤ (إسناد)', async () => ok2('/api/op-stages', await call('POST', '/api/op-stages', { code: op, stage: 4, reason: ref })));
  await step('P4', 'موافقات الأطراف بدل الأطراف', async () => ok2('/api/ops-accept/' + op + '/onbehalf', await call('POST', '/api/ops-accept/' + op + '/onbehalf', { who: 'all', reason: ref + ' — رحلة اختبار' })));
  await step('P5', 'عربون ٥٠٠', async () => ok2('/api/payments', await call('POST', '/api/payments', { operation: op, amount: 500, cur: 'EGP', paid_at: new Date().toISOString(), ref: ref + '-DEP', status: 'مدفوعة' })));

  // ---- البوليصة
  await step('B1', 'إصدار البوليصة', async () => {
    let r = await call('POST', '/api/bol/issue', { op_code: op });
    if (r.status === 400 && (j(r).code === 'PRINT_GATE' || j(r).error === 'PRINT_GATE')) r = await call('POST', '/api/bol/issue', { op_code: op, stall_stage: 'أخرى', reason: ref + ' — إصدار بوليصة اختبار' });
    return ok2('/api/bol/issue', r, { bol_no: j(r).bol_no });
  });

  await step('B2', 'توقيع السواق على إقرار التضامن (بدل)', async () => ok2('/api/bol/driver-sign-onbehalf', await call('POST', '/api/bol/driver-sign-onbehalf', { op_code: op, reason: ref + ' — توقيع اختبار', signer_name: 'سواق ' + ref })));

  // ---- المراحل
  for (const [id, n] of [['S5', 5], ['S7', 7]]) {
    await step(id, 'مرحلة ' + n, async () => { const r = ok2('/api/op-stages', await call('POST', '/api/op-stages', { code: op, stage: n, reason: ref })); if (r.ok) lastStage = n; return r; });
  }
  await step('S8', 'مرحلة ٨ (تحميل — مسار المكتب)', async () => { const r = ok2('/api/op-stages/office', await call('POST', '/api/op-stages/office', { code: op, stage: 8, reason: ref })); if (r.ok) lastStage = 8; return r; });
  for (const [id, n] of [['S9', 9], ['S10', 10], ['S12', 12]]) {
    await step(id, 'مرحلة ' + n, async () => { const r = ok2('/api/op-stages', await call('POST', '/api/op-stages', { code: op, stage: n, reason: ref })); if (r.ok) lastStage = n; return r; });
  }

  // ---- POD + التسليم
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await step('D1', 'رفع صورة POD', async () => ok2('/api/attachments', await call('POST', '/api/attachments', { entity: 'operations', code: op, kind: 'إثبات تسليم (POD)', note: ref + ' — إثبات تسليم اختبار', name: 'pod.png', data: PNG })));
  await step('D2', 'توقيع المستلم على البوليصة', async () => {
    const L = await call('GET', '/api/bol/list');
    const arr = Array.isArray(j(L)) ? j(L) : (j(L).rows || j(L).bols || []);
    const mine = (arr || []).find((x) => String(x.op_code || '') === op);
    if (!mine) return { ok: false, status: L.status, path: '/api/bol/list', note: 'مفيش بوليصة في القايمة للنقلة: ' + short(L) };
    const path = '/api/bol/' + encodeURIComponent(mine.bol_no) + '/sign';
    return ok2(path, await call('POST', path, { role: 'receiver', signerName: 'مستلم ' + ref, method: 'ورقي' }));
  });
  await step('D3', 'مرحلة ١٣ (تسليم — مسار المكتب)', async () => { const r = ok2('/api/op-stages/office', await call('POST', '/api/op-stages/office', { code: op, stage: 13, reason: ref })); if (r.ok) lastStage = 13; return r; });

  // ---- الفلوس
  await step('M1', 'فاتورة العميل', async () => ok2('/api/invoices/from-op', await call('POST', '/api/invoices/from-op', { op_code: op })));
  await step('M2', 'سداد باقي الفاتورة', async () => ok2('/api/payments', await call('POST', '/api/payments', { operation: op, amount: 8500, cur: 'EGP', paid_at: new Date().toISOString(), ref: ref + '-PAY', status: 'مدفوعة' })));
  await step('M3', 'اعتماد الإدارة للنقلة', async () => ok2('/api/operations/' + op + '/approve', await call('POST', '/api/operations/' + op + '/approve', { reason: ref + ' — اعتماد اختبار' })));
  await step('M4', 'تسوية المورد', async () => ok2('/api/operations/' + op + '/settle', await call('POST', '/api/operations/' + op + '/settle', { reason: ref })));
  await step('M5', 'القفل المالي', async () => ok2('/api/operations/' + op, await call('PUT', '/api/operations/' + op, { status: 'مقفلة مالياً', fin_close_override: ref + ' — قفل اختبار' })));

  finish();

  function finish() {
    console.log('\n===== ملخص ' + TAG + ' =====');
    console.log('العميل: ' + (client || '—') + ' · الطلب: ' + (offer || '—') + ' · النقلة: ' + (op || '—'));
    for (const r of rows) console.log([r.id, r.status, r.path, r.code, r.note].join(' | '));
    console.log('آخر مرحلة وصلتلها: ' + lastStage);
    console.log(failed ? ('النتيجة: FAIL عند ' + failed) : 'النتيجة: PASS — دورة الحياة كاملة');
    process.exit(failed ? 1 : 0);
  }
})().catch((e) => { console.error('EX ' + ((e && e.stack) || e)); process.exit(3); });
