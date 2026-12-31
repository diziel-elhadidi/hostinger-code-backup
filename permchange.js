'use strict';
// ============================================================================
// permchange.js — UJ-ORG-7: «من يوافق على تغيير صلاحية»
//   قرار محمد ٢١ ديسمبر ٢٠٢٦: «كل الصلاحيات مع المدير المسؤول، والشركاء بيشوفوا أرقام
//   مش قرارات» ⇒ رئيس القسم **بيقترح**، والأدمن/المالك **بيعتمد**. المقترح مايعتمدش
//   مقترحه بنفسه (أربع عيون)، والقرار بيتسجل في audit، والمنحة نفسها بتتنفذ بـitperms.grant
//   — مفيش مسار تاني بيمنح صلاحية من غير اعتماد.
//   الراوتات:
//     GET  /api/perm-changes            — القايمة (الأدمن/المالك يشوفوا الكل، غيره يشوف اللي اقترحه)
//     POST /api/perm-changes            — اقتراح {username, section, days, note}
//     POST /api/perm-changes/:id/approve|reject  — قرار (أدمن/مالك، ومش صاحب الاقتراح)
// ============================================================================
const D = require('./db');

const PENDING = 'بانتظار الاعتماد';
const OK = 'معتمد';
const NO = 'مرفوض';

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS perm_change_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    section TEXT NOT NULL,
    days INTEGER,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'بانتظار الاعتماد',
    proposed_by TEXT NOT NULL,
    proposed_at TEXT NOT NULL,
    decided_by TEXT,
    decided_at TEXT,
    decision_note TEXT,
    grant_expires TEXT
  )`);
}

// قرار محمد ٢١ ديسمبر ٢٠٢٦: «كل الصلاحيات مع المدير المسؤول» — مدراء الأقسام هم
// ops_mgr · sales_mgr · fleet_mgr · acc_mgr، وفوقيهم admin/executive (M.MANAGERS).
// EX.isMgr بترجع admin/executive بس، فمدراء الأقسام كانوا بياخدوا ٤٠٣ على اقتراحهم.
const DEPT_MGRS = ['ops_mgr', 'sales_mgr', 'fleet_mgr', 'acc_mgr'];
const isMgr = (u) => { try { return !!require('./extras').isMgr(u) || DEPT_MGRS.includes(String((u && u.role) || '')); } catch (e) { return DEPT_MGRS.includes(String((u && u.role) || '')); } };
const isOwner = (u) => { try { return !!require('./itperms').isOwner(u); } catch (e) { return false; } };
const canDecide = (u) => !!u && (isOwner(u) || String(u.role || '') === 'admin');

function list(u) {
  ensure();
  const rows = canDecide(u)
    ? D.db.prepare('SELECT * FROM perm_change_requests ORDER BY id DESC LIMIT 300').all()
    : D.db.prepare('SELECT * FROM perm_change_requests WHERE proposed_by=? ORDER BY id DESC LIMIT 300').all(String(u.username));
  const IP = require('./itperms');
  const sections = Object.entries(IP.SECTIONS).map(([k, v]) => ({ key: k, label: v, owner_only: IP.OWNER_ONLY.includes(k) })).filter((x) => !x.owner_only);
  return { rows, sections, can_decide: canDecide(u), can_propose: !!(canDecide(u) || isMgr(u)), pending: rows.filter((r) => r.status === PENDING).length };
}

function propose(u, b, bad) {
  ensure();
  const IP = require('./itperms');
  if (!(canDecide(u) || isMgr(u))) throw Object.assign(new Error('اقتراح تغيير الصلاحية لرئيس القسم أو الإدارة'), { status: 403 });
  const un = String((b && b.username) || '').trim().toLowerCase();
  const sec = String((b && b.section) || '').trim();
  if (!un) throw bad('اكتب اسم الحساب اللي بيتغير');
  if (!IP.SECTIONS[sec]) throw bad('قسم غير معروف: ' + sec);
  if (IP.OWNER_ONLY.includes(sec)) throw bad('القسم «' + IP.SECTIONS[sec] + '» للمالك فقط ولا يُقترح ولا يُمنح');
  const t = D.db.prepare('SELECT username, active FROM users WHERE lower(username)=?').get(un);
  if (!t || !t.active) throw bad('لازم حساب شغال');
  if (isOwner(t)) throw bad('المالك عنده كل الصلاحيات ولا يحتاج منحة');
  const dup = D.db.prepare('SELECT id FROM perm_change_requests WHERE lower(username)=? AND section=? AND status=?').get(un, sec, PENDING);
  if (dup) throw bad('فيه اقتراح مفتوح بالفعل للحساب ده على نفس القسم');
  const days = Math.max(1, Math.min(365, parseInt((b && b.days), 10) || IP.DAYS));
  const info = D.db.prepare('INSERT INTO perm_change_requests(username, section, days, note, status, proposed_by, proposed_at) VALUES(?,?,?,?,?,?,?)')
    .run(t.username, sec, days, String((b && b.note) || '').slice(0, 300) || null, PENDING, String(u.username), D.now());
  D.audit(u.username, 'perm_change_proposed', 'users', t.username, { section: sec, days, id: Number(info.lastInsertRowid) });
  return { ok: true, id: Number(info.lastInsertRowid), status: PENDING };
}

function decide(u, id, action, b, bad) {
  ensure();
  const r = D.db.prepare('SELECT * FROM perm_change_requests WHERE id=?').get(+id);
  if (!r) throw Object.assign(new Error('الاقتراح غير موجود'), { status: 404 });
  if (!canDecide(u)) throw Object.assign(new Error('الاعتماد للأدمن أو المالك'), { status: 403 });
  if (r.status !== PENDING) throw bad('الاقتراح محسوم بالفعل');
  if (String(r.proposed_by).toLowerCase() === String(u.username).toLowerCase()) throw Object.assign(new Error('مينفعش تعتمد اقتراحك بنفسك (أربع عيون)'), { status: 403 });
  const note = String((b && (b.note || b.reason)) || '').slice(0, 300) || null;
  if (action === 'reject') {
    if (!note) throw bad('اكتب سبب الرفض');
    D.db.prepare('UPDATE perm_change_requests SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(NO, String(u.username), D.now(), note, r.id);
    D.audit(u.username, 'perm_change_rejected', 'users', r.username, { section: r.section, id: r.id, note });
    return { ok: true, status: NO };
  }
  if (action !== 'approve') throw Object.assign(new Error('إجراء غير معروف'), { status: 404 });
  const res = require('./itperms').grant(String(u.username), r.username, r.section, r.days);
  if (res.err) throw bad(res.err);
  D.db.prepare('UPDATE perm_change_requests SET status=?, decided_by=?, decided_at=?, decision_note=?, grant_expires=? WHERE id=?').run(OK, String(u.username), D.now(), note, String(res.expires_at || ''), r.id);
  D.audit(u.username, 'perm_change_approved', 'users', r.username, { section: r.section, id: r.id, days: r.days, expires: res.expires_at || null });
  return { ok: true, status: OK, expires_at: res.expires_at || null };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid } = ctx;
  if (!p || p[0] !== 'perm-changes') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  ensure();
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, list(u)), true;
  if (method === 'POST' && !p[1]) { const b = await readBody(ctx.req); return send(ctx.res, 200, propose(u, b, bad)), true; }
  if (method === 'POST' && p[1] && p[2] && ['approve', 'reject'].includes(p[2])) { const b = await readBody(ctx.req); return send(ctx.res, 200, decide(u, p[1], p[2], b, bad)), true; }
  return false;
}

module.exports = { ensure, list, propose, decide, route, PENDING, OK, NO, canDecide };
