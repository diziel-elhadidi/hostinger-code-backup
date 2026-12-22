"use strict";
// ============================================================================
// حدود الحساب: أقصى مدة جلسة + قفل على IP (قرار محمد عبر main — 2026-12-22).
//   users.session_days : أقصى مدة جلسة بالأيام لهذا الحساب. NULL = الافتراضي (30/365).
//   users.ip_lock      : قايمة عناوين مفصولة بفاصلة. NULL/فاضي = مفيش قفل.
//                        بيقبل IP صريح، أو CIDR للـIPv4 (203.0.113.0/24)، أو بادئة IPv6.
// الرفض بيتكتب في action_log بـaction='ip_lock_deny' عشان يبقى قابل للعدّ.
// ============================================================================
const COLS = [['session_days', 'INTEGER'], ['ip_lock', 'TEXT']];
const _done = new WeakSet();

function ensureCols(D) {
  try { if (D && D.db && _done.has(D.db)) return true; } catch (e) {}
  if (!D || !D.db) return false;
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    for (const pair of COLS) if (!have.has(pair[0])) D.db.exec('ALTER TABLE users ADD COLUMN ' + pair[0] + ' ' + pair[1]);
    try { _done.add(D.db); } catch (e) {} return true;
  } catch (e) { try { console.error('userlimits.ensureCols: ' + ((e && e.message) || e)); } catch (_) {} return false; }
}

function limitRow(D, userId) {
  if (!D || userId === null || userId === undefined) return null;
  ensureCols(D);
  try { return D.db.prepare('SELECT id,username,role,session_days,ip_lock FROM users WHERE id=?').get(userId) || null; }
  catch (e) { return null; }
}

function daysOf(row) {
  const n = Number(row && row.session_days);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(1, Math.min(365, Math.trunc(n)));
}
function capDays(D, userId, base) {
  const b = Number(base) > 0 ? Number(base) : 30;
  const cap = daysOf(limitRow(D, userId));
  return cap ? Math.min(b, cap) : b;
}

function listOf(row) {
  return String((row && row.ip_lock) || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

function v4num(s) {
  const p = String(s || '').split('.');
  if (p.length !== 4) return null;
  let n = 0;
  for (const x of p) { const v = Number(x); if (!Number.isInteger(v) || v < 0 || v > 255) return null; n = n * 256 + v; }
  return n;
}
function ipMatch(ip, pat) {
  const a = String(ip || '').replace(/^::ffff:/i, '').trim();
  const p = String(pat || '').trim();
  if (!a || !p) return false;
  if (a === p) return true;
  if (p.indexOf('/') < 0) return false;
  const parts = p.split('/'); const net = parts[0]; const bits = Number(parts[1]);
  if (!Number.isInteger(bits)) return false;
  const n1 = v4num(a), n2 = v4num(net);
  if (n1 !== null && n2 !== null && bits >= 0 && bits <= 32) {
    if (bits === 0) return true;
    const mask = bits === 32 ? 0xffffffff : ((0xffffffff << (32 - bits)) >>> 0);
    return ((n1 & mask) >>> 0) === ((n2 & mask) >>> 0);
  }
  const k = Math.ceil(bits / 4);
  return bits > 0 && bits <= 128 && a.toLowerCase().indexOf(net.toLowerCase().slice(0, k)) === 0;
}

function allowed(row, ip) {
  const list = listOf(row);
  if (!list.length) return true;
  if (!ip) return true;
  return list.some(function (p) { return ipMatch(ip, p); });
}

function denyLog(D, row, ip, where) {
  try {
    const id = (row && row.id) || 0;
    D.db.prepare('INSERT INTO action_log(at,user_id,username,role,ip,surface,action,entity,entity_id,detail,ok) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(new Date().toISOString(), id, String((row && row.username) || ''), String((row && row.role) || ''), String(ip || '-'), 'server', 'ip_lock_deny', 'users', String(id),
        JSON.stringify({ where: String(where || 'session'), allowed: listOf(row) }), 0);
  } catch (e) { try { console.error('userlimits.denyLog: ' + ((e && e.message) || e)); } catch (_) {} }
}
function denyCount(D, sinceISO) {
  try { return D.db.prepare("SELECT COUNT(*) n FROM action_log WHERE action='ip_lock_deny' AND at >= ?").get(String(sinceISO || '1970-01-01')).n; }
  catch (e) { return null; }
}
function killSessions(D, userId) {
  try { return D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId).changes; } catch (e) { return 0; }
}

module.exports = { ensureCols: ensureCols, limitRow: limitRow, daysOf: daysOf, capDays: capDays, listOf: listOf, ipMatch: ipMatch, allowed: allowed, denyLog: denyLog, denyCount: denyCount, killSessions: killSessions, COLS: COLS };
