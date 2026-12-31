'use strict';
// ============================================================================
// truckstate.js — DEF-PLACES-BUSY-COUNTER (٣١ ديسمبر ٢٠٢٦، قرار main)
// عدّاد «العربيات المشغولة» في places.js:137 بيقرا trucks.status === 'في عملية'، ومكانش فيه
// ولا سطر كود بيحوّلها لما نقلة تبدأ أو تخلص — فالعدّاد كان بيقرا حقل بيتكتب بالإيد بس.
// القاعدة (قرار main): الحالة تتولّد من دورة حياة النقلة.
//   · نقلة شغالة (جاري التنفيذ · تم التحميل · في الطريق) ⇒ العربية «في عملية».
//   · نقلة خلصت أو اتلغت (تم التسليم · مقفلة مالياً · ملغاة · مرفوضة من المورد) ⇒ ترجع «متاحة».
//   · الحالة اليدوية (في صيانة · موقوف · خارج الخدمة) مقدَّسة — الكود مابيلمسهاش أبدًا.
//   · نقلة سايبة مفتوحة من غير أي حدث مرحلة لمدة أطول من المهلة ⇒ بتتحرّر (مش تفضل ماسكة العربية للأبد).
// ============================================================================
const D = require('./db');

const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const CLOSED = ['تم التسليم', 'مقفلة مالياً', 'ملغاة', 'مرفوضة من المورد'];
const MANUAL = ['في صيانة', 'موقوف', 'خارج الخدمة'];
const BUSY = 'في عملية', FREE = 'متاحة';
const STALE_DAYS = 14;

function truckOf(opCode) {
  try { const r = D.db.prepare('SELECT truck, status FROM operations WHERE code=?' + D.noTest('operations')).get(String(opCode || '')); return r && r.truck ? r : null; } catch (e) { return null; }
}
function isManual(truckCode) {
  try { const t = D.db.prepare('SELECT status FROM trucks WHERE code=?').get(String(truckCode)); return !!t && MANUAL.includes(String(t.status || '')); } catch (e) { return false; }
}
// هل في نقلة شغالة على العربية دي؟
function openTripOf(truckCode) {
  const rows = D.db.prepare('SELECT code, status FROM operations WHERE truck=?' + D.noTest('operations')).all(String(truckCode));
  return rows.filter((r) => ACTIVE.includes(String(r.status || '')))[0] || null;
}
// نقلة مفتوحة من غير حركة من مدة أطول من المهلة = مش حقيقية
function staleOf(truckCode, days) {
  const t = openTripOf(truckCode); if (!t) return null;
  const limit = Date.now() - (days || STALE_DAYS) * 864e5;
  let last = null;
  try { last = D.db.prepare('SELECT MAX(COALESCE(event_at, recorded_at)) m FROM op_stage_events WHERE op=? AND void=0').get(t.code).m; } catch (e) { }
  let at = last ? Date.parse(last) : NaN;
  if (!isFinite(at)) {
    // مفيش أي حدث مرحلة: نرجع لتاريخ النقلة نفسها (created_at/start_date). نقلة اتعملت النهاردة
    // مازالت شغالة — مالناش نحكم عليها بالقدم من غير تاريخ.
    let row = null;
    try { row = D.db.prepare('SELECT created_at, start_date FROM operations WHERE code=?').get(t.code); } catch (e) { }
    const d = row && (row.created_at || row.start_date);
    at = d ? Date.parse(d) : NaN;
    if (!isFinite(at)) return null;         // مفيش أي تاريخ ⇒ مش هنعتبرها ميتة
  }
  return at < limit ? t : null;
}

function setStatus(truckCode, next, why) {
  const code = String(truckCode || ''); if (!code) return false;
  try {
    const t = D.db.prepare('SELECT status FROM trucks WHERE code=?').get(code);
    if (!t || String(t.status || '') === next) return false;
    D.db.prepare('UPDATE trucks SET status=? WHERE code=?').run(next, code);
    try { D.audit('system:truckstate', 'truck_status_auto', 'trucks', code, { from: t.status || null, to: next, why: why || null }); } catch (e) { }
    try { D.bump(); } catch (e) { }
    return true;
  } catch (e) { return false; }
}

// بيزامن عربية النقلة دي مع حالتها الفعلية
function syncForOp(opCode, opts) {
  const o = truckOf(opCode); if (!o) return false;
  const truck = String(o.truck);
  if (isManual(truck)) return false;                       // الحالة اليدوية مابتتلمسش
  const open = openTripOf(truck);
  if (open && !staleOf(truck, opts && opts.days)) return setStatus(truck, BUSY, 'open_trip:' + open.code);
  return setStatus(truck, FREE, open ? 'stale_open_trip:' + open.code : 'no_open_trip');
}

// مسح: بيصحّح كل عربية — للكشوف والكشط الليلي
function sweep(opts) {
  const out = { busy: 0, freed: 0, manual_skipped: 0 };
  const trucks = D.db.prepare('SELECT code, status FROM trucks').all();
  for (const t of trucks) {
    if (MANUAL.includes(String(t.status || ''))) { out.manual_skipped++; continue; }
    const open = openTripOf(t.code);
    const stale = open ? staleOf(t.code, opts && opts.days) : null;
    if (open && !stale) { if (setStatus(t.code, BUSY, 'open_trip:' + open.code)) out.busy++; }
    else { if (setStatus(t.code, FREE, open ? 'stale_open_trip:' + open.code : 'no_open_trip')) out.freed++; }
  }
  return out;
}

module.exports = { syncForOp, sweep, openTripOf, staleOf, isManual, setStatus, ACTIVE, CLOSED, MANUAL, BUSY, FREE, STALE_DAYS };
