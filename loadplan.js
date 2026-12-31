'use strict';
/* ================= LOAD-PLAN-1229 — تخطيط التحميل (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: بدل ما كل نقلة تتحمّل بالاتفاق، التشغيل بيخطط يوم التحميل: مين يتحمّل في أي بوابة وفي أي ساعة.
 *  ١) النقلات الجاهزة للتحميل بتتجمّع من operations (اللي لسه ما اتحمّلتش).
 *  ٢) البوابات (docks) ليها مواعيد عمل وسعة في الساعة (طن وعدد عربيات) — من إعداد التشغيل.
 *  ٣) الخطة: الأهم أولًا، وبعدين الأثقل، وبعدين الأجهز — وكل نقلة تاخد أول ميعاد فاضي
 *     بعد جهوزيتها ووسط سعة البوابة.
 *  ٤) أي نقلة مش لاقية مكان بتظهر في «مش متخطط» بسبب مكتوب (عربي وإنجليزي).
 * ⚠ مفيش أي تعديل على النقلة ولا على أي حساب — الخطة سجل مستقل (load_plans).
 */
const LABELS = {
  reasons: {
    NO_CAPACITY: { ar: 'مفيش سعة فاضية في اليوم', en: 'No free capacity that day' },
    AFTER_WINDOW: { ar: 'جاهزة بعد آخر ميعاد في البوابات', en: 'Ready after the last dock window' },
    NO_DOCKS: { ar: 'مفيش بوابة متاحة', en: 'No dock available' },
    BAD_TRIP: { ar: 'بيانات النقلة ناقصة', en: 'Trip data is incomplete' },
  },
  states: {
    PLANNED: { ar: 'متخططة', en: 'Planned' },
    UNSCHEDULED: { ar: 'مش متخططة', en: 'Unscheduled' },
  },
  fields: {
    dock: { ar: 'البوابة', en: 'Dock' },
    slot: { ar: 'الميعاد', en: 'Slot' },
    tons: { ar: 'الطن', en: 'Tons' },
  },
};

const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
const num = (v, d) => { const n = NI.toNum(v); return n == null ? d : n; };
const r2 = (n) => Math.round(n * 100) / 100;

function minutesOf(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}
function hhmm(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

// توليد مواعيد بوابة واحدة
function slotsOf(dock, fallback) {
  const d = dock || {};
  const f = fallback || {};
  const from = minutesOf(d.from) != null ? minutesOf(d.from) : (minutesOf(f.from) != null ? minutesOf(f.from) : 8 * 60);
  const to = minutesOf(d.to) != null ? minutesOf(d.to) : (minutesOf(f.to) != null ? minutesOf(f.to) : 18 * 60);
  const step = Math.max(15, num(d.slot_minutes, num(f.slot_minutes, 60)));
  const maxTons = Math.max(0, num(d.max_tons, num(f.max_tons, 30)));
  const maxTrucks = Math.max(1, num(d.max_trucks, num(f.max_trucks, 1)));
  const out = [];
  for (let t = from; t + step <= to; t += step) out.push({ start: t, end: t + step, tons: maxTons, trucks: maxTrucks, used_tons: 0, used_trucks: 0 });
  return out;
}

// قلب التخطيط: دوال نقية بالكامل (بتتقاس في التيست من غير قاعدة ولا سيرفر)
function planLoads(input) {
  const i = input || {};
  const docks = Array.isArray(i.docks) ? i.docks.filter((d) => d && String(d.code || '').trim()) : [];
  const trips = Array.isArray(i.trips) ? i.trips : [];
  const fallback = i.defaults || {};
  if (!docks.length) {
    return {
      date: i.date || null, assignments: [], unscheduled: trips.map((t) => ({ operation: String(t.code || ''), reason: 'NO_DOCKS', reason_ar: LABELS.reasons.NO_DOCKS.ar, reason_en: LABELS.reasons.NO_DOCKS.en })),
      totals: { trips: trips.length, planned: 0, unplanned: trips.length, tons: 0, capacity_tons: 0, utilization: 0 },
    };
  }
  const board = docks.map((d) => ({ code: String(d.code).trim(), slots: slotsOf(d, fallback) }));
  const queue = trips.map((t) => {
    const tons = Math.max(0, num(t.tons, 0));
    const ready = minutesOf(t.ready_at) != null ? minutesOf(t.ready_at) : null;
    return { code: String(t.code || '').trim(), tons, priority: num(t.priority, 0), ready, dock: String(t.dock || '').trim() };
  }).filter((t) => t.code);

  // الأهم أولًا (رقم أكبر = أهم)، وبعدين الأثقل، وبعدين الأجهز
  queue.sort((a, b) => (b.priority - a.priority) || (b.tons - a.tons) || ((a.ready == null ? -1 : a.ready) - (b.ready == null ? -1 : b.ready)) || a.code.localeCompare(b.code));

  const assignments = [], unscheduled = [];
  for (const t of queue) {
    if (!t.tons) { unscheduled.push({ operation: t.code, reason: 'BAD_TRIP', reason_ar: LABELS.reasons.BAD_TRIP.ar, reason_en: LABELS.reasons.BAD_TRIP.en }); continue; }
    const pools = t.dock ? board.filter((b) => b.code === t.dock) : board;
    let placed = null;
    for (const b of pools) {
      for (const s of b.slots) {
        if (s.used_trucks >= s.trucks) continue;
        if (s.used_tons + t.tons > s.tons) continue;
        if (t.ready != null && s.start < t.ready) continue;
        placed = { dock: b.code, slot: s };
        break;
      }
      if (placed) break;
    }
    if (!placed) {
      const lastEnd = Math.max(...board.map((b) => (b.slots.length ? b.slots[b.slots.length - 1].end : 0)));
      const reason = (t.ready != null && t.ready >= lastEnd) ? 'AFTER_WINDOW' : 'NO_CAPACITY';
      unscheduled.push({ operation: t.code, reason, reason_ar: LABELS.reasons[reason].ar, reason_en: LABELS.reasons[reason].en });
      continue;
    }
    placed.slot.used_tons = r2(placed.slot.used_tons + t.tons);
    placed.slot.used_trucks += 1;
    assignments.push({ operation: t.code, dock: placed.dock, slot_start: hhmm(placed.slot.start), slot_end: hhmm(placed.slot.end), start_min: placed.slot.start, tons: r2(t.tons), priority: t.priority });
  }
  assignments.sort((a, b) => (a.start_min - b.start_min) || a.dock.localeCompare(b.dock) || a.operation.localeCompare(b.operation));
  const capacity = board.reduce((s, b) => s + b.slots.reduce((x, sl) => x + sl.tons, 0), 0);
  const used = assignments.reduce((s, a) => s + a.tons, 0);
  return {
    date: i.date || null,
    assignments: assignments.map(({ start_min, ...rest }) => rest),
    unscheduled,
    docks: board.map((b) => ({ code: b.code, slots: b.slots.length, used_tons: r2(b.slots.reduce((s, sl) => s + sl.used_tons, 0)), capacity_tons: b.slots.reduce((s, sl) => s + sl.tons, 0) })),
    totals: { trips: queue.length, planned: assignments.length, unplanned: unscheduled.length, tons: r2(used), capacity_tons: r2(capacity), utilization: capacity ? r2(used / capacity) : 0 },
  };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];
const canPlan = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS load_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL, operation TEXT NOT NULL, dock TEXT, slot_start TEXT, slot_end TEXT,
    tons REAL, status TEXT, at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS load_plans_day ON load_plans(day, dock)'); } catch (e) { console.error('loadplan index: ' + (e && e.message)); }
  ready = true;
}

// النقلات اللي محتاجة تحميل: مفتوحة والتحميل ما خلصش
function pendingTrips(day) {
  const sql = `SELECT op.code, COALESCE(op.tons, o.tons, 0) AS tons, COALESCE(op.start_date,'') AS day,
      COALESCE(op.status,'') AS status
    FROM operations op LEFT JOIN offers o ON o.code = op.offer
    WHERE COALESCE(op.status,'') IN ('جاري التنفيذ','في الطريق')
      AND COALESCE(op.load_done_at,'') = ''
      AND (? = '' OR COALESCE(op.start_date,'') = ?)`;
  try { return D.db.prepare(sql).all(String(day || ''), String(day || '')); } catch (e) { console.error('loadplan pending: ' + (e && e.message)); return []; }
}

function docksFromSettings() {
  try { const s = D.getSettings() || {}; if (Array.isArray(s.load_docks) && s.load_docks.length) return s.load_docks; } catch (e) { console.error('loadplan docks: ' + (e && e.message)); }
  return [{ code: 'D1', from: '08:00', to: '18:00', slot_minutes: 60, max_tons: 30, max_trucks: 2 }];
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'loadplan') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canPlan(u)) throw forbid('تخطيط التحميل للتشغيل أو الإدارة');

  if (p[1] === 'board' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const day = url.searchParams.get('date') || '';
    const trips = pendingTrips(day).map((t) => ({ code: t.code, tons: num(t.tons, 0), priority: 0 }));
    return send(res, 200, { date: day, trips: trips.length, docks: docksFromSettings(), rows: trips }), true;
  }

  if (p[1] === 'plan' && method === 'POST') {
    const body = (await readBody(req, 60000)) || {};
    const day = String(body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('اكتب التاريخ بصيغة YYYY-MM-DD');
    const trips = Array.isArray(body.trips) && body.trips.length ? body.trips : pendingTrips(day);
    const plan = planLoads({ date: day, trips, docks: Array.isArray(body.docks) && body.docks.length ? body.docks : docksFromSettings(), defaults: body.defaults });
    if (body.save === true) {
      const at = new Date().toISOString();
      D.tx(() => {
        D.db.prepare('DELETE FROM load_plans WHERE day=?').run(day);
        for (const a of plan.assignments) {
          D.db.prepare('INSERT INTO load_plans (day, operation, dock, slot_start, slot_end, tons, status, at, by) VALUES (?,?,?,?,?,?,?,?,?)')
            .run(day, a.operation, a.dock, a.slot_start, a.slot_end, a.tons, 'PLANNED', at, u.username || '');
        }
      });
      D.audit(u.username, 'loadplan_save', 'load_plans', day, { planned: plan.assignments.length, unplanned: plan.unscheduled.length });
    }
    return send(res, 200, plan), true;
  }

  if (p[1] === 'saved' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT * FROM load_plans WHERE day=? ORDER BY slot_start').all(String(p[2]));
    return send(res, 200, { date: p[2], count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, minutesOf, hhmm, slotsOf, planLoads, pendingTrips, ensure, route, canPlan };
