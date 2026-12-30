'use strict';
/* ============================================================================
   itemsapi.js — SHEET-ITEMS-034 (٣٠ ديسمبر ٢٠٢٦)
   GET  /api/items        — بنود الشيت من الجدول المحلي، بفلاتر وعدادات مع الصفحة.
   POST /api/items/sync   — مزامنة يدوية من الشيت (قراءة بس من الشيت، كتابة على الجدول المحلي).
   الشاشة بتقرا من هنا — **مش من جوجل**. لو جوجل وقع الشاشة بتفضل شغالة على آخر مزامنة.
   ============================================================================ */
const D = require('./db');
const S = require('./itemssync');

const STAFF = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'data', 'reviewer', 'fleet_mgr', 'privacy_officer', 'hr_officer', 'it_officer'];
const OWNER_ROLES = ['admin', 'executive'];

const clampInt = (v, def, min, max) => { const n = parseInt(String(v == null ? '' : v), 10); if (!isFinite(n)) return def; return Math.max(min, Math.min(max, n)); };
const qs = (s, max) => String(s == null ? '' : s).trim().slice(0, max || 80);

function where(q) {
  const w = []; const a = [];
  if (q.role) { w.push('role = ?'); a.push(q.role); }
  if (q.dept) { w.push('dept = ?'); a.push(q.dept); }
  if (q.status) { w.push('status = ?'); a.push(q.status); }
  if (q.state) { w.push('state = ?'); a.push(q.state); }
  if (q.build_state) { w.push('build_state = ?'); a.push(q.build_state); }
  if (q.q) { w.push('(code LIKE ? OR title LIKE ? OR dept LIKE ?)'); const t = '%' + q.q + '%'; a.push(t, t, t); }
  return { sql: w.length ? ' WHERE ' + w.join(' AND ') : '', args: a };
}

function counts(q) {
  // العدادات على نفس الفلاتر **بدون** state/limit — عشان المستخدم يشوف توزيع الحالات وهو مفلتر بدور مثلًا
  const base = Object.assign({}, q); delete base.state;
  const w = where(base);
  const rows = D.db.prepare('SELECT state, COUNT(*) c FROM sheet_items' + w.sql + ' GROUP BY state').all(...w.args);
  const out = { open: 0, closed: 0, canceled: 0, total: 0 };
  for (const r of rows) { const k = (r.state === 'closed' || r.state === 'canceled') ? r.state : 'open'; out[k] += r.c; out.total += r.c; }
  return out;
}

function kpi(q) {
  // SHEET-ITEMS-037: الأربع أرقام اللي فوق الشاشة — على نفس الفلاتر، من غير state/limit.
  const w = where(q);
  const r = D.db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN COALESCE(state,'open')='open' AND COALESCE(build_state,'') NOT LIKE 'مبني%' AND COALESCE(build_state,'') NOT LIKE '%خارج%' THEN 1 ELSE 0 END) AS need_build,
      SUM(CASE WHEN COALESCE(state,'open')='open' AND COALESCE(evidence_state,'') NOT LIKE 'مفحوص%' AND COALESCE(evidence_state,'') NOT LIKE 'موثّق%' THEN 1 ELSE 0 END) AS need_evidence,
      SUM(CASE WHEN COALESCE(status,'') LIKE '%خارج%' OR COALESCE(build_state,'') LIKE '%خارج%' THEN 1 ELSE 0 END) AS out_of_code
    FROM sheet_items` + w.sql).get(...w.args) || {};
  return { total: Number(r.total || 0), need_build: Number(r.need_build || 0), need_evidence: Number(r.need_evidence || 0), out_of_code: Number(r.out_of_code || 0) };
}
function list(q) {
  const w = where(q);
  const limit = clampInt(q.limit, 50, 1, 500);
  const offset = clampInt(q.offset, 0, 0, 1000000);
  const total = D.db.prepare('SELECT COUNT(*) c FROM sheet_items' + w.sql).get(...w.args).c;
  const items = D.db.prepare('SELECT code,title,role,dept,status,state,build_state,evidence_state,evidence,notes,sort_row,updated_at FROM sheet_items' + w.sql + ' ORDER BY sort_row ASC, code ASC LIMIT ? OFFSET ?').all(...w.args, limit, offset);
  const m = S.meta();
  const stale = !m || !m.synced_at ? true : (Date.now() - Date.parse(m.synced_at) > 3 * 3600 * 1000);   // SHEET-ITEMS-035: ٣ ساعات — بعدها الشاشة تقول «البيانات قديمة»
  return { ok: true, items, count: items.length, total, limit, offset, counts: counts(q), kpi: kpi(q), sync: m ? { synced_at: m.synced_at, rows: m.rows, by: m.synced_by, error: m.error || null, stale } : { synced_at: null, rows: 0, by: '', error: null, stale: true } };
}


// SHEET-ITEMS-036: تاب «الحزم وحالاتها» — التجميع في SQL مش في الواجهة.
function packages(q) {
  const w = where({ role: q.role, dept: q.dept, status: q.status, build_state: q.build_state, q: q.q });
  const rows = D.db.prepare(`SELECT COALESCE(NULLIF(package,''),'—') AS key, COUNT(*) AS total,
      SUM(CASE WHEN state='open' THEN 1 ELSE 0 END) AS open,
      SUM(CASE WHEN state='closed' THEN 1 ELSE 0 END) AS closed,
      SUM(CASE WHEN state='canceled' THEN 1 ELSE 0 END) AS canceled
    FROM sheet_items` + w.sql + ' GROUP BY key ORDER BY total DESC, key ASC').all(...w.args);
  const bs = D.db.prepare(`SELECT COALESCE(NULLIF(package,''),'—') AS key, COALESCE(NULLIF(build_state,''),'—') AS bs, COUNT(*) c
    FROM sheet_items` + w.sql + ' GROUP BY key, bs').all(...w.args);
  const byKey = {};
  for (const r of bs) { (byKey[r.key] = byKey[r.key] || {})[r.bs] = r.c; }
  const out = rows.map((r) => ({ key: r.key, name: r.key, total: r.total, open: r.open, closed: r.closed, canceled: r.canceled, by_build_state: byKey[r.key] || {} }));
  const m = S.meta();
  return { ok: true, packages: out, count: out.length, total: out.reduce((n, p) => n + p.total, 0), sync: m ? { synced_at: m.synced_at, stale: !m.synced_at || (Date.now() - Date.parse(m.synced_at) > 3 * 3600 * 1000) } : { synced_at: null, stale: true } };
}

// تاب «المستخدمين»: الدور · العدد · النسبة · مقفول · مبني.
function roles(q) {
  const w = where({ dept: q.dept, status: q.status, q: q.q });
  const rows = D.db.prepare(`SELECT COALESCE(NULLIF(role,''),'—') AS role, COUNT(*) AS total,
      SUM(CASE WHEN state='closed' THEN 1 ELSE 0 END) AS closed,
      SUM(CASE WHEN state='canceled' THEN 1 ELSE 0 END) AS canceled,
      SUM(CASE WHEN build_state LIKE '%مبني%' OR evidence_state LIKE '%مبني%' THEN 1 ELSE 0 END) AS built
    FROM sheet_items` + w.sql + ' GROUP BY role ORDER BY total DESC, role ASC').all(...w.args);
  const all = rows.reduce((n, r) => n + r.total, 0) || 1;
  const out = rows.map((r) => ({ role: r.role, total: r.total, pct: Math.round((r.total * 1000) / all) / 10, closed: r.closed, canceled: r.canceled, built: r.built }));
  return { ok: true, roles: out, count: out.length, total: rows.reduce((n, r) => n + r.total, 0) };
}

async function route(ctx) {
  const { req, res, url, method, u, send, bad, forbid } = ctx;
  const path = String(url.pathname || '');
  if (['/api/items', '/api/items/sync', '/api/items/packages', '/api/items/roles'].indexOf(path) < 0) return false;
  const role = String((u && u.role) || '');
  if (!u || !STAFF.includes(role)) throw forbid('شاشة البنود لفريق ديزل بس');
  if (path === '/api/items' && method === 'GET') {
    const q = { role: qs(url.searchParams.get('role')), dept: qs(url.searchParams.get('dept')), status: qs(url.searchParams.get('status')), state: qs(url.searchParams.get('state')), build_state: qs(url.searchParams.get('build_state')), q: qs(url.searchParams.get('q'), 60), limit: url.searchParams.get('limit'), offset: url.searchParams.get('offset') };
    if (q.state && ['open', 'closed', 'canceled'].indexOf(q.state) < 0) throw bad('state لازم يكون open أو closed أو canceled');
    return send(res, 200, list(q)), true;
  }
  if (path === '/api/items/packages' && method === 'GET') {
    return send(res, 200, packages({ role: qs(url.searchParams.get('role')), dept: qs(url.searchParams.get('dept')), status: qs(url.searchParams.get('status')), build_state: qs(url.searchParams.get('build_state')), q: qs(url.searchParams.get('q'), 60) })), true;
  }
  if (path === '/api/items/roles' && method === 'GET') {
    return send(res, 200, roles({ dept: qs(url.searchParams.get('dept')), status: qs(url.searchParams.get('status')), q: qs(url.searchParams.get('q'), 60) })), true;
  }
  if (path === '/api/items/sync') {
    if (method !== 'POST') throw bad('المزامنة POST بس');
    if (!OWNER_ROLES.includes(role)) throw forbid('مزامنة الشيت لمدير النظام أو التنفيذي بس');
    const r = await S.sync({ by: u.username });
    try { D.audit(u.username, 'items_sync', 'sheet_items', '', { rows: r.rows, header_row: r.header_row }); } catch (e) { }
    return send(res, 200, Object.assign({ ok: true }, r)), true;
  }
  return false;
}

module.exports = { route, list, counts, kpi, packages, roles };
