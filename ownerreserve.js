'use strict';
// ============================================================================
// ownerreserve.js — حجز حق صاحب العربية من **نقطة الحجز**، مش من لحظة التحميل
// بند todo-01M9W3TWZ8 (قاعدة محمد: «مافيش طرف سلب يتفك ولا بضاعة تنزل إلا وصاحب العربية واخد حقه»).
//
// المشكلة: `ownerlock.js` بيثبّت **المبلغ** لحظة «تم التحميل» — وده صح، لأن سعر المورد والخصومات
// مش معروفين قبل كده. بس يعني إن الالتزام نفسه مكانش موجود في أي سجل قبل التحميل: نقلة متحجزة
// واتلغت، أو بضاعة نزلت والسجل مفتوح، ومفيش أثر إن على ديزل حق لصاحب العربية من أول يوم.
//
// الحل هنا: صف حجز واحد لكل نقلة بيتكتب **لحظة إنشاء النقلة** (نقطة الحجز)، وبيفضل موجود
// لحد ما القفل يتكتب (المبلغ يتثبّت) أو النقلة تتلغي (بسبب مكتوب). الحجز **مش بوابة**:
// مابيمنعش تحميل ولا تسليم — بيسجّل الحق ويمنع إنه يختفي.
//
// • `reserve(op, user)` idempotent — صف واحد لكل نقلة (فهرس فريد).
// • `ensureReserved(op, user)` بيحجز لو مش محجوز — نداءه من نقطة التفريغ بيمنع أي نقلة قديمة
//   إنها تنزل من غير حجز (بيسدّ الفجوة، مش بيوقف شغل).
// • `onLock(op, amount, version)` بيتنادى لما القفل يتكتب ⇒ الحجز يتحوّل «مقفول».
// • `cancel(op, reason, user)` بيحجز الإلغاء بسبب مكتوب — والصف بيفضل (مفيش حذف).
// ============================================================================
let __D = null; const D = new Proxy({}, { get: (t, k) => { if (!__D) __D = require('./db'); return __D[k]; } });

const ST = { reserved: 'محجوز', locked: 'مقفول', cancelled: 'ملغي' };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (v) => (+v || 0);
const now = () => new Date().toISOString();

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS owner_reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    offer TEXT,
    supplier TEXT,
    owners TEXT,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    amount_expected REAL,
    basis TEXT,
    status TEXT NOT NULL DEFAULT 'محجوز',
    reserved_at TEXT NOT NULL,
    reserved_by TEXT,
    locked_at TEXT,
    locked_amount REAL,
    lock_version INTEGER,
    cancelled_at TEXT,
    cancel_reason TEXT,
    cancel_by TEXT,
    updated_at TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS owner_reservations_op ON owner_reservations(operation);`);
  _ready = true;
}

function rowOf(opCode) {
  try { ensure(); return D.db.prepare('SELECT * FROM owner_reservations WHERE operation=?').get(String(opCode || '')) || null; } catch (e) { return null; }
}

// المتوقع لصاحب العربية وقت الحجز — نفس أساس ownerlock.snapshot (سعر المورد − الخصومات).
// لو مش معروف بعد بنحجز من غير رقم ونكتب السبب: الحجز عن **وجود الحق**، مش عن قيمته.
function expectedOf(o) {
  if (!o) return { amount: null, basis: 'النقلة مش في الحساب' };
  const price = o.supplier_price;
  if (price == null || String(price).trim() === '') return { amount: null, basis: 'سعر المورد مش مسجّل بعد' };
  const amount = r2(N(price) - N(o._sded));
  if (!(amount > 0)) return { amount: null, basis: 'الصافي مش موجب بعد (سعر المورد ' + r2(N(price)) + ' − خصومات ' + r2(N(o._sded)) + ')' };
  return { amount, basis: 'سعر المورد − الخصومات لحظة الحجز' };
}

function opRow(opCode) {
  try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || '')) || null; } catch (e) { return null; }
}
function compRow(opCode) {
  try {
    const c = require('./compute').computeAll();
    return (c && c.maps && c.maps.ops) ? (c.maps.ops.get(String(opCode || '')) || null) : null;
  } catch (e) { return null; }
}

// بيكتب الحجز. idempotent: لو موجود بيرجّعه زي ما هو.
function reserve(opCode, user, comp) {
  ensure();
  const code = String(opCode || '').trim();
  if (!code) return { ok: false, why: 'NO_CODE' };
  const cur = rowOf(code);
  if (cur) return { ok: true, duplicate: true, reservation: cur };
  const o = comp || compRow(code);
  const op = opRow(code);
  if (!op) return { ok: false, why: 'OP_NOT_FOUND' };
  const ex = expectedOf(o);
  const at = now();
  const who = (user && (user.username || user.name)) || 'system';
  try {
    D.db.prepare(`INSERT INTO owner_reservations(operation,offer,supplier,owners,currency,amount_expected,basis,status,reserved_at,reserved_by,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(code, op.offer || null, (o && o.supplier) || op.supplier || null,
      (o && [o._o1, o._o2].filter(Boolean).join(',')) || null, (o && o.s_cur) || op.s_cur || 'جنيه',
      ex.amount, ex.basis, ST.reserved, at, who, at);
  } catch (e) {
    const again = rowOf(code);   // سباق: حد كتبه في نفس اللحظة
    if (again) return { ok: true, duplicate: true, reservation: again };
    return { ok: false, why: 'DB', error: e && e.message };
  }
  try { D.audit(who, 'owner_reserved', 'operations', code, { amount_expected: ex.amount, basis: ex.basis, offer: op.offer || null }); } catch (e) { }
  return { ok: true, reservation: rowOf(code) };
}

// ضمان: موجود قبل التفريغ. لو مش موجود بيتكتب دلوقتي — مش بيمنع التفريغ.
function ensureReserved(opCode, user) {
  const cur = rowOf(opCode);
  if (cur) return { ok: true, existing: true, reservation: cur };
  return reserve(opCode, user || { username: 'system' });
}

// القفل اتعمل ⇒ الحجز يتحوّل «مقفول» بنفس المبلغ.
function onLock(opCode, amount, version, user) {
  ensure();
  const code = String(opCode || ''); const r = rowOf(code);
  if (!r) return { ok: false, why: 'NO_RESERVATION' };
  if (String(r.status) === ST.locked) return { ok: true, duplicate: true, reservation: r };
  const at = now();
  D.db.prepare('UPDATE owner_reservations SET status=?, locked_at=?, locked_amount=?, lock_version=?, updated_at=? WHERE operation=?')
    .run(ST.locked, at, r2(N(amount)), version == null ? null : +version, at, code);
  try { D.audit((user && (user.username || user.name)) || 'system', 'owner_reservation_locked', 'operations', code, { amount: r2(N(amount)), version: version == null ? null : +version }); } catch (e) { }
  return { ok: true, reservation: rowOf(code) };
}

// الإلغاء بسبب مكتوب — الصف بيفضل، مفيش حذف.
function cancel(opCode, reason, user) {
  ensure();
  const code = String(opCode || ''); const r = rowOf(code);
  if (!r) return { ok: false, why: 'NO_RESERVATION' };
  if (String(r.status) === ST.cancelled) return { ok: true, duplicate: true, reservation: r };
  const at = now(); const who = (user && (user.username || user.name)) || 'system';
  const why = String(reason == null ? '' : reason).trim().slice(0, 300) || 'النقلة اتلغت من غير سبب مسجّل';
  D.db.prepare('UPDATE owner_reservations SET status=?, cancelled_at=?, cancel_reason=?, cancel_by=?, updated_at=? WHERE operation=?')
    .run(ST.cancelled, at, why, who, at, code);
  try { D.audit(who, 'owner_reservation_cancelled', 'operations', code, { reason: why }); } catch (e) { }
  return { ok: true, reservation: rowOf(code) };
}

// الحالة الكاملة: الحجز + القفل الحقيقي (ownerlock) — المصدر للحقيقة المالية هو القفل.
function state(opCode) {
  const r = rowOf(opCode);
  let lock = null;
  try { const OL = require('./ownerlock'); lock = OL.isLocked(opCode) ? { amount: OL.amountOf(opCode) } : null; } catch (e) { lock = null; }
  if (!r) return { exists: false, status: null, reservation: null, lock };
  return { exists: true, status: r.status, amount_expected: r.amount_expected == null ? null : N(r.amount_expected), basis: r.basis || '', reserved_at: r.reserved_at, lock, reservation: r };
}

// البوابة اللي بتتسأل قبل ما البضاعة تنزل: الحق محجوز؟ (الحجز بيتكتب لوحده لو ناقص)
function beforeUnload(opCode, user) {
  const g = ensureReserved(opCode, user);
  if (!g.ok && g.why === 'OP_NOT_FOUND') return { ok: true, why: 'NO_OP' };   // إذن بلا نقلة مش شغلنا هنا
  const st = state(opCode);
  return { ok: st.exists, state: st };
}

module.exports = { ensure, reserve, ensureReserved, onLock, cancel, state, beforeUnload, rowOf, ST };
