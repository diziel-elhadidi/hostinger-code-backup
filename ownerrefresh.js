'use strict';
/* ============================================================================
   ownerrefresh.js — تحديث بيانات المالك كل ٦ شهور أو عند تغيير الحالة (UJ-OWNER-13-5)
   المراجعة بتسجّل صورة من الحالة وقتها؛ وبعد كده أي تغيير في حالة المالك
   بيخلي المراجعة «مستحقة» فورًا حتى لو الـ٦ شهور ما كملوش.
   ============================================================================ */
const D = require('./db');

const MONTHS = 6;
const DAYS = 182;
const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
const dayDiff = (a, b) => { const x = Date.parse(String(a || '').slice(0, 10) + 'T00:00:00Z'), y = Date.parse(String(b || '').slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(x) && Number.isFinite(y) ? Math.round((y - x) / 86400000) : null; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

D.db.exec(`CREATE TABLE IF NOT EXISTS owner_refresh (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  at TEXT NOT NULL,
  by_user TEXT,
  status_snapshot TEXT,
  trucks_snapshot INTEGER,
  note TEXT
)`);
try { D.db.exec('CREATE INDEX IF NOT EXISTS owner_refresh_p ON owner_refresh(party, at)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'ownerrefresh.js:24' }); } catch (e2) {} }

// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const partyOf = (code) => { try { return D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const trucksOf = (code) => { try { return D.db.prepare('SELECT COUNT(*) c FROM trucks WHERE owner1=? OR owner2=?').get(String(code), String(code)).c; } catch (e) { return 0; } };
const lastOf = (code) => { try { return D.db.prepare('SELECT * FROM owner_refresh WHERE party=? ORDER BY at DESC, id DESC LIMIT 1').get(String(code)) || null; } catch (e) { require('./schemafail').warn(e, 'ownerrefresh.lastOf'); return null; } };

// حالة المراجعة لمالك واحد: مستحقة؟ وليه؟
function stateOf(code, now) {
  const p = partyOf(code);
  if (!p) return { ok: false, why: 'المالك غير موجود' };
  const last = lastOf(code);
  const since = last ? last.at : (p.created_at || null);
  const days = since ? dayDiff(since, now || nowISO()) : null;
  const statusChanged = !!(last && String(last.status_snapshot || '') !== String(p.status || ''));
  const reasons = [];
  if (!last && days != null && days > DAYS) reasons.push('مفيش مراجعة من ' + days + ' يوم');
  if (last && days != null && days > DAYS) reasons.push('آخر مراجعة من ' + days + ' يوم');
  if (statusChanged) reasons.push('حالة المالك اتغيرت (' + (last.status_snapshot || '—') + ' → ' + (p.status || '—') + ')');
  const trucksNow = trucksOf(code);
  const trucksChanged = !!(last && Number(last.trucks_snapshot || 0) !== trucksNow);
  return {
    party: p.code, name: p.name, status: p.status, trucks: trucksNow,
    last_at: last ? last.at : null, last_by: last ? last.by_user : null,
    days_since: days, status_changed: statusChanged, trucks_changed: trucksChanged,
    due: reasons.length > 0, reasons,
  };
}

function list(now) {
  let owners = [];
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { owners = D.db.prepare("SELECT code FROM parties WHERE type='مالك فرد' AND CAST(COALESCE(is_test,0) AS REAL)=0 ORDER BY name").all(); } catch (e) { owners = []; }
  const rows = owners.map((o) => stateOf(o.code, now));
  return { total: rows.length, due: rows.filter((r) => r.due).length, rows, policy: { months: MONTHS, days: DAYS, also_on_status_change: true } };
}

function mark({ party, by, note, bad, nf }) {
  const p = partyOf(party);
  if (!p) throw nf('المالك غير موجود');
  const at = nowISO();
  const id = Number(D.db.prepare('INSERT INTO owner_refresh(party,at,by_user,status_snapshot,trucks_snapshot,note) VALUES(?,?,?,?,?,?)')
    .run(p.code, at, String(by || ''), String(p.status || ''), trucksOf(p.code), clip(note, 200) || null).lastInsertRowid);
  try { D.audit(by, 'owner_refresh', 'owner_refresh', String(id), { party: p.code, status: p.status }); } catch (e) {}
  return { ok: true, id, at, next_due_days: DAYS };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'owner-refresh') return false;
  if (!u) throw forbid('سجّل الدخول');
  const staff = ['admin', 'executive', 'data', 'operations', 'accountant'].includes(String(u.role || ''));
  if (!staff) throw forbid('مراجعة بيانات الملاك للستاف');
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, list()), true;
  if (method === 'GET' && p[1]) { const s = stateOf(p[1]); if (!s.ok) throw nf(s.why); return send(ctx.res, 200, s), true; }
  if (method === 'POST' && p[1]) { const b = (await readBody(ctx.req, 3000)) || {}; return send(ctx.res, 200, mark({ party: p[1], by: u.username, note: b.note, bad, nf })), true; }
  throw nf('مسار مراجعة الملاك غير معروف');
}

module.exports = { MONTHS, DAYS, stateOf, list, mark, route };
