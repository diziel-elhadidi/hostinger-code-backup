'use strict';
// secplatforms.js — UJ-ADMIN-06 (2026-12-22)
// «منصات كل حساب وآخر دخول لكل منصة» لشاشة #/security.
// المصدر: جدول sessions (ua + last_seen + created) — مفيش أي جدول جديد ومفيش أي كتابة.
// المنصة بتتستنتج من الـuser agent: iOS · Android · Web.
const D = require('./db');

function platformOf(ua) {
  const s = String(ua || '');
  if (/iPhone|iPad|iPod|iOS/i.test(s)) return 'iOS';
  if (/Android/i.test(s)) return 'Android';
  if (!s) return 'غير معروف';
  return 'Web';
}

function list() {
  const rows = D.db.prepare("SELECT user_id, ua, created, last_seen, expires FROM sessions").all();
  const users = new Map();
  try { for (const u of D.db.prepare('SELECT id, username, name, role, last_login FROM users').all()) users.set(u.id, u); } catch (e) { }
  const out = new Map();   // key = user_id|platform
  for (const r of rows) {
    const u = users.get(r.user_id);
    if (!u) continue;
    const p = platformOf(r.ua);
    const k = r.user_id + '|' + p;
    const seen = String(r.last_seen || r.created || '');
    const cur = out.get(k);
    if (!cur) out.set(k, { username: u.username, name: u.name || u.username, role: u.role, platform: p, sessions: 1, last_seen: seen, last_login: u.last_login || null });
    else { cur.sessions++; if (seen > String(cur.last_seen || '')) cur.last_seen = seen; }
  }
  return [...out.values()].sort((a, b) => String(b.last_seen || '').localeCompare(String(a.last_seen || '')) || String(a.username).localeCompare(String(b.username)));
}

async function route(ctx) {
  const { p, method, u, send, forbid, nf } = ctx;
  if (!p || p[0] !== 'sec-platforms') return false;
  if (method !== 'GET') throw nf();
  if (!u || !['admin', 'reviewer'].includes(String(u.role))) throw forbid('منصات الحسابات لمدير النظام والمراجع فقط');
  return send(ctx.res, 200, { rows: list(), note: 'من جدول الجلسات: المنصة من الـuser agent، وآخر ظهور لكل منصة.' }), true;
}

module.exports = { route, list, platformOf };
