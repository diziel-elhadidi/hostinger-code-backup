'use strict';
// ============================================================================
// sla.js — مهلة استجابة (SLA) وتصعيد (بند «مهلة استجابة SLA وتصعيد»)
//
// اللي كان موجود بالاسم التاني: escalation.js (تصعيد عام)، dueswatch.js (تحصيلات مستحقة)،
// claims.deadline_alert_at (تنبيه ميعاد مطالبة)، ومهل في النقلات. مفيش **مهلة استجابة لكل نوع**
// (عرض · نزاع · مطالبة) مربوطة بمصدرها، ومفيش تصعيد تلقائي لما المهلة تعدي.
//
// القواعد:
//   - المهلة لكل نوع من sla_policies (ساعات + مين يتصعّد له). القيم الافتراضية تتزرع مرة واحدة،
//     وأي تعديل بعد كده بيفضل (مفيش overwrite).
//   - المصدر هو الجداول الحقيقية، مفيش جدول موازي للحقيقة: عرض «مرسل للعميل»، مطالبة «مفتوحة»،
//     نزاع «جارية». لو الحالة اتغيرت، البند بيتقفل لوحده.
//   - التصعيد بيحصل مرة واحدة لكل بند (escalated_at)، وبيتسجل في sla_events، وبيتبعت لأدوار
//     التصعيد بس. مفيش تغيير في حالة المصدر نفسه — التصعيد تنبيه، مش قرار بدل حد.
//   - مفيش سكان بدون تشغيل: scan() بتتنادى من التايمر ومن الشاشة.
//
//   GET  /api/sla/late                      الشاشة: المتأخر والمصعّد
//   GET  /api/sla/policies                  المهل المضبوطة
//   PUT  /api/sla/policies/:kind            تعديل مهلة نوع { hours, escalate_roles? }
//   POST /api/sla/scan                      فحص فوري (نفس اللي التايمر بيعمله)
//   GET  /api/sla/:kind/:code               سجل بند واحد
// ============================================================================
const D = require('./db');
const NT = require('./notify');

const READ = ['admin', 'executive', 'operations', 'ops_mgr', 'sales', 'fin_mgr', 'acc_mgr', 'reviewer'];
const WRITE = ['admin', 'executive'];
const KINDS = ['عرض', 'نزاع', 'مطالبة'];
const DEFAULTS = {
  'عرض': { hours: 48, escalate_roles: ['admin', 'executive', 'sales', 'operations'] },
  'نزاع': { hours: 24, escalate_roles: ['admin', 'executive', 'operations'] },
  'مطالبة': { hours: 72, escalate_roles: ['admin', 'executive', 'fin_mgr', 'acc_mgr'] },
};
const OPEN = 'مفتوح', LATE = 'متأخر', ESCALATED = 'مصعّد', CLOSED = 'مقفول';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const need = (u, roles, msg) => { if (!u || !roles.includes(u.role)) throw forbid(msg); };
const who = (u) => (u && (u.name || u.username)) || '';

D.db.exec(`CREATE TABLE IF NOT EXISTS sla_policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL UNIQUE,
  hours INTEGER NOT NULL,
  escalate_roles TEXT NOT NULL,
  updated_at TEXT,
  updated_by TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS sla_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  code TEXT NOT NULL,
  anchor_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'مفتوح',
  escalated_at TEXT,
  closed_at TEXT,
  close_reason TEXT,
  created_at TEXT,
  updated_at TEXT,
  UNIQUE(kind, code)
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS sla_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, code TEXT NOT NULL, at TEXT NOT NULL,
  event TEXT NOT NULL, note TEXT, by TEXT
)`);

// ---------- منطق نقي (بيختبر لوحده) ----------
function addHours(iso, hours) {
  const t = Date.parse(String(iso || ''));
  if (!Number.isFinite(t)) return null;
  return new Date(t + Math.max(0, Number(hours) || 0) * 3600000).toISOString();
}
// الحالة من الموعد الحالي: مفتوح / متأخر
function classify(dueAt, nowIso) {
  const d = Date.parse(String(dueAt || '')), n = Date.parse(String(nowIso || new Date().toISOString()));
  if (!Number.isFinite(d) || !Number.isFinite(n)) return OPEN;
  return n > d ? LATE : OPEN;
}
function hoursLeft(dueAt, nowIso) {
  const d = Date.parse(String(dueAt || '')), n = Date.parse(String(nowIso || new Date().toISOString()));
  if (!Number.isFinite(d) || !Number.isFinite(n)) return null;
  return Math.round(((d - n) / 3600000) * 10) / 10;
}

function ensurePolicies() {
  for (const k of KINDS) {
    const r = D.db.prepare('SELECT 1 x FROM sla_policies WHERE kind=?').get(k);
    if (r) continue;
    const d = DEFAULTS[k];
    D.db.prepare('INSERT INTO sla_policies(kind,hours,escalate_roles,updated_at,updated_by) VALUES(?,?,?,?,?)').run(k, d.hours, JSON.stringify(d.escalate_roles), D.now(), 'system');
  }
}
function policies() {
  ensurePolicies();
  return D.db.prepare('SELECT * FROM sla_policies ORDER BY id').all().map((r) => { let roles = []; try { roles = JSON.parse(r.escalate_roles || '[]'); } catch (e) { } return Object.assign({}, r, { escalate_roles: roles }); });
}
function policyOf(kind) { return policies().find((p) => p.kind === kind) || null; }

function setPolicy(kind, b, u) {
  need(u, WRITE, 'تعديل المهل للإدارة بس');
  if (!KINDS.includes(kind)) throw nf('نوع مهلة غير معروف: ' + kind);
  const hours = Number(b && b.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 30) throw err('عدد الساعات لازم يكون بين ١ و٧٢٠');
  const roles = Array.isArray(b && b.escalate_roles) && b.escalate_roles.length ? b.escalate_roles.map(String) : (policyOf(kind) || DEFAULTS[kind]).escalate_roles;
  ensurePolicies();
  D.db.prepare('UPDATE sla_policies SET hours=?, escalate_roles=?, updated_at=?, updated_by=? WHERE kind=?').run(Math.round(hours), JSON.stringify(roles), D.now(), (u && u.username) || null, kind);
  try { D.audit((u && u.username) || 'system', 'sla_policy_set', 'settings', kind, { hours, roles }); } catch (e) { }
  return policyOf(kind);
}

// ---------- اكتشاف البنود من المصادر الحقيقية ----------
function sources(nowIso) {
  const out = [];
  const push = (kind, code, anchor, extra) => { if (code && anchor) out.push(Object.assign({ kind, code: String(code), anchor_at: String(anchor) }, extra || {})); };
  try { for (const r of D.db.prepare("SELECT code, updated_at, created_at, from_place, to_place FROM offers WHERE status='مرسل للعميل'" + D.noTest('offers')).all()) push('عرض', r.code, r.updated_at || r.created_at, { label: (r.from_place || '') + ' → ' + (r.to_place || '') }); } catch (e) { }
  try { for (const r of D.db.prepare("SELECT code, created_at, incident, amount FROM claims WHERE status='مفتوحة'").all()) push('مطالبة', r.code, r.created_at, { label: r.incident || '' }); } catch (e) { }
  try { for (const r of D.db.prepare("SELECT incident, started_at, type FROM dispute_runs WHERE status='جارية'").all()) push('نزاع', r.incident, r.started_at, { label: r.type || '' }); } catch (e) { }
  return out;
}

function openItems() { return D.db.prepare("SELECT * FROM sla_items WHERE state<>? ORDER BY due_at").all(CLOSED); }
function itemOf(kind, code) { return D.db.prepare('SELECT * FROM sla_items WHERE kind=? AND code=?').get(String(kind), String(code)) || null; }
function events(kind, code) { return D.db.prepare('SELECT * FROM sla_events WHERE kind=? AND code=? ORDER BY id DESC LIMIT 100').all(String(kind), String(code)); }
function log(kind, code, event, note, u) { try { D.db.prepare('INSERT INTO sla_events(kind,code,at,event,note,by) VALUES(?,?,?,?,?,?)').run(String(kind), String(code), D.now(), event, note || null, (u && u.username) || 'system'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'sla.js:log' }); } catch (x) { } } }

// فحص: يضيف الجديد، يحدّث الموعد لو المهلة اتغيرت، ويقفل اللي اتقفل في مصدره
function scan(nowIso) {
  const now = nowIso || new Date().toISOString();
  const pol = {}; for (const p of policies()) pol[p.kind] = p;
  const live = sources(now);
  const liveKeys = new Set(live.map((x) => x.kind + '|' + x.code));
  let added = 0, closed = 0, retimed = 0;
  for (const s of live) {
    const p = pol[s.kind];
    if (!p) continue;
    const due = addHours(s.anchor_at, p.hours);
    if (!due) continue;
    const cur = itemOf(s.kind, s.code);
    if (!cur) {
      D.db.prepare('INSERT INTO sla_items(kind,ref,code,anchor_at,due_at,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(s.kind, s.label || '', s.code, s.anchor_at, due, classify(due, now), D.now(), D.now());
      log(s.kind, s.code, 'open', 'مهلة ' + p.hours + ' ساعة', null);
      added++;
    } else if (String(cur.due_at) !== String(due) && String(cur.state) !== ESCALATED) {
      D.db.prepare('UPDATE sla_items SET due_at=?, state=?, updated_at=? WHERE id=?').run(due, classify(due, now), D.now(), cur.id);
      retimed++;
    } else if (String(cur.state) === OPEN && classify(due, now) === LATE) {
      D.db.prepare('UPDATE sla_items SET state=?, updated_at=? WHERE id=?').run(LATE, D.now(), cur.id);
    }
  }
  for (const it of openItems()) {
    if (liveKeys.has(it.kind + '|' + it.code)) continue;
    D.db.prepare('UPDATE sla_items SET state=?, closed_at=?, close_reason=?, updated_at=? WHERE id=?').run(CLOSED, now, 'اتقفل في مصدره', now, it.id);
    log(it.kind, it.code, 'close', 'اتقفل في مصدره', null);
    closed++;
  }
  return { at: now, open: live.length, added, closed, retimed };
}

// تصعيد: اللي عدّى موعده ولسه مااتصعّدش — مرة واحدة، لأدوار التصعيد
function escalate(nowIso, u) {
  const now = nowIso || new Date().toISOString();
  const pol = {}; for (const p of policies()) pol[p.kind] = p;
  let sent = 0;
  for (const it of openItems()) {
    if (it.escalated_at) continue;
    if (classify(it.due_at, now) !== LATE) continue;
    const p = pol[it.kind] || DEFAULTS[it.kind];
    const late = Math.abs(hoursLeft(it.due_at, now) || 0);
    D.db.prepare('UPDATE sla_items SET state=?, escalated_at=?, updated_at=? WHERE id=?').run(ESCALATED, now, now, it.id);
    log(it.kind, it.code, 'escalate', 'متأخر ' + late + ' ساعة', u);
    try {
      const ids = NT.staff((p && p.escalate_roles) || []);
      if (ids && ids.length) NT.safe(() => NT.notify(ids, {
        title: 'تصعيد: ' + it.kind + ' ' + it.code + ' عدّى المهلة',
        title_en: 'Escalation: ' + it.kind + ' ' + it.code + ' is past its SLA',
        body: (it.ref ? it.ref + ' — ' : '') + 'متأخر ' + late + ' ساعة عن مهلة ' + ((p && p.hours) || '؟') + ' ساعة.',
        body_en: (it.ref ? it.ref + ' — ' : '') + late + 'h past the ' + ((p && p.hours) || '?') + 'h SLA.',
        url: '/staff/#/sla', type: 'sla', tag: 'sla-' + it.kind + '-' + it.code + '-' + D.now().slice(0, 10),
      }));
      sent++;
    } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'sla.js:escalate' }); } catch (x) { } }
  }
  return { at: now, escalated: sent };
}

function late(nowIso) {
  const now = nowIso || new Date().toISOString();
  const rows = D.db.prepare("SELECT * FROM sla_items WHERE state IN (?,?) ORDER BY due_at").all(LATE, ESCALATED);
  return rows.map((r) => Object.assign({}, r, { hours_left: hoursLeft(r.due_at, now), late: classify(r.due_at, now) === LATE || !!r.escalated_at }));
}

function run(nowIso, u) { const s = scan(nowIso); const e = escalate(nowIso, u); return { scan: s, escalation: e }; }

let timer = null;
function start() {
  if (timer) return;
  const tick = () => { try { run(); } catch (e) { console.error('sla scan', e.message); } };
  { const _t0 = setTimeout(tick, 90 * 1000); if (_t0.unref) _t0.unref(); } // C-TEST-HANGS-AFTER-PASS: مايمسكش العملية حية (تيست بيحمّل السيرفر كان بيعلّق بعد ما يعدّي)
  timer = setInterval(tick, 30 * 60 * 1000);
  if (timer.unref) timer.unref();
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'sla') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!READ.includes(u.role)) throw forbid('المهل والتصعيد للتشغيل والمبيعات والإدارة والحسابات');
  if (method === 'GET' && p[1] === 'late') { send(ctx.res, 200, { rows: late(), policies: policies() }); return true; }
  if (method === 'GET' && p[1] === 'policies') { send(ctx.res, 200, { rows: policies() }); return true; }
  if (method === 'PUT' && p[1] === 'policies' && p[2]) { if (!WRITE.includes(u.role)) throw forbid('تعديل المهل للإدارة بس'); send(ctx.res, 200, setPolicy(decodeURIComponent(p[2]), await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] === 'scan') { if (!WRITE.includes(u.role) && !['operations', 'ops_mgr'].includes(u.role)) throw forbid('الفحص للتشغيل والإدارة'); send(ctx.res, 200, run(null, u)); return true; }
  if (method === 'GET' && p[1] && p[2]) { const it = itemOf(decodeURIComponent(p[1]), decodeURIComponent(p[2])); if (!it) throw nf('بند المهلة غير موجود'); send(ctx.res, 200, Object.assign({}, it, { events: events(it.kind, it.code) })); return true; }
  return false;
}

module.exports = { route, scan, escalate, run, late, policies, setPolicy, addHours, classify, hoursLeft, sources, start, KINDS, DEFAULTS, OPEN, LATE, ESCALATED, CLOSED, READ, WRITE };
