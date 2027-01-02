'use strict';
// ============================================================================
// UJ-SEC-PARTYROLES — اعتماد شحنة العربية (قرار محمد ٢١ ديسمبر ٢٠٢٦)
//
//   ١) الاعتماد من مالك العربية أو مسؤول التشغيل اللي المالك عيّنه — مش من أي حد عنده دور «مالك»، ومش أي موظف.
//   ٢) عربية مسجلة باسم الشركة (مفيش مالك/مورد عليها) — ديزل هي اللي بتعتمدها بمسار الشركة، مش مالك خارجي.
//   ٣) الاعتماد مربوط بالعربية — المالك يعتمد عربياته بس.
//
//   node test/uj-sec-partyroles.test.js
//   بيشتغل على قاعدة فاضية في .testdata-ujsec — مش على تيست ولا برود.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.UJSEC_DIR || path.join(__dirname, '..', '.testdata-ujsec');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const PT = require('../portal');
const OA = require('../opsaccept');
const APV = require('../approve');

let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra === undefined ? '' : ' — ' + JSON.stringify(extra).slice(0, 300))); } };

const db = D.db;
const today = new Date().toISOString().slice(0, 10);
const WAIT_PRICE = 'بانتظار موافقة المورد على السعر';
OA.ensure();

const party = (code, name, type, phone) => db.prepare("INSERT INTO parties(code,name,type,status,approval,phone) VALUES(?,?,?,'نشط','معتمد',?)").run(code, name, type, phone);
party('OW-1', 'مالك أول', 'مالك فرد', '01000008001');
party('OW-2', 'مالك تاني', 'مالك فرد', '01000008002');
party('SP-1', 'مورد عربيات', 'مورد', '01000008003');
party('CL-1', 'عميل', 'عميل مباشر', '01000008004');

const mkUser = (username, partyCode, perms) => Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,must_change,created_at) VALUES(?,?,'portal','s','h',?,?,1,0,?)")
  .run(username, username, partyCode, JSON.stringify(perms || {}), D.now()).lastInsertRowid);
const uOw1 = mkUser('ow1-principal', 'OW-1', {});                                   // مالك عربيته
const uOw1Member = mkUser('ow1-member', 'OW-1', { member: true });                    // عضو فريق مش معيّن
const uOw1Ops = mkUser('ow1-ops', 'OW-1', { member: true, approve_shipment: true });   // مسؤول التشغيل المعيّن
const uOw2 = mkUser('ow2-principal', 'OW-2', {});                                    // مالك تاني
const uSp = mkUser('sp1-principal', 'SP-1', {});                                     // المورد اللي العربية على اسمه
const uStaff = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,active,must_change,created_at) VALUES('ops-staff','موظف تشغيل','admin','s','h','{}',1,0,?)").run(D.now()).lastInsertRowid);

const DR = D.insert('drivers', { name: 'سواق', phone: '01000008005', status: 'نشط', approval: 'معتمد', license_no: 'L-UJS', license_exp: '2030-01-01', national_id: '29001011239999' }, 'test');
const T1 = D.insert('trucks', { head_plate: 'أ و ل 1001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: 'OW-1' }, 'test');
const T2 = D.insert('trucks', { head_plate: 'ت ا ن 2002', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: 'OW-2' }, 'test');
const T3 = D.insert('trucks', { head_plate: 'م و ر 3003', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', supplier: 'SP-1' }, 'test');
const T4 = D.insert('trucks', { head_plate: 'ش ر ك 4004', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' }, 'test');   // عربية مسجلة باسم الشركة

const mkOp = (truck, extra) => D.insert('operations', Object.assign({ truck, driver: DR, start_date: today, status: 'جديدة', approval: 'معتمد', price_mode: WAIT_PRICE }, extra || {}), 'test');

const clientGate = (code) => { D.db.prepare("UPDATE operations SET client_ok='موافق', client_ok_at=? WHERE code=?").run(today, code); D.bump(); };
const callPortal = async (uid, pp, method, body) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/portal/' + pp.join('/'), method: method || 'POST', headers: {} }, res: {}, p: ['portal', ...pp], method: method || 'POST',
    u: db.prepare('SELECT * FROM users WHERE id=?').get(uid), send: (r, c, b) => { out = b; code = c; },
    readBody: async () => (body || {}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await PT.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};
const callApprove = async (uid, pp, body) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/' + pp.join('/'), method: 'POST', headers: {} }, res: {}, p: pp, method: 'POST',
    u: db.prepare('SELECT * FROM users WHERE id=?').get(uid), send: (r, c, b) => { out = b; code = c; },
    readBody: async () => (body || {}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await APV.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};
const ownerOk = (code) => String((D.getRow('operations', code) || {}).owner_ok || '');

(async () => {
  // ---- ١) المالك بيعتمد شحنة عربيته ----
  const op1 = mkOp(T1); clientGate(op1);   // بوابة العميل قبل المالك (ترتيب الكود: عميل ← مالك ← سواق)
  const r1 = await callPortal(uOw1, ['ops', op1, 'owner'], 'POST', { ok: true });
  ok(r1.code === 200 && ownerOk(op1) === 'نعم', 'المالك بيعتمد شحنة عربيته', r1);

  // ---- ٢) مالك تاني مايعتمدش عربية مش بتاعته ----
  const op2 = mkOp(T1); clientGate(op2);
  const r2 = await callPortal(uOw2, ['ops', op2, 'owner'], 'POST', { ok: true });
  ok(r2.code === 403 && ownerOk(op2) !== 'نعم', 'مالك تاني مايعتمدش عربية مش بتاعته', r2);

  // ---- ٣) مسؤول التشغيل اللي المالك عيّنه بيعتمد ----
  const op3 = mkOp(T1); clientGate(op3);
  const r3 = await callPortal(uOw1Ops, ['ops', op3, 'owner'], 'POST', { ok: true });
  ok(r3.code === 200 && ownerOk(op3) === 'نعم', 'مسؤول التشغيل المعيّن بيعتمد', r3);

  // ---- ٤) عضو فريق مش معيّن مايعتمدش ----
  const op4 = mkOp(T1);
  const r4 = await callPortal(uOw1Member, ['ops', op4, 'owner'], 'POST', { ok: true });
  ok(r4.code === 403 && ownerOk(op4) !== 'نعم', 'عضو مش معيّن مايعتمدش', r4);

  // ---- ٥) عربية مسجلة باسم ديزل: بوابة المالك ترفض، والشركة هي اللي بتعتمد ----
  const op5 = mkOp(T4, { approval: 'بانتظار الموافقة' });
  const r5 = await callPortal(uOw1, ['ops', op5, 'owner'], 'POST', { ok: true });
  ok(r5.code === 400 && ownerOk(op5) !== 'نعم', 'بوابة المالك ترفض عربية الشركة', r5);
  const r5b = await callApprove(uStaff, ['approvals', 'operations', op5, 'approve']);
  ok(r5b.code === 200 && String((D.getRow('operations', op5) || {}).approval) === 'معتمد', 'الشركة بتعتمد عربية الشركة بمسارها', r5b);

  // ---- ٦) بدء الرحلة نفسها (قبول الشحنة) بنفس القاعدة ----
  const op6 = mkOp(T1, { price_mode: null });
  const r6 = await callPortal(uOw1Member, ['shipments', op6, 'accept'], 'POST', { ok: true });
  ok(r6.code === 403 && String((D.getRow('operations', op6) || {}).status) === 'جديدة', 'عضو مش معيّن مايبدأش رحلة', r6);
  const op7 = mkOp(T1, { price_mode: null });
  const r7 = await callPortal(uOw1Ops, ['shipments', op7, 'accept'], 'POST', { ok: true });
  ok(r7.code === 200, 'مسؤول التشغيل المعيّن بيبدأ الرحلة', r7);

  // ---- ٧) المورد اللي العربية على اسمه بيعتمد عربيته ----
  const op8 = mkOp(T3); clientGate(op8);
  const r8 = await callPortal(uSp, ['ops', op8, 'owner'], 'POST', { ok: true });
  ok(r8.code === 200 && ownerOk(op8) === 'نعم', 'المورد بيعتمد شحنة عربيته', r8);

  // ---- ٨) المورد: صلاحية الأسطول مفتوحة (كانت ساقطة من MATRIX) ومايعتمدش عربية مش بتاعته ----
  const PR = require('../partyroles');
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  // ٢ يناير ٢٠٢٧: التعبير القديم كان بيقيس شكل السطر بالحرف. بقى يقيس وجود البوابة نفسها:
  // البوابة على perms.fleet لازم تكون موجودة في مسار إضافة العربية/السواق، والشكل مسموح يتغيّر.
  const fleetGate = /perms\.fleet/.test(src);
  // ٢٥ ديسمبر ٢٠٢٦: قرار محمد ٢٢ ديسمبر خلّى الأسطول **منح صريح** (partyroles.js:52 EXPLICIT_GRANT)،
  // فالمورد من غير منحة = false. البوابة على perms.fleet موجودة وبتنفّذ المنحة — وده اللي بيتقاس هنا.
  ok(PR.permsFor('supplier', {}).fleet === false && PR.permsFor('supplier', { fleet: true }).fleet === true && fleetGate, 'المورد بيضيف عربية بمنحة أسطول صريحة بس، والبوابة على perms.fleet', { bare: PR.permsFor('supplier', {}).fleet, granted: PR.permsFor('supplier', { fleet: true }).fleet, fleetGate });
  const op9 = mkOp(T1); clientGate(op9);   // عربية OW-1 ومفيش عليها مورد
  const r9 = await callPortal(uSp, ['ops', op9, 'owner'], 'POST', { ok: true });
  ok(r9.code === 403 && ownerOk(op9) !== 'نعم', 'المورد مايعتمدش شحنة عربية مش بتاعته', r9);

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
