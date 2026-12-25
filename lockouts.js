'use strict';
// UJ-SC-08 (٢٥ ديسمبر ٢٠٢٦): عرض وفك الأقفال الحالية — راوت إداري.
//   loginlock.js بيحسب الأقفال (زوج حساب+IP، وقفل على مستوى الحساب) ومابيسيبش أي طريقة
//   للإدارة تشوف مين مقفول أو تفكّه غير انتظار المدة. الراوت ده قراءة + فك، للأدمن/التنفيذي بس،
//   وكل فك بيتسجل في التدقيق باسم اللي فكّه.
const D = require('./db');
const LL = require('./loginlock');

const nowMs = () => Date.now();
const iso = (ms) => (ms ? new Date(Number(ms)).toISOString() : null);

function list(t) {
  LL.ensure(D);
  const ts = Number(t) || nowMs();
  const accounts = D.db.prepare('SELECT user, fails, first_at, last_at, locked_until, last_ip, ips FROM login_acct WHERE locked_until IS NOT NULL AND locked_until > ? ORDER BY locked_until DESC LIMIT 200').all(ts)
    .map((r) => ({ user: r.user, fails: r.fails, last_ip: r.last_ip, ips: r.ips, locked_until: iso(r.locked_until), seconds_left: Math.max(0, Math.round((Number(r.locked_until) - ts) / 1000)) }));
  const pairs = D.db.prepare('SELECT ip, user, fails, last_at, locked_until, ever_ok FROM login_fails WHERE locked_until IS NOT NULL AND locked_until > ? ORDER BY locked_until DESC LIMIT 200').all(ts)
    .map((r) => ({ ip: r.ip, user: r.user, fails: r.fails, ever_ok: !!r.ever_ok, locked_until: iso(r.locked_until), seconds_left: Math.max(0, Math.round((Number(r.locked_until) - ts) / 1000)) }));
  return { ok: true, at: iso(ts), accounts, pairs, count: accounts.length + pairs.length };
}

function unlock(kind, user, ip, u) {
  const k = String(kind || '');
  const usr = String(user || '').trim();
  if (k === 'account') { if (!usr) throw Object.assign(new Error('لازم اسم المستخدم'), { status: 400 }); LL.resetAccount(D, usr); }
  else if (k === 'pair') { if (!usr || !ip) throw Object.assign(new Error('لازم اسم المستخدم والـIP'), { status: 400 }); LL.reset(D, ip, usr); }
  else throw Object.assign(new Error('نوع القفل لازم يكون account أو pair'), { status: 400 });
  try { D.audit((u && u.username) || 'system', 'login_lock_released', 'users', usr, { kind: k, ip: ip || null }); } catch (e) {}
  return { ok: true, kind: k, user: usr, ip: ip || null };
}

// راوت: GET /api/lockouts · POST /api/lockouts/reset
function route({ req, res, p, method, u, send, readBody, forbid, bad }) {
  if (!p || p[0] !== 'lockouts') return false;
  const okRole = u && ['admin', 'executive'].includes(String(u.role));
  if (!okRole) throw forbid('الأقفال لمدير النظام أو التنفيذي بس.');
  if (method === 'GET' && !p[1]) { send(res, 200, list()); return true; }
  if (method === 'POST' && p[1] === 'reset') {
    // 2026-12-25: كان `readBody()` بلا req فبيرمي TypeError (500) على كل فك قفل.
    // نفس نمط followups.js: readBody(req, limit).
    return (async () => { const b = (await readBody(req, 100000)) || {}; send(res, 200, unlock(b.kind, b.user, b.ip, u)); return true; })();
  }
  throw (bad ? bad('مسار غير معروف') : Object.assign(new Error('مسار غير معروف'), { status: 400 }));
}

module.exports = { list, unlock, route };
