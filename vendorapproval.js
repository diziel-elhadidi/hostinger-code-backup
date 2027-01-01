'use strict';
// ============================================================================
// vendorapproval.js — P40 · VENDOR-APPROVAL-BEFORE-ACTIVE: اعتماد المزود قبل التشغيل
//
// اللي كان موجود: المورد بيتسجل بحالة approval='بانتظار الموافقة' وstatus='غير نشط' (onboard.js)،
//   والاعتماد العام على parties موجود في scope.canApprove. اللي كان ناقص: مسار اعتماد/رفض باسم
//   المزود، وقايمة اللي تحت المراجعة بمدة الانتظار، وإشعار بالقرار، وربط الحالة بالنشاط.
//
//   GET  /api/admin/vendors/pending                المزودون تحت المراجعة + مدة الانتظار بالأيام
//   POST /api/admin/vendors/:code/approve          اعتماد (المزود يصبح «معتمد» و«نشط»)
//   POST /api/admin/vendors/:code/reject           رفض بسبب إلزامي (يفضل «غير نشط»)
//
// VENDOR-APPROVAL-BEFORE-ACTIVE-PERM: القرار بيمر على scope.canApprove(u,'parties',row) — يعني
//   الإدارة أو مسؤول البيانات المخوّل، ومنع اعتماد السجل اللي أنت أنشأته. حساب المزود نفسه (portal) مايعتمدش.
// VENDOR-APPROVAL-BEFORE-ACTIVE-NOTIF: إشعار للمزود بالقرار وسببه.
// ============================================================================
const D = require('./db');
const SC = require('./scope');

const PENDING = 'بانتظار الموافقة', OK = 'معتمد', REJECTED = 'مرفوض';
const ACTIVE = 'نشط', INACTIVE = 'غير نشط';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);

function vendorRow(code) {
  const c = clip(code, 40);
  if (!c) return null;
  const r = D.db.prepare("SELECT * FROM parties WHERE code=? AND type=?").get(c, 'مورد');
  return r || null;
}

function daysSince(at) {
  if (!at) return null;
  const t = Date.parse(String(at).replace(' ', 'T'));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

function notifyParty(code, title, body, tag) {
  try {
    const NT = require('./notify');
    const ids = NT.party(code) || [];
    if (ids.length) NT.safe(() => NT.notify(ids, { title, body, tag, type: 'account', url: '/supplier/#/home' }));
    return ids.length;
  } catch (e) { return 0; }
}

function pending() {
  const rows = D.db.prepare("SELECT code,name,phone,supplier_class,provider_specialty,approval,status,created_at,reg_date FROM parties WHERE type=? AND COALESCE(approval,'')=? ORDER BY created_at ASC").all('مورد', PENDING);
  return rows.map((r) => Object.assign({}, r, { waiting_days: daysSince(r.created_at || r.reg_date) }));
}

function decide(code, decision, body, u) {
  const row = vendorRow(code);
  if (!row) throw nf('مزود غير موجود: ' + clip(code, 40));
  if (!SC.canApprove(u, 'parties', row)) throw forbid('اعتماد المزود للإدارة أو مسؤول البيانات المخوّل — ومش اللي أنشأ السجل');
  const cur = String(row.approval || '');
  if (cur !== PENDING) throw err('المزود مش تحت المراجعة (الحالة الحالية: ' + (cur || 'فاضية') + ')');
  const by = u.name || u.username || null;
  const now = D.now();
  if (decision === 'approve') {
    D.db.prepare('UPDATE parties SET approval=?, approval_by=?, approval_at=?, status=?, updated_at=? WHERE code=?').run(OK, by, now, ACTIVE, now, row.code);
    try { require('./conflicts').noteIfConflict(u, row.code, 'vendorapproval.decide'); } catch (e) { }
    try { D.audit(u.username || 'system', 'vendor_approve', 'parties', row.code, {}); } catch (e) { }
    notifyParty(row.code, 'تم اعتماد حساب المزود', 'تم اعتماد حسابك كمزود وتقدر تستقبل طلبات من دلوقتي.', 'vendor-approve-' + row.code);
    return Object.assign({}, vendorRow(row.code), { decision: OK });
  }
  const reason = clip(body && body.reason, 300);
  if (reason.length < 5) throw err('سبب الرفض إلزامي (٥ حروف على الأقل)');
  D.db.prepare('UPDATE parties SET approval=?, approval_by=?, approval_at=?, approval_note=?, status=?, updated_at=? WHERE code=?').run(REJECTED, by, now, 'رفض: ' + reason, INACTIVE, now, row.code);
  try { D.audit(u.username || 'system', 'vendor_reject', 'parties', row.code, { reason }); } catch (e) { }
  notifyParty(row.code, 'تم رفض طلب اعتماد المزود', 'تم رفض طلب الاعتماد بسبب: ' + reason, 'vendor-reject-' + row.code);
  return Object.assign({}, vendorRow(row.code), { decision: REJECTED, reason });
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'admin' || p[1] !== 'vendors') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && p[2] === 'pending') { send(ctx.res, 200, { rows: pending() }); return true; }
  if (method === 'POST' && p[2] && p[3] === 'approve') { send(ctx.res, 200, decide(decodeURIComponent(p[2]), 'approve', null, u)); return true; }
  if (method === 'POST' && p[2] && p[3] === 'reject') { send(ctx.res, 200, decide(decodeURIComponent(p[2]), 'reject', await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, pending, decide, vendorRow, PENDING, OK, REJECTED };
