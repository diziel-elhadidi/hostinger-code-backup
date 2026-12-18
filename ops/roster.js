'use strict';
// ============================================================================
// ops/roster.js — مُوزّع الأدوار المجدولة (أمر main ١٨ ديسمبر، بند ٢٦٥ كنموذج)
//
// ليه موجود: مفيش cron على الاستضافة (nightly.js:217)، فالمجدول الوحيد المضمون هو
// نبض التطبيق. بدل ما كل دور يعمل setInterval لوحده (٣٣ مؤقت في نفس العملية)،
// فيه مُوزّع واحد بيقرا الأدوار ويشغّل اللي ميعاده جاء.
//
// شرطان من main:
//  ١) كل دور بيكتب في سجل: اشتغل امتى، خد قد إيه، طلّع إيه، فشل ولا لأ.
//     والدور اللي يفشل مرتين ورا بعض بيتوقف لوحده (مش يفضل يحاول كل يوم).
//  ٢) لو النبض اتأخر أو وقف: مفيش تعويض — الدور بيشتغل مرة واحدة لأحدث معاد فات،
//     ومستحيل يشتغل مرتين ورا بعض لنفس المعاد.
// ============================================================================
const http = require('node:http');
const D = require('../db');

const now = () => new Date().toISOString();
const iso = (d) => d.toISOString();

D.db.exec(`CREATE TABLE IF NOT EXISTS ops_roles (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, cadence TEXT NOT NULL, at_time TEXT, weekday INTEGER,
  interval_min INTEGER, enabled INTEGER NOT NULL DEFAULT 1, paused_reason TEXT,
  fails INTEGER NOT NULL DEFAULT 0, last_run_at TEXT, last_ok_at TEXT, last_status TEXT,
  last_summary TEXT, last_ms INTEGER, created_at TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS ops_role_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, slot TEXT, started_at TEXT NOT NULL,
  finished_at TEXT, ms INTEGER, status TEXT NOT NULL, summary TEXT, error TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS ops_role_runs_code ON ops_role_runs(code, id DESC)');

// ---------- الأدوار المسجّلة ----------
// كل دور: { code, name, cadence: 'daily'|'weekly'|'interval', at_time: 'HH:MM', weekday, interval_min, run }
const ROLES = [];

function register(role) {
  if (!role || !role.code || typeof role.run !== 'function') throw new Error('دور غير صالح: لازم code وrun');
  if (ROLES.some((r) => r.code === role.code)) return ROLES.find((r) => r.code === role.code);
  ROLES.push(role);
  D.db.prepare(`INSERT INTO ops_roles(code,name,cadence,at_time,weekday,interval_min,enabled,created_at)
    VALUES(?,?,?,?,?,?,1,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,cadence=excluded.cadence,
    at_time=excluded.at_time,weekday=excluded.weekday,interval_min=excluded.interval_min`).run(
    role.code, role.name, role.cadence, role.at_time || null, role.weekday == null ? null : +role.weekday,
    role.interval_min == null ? null : +role.interval_min, now());
  return role;
}

// ---------- حساب المعاد ----------
function lastSlot(role, t = new Date()) {
  if (role.cadence === 'interval') return null;
  const [h, m] = String(role.at_time || '00:00').split(':').map(Number);
  const s = new Date(t); s.setHours(h || 0, m || 0, 0, 0);
  if (s > t) s.setDate(s.getDate() - 1);
  if (role.cadence === 'weekly') {
    // weekday واحد، أو weekdays لأكتر من يوم في الأسبوع (زي الأحد والأربع)
    const want = (role.weekdays && role.weekdays.length) ? role.weekdays.map(Number) : [role.weekday == null ? 0 : +role.weekday];
    let guard = 0;
    while (want.indexOf(s.getDay()) < 0 && guard++ < 21) s.setDate(s.getDate() - 1);
  }
  if (role.cadence === 'monthly') { s.setDate(1); if (s > t) s.setMonth(s.getMonth() - 1); }
  return s;
}

function dueAt(role, row, t = new Date()) {
  if (!row || row.enabled === 0) return null;
  const last = row.last_run_at ? new Date(row.last_run_at) : null;
  if (role.cadence === 'interval') {
    const mins = +role.interval_min || 60;
    if (!last || (t - last) >= mins * 60000) return iso(t);
    return null;
  }
  const slot = lastSlot(role, t);
  if (!slot) return null;
  if (!last || last < slot) return iso(slot);   // مرة واحدة بس لأحدث معاد فات — مفيش تعويض
  return null;
}

const rowOf = (code) => D.db.prepare('SELECT * FROM ops_roles WHERE code=?').get(code);
const runsOf = (code, n = 20) => D.db.prepare('SELECT * FROM ops_role_runs WHERE code=? ORDER BY id DESC LIMIT ?').all(code, Math.min(+n || 20, 200));

function record(code, slot, startedAt, ms, status, summary, error) {
  D.db.prepare('INSERT INTO ops_role_runs(code,slot,started_at,finished_at,ms,status,summary,error) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, slot || null, startedAt, now(), ms, status, String(summary || '').slice(0, 800), error ? String(error).slice(0, 800) : null);
  const row = rowOf(code) || {};
  const fails = status === 'fail' ? (+row.fails || 0) + 1 : 0;
  const pause = fails >= 2;
  D.db.prepare('UPDATE ops_roles SET last_run_at=?, last_ok_at=?, last_status=?, last_summary=?, last_ms=?, fails=?, enabled=?, paused_reason=? WHERE code=?')
    .run(now(), status === 'ok' ? now() : row.last_ok_at || null, status, String(summary || '').slice(0, 800), ms,
      fails, pause ? 0 : 1, pause ? 'فشل مرتين ورا بعض — اتوقف لوحده' : null, code);
  if (pause) { try { D.audit('النظام', 'roster_role_paused', 'ops_roles', code, { fails, error: String(error || '').slice(0, 200) }); } catch (e) { } }
  return { status, fails, paused: pause };
}

// ---------- التشغيل ----------
const inFlight = new Set();
async function runRole(role, slot, opts = {}) {
  if (inFlight.has(role.code)) return { skipped: 'in_flight' };
  inFlight.add(role.code);
  const startedAt = now(), t0 = Date.now();
  try {
    const out = await role.run({ db: D.db, audit: D.audit, now, slot });
    const ms = Date.now() - t0;
    const summary = typeof out === 'string' ? out : (out && out.summary) || 'تم';
    return Object.assign({ code: role.code, slot, ms, summary }, record(role.code, slot, startedAt, ms, 'ok', summary, null));
  } catch (e) {
    const ms = Date.now() - t0;
    return Object.assign({ code: role.code, slot, ms, error: String(e && e.message || e) }, record(role.code, slot, startedAt, ms, 'fail', 'فشل: ' + String(e && e.message || e), String(e && e.message || e)));
  } finally { inFlight.delete(role.code); }
}

// نبضة واحدة: بتشغّل اللي ميعاده جاء بس. force لتشغيل يدوي من الشاشة.
async function tick(reason, opts = {}) {
  const out = [];
  for (const role of ROLES) {
    const row = rowOf(role.code) || {};
    const slot = opts.force === role.code ? iso(new Date()) : dueAt(role, row, new Date());
    if (!slot) continue;
    out.push(await runRole(role, slot, opts));
  }
  if (out.length) { try { D.audit('النظام', 'roster_tick', 'ops_roles', reason || 'timer', { ran: out.map((x) => x.code), failed: out.filter((x) => x.status === 'fail').length }); } catch (e) { } }
  return out;
}

function state() {
  const rows = D.db.prepare('SELECT * FROM ops_roles ORDER BY code').all();
  const reg = new Map(ROLES.map((r) => [r.code, r]));
  return {
    roles: rows.map((r) => Object.assign({}, r, {
      due_slot: dueAt(reg.get(r.code) || {}, r, new Date()),
      next: nextAt(reg.get(r.code) || {}, r),
      runs: runsOf(r.code, 5),
    })),
    paused: rows.filter((r) => r.enabled === 0).map((r) => ({ code: r.code, name: r.name, reason: r.paused_reason })),
    tick_count: ROLES.length,
    now: now(),
  };
}

function nextAt(role, row, t = new Date()) {
  if (!role.cadence) return null;
  if (role.cadence === 'interval') {
    const mins = +role.interval_min || 60;
    const last = row.last_run_at ? new Date(row.last_run_at) : null;
    return iso(last ? new Date(last.getTime() + mins * 60000) : t);
  }
  const [h, m] = String(role.at_time || '00:00').split(':').map(Number);
  const s = new Date(t); s.setHours(h || 0, m || 0, 0, 0);
  if (s <= t) s.setDate(s.getDate() + 1);
  if (role.cadence === 'weekly') { const want = (role.weekdays && role.weekdays.length) ? role.weekdays.map(Number) : [role.weekday == null ? 0 : +role.weekday]; let guard = 0; while (want.indexOf(s.getDay()) < 0 && guard++ < 21) s.setDate(s.getDate() + 1); }
  return iso(s);
}

function enable(code, on, reason) {
  const r = rowOf(code); if (!r) return null;
  D.db.prepare('UPDATE ops_roles SET enabled=?, paused_reason=?, fails=CASE WHEN ?=1 THEN 0 ELSE fails END WHERE code=?')
    .run(on ? 1 : 0, on ? null : (reason || 'اتوقف يدويًا'), on ? 1 : 0, code);
  return rowOf(code);
}

// ---------- نبض التطبيق ----------
let started = false;
function start(intervalMs = 60000) {
  if (started) return;
  started = true;
  const fire = () => Promise.resolve(tick('timer')).catch((e) => { try { D.audit('النظام', 'roster_tick_error', 'ops_roles', 'timer', { err: String(e && e.message || e).slice(0, 160) }); } catch (x) { } });
  setInterval(fire, intervalMs).unref();
  setTimeout(fire, 25000).unref();
}

// ---------- الدور الأول: مختبر التطبيقات (بند ٢٦٥) ----------
// يومي ٧:٠٠ — بيفحص الموقع من جوّه (طلبات HTTP على نفس العملية): صفحة ترد 200؟
// ومسار مش موجود بيرد 404 حقيقي؟ وأي رد 5xx = فشل. لو الرد مش متاح أصلًا = فشل.
const QA_PATHS = [['/', 200], ['/quote', 200], ['/faq', 200], ['/prices', 200], ['/how-we-work', 200], ['/track', 200]];
const QA_MUST_404 = '/__qa_must_not_exist_' + 'roster';

function getSelf(port, p, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, timeout: timeoutMs, headers: { 'User-Agent': 'diziel-roster-qa', Accept: 'text/html' } }, (res) => {
      let n = 0; res.on('data', (c) => { n += c.length; if (n > 400000) res.destroy(); });
      res.on('end', () => resolve({ status: res.statusCode, bytes: n }));
      res.on('error', reject);
    });
    req.on('timeout', () => { req.destroy(new Error('مهلة ' + timeoutMs + ' مللي انتهت')); });
    req.on('error', reject);
  });
}

function registerQaTester(port, fetchFn) {
  // fetchFn اختياري: في الاختبار بنمرر طلبات مزيّفة بدل شبكة حقيقية (الشبكة الداخلية مقفولة في بيئة الاختبار).
  const get = fetchFn || ((p) => getSelf(port, p));
  return register({
    code: 'qa_tester', name: 'مختبر التطبيقات', cadence: 'daily', at_time: '07:00',
    run: async () => {
      const problems = [], lines = [];
      for (const [p, want] of QA_PATHS) {
        try {
          const r = await get(p);
          lines.push(p + ' → ' + r.status);
          if (r.status >= 500) problems.push(p + ' رد ' + r.status);
          else if (r.status !== want && r.status !== 401) problems.push(p + ' رد ' + r.status + ' بدل ' + want);
        } catch (e) { problems.push(p + ' مش متاح: ' + (e && e.message || e)); }
      }
      try {
        const r = await get(QA_MUST_404);
        lines.push(QA_MUST_404 + ' → ' + r.status);
        if (r.status === 200) problems.push('مسار مش موجود رد 200 (soft-404)');
        else if (r.status !== 404) problems.push('مسار مش موجود رد ' + r.status + ' بدل 404');
      } catch (e) { problems.push('فحص 404 فشل: ' + (e && e.message || e)); }
      if (problems.length) throw new Error(problems.join(' · '));
      return { summary: 'كل الصفحات سليمة: ' + lines.join(' · ') };
    },
  });
}

module.exports = { register, registerQaTester, tick, state, runsOf, enable, start, dueAt, lastSlot, ROLES };
