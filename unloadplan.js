'use strict';
/* ================= UNLOAD-PLAN-1229 — تخطيط التفريغ (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: التفريغ بيتخطط على وقت الوصول المتوقع (ETA) مش على الاتفاق في التليفون.
 *  ١) ETA = آخر وقت تحميل + زمن الطريق (ساعات) — والنقلة اللي تعدّي نص الليل بتتخطط لليوم اللي بعده.
 *  ٢) المستقبِل (receiver) ليه مواعيد استلام وسعة في الموعد — من إعداد التشغيل.
 *  ٣) النقلة اللي وصولها بعد آخر ميعاد للمستقبل بتتحط أول ميعاد في اليوم اللي بعده ومتعلّمة «متأخرة».
 *  ٤) اللي مش لاقية مكان بتظهر في «مش متخطط» بسبب مكتوب (عربي وإنجليزي).
 * ⚠ مفيش أي تعديل على النقلة ولا على أي حساب — الخطة سجل مستقل (unload_plans).
 */
const LABELS = {
  reasons: {
    NO_CAPACITY: { ar: 'مفيش سعة عند المستقبِل', en: 'No capacity at the receiver' },
    NO_RECEIVER: { ar: 'المستقبِل مش متسجل بمواعيد', en: 'Receiver has no schedule' },
    BAD_TRIP: { ar: 'بيانات النقلة ناقصة (وزن أو وصول)', en: 'Trip data is incomplete (tons or ETA)' },
    UNKNOWN_ETA: { ar: 'مفيش وقت تحميل أو زمن طريق', en: 'No load time or transit hours' },
  },
  states: {
    LATE: { ar: 'متأخرة', en: 'Late' },
    ON_TIME: { ar: 'في الميعاد', en: 'On time' },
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
function addDays(day, n) {
  const d = new Date(String(day || '') + 'T00:00:00Z');
  if (isNaN(d.getTime())) return String(day || '');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function slotsOf(receiver, fallback) {
  const r = receiver || {};
  const f = fallback || {};
  const from = minutesOf(r.from) != null ? minutesOf(r.from) : (minutesOf(f.from) != null ? minutesOf(f.from) : 9 * 60);
  const to = minutesOf(r.to) != null ? minutesOf(r.to) : (minutesOf(f.to) != null ? minutesOf(f.to) : 17 * 60);
  const step = Math.max(15, num(r.slot_minutes, num(f.slot_minutes, 60)));
  const maxTons = Math.max(0, num(r.max_tons, num(f.max_tons, 25)));
  const maxTrucks = Math.max(1, num(r.max_trucks, num(f.max_trucks, 1)));
  const out = [];
  for (let t = from; t + step <= to; t += step) out.push({ start: t, end: t + step, tons: maxTons, trucks: maxTrucks, used_tons: 0, used_trucks: 0 });
  return out;
}

// وقت الوصول المتوقع: آخر تحميل + الطريق. اللي يعدّي ٢٤ ساعة بيتحوّل لليوم اللي بعده.
function etaOf(trip) {
  const t = trip || {};
  const loadEnd = minutesOf(t.load_end_at);
  const transit = num(t.transit_hours, null);
  if (loadEnd == null || transit == null) return null;
  const raw = loadEnd + Math.round(transit * 60);
  return { minutes: raw % 1440, dayOffset: Math.floor(raw / 1440), raw };
}

function planUnloads(input) {
  const i = input || {};
  const receivers = Array.isArray(i.receivers) ? i.receivers.filter((r) => r && String(r.code || '').trim()) : [];
  const trips = Array.isArray(i.trips) ? i.trips : [];
  const fallback = i.defaults || {};
  const board = new Map();
  for (const r of receivers) board.set(String(r.code).trim(), { code: String(r.code).trim(), slots: slotsOf(r, fallback), day2: slotsOf(r, fallback) });

  const queue = trips.map((t) => {
    const eta = etaOf(t);
    return { code: String(t.code || '').trim(), tons: Math.max(0, num(t.tons, 0)), receiver: String(t.receiver || '').trim(), eta };
  }).filter((t) => t.code);
  queue.sort((a, b) => ((a.eta ? a.eta.raw : 1e9) - (b.eta ? b.eta.raw : 1e9)) || a.code.localeCompare(b.code));

  const assignments = [], unscheduled = [];
  for (const t of queue) {
    if (!t.tons) { unscheduled.push({ operation: t.code, reason: 'BAD_TRIP', reason_ar: LABELS.reasons.BAD_TRIP.ar, reason_en: LABELS.reasons.BAD_TRIP.en }); continue; }
    if (!t.eta) { unscheduled.push({ operation: t.code, reason: 'UNKNOWN_ETA', reason_ar: LABELS.reasons.UNKNOWN_ETA.ar, reason_en: LABELS.reasons.UNKNOWN_ETA.en }); continue; }
    const pools = t.receiver ? [board.get(t.receiver)].filter(Boolean) : [];
    if (!pools.length) { unscheduled.push({ operation: t.code, reason: 'NO_RECEIVER', reason_ar: LABELS.reasons.NO_RECEIVER.ar, reason_en: LABELS.reasons.NO_RECEIVER.en }); continue; }
    let placed = null;
    for (const b of pools) {
      const useNextDay = t.eta.dayOffset > 0;
      const slots = useNextDay ? b.day2 : b.slots;
      for (const s of slots) {
        if (s.used_trucks >= s.trucks) continue;
        if (s.used_tons + t.tons > s.tons) continue;
        if (!useNextDay && s.start < t.eta.minutes) continue;
        placed = { receiver: b.code, slot: s, dayOffset: useNextDay ? t.eta.dayOffset : 0, late: false };
        break;
      }
      // وصوله بعد آخر ميعاد النهارده → أول ميعاد بكره ومتعلّم متأخر
      if (!placed) {
        for (const s of b.day2) {
          if (s.used_trucks >= s.trucks) continue;
          if (s.used_tons + t.tons > s.tons) continue;
          placed = { receiver: b.code, slot: s, dayOffset: 1, late: true };
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) { unscheduled.push({ operation: t.code, reason: 'NO_CAPACITY', reason_ar: LABELS.reasons.NO_CAPACITY.ar, reason_en: LABELS.reasons.NO_CAPACITY.en }); continue; }
    placed.slot.used_tons = r2(placed.slot.used_tons + t.tons);
    placed.slot.used_trucks += 1;
    assignments.push({
      operation: t.code, receiver: placed.receiver,
      day: addDays(i.date, placed.dayOffset), slot_start: hhmm(placed.slot.start), slot_end: hhmm(placed.slot.end),
      eta: hhmm(t.eta.minutes), tons: r2(t.tons), late: placed.late,
      state_ar: placed.late ? LABELS.states.LATE.ar : LABELS.states.ON_TIME.ar,
      state_en: placed.late ? LABELS.states.LATE.en : LABELS.states.ON_TIME.en,
      _sort: placed.dayOffset * 1440 + placed.slot.start,
    });
  }
  assignments.sort((a, b) => (a._sort - b._sort) || a.receiver.localeCompare(b.receiver) || a.operation.localeCompare(b.operation));
  return {
    date: i.date || null,
    assignments: assignments.map(({ _sort, ...rest }) => rest),
    unscheduled,
    late: assignments.filter((a) => a.late).map((a) => a.operation),
    totals: { trips: queue.length, planned: assignments.length, unplanned: unscheduled.length, late: assignments.filter((a) => a.late).length },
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
  D.db.exec(`CREATE TABLE IF NOT EXISTS unload_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL, operation TEXT NOT NULL, receiver TEXT, slot_start TEXT, slot_end TEXT,
    eta TEXT, tons REAL, late INTEGER DEFAULT 0, status TEXT, at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS unload_plans_day ON unload_plans(day, receiver)'); } catch (e) { console.error('unloadplan index: ' + (e && e.message)); }
  ready = true;
}

// نقلات في الطريق/متحمّلة ولسه ما اترحّلتش: بناخد آخر تحميل وزمن الطريق التقديري من المدة القياسية
function pendingTrips(day, transitHours) {
  const th = num(transitHours, 6);
  const sql = `SELECT op.code, COALESCE(op.tons, o.tons, 0) AS tons,
      COALESCE(op.load_done_at,'') AS load_done_at, COALESCE(op.start_date,'') AS day,
      COALESCE(o.client,'') AS receiver
    FROM operations op LEFT JOIN offers o ON o.code = op.offer
    WHERE COALESCE(op.status,'') IN ('تم التحميل','في الطريق')
      AND COALESCE(op.unload_done_at,'') = ''
      AND (? = '' OR COALESCE(op.start_date,'') = ?)`;
  try {
    return D.db.prepare(sql).all(String(day || ''), String(day || '')).map((r) => ({
      code: r.code, tons: num(r.tons, 0), receiver: r.receiver,
      load_end_at: String(r.load_done_at || '').slice(11, 16), transit_hours: th,
    }));
  } catch (e) { console.error('unloadplan pending: ' + (e && e.message)); return []; }
}

function receiversFromSettings() {
  try { const s = D.getSettings() || {}; if (Array.isArray(s.unload_receivers) && s.unload_receivers.length) return s.unload_receivers; } catch (e) { console.error('unloadplan receivers: ' + (e && e.message)); }
  return [];
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'unloadplan') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canPlan(u)) throw forbid('تخطيط التفريغ للتشغيل أو الإدارة');

  if (p[1] === 'board' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const day = url.searchParams.get('date') || '';
    const rows = pendingTrips(day, url.searchParams.get('transit_hours'));
    return send(res, 200, { date: day, trips: rows.length, receivers: receiversFromSettings(), rows }), true;
  }

  if (p[1] === 'plan' && method === 'POST') {
    const body = (await readBody(req, 60000)) || {};
    const day = String(body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('اكتب التاريخ بصيغة YYYY-MM-DD');
    const trips = Array.isArray(body.trips) && body.trips.length ? body.trips : pendingTrips(day, body.transit_hours);
    const plan = planUnloads({ date: day, trips, receivers: Array.isArray(body.receivers) && body.receivers.length ? body.receivers : receiversFromSettings(), defaults: body.defaults });
    if (body.save === true) {
      const at = new Date().toISOString();
      D.tx(() => {
        D.db.prepare('DELETE FROM unload_plans WHERE day=?').run(day);
        for (const a of plan.assignments) {
          D.db.prepare('INSERT INTO unload_plans (day, operation, receiver, slot_start, slot_end, eta, tons, late, status, at, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
            .run(a.day, a.operation, a.receiver, a.slot_start, a.slot_end, a.eta, a.tons, a.late ? 1 : 0, a.late ? 'LATE' : 'ON_TIME', at, u.username || '');
        }
      });
      D.audit(u.username, 'unloadplan_save', 'unload_plans', day, { planned: plan.assignments.length, late: plan.totals.late });
    }
    return send(res, 200, plan), true;
  }

  if (p[1] === 'saved' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT * FROM unload_plans WHERE day=? ORDER BY slot_start').all(String(p[2]));
    return send(res, 200, { date: p[2], count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, minutesOf, hhmm, addDays, etaOf, slotsOf, planUnloads, pendingTrips, ensure, route, canPlan };
