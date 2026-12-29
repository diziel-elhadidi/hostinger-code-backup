'use strict';
// accessreview.js — 2026-12-18 (قرار محمد: «مراجعة صلاحيات دورية — تقرير كل ربع»)
// التقرير: كل حساب شغّال × كل قدرة (caps) × آخر استخدام (من action_log) × الحالة.
// القاعدة نقية (build) حتى تُختبر دون قاعدة بيانات، والقراءة من قاعدة البيانات في report().
const db = () => require('./db');

const STALE_DAYS = 90;

function daysAgo(iso, now) {
  const t = Date.parse(iso || ''); if (!Number.isFinite(t)) return null;
  return Math.floor(((now ? Date.parse(now) : Date.now()) - t) / 86400000);
}

// users: [{id,username,role,active}] · caps: [{subject,cap,granted_by,granted_at,expires_at,revoked_at}] · lastSeen: {username: iso}
function build({ users, caps, lastSeen, now } = {}) {
  const ts = now ? Date.parse(now) : Date.now();
  const seen = lastSeen || {};
  const out = [];
  for (const u of (users || [])) {
    const un = String(u.username || '').toLowerCase();
    const mine = (caps || []).filter((c) => String(c.subject || '').toLowerCase() === un && !c.revoked_at);
    const seenAt = seen[un] || null;
    const flags = [];
    if (!u.active && mine.length) flags.push('حساب متوقف وعليه ' + mine.length + ' صلاحية');
    for (const c of mine) {
      if (c.expires_at && Date.parse(c.expires_at) < ts) flags.push('صلاحية منتهية: ' + c.cap);
      const age = daysAgo(seenAt, now);
      if (age != null && age > STALE_DAYS) flags.push('منحة غير مستخدمة من ' + age + ' يوم: ' + c.cap);
      if (!c.granted_by) flags.push('منحة بلا مصدر: ' + c.cap);
    }
    if (!mine.length) continue;
    out.push({
      username: u.username, role: u.role || '', active: !!u.active,
      caps: mine.map((c) => ({ cap: c.cap, granted_by: c.granted_by || null, granted_at: c.granted_at || null, expires_at: c.expires_at || null })),
      last_seen: seenAt, days_since_seen: daysAgo(seenAt, now), flags,
    });
  }
  out.sort((a, b) => (b.flags.length - a.flags.length) || String(a.username).localeCompare(String(b.username)));
  return { at: new Date(ts).toISOString(), rows: out, users_with_caps: out.length, flagged: out.filter((r) => r.flags.length).length };
}

function report(opts) {
  const D = db();
  const users = D.db.prepare("SELECT id,username,role,active FROM users").all();
  const caps = D.db.prepare('SELECT subject,cap,granted_by,granted_at,expires_at,revoked_at FROM caps').all();
  const lastSeen = {};
  try { for (const r of D.db.prepare("SELECT username, MAX(at) AS at FROM action_log WHERE username IS NOT NULL GROUP BY username").all()) lastSeen[String(r.username).toLowerCase()] = r.at; } catch (e) { lastSeen.__err = String((e && e.message) || e); }
  return build({ users, caps, lastSeen, now: (opts && opts.now) || new Date().toISOString() });
}

// دور الربع: يُسجل في ops/roster_roles.js — يعمل شهريًا ويُخرج تقريرًا في أول شهر في كل ربع فقط.
function quarterOf(iso) { const d = new Date(iso || Date.now()); return d.getUTCFullYear() + '-Q' + (Math.floor(d.getUTCMonth() / 3) + 1); }

function quarterly() {
  const D = db();
  const S = D.getSettings() || {};
  const q = quarterOf();
  if (String(S.access_review_quarter || '') === q) return { skipped: true, quarter: q, why: 'تم في هذا الربع' };
  const rep = report();
  D.setSetting('access_review_quarter', q);
  D.audit('النظام', 'access_review_quarter', 'caps', q, { users_with_caps: rep.users_with_caps, flagged: rep.flagged });
  try {
    const NT = require('./notify');
    const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','executive')").all().map((r) => r.id);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'مراجعة صلاحيات الربع جاهزة', body: rep.users_with_caps + ' حساب بقدرات · ' + rep.flagged + ' عليهم ملاحظات — راجع الشاشة واحذف غير المستخدم.', url: '/staff/#/itperms', tag: 'access-review-' + q , type: 'it'}));
  } catch (e) { /* الإشعار ليس شرطًا للتقرير */ }
  return { skipped: false, quarter: q, report: rep };
}

module.exports = { build, report, quarterly, quarterOf, STALE_DAYS };
