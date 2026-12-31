'use strict';
// ============================================================================
// insurerportal.js — UJ-VENDOR-19 (ذاكرة ديزل — صف 1756)
//   دور «شركة تأمين» وشاشتها: النقلات المؤمَّن عليها عندها + المطالبات المسجلة عليها.
//
//   **مفيش كيان جديد ومفيش جدول جديد** — كله فوق الموجود:
//     · الطرف من `parties` بنوع «شركة تأمين» (نفس جدول الأطراف).
//     · التأمين على الوحدة من أعمدة insure.js: `trucks.insurance_company` / `insurance_policy_no`.
//     · المطالبات من `claims` (claimstore.js · عمود insurer) و`ins_claims` (insurance.js · عمود company).
//   الصلاحية: ربط دور `insurer` في `account_role_links` (vendorroles.js) — **مقفولة افتراضيًا**:
//   مفيش ربط = ٤٠٣، طرف مش شركة تأمين = ٤٠٣، طرف مش موجود = ٤٠٤. وكل دور بياخد اللي ليه بس.
//   العزل: الطرف من الجلسة (u.party) — مش من الكويري.
//
//   GET /api/insurer/portal          النظرة الكاملة (trips + claims + summary)
//   GET /api/insurer/portal/trips    النقلات المؤمَّن عليها
//   GET /api/insurer/portal/claims   المطالبات
// ============================================================================
const D = require('./db');
const VR = require('./vendorroles');

const STAFF = ['admin', 'executive', 'accountant', 'operations', 'data'];
const TYPE = 'شركة تأمين';
const PERMS = ['policies', 'claims'];

const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);

// جداول المطالبات موجودة في موديولاتها — بنضمن وجودها قبل أي قراءة (مفيش إنشاء هنا)
try { require('./claimstore').ensure(); } catch (e) { }
try { require('./insurance').ensure(); } catch (e) { }   // جدول ins_claims بيتعمل عند الطلب مش عند التحميل

function partyRow(code) {
  try { return D.db.prepare('SELECT code,name,type,status FROM parties WHERE code=?').get(clip(code, 40)) || null; } catch (e) { return null; }
}

// الطرف من الجلسة. الموظف بيشوف الكل ⇒ null
function insurerOf(u) {
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (STAFF.includes(u.role)) return null;
  const code = clip(u.party, 40);
  if (!code) throw forbid('الحساب مش مربوط بطرف');
  const ok = (u.role === 'insurer') || PERMS.some((p) => { try { return VR.allows(Number(u.id), p); } catch (e) { return false; } });
  if (!ok) throw forbid('دور شركة التأمين مش مسند للحساب');
  const row = partyRow(code);
  if (!row) throw nf('الطرف غير موجود: ' + code);
  if (String(row.type || '') !== TYPE) throw forbid('الطرف مش شركة تأمين: ' + code);
  return row;
}

// النقلات المؤمَّن عليها: الوحدة اللي شركة التأمين دي مؤمِّنة عليها (insure.js) + نقلاتها
function trips(ins) {
  const keys = ins ? [String(ins.name || ''), String(ins.code || '')] : null;
  const units = [];
  try {
    units.push(...(keys
      ? D.db.prepare('SELECT code,head_plate,status,insurance_company,insurance_policy_no,insurance_amount_egp,insurance_cover_egp FROM trucks WHERE insurance_company IN (?,?)').all(keys[0], keys[1])
      : D.db.prepare("SELECT code,head_plate,status,insurance_company,insurance_policy_no,insurance_amount_egp,insurance_cover_egp FROM trucks WHERE COALESCE(insurance_company,'')<>''").all()));
  } catch (e) { }
  const out = [];
  let tripsOk = true;
  for (const t of units) {
    let rows = [];
    try { rows = D.db.prepare('SELECT * FROM operations WHERE truck=?').all(t.code); } catch (e) { tripsOk = false; rows = []; }
    if (!rows.length) { out.push({ unit: t.code, plate: t.head_plate || '', policy_no: t.insurance_policy_no || '', amount: t.insurance_amount_egp || 0, cover: t.insurance_cover_egp || 0, trip: null, trip_status: null, client: null }); continue; }
    for (const o of rows) out.push({ unit: t.code, plate: t.head_plate || '', policy_no: t.insurance_policy_no || '', amount: t.insurance_amount_egp || 0, cover: t.insurance_cover_egp || 0, trip: o.code, trip_status: o.status || '', client: o.client || o.client_name || '' });
  }
  return { rows: out, units: units.length, trips_ok: tripsOk };
}

// المطالبات المسجلة على الشركة دي — من الجدولين الموجودين، من غير أي جدول جديد
function claims(ins) {
  const out = [];
  const keys = ins ? [String(ins.name || ''), String(ins.code || '')] : null;
  try {
    const rows = keys
      ? D.db.prepare('SELECT code,incident,amount,insurer,status,notify_by,notified_at,decision_note FROM claims WHERE insurer IN (?,?)').all(keys[0], keys[1])
      : D.db.prepare('SELECT code,incident,amount,insurer,status,notify_by,notified_at,decision_note FROM claims').all();
    for (const r of rows) out.push({ source: 'claims', code: r.code, trip: r.incident || '', amount: Number(r.amount) || 0, insurer: r.insurer || '', status: r.status || '', notify_by: r.notify_by || null, notified_at: r.notified_at || null, note: r.decision_note || '' });
  } catch (e) { }
  try {
    const rows = keys
      ? D.db.prepare('SELECT code,op_code,claim_no,company,amount,status,deadline FROM ins_claims WHERE company IN (?,?)').all(keys[0], keys[1])
      : D.db.prepare('SELECT code,op_code,claim_no,company,amount,status,deadline FROM ins_claims').all();
    for (const r of rows) out.push({ source: 'ins_claims', code: r.code, trip: r.op_code || '', amount: Number(r.amount) || 0, insurer: r.company || '', status: r.status || '', claim_no: r.claim_no || '', deadline: r.deadline || null });
  } catch (e) { }
  return out;
}

function screen(u) {
  const ins = insurerOf(u);
  const t = trips(ins);
  const c = claims(ins);
  const open = c.filter((x) => !/مصروفة|مرفوضة|مقفولة|مغلق/.test(String(x.status || ''))).length;
  return {
    ok: true,
    insurer: ins ? { code: ins.code, name: ins.name } : { code: null, name: 'كل الشركات' },
    trips: t.rows, units: t.units, trips_ok: t.trips_ok,
    claims: c,
    summary: { units: t.units, trips: t.rows.filter((x) => x.trip).length, claims: c.length, open_claims: open },
  };
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'insurer' || p[1] !== 'portal') return false;
  if (method !== 'GET') { const e = new Error('شاشة شركة التأمين قراءة بس'); e.status = 405; throw e; }
  const s = screen(u);
  if (p[2] === 'trips') { send(ctx.res, 200, { ok: true, insurer: s.insurer, trips: s.trips }); return true; }
  if (p[2] === 'claims') { send(ctx.res, 200, { ok: true, insurer: s.insurer, claims: s.claims }); return true; }
  if (p[2]) return false;
  send(ctx.res, 200, s);
  return true;
}

module.exports = { route, screen, trips, claims, insurerOf, STAFF, TYPE, PERMS };
