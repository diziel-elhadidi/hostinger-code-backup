'use strict';
// personsapi: مسار /api/persons — فورم الشخص (اسم + رقم قومي إجباريين، تليفون ونوع اختياريين)
const P = require('./persons');
const CAN = ['admin', 'executive', 'hr_officer'];
// nid-mask: في أي قائمة يظهر آخر ٤ أرقام بس (قرار محمد 2026-12-10)
function maskNid(v) { const s = String(v == null ? '' : v); if (!s) return ''; const d = s.replace(/[^0-9]/g, ''); if (d.length < 4) return s; return '••••••••••' + d.slice(-4); }

async function route(ctx) {
  const { req, res, p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'persons') return false;
  const bad = ctx.bad || ((m) => Object.assign(new Error(m), { status: 400 }));
  const forbid = ctx.forbid || ((m) => Object.assign(new Error(m || 'غير مسموح'), { status: 403 }));
  const nf = ctx.nf || ((m) => Object.assign(new Error(m || 'غير موجود'), { status: 404 }));
  const D = require('./db');
  const canWrite = CAN.includes(u.role) || !!u.hr_officer;
  if (method === 'GET') {
    const q = String((ctx.url && ctx.url.searchParams.get('q')) || '').trim();
    const lim = Math.min(100, Math.max(1, parseInt((ctx.url && ctx.url.searchParams.get('limit')) || '50', 10) || 50));
    const rows = q
      ? D.db.prepare('SELECT code,kind,name,phone,id_is_placeholder,created_at FROM persons WHERE name LIKE ? OR national_id LIKE ? OR code=? ORDER BY code DESC LIMIT ?').all('%' + q + '%', '%' + q + '%', q, lim)
      : D.db.prepare('SELECT code,kind,name,phone,id_is_placeholder,created_at FROM persons ORDER BY code DESC LIMIT ?').all(lim);
    const NG = require('./nidguard');
    return send(res, 200, { rows: rows.map((r) => Object.assign({}, r, { nid_shown: maskNid(NG.shown(D.db.prepare('SELECT national_id,id_is_placeholder FROM persons WHERE code=?').get(r.code))) })), can_write: canWrite }), true;
  }
  if (method === 'POST' && !p[1]) {
    if (!canWrite) throw forbid();
    const b = await readBody(req);
    // 2026-12-11: create() يرمي Error عاديًا بـstatus=400 — وبدون هذا التحويل يرد السيرفر 500 «خطأ داخلي» على جسم ناقص
    // أمر-180: رسالة الناقص بتوصل بحالتها (422) وبكودها — مش 400 مبهم
    let row; try { row = P.create(b, u.username); } catch (e) { if (e && e.status && Number(e.status) < 500) throw Object.assign(new Error(e.message), { status: e.status, code: e.code }); throw e; }
    return send(res, 200, { ok: true, person: { code: row.code, name: row.name, kind: row.kind } }), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'link') {
    if (!canWrite) throw forbid();
    const b = await readBody(req);
    const r = P.linkAccount({ person_code: p[1], entity_type: b.entity_type, entity_code: b.entity_code, role: b.role });
    if (!r.linked) throw bad(r.reason || 'فشل الربط');
    return send(res, 200, { ok: true, link: r }), true;
  }
  if (method === 'GET' && p[1]) {
    const row = D.db.prepare('SELECT * FROM persons WHERE code=?').get(p[1]);
    if (!row) throw nf('الشخص غير موجود');
    const NG = require('./nidguard');
    const links = D.db.prepare('SELECT entity_type,entity_code,role,created_at FROM person_links WHERE person_code=? ORDER BY id').all(p[1]).map((l) => Object.assign({}, l, { role: l.role === 'المسؤول اللي فاتح الحساب' ? 'المسؤول الذي فتح الحساب' : l.role }));   // العرض فصحى، والمخزّن زي ما هو
    return send(res, 200, { person: Object.assign({}, row, { national_id: NG.shown(row, u) }), links }), true;
  }
  return false;
}
module.exports = { route };
