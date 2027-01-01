'use strict';
// truckgate.js — بوابة وقف العربية (قرار محمد ٣١ ديسمبر ٢٠٢٦ · «ضيف» 319276076)
//
// القاعدة: عربية حالتها «موقوف» ما تتسندش على أي نقلة — الفحص قبل أي بوابة تانية في مسار الإسناد،
// والرسالة واحدة بالحرف: «العربية موقوفة — راجع الوثائق». وكل رفض بيتسجل في التدقيق بسبب
// (truck_suspended_assign_blocked) — مش رفض صامت، زي بوابة الرخصة (licgate) وبوابة السواق (assigngate).
//
// «موقوف» معناها وقف وثائق: العربية واقفة لحد ما مالكها يرفع الورق الناقص أو يجدّد الرخصة.
// القيمة نفسها معرّفة في مكان واحد: meta.FIXED.truck_status — والسيرفر بيرفض أي حالة برّا القايمة.
//
// البوابة بتحكم على **الإسناد** مش على النقلة القائمة: عربية اتوقفت بعد ما اتحملت عليها نقلة شغالة
// ما بتتقفلش في نص الطريق — نفس قاعدة licgate.truckAssignIssues (لو العربية ما اتغيرتش مفيش فحص).
const D = require('./db');

const SUSPENDED = 'موقوف';
const MSG = 'العربية موقوفة — راجع الوثائق';

const norm = (code) => String(code == null ? '' : code).trim().toUpperCase();

// حالة العربية من الجدول. null = مش مقروءة (قاعدة فاضية أو كود فاضي) — مش «موقوفة».
function statusOf(code) {
  const c = norm(code);
  if (!c) return null;
  try { const r = D.db.prepare('SELECT status FROM trucks WHERE code=?').get(c); return r ? String(r.status == null ? '' : r.status).trim() : null; }
  catch (e) { return null; }
}

function check(code) {
  const c = norm(code);
  const status = statusOf(c);
  const suspended = status === SUSPENDED;
  return { ok: !suspended, code: c, status, suspended, message: suspended ? MSG : '' };
}

// سطر التدقيق: مين حاول يسند، وأنهي نقلة، وأنهي عربية، ومن فين (مسار السيرفر أو بوابة المالك).
function logBlock(code, ctx) {
  ctx = ctx || {};
  try {
    D.audit(ctx.user || 'النظام', 'truck_suspended_assign_blocked', ctx.entity || 'operations', String(ctx.op || code || ''),
      { truck: norm(code), status: SUSPENDED, reason: MSG, path: ctx.path || 'server', prev_truck: ctx.prevTruck || null });
  } catch (e) { /* التسجيل مايوقفش الرفض */ }
}

function assert(code, ctx) {
  const g = check(code);
  if (g.ok) return g;
  logBlock(g.code, ctx);
  const e = new Error(MSG); e.status = 400; e.gate = g; throw e;
}

// الإسناد: بيتفحص لما العربية تتغيّر أو النقلة جديدة — نفس قاعدة licgate (الجارية ما تتوقفش).
function assertAssign(truck, prevTruck, ctx) {
  const t = norm(truck);
  if (!t) return { ok: true, skipped: 'no-truck' };
  const prev = norm(prevTruck);
  if (prev && prev === t) return { ok: true, skipped: 'unchanged' };
  return assert(t, ctx);
}

// عدّاد للتقارير: كام عربية موقوفة، وكام واحدة منهم عليها نقلة شغالة (محتاجة متابعة).
function report() {
  const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
  let rows = [];
  try { rows = D.db.prepare('SELECT code, head_plate, status FROM trucks').all(); } catch (e) { return { suspended: 0, with_active_trip: 0, codes: [] }; }
  const susp = rows.filter((r) => String(r.status || '').trim() === SUSPENDED);
  const busy = new Set();
  try { for (const o of D.db.prepare('SELECT truck, status FROM operations').all()) if (ACTIVE.includes(String(o.status || ''))) busy.add(norm(o.truck)); } catch (e) { /* مفيش نقلات */ }
  return { suspended: susp.length, with_active_trip: susp.filter((r) => busy.has(norm(r.code))).length, codes: susp.map((r) => r.code) };
}


// ---- ازدواج العربية: عربية واحدة = نقلة نشطة واحدة ----------------------------
// ASSIGN-TRUCK-BUSY-BYPASS (٢ يناير ٢٠٢٧): الفحص ده كان مكتوب **جوه** مسار إنشاء النقلة في server.js بس،
//   ومسار إسناد المالك/الوكيل (portal.js _assignOp) بيكتب على operations من غير ما يعدّي عليه ⇒ نفس العربية
//   تتحط على نقلتين نشطتين. بقى دالة واحدة (زي بوابة الوقف) بيستدعيها المسارين، بنفس الرسالة والكود.
const BUSY_FREE = ['مقفلة مالياً', 'ملغاة', 'تم التسليم', 'مرفوضة من المورد'];
function busyWith(code, opCode) {
  const c = norm(code); if (!c) return null;
  try {
    return D.db.prepare("SELECT code, status FROM operations WHERE UPPER(TRIM(truck))=? AND COALESCE(status,'') NOT IN ('مقفلة مالياً','ملغاة','تم التسليم','مرفوضة من المورد') AND code<>? ORDER BY id DESC LIMIT 1").get(c, String(opCode || '')) || null;
  } catch (e) { return null; }
}
function assertFree(code, opCode, ctx) {
  const row = busyWith(code, opCode);
  if (!row) return { ok: true };
  ctx = ctx || {};
  try { D.audit(ctx.user || 'النظام', 'truck_busy_assign_blocked', 'operations', String(opCode || row.code), { truck: norm(code), busy_op: row.code, busy_status: row.status, path: ctx.path || 'server' }); } catch (e) { /* التسجيل مايوقفش الرفض */ }
  const e = new Error('العربية ' + code + ' مشغولة بنقلة نشطة (' + row.code + ' — ' + row.status + '). اقفل النقلة دي الأول أو اختار عربية تانية.');
  e.status = 409; e.code = 'TRIP_TRUCK_BUSY'; e.busy = row; throw e;
}

module.exports = { SUSPENDED, MSG, statusOf, check, assert, assertAssign, logBlock, report, busyWith, assertFree, BUSY_FREE };
