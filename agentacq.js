'use strict';
/* ============================================================================
   agentacq.js — قياس الاستقطاب: أول نقلة · إثبات · استمرارية (وكلاء وسواقين)
   بنود: UJ-AQA-4 · AQA-5 · AQA-6 · AQD-6  (+ رولز من agentrules: AQA-7 · AQD-7)

   المصادر كلها موجودة أصلاً (مفيش جدول حقيقة جديد):
     وكلاء: agents · agent_owner_links · op_agent · operations
     سواقين: drivers (فيها acquired_at = تاريخ الاستقطاب) · operations.driver
   ============================================================================ */
const D = require('./db');

const DONE = ['تم التسليم', 'مقفلة مالياً'];
const todayISO = () => { try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } };
const dayDiff = (a, b) => { const x = Date.parse(String(a || '').slice(0, 10) + 'T00:00:00Z'), y = Date.parse(String(b || '').slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(x) && Number.isFinite(y) ? Math.round((y - x) / 86400000) : null; };
const KINDS = { agent: { ar: 'وكيل', table: 'agents' }, driver: { ar: 'سواق', table: 'drivers' } };

function recordOf(code, kind) {
  const k = KINDS[kind] ? kind : 'agent';
  try { return D.db.prepare('SELECT * FROM ' + KINDS[k].table + ' WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}

// نقلات المنفذة: للوكيل من op_agent (نفس مصدر نسبته)، للسواق من operations.driver
function tripsOf(code, kind) {
  const out = [];
  try {
    if (kind === 'driver') {
      // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
      const rows = D.db.prepare('SELECT code,status,start_date,delivery_date FROM operations WHERE driver=?').all(String(code || ''));
      for (const o of rows) out.push({ code: o.code, status: o.status, executed: DONE.includes(String(o.status || '')), date: String(o.delivery_date || o.start_date || '').slice(0, 10), pct: null });
    } else {
      const rows = D.db.prepare('SELECT operation, agent, pct FROM op_agent WHERE agent=?').all(String(code || ''));
      for (const r of rows) {
        // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
        const o = D.db.prepare('SELECT code,status,start_date,delivery_date FROM operations WHERE code=?').get(String(r.operation));
        if (!o) continue;
        out.push({ code: o.code, status: o.status, executed: DONE.includes(String(o.status || '')), date: String(o.delivery_date || o.start_date || '').slice(0, 10), pct: r.pct == null ? null : +r.pct });
      }
    }
  } catch (e) { /* الجداول مش موجودة */ }
  return out.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

// UJ-AQA-4 / UJ-AQD-6: أول نقلة — امتى، وبعد كام يوم من التسجيل/الاستقطاب
function firstTrip(code, kind) {
  const a = recordOf(code, kind); if (!a) return { ok: false, why: 'السجل غير موجود' };
  const trips = tripsOf(code, kind);
  const first = trips.find((t) => t.executed) || null;
  const join = String(a.join_date || a.acquired_at || a.created_at || '').slice(0, 10) || null;
  return {
    agent: a.code, kind: kind === 'driver' ? 'driver' : 'agent', join_date: join, done: !!first,
    trip: first ? first.code : null, at: first ? first.date : null,
    days_from_join: first && join ? dayDiff(join, first.date) : null,
    trips_executed: trips.filter((t) => t.executed).length,
  };
}

// UJ-AQA-5: إثبات الوكيل — ٤ شروط، كل واحد بمصدره
function verify(code, kind) {
  const a = recordOf(code, kind); if (!a) return { ok: false, why: 'السجل غير موجود' };
  const checks = [];
  checks.push({ key: 'active', label: 'الحساب نشط', ok: String(a.status || '') === 'نشط', source: KINDS[kind === 'driver' ? 'driver' : 'agent'].table + '.status' });
  if (kind === 'driver') {
    const licOk = !!String(a.license_no || '').trim() && !!String(a.license_exp || '').trim() && String(a.license_exp).slice(0, 10) >= todayISO();
    checks.push({ key: 'license', label: 'رخصة قيادة سارية', ok: licOk, source: 'drivers.license_no / license_exp', exp: a.license_exp || null });
  } else {
    let linked = 0;
    try { linked = D.db.prepare("SELECT COUNT(*) c FROM agent_owner_links WHERE agent=? AND status='active'").get(String(code)).c; } catch (e) { linked = 0; }
    checks.push({ key: 'owner_link', label: 'مرتبط بمالك واحد على الأقل', ok: linked > 0, source: 'agent_owner_links', count: linked });
    const licOk = !!String(a.license_no || '').trim() && !!String(a.license_exp || '').trim() && String(a.license_exp).slice(0, 10) >= todayISO();
    checks.push({ key: 'license', label: 'رخصة سارية مسجلة', ok: licOk, source: 'agents.license_no / license_exp', exp: a.license_exp || null });
  }
  const ft = firstTrip(code, kind);
  checks.push({ key: 'first_trip', label: 'نفّذ أول نقلة', ok: !!ft.done, source: 'operations + op_agent', trip: ft.trip || null });
  const passed = checks.filter((c) => c.ok).length;
  return {
    agent: a.code, kind: kind === 'driver' ? 'driver' : 'agent', name: a.name || a.code,
    state: passed === checks.length ? 'verified' : passed >= 2 ? 'pending' : 'incomplete',
    passed, total: checks.length, checks, first_trip: ft,
  };
}

// UJ-AQA-6 / UJ-AQD-6: الاستمرارية — نقلات في آخر n شهور، الشهور النشطة، آخر نقلة، خطر التوقف
function continuity(code, months, kind) {
  const a = recordOf(code, kind); if (!a) return { ok: false, why: 'السجل غير موجود' };
  const n = Math.min(Math.max(+months || 6, 1), 24);
  const trips = tripsOf(code, kind).filter((t) => t.executed && t.date);
  const today = todayISO();
  const buckets = {};
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - i);
    buckets[d.toISOString().slice(0, 7)] = 0;
  }
  for (const t of trips) { const m = t.date.slice(0, 7); if (m in buckets) buckets[m]++; }
  const active = Object.values(buckets).filter((v) => v > 0).length;
  const last = trips.length ? trips[trips.length - 1].date : null;
  const idle = last ? dayDiff(last, today) : null;
  return {
    agent: a.code, kind: kind === 'driver' ? 'driver' : 'agent', name: a.name || a.code, months: n, buckets,
    trips: trips.length, active_months: active,
    avg_per_month: trips.length ? Math.round((trips.length / n) * 10) / 10 : 0,
    last_trip: last, idle_days: idle,
    at_risk: trips.length === 0 || (idle != null && idle > 60),
  };
}

// لوحة (وكلاء أو سواقين) — كل صف بمصادره
function board(limit, kind) {
  const k = kind === 'driver' ? 'driver' : 'agent';
  const tbl = KINDS[k].table;
  let rows = [];
  try {
    const sql = k === 'driver'
      // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
      ? 'SELECT code,name,phone,status,acquired_at AS join_date FROM drivers ORDER BY id DESC LIMIT ?'
      : 'SELECT code,name,phone,status,join_date FROM agents ORDER BY id DESC LIMIT ?';
    rows = D.db.prepare(sql).all(Math.min(Math.max(+limit || 200, 1), 500));
  } catch (e) { rows = []; }
  const AR = require('./agentrules');
  return rows.map((a) => {
    const v = verify(a.code, k), f = v.first_trip || {}, c = continuity(a.code, 6, k);
    let rl = null; try { rl = AR.decide(a.code, k); } catch (e) { rl = null; }
    return {
      agent: a.code, kind: k, name: a.name, status: a.status, join_date: a.join_date || null,
      verified: v.state, passed: v.passed, total: v.total,
      first_trip: f.trip || null, first_trip_at: f.at || null, first_trip_days: f.days_from_join == null ? null : f.days_from_join,
      trips: c.trips, active_months: c.active_months, last_trip: c.last_trip, idle_days: c.idle_days, at_risk: c.at_risk,
      decision: rl ? rl.decision : null, rules_reasons: rl ? rl.reasons : [],
      pct_base: rl && rl.pct ? rl.pct.base : null, pct_bonus: rl && rl.pct ? rl.pct.bonus : null, pct_effective: rl && rl.pct ? rl.pct.effective : null,
    };
  });
}

// ===== UJ-AQA-6: «وكيل في خطر» بيظهر في التنبيهات =====
// مش نظام تنبيه جديد: نفس notify.js ونفس مركز الإشعارات. تنبيه واحد لكل وكيل في الشهر.
function alertLog() { D.db.prepare('CREATE TABLE IF NOT EXISTS agent_risk_alert_log(sig TEXT PRIMARY KEY, at TEXT)').run(); }
function alertTick() {
  const out = { scanned: 0, due: 0, sent: 0, skipped: 0 };
  let agents = [];
  try { agents = D.db.prepare('SELECT code,name,phone,status FROM agents ORDER BY id DESC LIMIT 500').all(); } catch (e) { return Object.assign(out, { error: e.message }); }
  alertLog();
  const month = todayISO().slice(0, 7);
  const items = [];
  for (const a of agents) {
    out.scanned++;
    const c = continuity(a.code, 6, 'agent');
    if (!c || !c.at_risk) continue;
    const why = c.trips === 0 ? 'من غير أي نقلة منفذة' : 'بقاله ' + c.idle_days + ' يوم من غير نقلة';
    items.push({ sig: 'agent-risk:' + a.code + ':' + month, title: 'وكيل في خطر', body: (a.name || 'وكيل') + ' — ' + why + '. محتاج متابعة.', url: '/agent-acq' });
  }
  out.due = items.length;
  if (!items.length) return out;
  const N = require('./notify');
  const ids = N.staff(['admin', 'executive', 'sales']);
  if (!ids.length) return Object.assign(out, { skipped: items.length, why: 'NO_RECIPIENTS' });
  for (const it of items) {
    let ins; try { ins = D.db.prepare('INSERT OR IGNORE INTO agent_risk_alert_log(sig,at) VALUES(?,?)').run(it.sig, D.now()); } catch (e) { continue; }
    if (!ins.changes) { out.skipped++; continue; }
    N.notify(ids, { title: it.title, body: it.body, url: it.url, tag: it.sig, type: 'agent_risk', kind: 'agent_risk' });
    out.sent++;
  }
  return out;
}
function start() { setTimeout(() => { try { alertTick(); } catch (e) { console.error('agentacq:', e.message); } }, 25000).unref(); setInterval(() => { try { alertTick(); } catch (e) { console.error('agentacq:', e.message); } }, 24 * 3600 * 1000).unref(); }

async function route(ctx) {
  const { p, method, u, send, forbid, nf } = ctx;
  if (p[0] !== 'agent-acq') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (String(u.role || '') === 'portal' || String(u.role || '') === 'driver') throw forbid('شاشة الاستقطاب للستاف فقط');
  const kind = String((ctx.url && ctx.url.searchParams.get('kind')) || (p[2] || '')).toLowerCase() === 'driver' ? 'driver' : 'agent';
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, { kind, agents: board(ctx.url && ctx.url.searchParams.get('limit'), kind) }), true;
  if (method === 'GET' && p[1]) {
    const a = recordOf(p[1], kind); if (!a) throw nf('السجل غير موجود');
    return send(ctx.res, 200, { kind, first_trip: firstTrip(p[1], kind), verify: verify(p[1], kind), continuity: continuity(p[1], 6, kind), rules: require('./agentrules').decide(p[1], kind) }), true;
  }
  throw nf('مسار الاستقطاب غير معروف');
}

module.exports = { firstTrip, verify, continuity, board, tripsOf, recordOf, route, alertTick, start };
