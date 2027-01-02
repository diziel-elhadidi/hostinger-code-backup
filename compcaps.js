'use strict';
// compcaps.js — UJ-CP-2 «سقف لكل نوع تعويض» (WP-29 التعويضات)
// كل نوع تعويض له سقف مكتوب. مفيش نوع من غير سقف بيتعوّض أوتوماتيك: «مفيش سقف» = مقفول مش مفتوح.
// التعديل من الإدارة العليا بس، وكل تغيير بيتسجل في التدقيق.
//   GET  /api/compensation-caps            { rows }
//   POST /api/compensation-caps            { kind, cap, note? }
//   GET  /api/compensation-caps/check?kind=&amount=   { ok, cap, amount, over }
const D = require('./db');
const ROLES = require('./permissions').rolesFor('comp:cap:set');   // PERM-SINGLE-SOURCE: من الجدول
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS comp_caps(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL UNIQUE,
    cap REAL NOT NULL,
    note TEXT,
    updated_at TEXT, updated_by TEXT)`);
  _ready = true;
  return true;
}
function list() { ensure(); try { return D.db.prepare('SELECT * FROM comp_caps ORDER BY kind').all(); } catch (e) { return []; } }
function capOf(kind) { ensure(); try { const r = D.db.prepare('SELECT * FROM comp_caps WHERE kind=?').get(String(kind || '').trim()); return r ? +r.cap : null; } catch (e) { return null; } }

function setCap(kind, cap, u, note) {
  ensure();
  if (!require('./permissions').can(u, 'comp:cap:set')) throw forbid('سقوف التعويضات بتتعدل من الإدارة العليا بس');
  const k = String(kind || '').trim().slice(0, 80);
  if (!k) throw err('نوع التعويض مطلوب');
  const c = +cap;
  if (!Number.isFinite(c)) throw err('يجب أن يكون السقف رقمًا');
  if (c <= 0) throw err('السقف يجب أن يكون أكبر من صفر — لو النوع ممنوع يتشال من القايمة');
  const at = D.now(), by = (u && u.username) || 'system';
  const ex = (() => { try { return D.db.prepare('SELECT * FROM comp_caps WHERE kind=?').get(k); } catch (e) { return null; } })();
  if (ex) D.db.prepare('UPDATE comp_caps SET cap=?,note=?,updated_at=?,updated_by=? WHERE id=?').run(r2(c), String(note || '').slice(0, 300) || ex.note || null, at, by, ex.id);
  else D.db.prepare('INSERT INTO comp_caps(kind,cap,note,updated_at,updated_by) VALUES(?,?,?,?,?)').run(k, r2(c), String(note || '').slice(0, 300) || null, at, by);
  try { D.audit(by, 'comp_cap_set', 'comp_caps', k, { cap: r2(c), before: ex ? +ex.cap : null }); } catch (e) { }
  return { ok: true, kind: k, cap: r2(c), before: ex ? +ex.cap : null };
}

// الفحص: مفيش سقف = مقفول. المبلغ فوق السقف = مرفوض بالرقم.
function checkAmount(kind, amount) {
  const k = String(kind || '').trim();
  const cap = capOf(k);
  const amt = r2(+amount || 0);
  if (cap == null) return { ok: false, why: 'NO_CAP', kind: k, cap: null, amount: amt, over: null };
  const over = r2(Math.max(0, amt - cap));
  return { ok: over <= 0.009, why: over <= 0.009 ? 'WITHIN_CAP' : 'OVER_CAP', kind: k, cap, amount: amt, over };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'compensation-caps') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && p[1] === 'check') {
    const q = ctx.url && ctx.url.searchParams;
    send(ctx.res, 200, checkAmount(q && q.get('kind'), q && q.get('amount')));
    return true;
  }
  if (method === 'GET') { send(ctx.res, 200, { rows: list() }); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, setCap(b && b.kind, b && b.cap, u, b && b.note)); return true; }
  return false;
}

module.exports = { ensure, list, capOf, setCap, checkAmount, route, ROLES };
