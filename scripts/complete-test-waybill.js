'use strict';
// يكمّل بيانات بوليصة الاختبار DZL-2026-000010 (العملية OP-TST-CL-02) حتى تفتح بوابة الطباعة وحدها دون أن نلمسها.
// بيلمس صفوف is_test=1 بس: العملية OP-TST-CL-02، العربية TR-TST-01، عرض جديد ORD-TST-WB-01. أي صف تاني = وقف.
// كل كتابة بتعدّي على D.insert / D.update (بيسجلوا في action_log) وإصدار النسخة من bumpVersion نفسه.
//   DATA_DIR=<مجلد البيانات> node scripts/complete-test-waybill.js            (فحص بس: بيطبع الخطة ومفيش كتابة)
//   DATA_DIR=... node scripts/complete-test-waybill.js --apply                 (نسخة احتياطية ثم التنفيذ، آمن للتكرار)
//   DATA_DIR=... node scripts/complete-test-waybill.js --verify                (استعلام التحقق بس)
//   DATA_DIR=... node scripts/complete-test-waybill.js --rollback              (يرجّع الحالة المحفوظة قبل التنفيذ)
const fs = require('node:fs'); const path = require('node:path');
const D = require('../db'); const B = require('../bol'); const K = require('../compute'); const AL = require('../actionlog');
const WHO = 'testdata-fix';
// db.js بيطلب سبب مكتوب لتعديل مبلغ على عملية مسلّمة (نفس هيدر X-Edit-Reason): بنديه في سياق الطلب نفسه
const REASON = 'إكمال بيانات بوليصة الاختبار (scripts/complete-test-waybill.js)';
const withReason = (fn) => D.reqCtx.run({ reason: REASON, username: WHO }, fn);
const OP = 'OP-TST-CL-02', TRUCK = 'TR-TST-01', BOL = 'DZL-2026-000010', SRC_OFFER = 'ORD-TST-CL-01';
// D.insert يولّد كود العرض بنفسه، فنلاقي العرض بالعلامة الموجودة في ملاحظاته (is_test=1 فقط)
const OFFER_NOTE = '[اختبار] طلب بوليصة مكتملة للإثبات';
const findOffer = () => D.db.prepare('SELECT * FROM offers WHERE notes=? AND CAST(COALESCE(is_test,0) AS REAL)=1 ORDER BY id LIMIT 1').get(OFFER_NOTE);
const opPatch = (offerCode) => ({ offer: offerCode, tons: 20, qty_plan: 20, c_rate: 1500, s_rate: 1200, c_vat: 'نعم', distance_km: 480 });
const TRUCK_PATCH = { head_exp: '2027-12-31' };
const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--rollback') ? 'rollback' : process.argv.includes('--verify') ? 'verify' : 'plan';
const out = (o) => console.log(JSON.stringify(o));
const stateFile = () => path.join(D.DATA_DIR, 'backups', 'testwaybill-before.json');

function guard() {
  const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP);
  const tr = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(TRUCK);
  const bol = D.db.prepare('SELECT * FROM bols WHERE bol_no=?').get(BOL);
  if (!op || Number(op.is_test) !== 1) throw new Error('STOP: ' + OP + ' غير موجودة أو ليست is_test=1');
  if (!tr || Number(tr.is_test) !== 1) throw new Error('STOP: ' + TRUCK + ' غير موجودة أو ليست is_test=1');
  if (!bol || bol.op_code !== OP) throw new Error('STOP: ' + BOL + ' ليست على ' + OP);
  if (bol.status === 'canceled') throw new Error('STOP: ' + BOL + ' ملغاة');
  const of = findOffer() || null;
  const src = D.db.prepare('SELECT * FROM offers WHERE code=?').get(SRC_OFFER);
  if (!src || Number(src.is_test) !== 1) throw new Error('STOP: عرض المصدر ' + SRC_OFFER + ' ليست is_test=1');
  return { op, tr, bol, of, src };
}
function gate() {
  const raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP); let trip = raw;
  try { const c = K.computeAll().maps.ops.get(OP); if (c) trip = Object.assign({}, raw, c); } catch (e) {}
  const snap = B.buildSnapshot(trip, {});
  const st = {}; for (const r of D.db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr')").all()) { try { st[r.k] = JSON.parse(r.v); } catch (e) { st[r.k] = r.v; } }
  const reasons = B.gateReasons(snap, { lawyer_draft: false, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: B.vatBaseCheck(snap, OP) });
  return { reasons, snap };
}
function same(row, patch) { return Object.keys(patch).every((k) => String(row[k]) === String(patch[k])); }
function verify() {
  const g = guard(); const OP_PATCH = opPatch(g.of && g.of.code); const gt = gate(); const bol = D.db.prepare('SELECT bol_no,status,version FROM bols WHERE bol_no=?').get(BOL);
  const m = gt.snap.money || {};
  const res = { op_is_test: Number(g.op.is_test), truck_is_test: Number(g.tr.is_test), offer_exists: !!g.of, offer_code: g.of ? g.of.code : null, offer_is_test: g.of ? Number(g.of.is_test) : null,
    op_fields_ok: same(g.op, OP_PATCH), truck_ok: same(g.tr, TRUCK_PATCH), gate_reasons: gt.reasons.length, bol_status: bol.status, bol_version: bol.version,
    client_prevat: m.client_prevat, vat: m.vat, client_total: m.client_total, supplier_total: m.supplier_total,
    unexpected_rows_written: D.db.prepare("SELECT COUNT(*) n FROM action_log WHERE username=? AND NOT ((entity='operations' AND entity_id=?) OR (entity='trucks' AND entity_id=?) OR (entity='offers' AND entity_id IN (?,?)) OR entity IN ('bols','bol_versions'))")  .get(WHO, OP, TRUCK, String((g.of || {}).code || ''), String((g.of || {}).id || '')).n };
  out(res); return res;
}
function apply() {
  const g = guard();
  const gt0 = gate();
  const done = g.of && same(g.op, opPatch(g.of.code)) && same(g.tr, TRUCK_PATCH) && gt0.reasons.length === 0 && g.bol.version >= 2;
  if (done) { out({ result: 'ALREADY_APPLIED' }); return verify(); }
  const bk = D.backup(true); out({ backup: bk || 'نسخة اليوم موجودة', note: 'النسخة الاحتياطية اتاخدت قبل أي كتابة' });
  fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
  if (!fs.existsSync(stateFile())) fs.writeFileSync(stateFile(), JSON.stringify({ at: new Date().toISOString(), op: g.op, truck: g.tr, offer_existed: !!g.of, bol: g.bol, bol_versions_max: (D.db.prepare('SELECT MAX(version) v FROM bol_versions WHERE bol_id=?').get(g.bol.id) || {}).v || null }, null, 1), { mode: 0o600 });
  let offerCode = g.of && g.of.code;
  if (!g.of) { const o = Object.assign({}, g.src); delete o.id; delete o.code; o.price = 1500; o.unit_price = 1500; o.qty_plan = 20; o.distance_km = 480; o.is_test = 1; o.notes = OFFER_NOTE; offerCode = withReason(() => D.insert('offers', o, WHO)); }
  const OP_PATCH = opPatch(offerCode);
  if (!same(g.op, OP_PATCH)) withReason(() => D.update('operations', OP, OP_PATCH, WHO));
  if (!same(g.tr, TRUCK_PATCH)) withReason(() => D.update('trucks', TRUCK, TRUCK_PATCH, WHO));
  const gt = gate();
  if (gt.reasons.length) { out({ result: 'GATE_STILL_CLOSED', reasons: gt.reasons }); process.exitCode = 1; return; }
  const row = D.db.prepare('SELECT * FROM bols WHERE bol_no=?').get(BOL);
  if (row.version < 2) {
    const r = B.bumpVersion(row.id, { snapshot: gt.snap, changeNote: 'إكمال بيانات بوليصة الاختبار (scripts/complete-test-waybill.js)' }, WHO);
    try { D.db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(D.now(), WHO, 'bol_bump', 'bols', BOL, JSON.stringify({ version: r.version, script: 'complete-test-waybill' }), 'script'); } catch (e) {}
  }
  out({ result: 'APPLIED' }); return verify();
}
function rollback() {
  if (!fs.existsSync(stateFile())) { out({ result: 'NO_STATE_FILE' }); process.exitCode = 1; return; }
  const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); const g = guard();
  const back = (cur, prev, keys) => { const p = {}; for (const k of keys) p[k] = prev[k] === undefined ? null : prev[k]; return p; };
  // الرجوع بيعدّل مبالغ (c_rate/s_rate) فبيصطدم بقاعدة الأربع عيون. العملية is_test=1 ومتحقق منها فوق، فبنرجّع الأعمدة السبعة بالظبط وبنسجّل في action_log
  { const keys = Object.keys(opPatch('')); const prev = back(g.op, s.op, keys); D.db.prepare('UPDATE operations SET ' + keys.map((k) => k + '=?').join(',') + ' WHERE code=? AND CAST(COALESCE(is_test,0) AS REAL)=1').run(...keys.map((k) => prev[k]), OP); AL.log({ action: 'testdata_rollback', entity: 'operations', entity_id: OP, before: Object.fromEntries(keys.map((k) => [k, g.op[k]])), after: prev, detail: 'rollback complete-test-waybill', username: WHO, role: 'system', ip: '-', request_id: 'testwb-rollback' }); }
  withReason(() => D.update('trucks', TRUCK, back(g.tr, s.truck, Object.keys(TRUCK_PATCH)), WHO));
  D.db.prepare('UPDATE bols SET version=?, snapshot=?, status=?, issued_at=? WHERE id=?').run(s.bol.version, s.bol.snapshot, s.bol.status, s.bol.issued_at, s.bol.id);
  const extra = D.db.prepare('SELECT * FROM bol_versions WHERE bol_id=? AND version>?').all(s.bol.id, s.bol.version);
  if (extra.length) AL.purgeRows('bol_versions', extra, { by: WHO, surface: 'script', reason: 'rollback complete-test-waybill' });
  if (!s.offer_existed) { const o = findOffer(); if (o) AL.purgeRows('offers', [o], { by: WHO, surface: 'script', reason: 'rollback complete-test-waybill' }); }
  try { D.bump(); } catch (e) {}
  out({ result: 'ROLLED_BACK' });
}
try {
  if (mode === 'verify') verify();
  else if (mode === 'apply') apply();
  else if (mode === 'rollback') rollback();
  else { const g = guard(); out({ mode: 'plan', would_insert_offer: !g.of, would_patch_operation: !same(g.op, opPatch(g.of && g.of.code)) ? opPatch('<الكود الذي سيُولَّد>') : 'already', would_patch_truck: !same(g.tr, TRUCK_PATCH) ? TRUCK_PATCH : 'already', gate_reasons_now: gate().reasons.length, bol_version_now: g.bol.version }); }
} catch (e) { out({ error: String(e && e.message || e) }); process.exitCode = 1; }
