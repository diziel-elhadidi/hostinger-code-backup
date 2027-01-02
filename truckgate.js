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


// ---------------------------------------------------------------------------
// UJ-OPS-06 (٢ يناير ٢٠٢٧): التعارض الفعلي وقت الإسناد — بوابة واحدة للعربية والسواق.
// القاعدة اللي محمد وافق عليها: العربية أو السواق اللي على نقلة **شغالة دلوقتي**
// («جاري التنفيذ / تم التحميل / في الطريق») ما يتسندوش على نقلة **تاريخها النهاردة أو أقدم**.
// التخطيط المستقبلي مفتوح: عربية خلّصت مسموح تاخد نقلة النهاردة، وسواق على نقلة بكرة مسموح
// ياخد نقلة النهاردة. الرسالة بتسمّي النقلة التانية بكودها وحالتها — مش «مشغول».
// ---------------------------------------------------------------------------
const ACTIVE_NOW = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

function _todayCairo() {
  try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); }
}

// بيرجّع { code, status } للنقلة المتعارضة، أو null. kind: 'truck' | 'driver'
function conflictNow(kind, code, opts) {
  const o = opts || {};
  const c = norm(code);
  if (!c) return null;
  const opCode = String(o.op || '').trim();
  const today = String(o.today || _todayCairo()).slice(0, 10);
  const start = String(o.start_date || '').slice(0, 10);
  // التعارض الفعلي = النقلة الجديدة بتبدأ النهاردة أو أقدم. الجديدة في المستقبل ⇒ مفيش تعارض.
  if (start && start > today) return null;
  const col = kind === 'driver' ? 'driver' : 'truck';
  try {
    const r = D.db.prepare("SELECT code, status FROM operations WHERE " + col + "=? AND code<>? AND COALESCE(status,'') IN ('" + ACTIVE_NOW.join("','") + "') AND COALESCE(NULLIF(substr(start_date,1,10),''),'0000-00-00')<=? ORDER BY id DESC LIMIT 1").get(c, opCode, today);
    return r ? { code: String(r.code), status: String(r.status || '') } : null;
  } catch (e) { return null; }
}

// البوابة: بترمي برسالة بتسمّي النقلة التانية. مفيش تجاوز جديد.
function assertFreeNow(kind, code, opts) {
  const hit = conflictNow(kind, code, opts);
  if (!hit) return true;
  const who = kind === 'driver' ? 'السواق ' + norm(code) : 'العربية ' + norm(code);
  const e = new Error(who + ' على النقلة ' + hit.code + ' اللي «' + hit.status + '» — ماتسندش عليه نقلة تانية النهاردة. اقفل التانية أو اختار غيرها.');
  e.status = 400; e.code = 'ASSIGN_CONFLICT'; e.conflict = hit;
  throw e;
}

module.exports.conflictNow = conflictNow;
module.exports.assertFreeNow = assertFreeNow;
module.exports.ACTIVE_NOW = ACTIVE_NOW;

module.exports = { SUSPENDED, MSG, statusOf, check, assert, assertAssign, logBlock, report, conflictNow, assertFreeNow, ACTIVE_NOW };
