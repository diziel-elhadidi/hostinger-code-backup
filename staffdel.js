'use strict';
// 2026-12-14 (قرار main): مسار طلب حذف حساب الموظف.
// الموظف ليس صاحب الحساب (عليه نقلات/عهدة/سجلات) → لا يحذف بنفسه: يرسل طلبًا، والإدارة تنفّذ بموافقتين.
// نفس جدول account_delete_requests بـsource='staff' وحالة 'بانتظار الإدارة' — حتى لا يمسّها جوب الـ٣٠ يوم.
const D = require('./db');
const AD = require('./accountdel');

const OPEN = 'بانتظار الإدارة';
const EXT_ROLES = ['portal', 'driver', 'agent', 'applicant'];

function isStaff(u) { return !!u && u.active && !EXT_ROLES.includes(String(u.role || '')); }

function openRequest(userId) {
  return D.db.prepare("SELECT * FROM account_delete_requests WHERE user_id=? AND source='staff' AND status=? AND executed_at IS NULL ORDER BY id DESC LIMIT 1").get(userId, OPEN) || null;
}
function lastRequest(userId) {
  return D.db.prepare("SELECT * FROM account_delete_requests WHERE user_id=? AND source='staff' ORDER BY id DESC LIMIT 1").get(userId) || null;
}
function managers() {
  try { const M = require('./meta'); return require('./notify').staff([...M.MANAGERS]); } catch (e) { return []; }
}
function notifyManagers(title, body, tag) {
  try { const NT = require('./notify'); const ids = managers(); if (ids.length) NT.safe(() => NT.notify(ids, { title, body, url: '/staff/#/acctdel', tag }), { module: 'staffdel', ref: tag || title }); } catch (e) { require('./notifyfail').record({ module: 'staffdel', ref: tag || title }, e); }
}

function view(r) {
  if (!r) return null;
  return { id: r.id, at: r.at, status: r.status, note: r.note || '', approvals: [r.appr1, r.appr2].filter(Boolean), executed_at: r.executed_at || null, source: r.source };
}

async function route({ req, res, p, method, send, readBody, bad, forbid, HttpErr, u, ip }) {
  if (p[0] !== 'staff' || p[1] !== 'account-delete-request') return false;
  if (!u) throw new HttpErr(401, 'سجّل الدخول الأول.');
  if (!isStaff(u)) throw forbid('هذا المسار لحسابات الموظفين فقط.');
  AD.ensure();

  if (method === 'GET' && !p[2]) {
    return send(res, 200, { ok: true, request: view(lastRequest(u.id)) }), true;
  }

  if (method === 'POST' && !p[2]) {
    const b = (await readBody(req, 4096)) || {};
    if (b.user_id != null) throw bad('لا يمكن تحديد حساب آخر — الطلب لحسابك أنت فقط.');
    const cur = openRequest(u.id);
    if (cur) return send(res, 200, { ok: true, id: cur.id, at: cur.at, status: cur.status, existing: true }), true;
    const now = D.now();
    const id = Number(D.db.prepare("INSERT INTO account_delete_requests(user_id,username,party,status,note,at,source,contact,due_at,verified_at) VALUES(?,?,?,?,?,?,?,?,NULL,?)")
      .run(u.id, u.username, u.party || '', OPEN, String(b.note || '').trim().slice(0, 300), now, 'staff', (u.phone || u.email) ? AD.mask(u.phone || u.email) : u.username, now).lastInsertRowid);   // 2026-12-15: لا موبايل/إيميل → اليوزرنيم حتى يعرف الدعم صاحب الطلب
    try {
      require('./actionlog').log({
        action: 'staff_account_delete_request', entity: 'users', entity_id: String(u.id),
        before: { active: u.active, party: u.party || null, employee: u.employee || null },
        after: { request: id, status: OPEN, source: 'staff' },
        detail: 'طلب حذف حساب من الموظف — تنفيذ يدوي بموافقة الإدارة',
        username: u.username, role: u.role, surface: 'staff', ip: ip || '-', request_id: 'staffdel-' + id
      });
    } catch (e) {}
    D.audit(u.username, 'staff_account_delete_request', 'users', u.username, { request: id, status: OPEN });
    notifyManagers('طلب حذف حساب موظف', `${u.name || u.username} (${u.username}) طلب حذف حسابه. التنفيذ يدوي بموافقتين.`, 'staffdel-' + id);
    return send(res, 200, { ok: true, id, at: now, status: OPEN }), true;
  }

  if (method === 'POST' && p[2] === 'cancel') {
    const r = openRequest(u.id);
    if (!r) throw bad('لا يوجد طلب مفتوح لحسابك.');
    const now = D.now();
    D.db.prepare("UPDATE account_delete_requests SET status='ملغي' WHERE id=?").run(r.id);
    try {
      require('./actionlog').log({
        action: 'staff_account_delete_cancel', entity: 'users', entity_id: String(u.id),
        before: { status: r.status }, after: { status: 'ملغي', request: r.id },
        detail: 'الموظف ألغى طلب حذف حسابه', username: u.username, role: u.role, surface: 'staff', ip: ip || '-', request_id: 'staffdel-' + r.id
      });
    } catch (e) {}
    D.audit(u.username, 'staff_account_delete_cancel', 'users', u.username, { request: r.id });
    notifyManagers('إلغاء طلب حذف حساب موظف', `${u.name || u.username} (${u.username}) ألغى طلبه.`, 'staffdel-cancel-' + r.id);
    return send(res, 200, { ok: true, id: r.id, status: 'ملغي', at: now }), true;
  }

  throw bad('مسار غير معروف.');
}

module.exports = { route, isStaff, openRequest, lastRequest, OPEN };
