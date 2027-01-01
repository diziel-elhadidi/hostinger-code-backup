'use strict';
// conflicts.js — UJ-GV-8 «تعارض المصالح والإفصاح» (WP-27 حوكمة الشركاء)
// كل واحد بيصرّح بعلاقته بطرف (شريك · مالك · مورد …) قبل ما يشتغل عليه. الإفصاح الساري بيمنع
// صاحب العلاقة من الاعتماد على الطرف ده — والمنع بيتفرض في الكود مش في الورق.
//   GET  /api/conflicts?user=            إفصاحات (الكل أو لواحد)
//   POST /api/conflicts                  { user?, party_code, kind, description }
//   POST /api/conflicts/:id/clear        { reason }
//   GET  /api/conflicts/check?user=&party=   { conflict: bool, rows }
const D = require('./db');
const KINDS = ['شريك', 'مالك', 'مورد', 'عميل', 'قريب', 'أخرى'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS conflict_declarations(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user TEXT NOT NULL,
    party_code TEXT NOT NULL,
    kind TEXT NOT NULL,
    description TEXT,
    declared_at TEXT NOT NULL,
    declared_by TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    cleared_at TEXT, cleared_by TEXT, clear_reason TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS conflict_user_party ON conflict_declarations(user, party_code, active)');
  _ready = true;
  return true;
}
function rows(opts) {
  ensure();
  const o = opts || {};
  const where = []; const args = [];
  if (o.user) { where.push('user=?'); args.push(String(o.user)); }
  if (o.party) { where.push('party_code=?'); args.push(String(o.party)); }
  if (o.activeOnly) where.push('active=1');
  const sql = 'SELECT * FROM conflict_declarations' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC';
  try { return D.db.prepare(sql).all(...args); } catch (e) { return []; }
}
const list = (opts) => rows(opts);

function declare(body, u) {
  ensure();
  const who = String((body && body.user) || (u && u.username) || '').trim();
  if (!who) throw err('اسم الموظف مطلوب');
  const party = String((body && body.party_code) || '').trim().slice(0, 40);
  if (!party) throw err('الطرف المعلن مطلوب (كود المالك/المورد/الشريك)');
  const kind = String((body && body.kind) || '').trim();
  if (KINDS.indexOf(kind) < 0) throw err('نوع العلاقة غير معروف — المتاح: ' + KINDS.join(' · '));
  const desc = String((body && body.description) || '').trim().slice(0, 400);
  if (!desc) throw err('اكتب وصف العلاقة — الإفصاح من غير وصف مش إفصاح');
  const ex = rows({ user: who, party, activeOnly: true })[0];
  if (ex) return { ok: true, id: ex.id, duplicate: true, user: who, party_code: party, kind: ex.kind };
  const at = D.now(), by = (u && u.username) || who;
  const id = Number(D.db.prepare('INSERT INTO conflict_declarations(user,party_code,kind,description,declared_at,declared_by,active) VALUES(?,?,?,?,?,?,1)')
    .run(who, party, kind, desc, at, by).lastInsertRowid);
  try { D.audit(by, 'conflict_declared', 'conflict_declarations', String(id), { user: who, party, kind }); } catch (e) { }
  return { ok: true, id, user: who, party_code: party, kind, declared_at: at };
}

function clear(id, body, u) {
  ensure();
  const r = (() => { try { return D.db.prepare('SELECT * FROM conflict_declarations WHERE id=?').get(+id); } catch (e) { return null; } })();
  if (!r) throw nf('الإفصاح غير موجود');
  if (!r.active) return { ok: true, id: r.id, already: true };
  const why = String((body && body.reason) || '').trim();
  if (!why) throw err('اكتب سبب رفع الإفصاح');
  const by = (u && u.username) || 'system';
  D.db.prepare('UPDATE conflict_declarations SET active=0, cleared_at=?, cleared_by=?, clear_reason=? WHERE id=?').run(D.now(), by, why.slice(0, 300), r.id);
  try { D.audit(by, 'conflict_cleared', 'conflict_declarations', String(r.id), { reason: why.slice(0, 300) }); } catch (e) { }
  return { ok: true, id: r.id, active: 0 };
}

// الفحص والحارس
function hasConflict(user, partyCode) { return rows({ user, party: partyCode, activeOnly: true }).length > 0; }
function assertNoConflict(u, partyCode) {
  const who = (u && u.username) || '';
  if (who && hasConflict(who, partyCode)) throw forbid('عندك إفصاح تعارض مصالح ساري على ' + partyCode + ' — ماينفعش تعتمد عليه');
  return true;
}

// CONFLICT-GUARD-WIRED (١ يناير ٢٠٢٧، أمر main): `assertNoConflict` كانت معرّفة ومصدّرة و**صفر نداء** —
// الحارس اللي التعليق في server.js:3125 بيسميه «حارس الاعتماد» كان مش بيحرس حاجة: أي حد عنده إفصاح
// تعارض ساري على طرف كان يقدر يعتمده.
//   الوضع الحالي **تسجيل مش منع**: الاعتماد بيكمل، وبيتكتب في التدقيق `conflict_would_block` باسم
//   الشخص والطرف ومسار الاعتماد. السبب: التوصيل في وضع منع بيغيّر سلوك الاعتماد لناس عندهم إفصاح
//   مسجّل (وممكن يمنع المالك نفسه) — فالمنع قرار محمد بعد ما يشوف الأرقام.
//   التحويل لمنع = سطر واحد: بدّل noteIfConflict بـassertNoConflict.
function noteIfConflict(u, partyCode, where) {
  try {
    const who = (u && u.username) || '';
    const party = String(partyCode || '').trim();
    if (!who || !party) return false;
    if (!hasConflict(who, party)) return false;
    try { require('./db').audit(who, 'conflict_would_block', 'parties', party, { where: String(where || ''), would_block: true }); } catch (e) { }
    return true;
  } catch (e) { return false; }
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'conflicts') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const q = ctx.url && ctx.url.searchParams;
  if (method === 'GET' && p[1] === 'check') {
    const who = q && q.get('user'), party = q && q.get('party');
    const rs = rows({ user: who, party, activeOnly: true });
    send(ctx.res, 200, { conflict: rs.length > 0, rows: rs }); return true;
  }
  if (method === 'GET') { send(ctx.res, 200, { rows: rows({ user: q && q.get('user') }) }); return true; }
  if (method === 'POST' && p[1] && p[2] === 'clear') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, clear(p[1], b, u)); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, declare(b, u)); return true; }
  return false;
}

module.exports = { ensure, list, rows, declare, clear, hasConflict, assertNoConflict, noteIfConflict, route, KINDS };
