'use strict';
// ============================================================================
// bolfee.js — رسم البوليصة الورقية (paper BOL fee): إعداد واحد افتراضي + تعديل على النقلة/الطلب
//
// قرار محمد 281954815 (٢٨ ديسمبر ٢٠٢٦): «مصاريف البوالص زيها من الإعدادات وعلى كل طلب».
//   • القيمة الافتراضية إعداد واحد في شاشة الإعدادات المالية (settings.paper_bol_fee، المالك فقط).
//   • لكل نقلة/طلب قيمة معدّلة اختيارية، ومعاها سبب ومين عدّلها وامتى — وبتتسجل في سجل التدقيق.
//   • الرسم بند مارّ على العميل في الفاتورة، ومن غير عمولة عليه (pricelayer.splitPrice → passThrough).
//
// مفيش رقم مكتوب هنا: الافتراضي من meta.DEFAULT_SETTINGS.paper_bol_fee، والمتسجل من الإعدادات.
// ============================================================================
const D = require('./db');

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS op_bol_fee(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
    fee REAL, reason TEXT, set_by TEXT, set_at TEXT)`);
  ready = true;
}

// الافتراضي: الإعداد المتسجل، وإلا افتراضي النظام من meta — مصدر واحد للرقم
function defaultFee() {
  let v = null;
  try { const s = (D.getSettings() || {}).paper_bol_fee; if (s != null && s !== '') v = Number(s); } catch (e) { v = null; }
  if (Number.isFinite(v) && v >= 0) return v;
  try { const def = Number((require('./meta').DEFAULT_SETTINGS || {}).paper_bol_fee); if (Number.isFinite(def) && def >= 0) return def; } catch (e) { /* تحت */ }
  return 0;
}

function overrideOf(operation) {
  ensure();
  try { const r = D.db.prepare('SELECT * FROM op_bol_fee WHERE operation=?').get(String(operation || '')); if (r) return r; } catch (e) { /* الجدول لسه مش موجود */ }
  // BOL-FEE-PER-ORDER-OVERRIDE (بند 2649): التجاوز ممكن يكون مسجّل على صف النقلة نفسه
  // (operations.paper_bol_fee_override). بنقراه هنا عشان invoices.js مايقراش paper_bol_fee
  // مباشرة (بوابة money-settings-commission-bol)، والقيمة تفضل من مصدر واحد: bolfee.
  // صفر أو فاضي = الإعداد العام (مش مجانًا) — زي قاعدة البند.
  try {
    const o = D.db.prepare('SELECT paper_bol_fee_override AS f FROM operations WHERE code=?').get(String(operation || ''));
    if (o && o.f != null && String(o.f).trim() !== '' && Number(o.f) > 0) return { operation: String(operation || ''), fee: Number(o.f), reason: null, set_by: null, set_at: null, source: 'operation' };
  } catch (e) { /* عمود ناقص على قاعدة قديمة */ }
  return null;
}

// القيمة الفعلية للنقلة: التعديل لو موجود، وإلا الإعداد. ومعاها مصدرها ومين عدّلها وامتى.
function feeFor(operation) {
  const base = defaultFee();
  let ov = overrideOf(operation);
  const out = { operation: String(operation || '') || null, fee: base, source: 'settings', override: null };
  // BOL-FEE-PER-ORDER-OVERRIDE (٢٩ ديسمبر ٢٠٢٦): صفر غير معتمد = الإعداد العام، مش بوليصة مجانية.
  // الصفر المعتمد بس (مسار المجانًا الصريح) بيتقرا كتجاوز حقيقي — والصفوف القديمة بصفر بتترجع للإعداد.
  const _freeOk = !!(ov && +ov.fee === 0 && /^\[مجانًا معتمد\]/.test(String(ov.reason || '')));
  if (ov && +ov.fee === 0 && !_freeOk) ov = null;
  if (ov && ov.fee != null && Number.isFinite(+ov.fee) && +ov.fee >= 0) {
    out.fee = +ov.fee; out.source = 'trip';
    out.override = { reason: ov.reason || null, set_by: ov.set_by || null, set_at: ov.set_at || null };
  }
  return out;
}

function setOverride(operation, fee, reason, u, opts) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const op = String(operation || '').trim();
  if (!op) throw bad('رقم النقلة مطلوب');
  let exists = null;
  try { exists = D.db.prepare('SELECT code FROM operations WHERE code=?' + D.noTest('operations')).get(op); } catch (e) { exists = null; }
  if (!exists) throw Object.assign(new Error('النقلة غير موجودة'), { status: 404 });
  const n = Number(String(fee == null ? '' : fee).replace(/[,\s]/g, '').trim());
  if (!Number.isFinite(n) || n < 0) throw bad('رسم البوليصة يجب أن يكون رقم صفر أو أكثر');
  const free = !!(opts && opts.free === true);
  // صفر مش مجانًا: معناها «ارجع للإعداد العام» (زي نص المسار في server.js). المجانًا الحقيقي مسار صريح باعتماد الإدارة.
  if (n === 0 && !free) {
    const why0 = String(reason || '').trim().slice(0, 300);
    if (why0.length < 5) throw bad('سبب الرجوع للإعداد العام مطلوب (٥ حروف على الأقل)');
    const cl = clearOverride(op, u);
    try { D.audit((u && (u.username || u.name)) || 'system', 'op_bol_fee_zero_fallback', 'operations', op, { cleared: !!cl.cleared, reason: why0, fallback_fee: defaultFee() }); } catch (e) { }
    return { ok: true, operation: op, fee: defaultFee(), source: 'settings', cleared: !!cl.cleared, reason: why0, note: 'صفر = رجوع للإعداد العام' };
  }
  if (n === 0 && free) {
    const role = String((u && u.role) || '');
    if (!['admin', 'executive'].includes(role)) throw Object.assign(new Error('تعديل مجاني (صفر) على رسم البوليصة محتاج اعتماد الإدارة'), { status: 403 });
  }
  if (n > 100000) throw bad('رسم البوليصة أكبر من الحد المعقول (١٠٠٬٠٠٠) — راجع الرقم');
  let why = String(reason || '').trim().slice(0, 300);
  if (why.length < 5) throw bad('سبب التعديل مطلوب (٥ حروف على الأقل)');
  if (n === 0 && free) why = ('[مجانًا معتمد] ' + why).slice(0, 300);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): رسم البوليصة بيتقفل عند أول دفعة زي باقي النسب.
  try { if (require('./tripsplit').hasFirstPayment(op)) throw Object.assign(new Error('النقلة ' + op + ' اتدفع عليها — رسم البوليصة مقفول (freezeRates). التعديل مرفوض.'), { status: 400, code: 'RATE_FROZEN' }); } catch (e) { if (e && e.code === 'RATE_FROZEN') throw e; }
  const by = (u && (u.username || u.name)) || 'system';
  const at = D.now();
  const before = feeFor(op);
  D.db.prepare(`INSERT INTO op_bol_fee(operation,fee,reason,set_by,set_at) VALUES(?,?,?,?,?)
    ON CONFLICT(operation) DO UPDATE SET fee=excluded.fee, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at`)
    .run(op, n, why, by, at);
  try { D.audit(by, 'op_bol_fee_set', 'operations', op, { before: { fee: before.fee, source: before.source }, after: { fee: n }, reason: why }); } catch (e) { console.error('bolfee audit:', e && e.message); }
  try { D.bump(); } catch (e) { /* لا */ }
  return { ok: true, operation: op, fee: n, reason: why, set_by: by, set_at: at };
}

function clearOverride(operation, u) {
  ensure();
  const op = String(operation || '').trim();
  const ex = overrideOf(op);
  if (!ex) return { ok: true, operation: op, cleared: false };
  D.db.prepare('DELETE FROM op_bol_fee WHERE operation=?').run(op);
  try { D.audit((u && u.username) || 'system', 'op_bol_fee_clear', 'operations', op, { was: { fee: ex.fee }, reason: ex.reason }); } catch (e) { console.error('bolfee audit:', e && e.message); }
  try { D.bump(); } catch (e) { /* لا */ }
  return { ok: true, operation: op, cleared: true };
}

module.exports = { ensure, defaultFee, feeFor, overrideOf, setOverride, clearOverride };
