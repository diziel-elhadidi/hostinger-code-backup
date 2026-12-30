'use strict';
/* ============================================================================
   stagetiming.js — توقيت مستقل لكل مرحلة في النقلة (TRIP-01 … TRIP-15)
   ----------------------------------------------------------------------------
   القاعدة (طلب محمد — بند «توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل»):
   كل مرحلة ليها **ساعتها** (وقت حدثها هي في op_stage_events)، و**ميعادها** (SLA)،
   و**مهلتها** (grace) لوحدها. مفيش مرحلة بتورث ساعة مرحلة تانية، ومفيش حدث في
   مرحلة تانية بيمدّد أو بيقصّر مهلة مرحلة، ومفيش إجراء غير مرتبط (مصروف، ملاحظة،
   تعديل عربية، تسجيل مرحلة تالتة) بيعيد ضبط أي مهلة.

   المصدر الوحيد لكل رقم هنا: صف الحدث بتاع نفس المرحلة + إعدادات المرحلة نفسها.
   مفيش أي حساب بيقرا حدث مرحلة تانية.
   ============================================================================ */
const D = require('./db');
const SG = require('./stages');

// الافتراضيات: sla_min = المدة المسموحة للمرحلة، grace_min = المهلة بعد الميعاد.
// الأرقام مختلفة من مرحلة لمرحلة بقصد: أي وراثة أو خلط بين مرحلتين بيبان في التيست.
const DEF = {
  1: { sla_min: 240, grace_min: 60 },
  2: { sla_min: 480, grace_min: 120 },
  3: { sla_min: 1440, grace_min: 240 },
  4: { sla_min: 240, grace_min: 90 },
  5: { sla_min: 180, grace_min: 30 },
  6: { sla_min: 720, grace_min: 180 },
  7: { sla_min: 120, grace_min: 20 },
  8: { sla_min: 240, grace_min: 45 },
  9: { sla_min: 480, grace_min: 60 },
  10: { sla_min: 120, grace_min: 15 },
  11: { sla_min: 600, grace_min: 120 },
  12: { sla_min: 180, grace_min: 40 },
  13: { sla_min: 240, grace_min: 75 },
  14: { sla_min: 2880, grace_min: 480 },
  15: { sla_min: 1440, grace_min: 360 },
};

// عمود المرحلة على القيود المالية: أي مصروف أو قيد بيتسجل على مرحلة النقلة اللي سبّبه.
function ensureSchema() {
  for (const t of ['expenses', 'ledger']) {
    try {
      const cols = D.db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name);
      if (cols.length && cols.indexOf('stage') < 0) D.db.exec('ALTER TABLE "' + t + '" ADD COLUMN "stage" INTEGER');
    } catch (e) { /* الجدول مش موجود في القاعدة دي */ }
  }
}
try { ensureSchema(); } catch (e) { console.error('stagetiming schema', e && e.message); }

// ---- إعدادات كل مرحلة: الافتراضي + أي تعديل محفوظ في settings.stage_timing_v1 ----
// شكل التعديل: {"5":{"sla_min":90,"grace_min":15}} — التعديل على مرحلة ما بيمسّش غيرها.
function cfg() {
  const out = {};
  for (const k of Object.keys(DEF)) out[k] = Object.assign({}, DEF[k]);
  let raw = null;
  try { const r = D.db.prepare("SELECT v FROM settings WHERE k='stage_timing_v1'").get(); raw = r && r.v; } catch (e) { raw = null; }
  if (raw) {
    try {
      const o = JSON.parse(raw) || {};
      for (const k of Object.keys(o)) {
        if (!out[k]) continue;
        const v = o[k] || {};
        if (v.sla_min != null && Number.isFinite(+v.sla_min) && +v.sla_min >= 0) out[k].sla_min = +v.sla_min;
        if (v.grace_min != null && Number.isFinite(+v.grace_min) && +v.grace_min >= 0) out[k].grace_min = +v.grace_min;
      }
    } catch (e) { /* إعداد مكسور = الافتراضي، مفيش كسر للنظام */ }
  }
  return out;
}

// حدث المرحلة نفسها — صف واحد بكود النقلة ورقم المرحلة، مفيش أي قراءة لمرحلة تانية
function ownEvent(op, stage) {
  // TEST-FILTER: صف واحد بالكود والمرحلة — مش قايمة ولا عدّاد
  try { return D.db.prepare('SELECT id, stage, event_at, recorded_at, by_user, by_role, reason, approx FROM op_stage_events WHERE op=? AND stage=? AND COALESCE(void,0)=0 ORDER BY id LIMIT 1').get(String(op || ''), +stage) || null; } catch (e) { return null; }
}

const addMin = (iso, m) => { const t = Date.parse(iso); if (!isFinite(t)) return null; return new Date(t + (+m || 0) * 60000).toISOString(); };
const diffMin = (a, b) => { const t1 = Date.parse(a), t2 = Date.parse(b); if (!isFinite(t1) || !isFinite(t2)) return null; return Math.round((t1 - t2) / 60000); };

// ---- توقيت مرحلة واحدة ----
function timingOf(op, stage, nowIso) {
  const n = +stage;
  const c = cfg()[n] || { sla_min: 0, grace_min: 0 };
  const now = nowIso || D.now();
  const ev = ownEvent(op, n);
  const row = {
    stage: n, name: SG.NAMES[n] || String(n),
    sla_min: c.sla_min, grace_min: c.grace_min,
    started_at: null, due_at: null, deadline_at: null,
    state: 'لم تبدأ', remaining_min: null, late_min: null,
    source: null, recorded_at: null, by_user: null, by_role: null, approx: 0,
  };
  if (!ev) return row;                       // مفيش حدث = مفيش ساعة. مش بنستلف ساعة اللي قبلها.
  const started = ev.event_at || ev.recorded_at;
  row.started_at = started || null;
  row.source = ev.event_at ? 'event' : 'recorded';
  row.recorded_at = ev.recorded_at || null;
  row.by_user = ev.by_user || null;
  row.by_role = ev.by_role || null;
  row.approx = ev.approx ? 1 : 0;
  if (!started) return row;
  row.due_at = addMin(started, c.sla_min);
  row.deadline_at = addMin(row.due_at, c.grace_min);
  if (!row.due_at || !row.deadline_at) return row;
  if (Date.parse(now) <= Date.parse(row.due_at)) { row.state = 'في الموعد'; row.remaining_min = diffMin(row.due_at, now); }
  else if (Date.parse(now) <= Date.parse(row.deadline_at)) { row.state = 'داخل المهلة'; row.remaining_min = diffMin(row.deadline_at, now); }
  else { row.state = 'متأخرة'; row.late_min = diffMin(now, row.deadline_at); row.remaining_min = 0; }
  return row;
}

function timingsOf(op, nowIso) {
  const code = String(op || '');
  const now = nowIso || D.now();
  const stages = [];
  for (let n = 1; n <= 15; n++) stages.push(timingOf(code, n, now));
  return { code, now, stages, rule: 'كل مرحلة بساعتها وميعادها ومهلتها — مفيش مرحلة بتورث توقيت مرحلة تانية.' };
}

// ---- المرحلة اللي كانت شغالة في وقت معيّن (لربط القيود المالية بسببها) ----
function stageAt(op, at) {
  const code = String(op || '');
  const when = at ? Date.parse(at) : Date.now();
  let rows = [];
  // TEST-FILTER: أحداث نقلة واحدة بالكود — مش قايمة عامة ولا عدّاد
  try { rows = D.db.prepare('SELECT stage, event_at FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0 ORDER BY id').all(code); } catch (e) { rows = []; }
  let best = 0;
  for (const r of rows) {
    const t = Date.parse(r.event_at);
    if (!isFinite(t)) continue;
    if (!isFinite(when) || t <= when) best = Math.max(best, +r.stage || 0);
  }
  if (!best) {
    // مفيش أي حدث لسه: الحالة على النقلة هي المصدر (fallback واحد، ومعروف)
    try { const o = D.db.prepare('SELECT code, status FROM operations WHERE code=?').get(code); if (o) best = SG.stageNoOf(o) || 0; } catch (e) { best = 0; }
  }
  return best || null;
}

// ---- ربط قيد مالي (مصروف/حساب) بالمرحلة اللي سبّبه ----
// بيتنادى من db.insert بعد الحفظ: العمود stage ما بيتغيّرش تاني لما النقلة تتقدّم.
function attach(e, code, obj) {
  if (e !== 'expenses' && e !== 'ledger') return null;
  const op = obj && obj.operation ? String(obj.operation) : '';
  if (!op) return null;
  let st = (obj && obj.stage != null && obj.stage !== '') ? +obj.stage : null;
  if (!st) st = stageAt(op, D.now());
  if (!st) return null;
  try { D.db.prepare('UPDATE "' + e + '" SET stage=? WHERE code=?').run(st, code); } catch (err) { return null; }
  return st;
}

// ---- الصلاحيات: العزل بين الأدوار هو جزء من البند ----
const STAFF = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fleet_mgr'];
function driverOf(u) {
  if (!u) return null;
  if (u.role === 'driver') return u.party || null;
  if (u.role !== 'portal') return null;
  try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; } catch (e) { return null; }
}

async function route({ res, p, method, u, send, forbid, nf }) {
  if (!(p[0] === 'op-stages' && p[1] && p[2] === 'timing' && method === 'GET')) return false;
  const code = decodeURIComponent(p[1]);
  // TEST-FILTER: صف نقلة واحد بالكود (العميل من عرض النقلة — operations مالوش عمود عميل)
  const o = D.db.prepare('SELECT o.code, o.driver, o.status, f.client AS client FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(code);
  if (!o) throw nf('الرحلة غير موجودة');
  const dc = driverOf(u);
  const isClient = !!u && String(u.party || '') !== '' && String(u.party) === String(o.client || '');
  const isDriver = !!(dc && o.driver && String(dc) === String(o.driver));
  if (!(u && (STAFF.indexOf(u.role) >= 0 || isDriver || isClient))) throw forbid('غير مسموح');
  const all = timingsOf(code);
  let view = 'full';
  let stages = all.stages;
  if (!(u && STAFF.indexOf(u.role) >= 0)) {
    // العزل: العميل يشوف مراحله المعلنة بس، والسواق مراحله الست بس
    view = isClient ? 'client' : 'driver';
    const allowed = isClient ? SG.CLIENT_STAGES : SG.DRIVER_STAGES;
    stages = all.stages.filter((s) => allowed.indexOf(s.stage) >= 0);
  }
  return send(res, 200, { code, now: all.now, view, stages, rule: all.rule }), true;
}

module.exports = { timingOf, timingsOf, stageAt, attach, cfg, ownEvent, ensureSchema, route, DEF, STAFF };
