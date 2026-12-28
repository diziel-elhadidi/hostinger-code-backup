'use strict';
// clientorg.js — UJ-ORG-9 (٢٨ ديسمبر ٢٠٢٦): شاشة «أدوار العميل» — مراجعة وتأكيد.
// المصدر: صلاحيات المشروع الموجودة (project_members.role/perms) — مفيش نظام أدوار جديد.
// التأكيد بيتسجل بنسخته: صف واحد لكل (طرف، نسخة) في client_org_ack + حدث تدقيق.
const D = require('./db');

// نسخة القايمة المعروضة. تتغير لو تعريف الصلاحيات اتغيّر، والتأكيد القديم يفضل محفوظ بنسخته.
const VERSION = 1;

const ROLE_LABELS = {
  owner: 'مالك الحساب', admin: 'مسؤول', manager: 'مدير', member: 'عضو', viewer: 'مشاهدة فقط', accountant: 'محاسب',
};
const PERM_LABELS = {
  request: 'طلب نقل', track: 'تتبع', docs: 'المستندات', invoice: 'الفواتير', pay: 'الدفع',
  approve: 'الموافقة على الشحنة', team: 'إدارة الفريق', reports: 'التقارير', edit: 'تعديل', read: 'قراءة',
};

function ensure() {
  D.db.exec('CREATE TABLE IF NOT EXISTS client_org_ack (party TEXT NOT NULL, version INTEGER NOT NULL, by_user TEXT, at TEXT, note TEXT, PRIMARY KEY(party,version))');
}

function label(list, key) { const k = String(key || '').trim(); return list[k] || k; }

// أدوار فريق العميل: من project_members لعضويات حسابات نفس الطرف.
function rolesOf(partyCode) {
  ensure();
  const party = String(partyCode || '').trim();
  if (!party) return [];
  let rows = [];
  try {
    rows = D.db.prepare(
      'SELECT pm.project AS project, pm.username AS username, pm.member_name AS member_name, pm.role AS role, pm.perms AS perms, COALESCE(pm.active,\'نعم\') AS active ' +
      'FROM project_members pm JOIN users u ON u.username = pm.username WHERE u.party = ? ORDER BY pm.project, pm.id'
    ).all(party);
  } catch (e) { rows = []; }
  const byRole = new Map();
  for (const r of rows) {
    if (String(r.active) === 'لا') continue;
    const role = String(r.role || 'member').trim() || 'member';
    const perms = String(r.perms || '').split(',').map((x) => x.trim()).filter(Boolean);
    const cur = byRole.get(role) || { role: role, role_label: label(ROLE_LABELS, role), members: [], permissions: new Set() };
    if (r.member_name || r.username) cur.members.push(String(r.member_name || r.username));
    for (const p of perms) cur.permissions.add(p);
    byRole.set(role, cur);
  }
  return [...byRole.values()].map((v) => ({
    role: v.role,
    role_label: v.role_label,
    members: v.members,
    permissions: [...v.permissions].map((p) => ({ key: p, label: label(PERM_LABELS, p) })),
  }));
}

function ackOf(partyCode) {
  ensure();
  try { return D.db.prepare('SELECT party, version, by_user, at FROM client_org_ack WHERE party=? ORDER BY version DESC LIMIT 1').get(String(partyCode || '')) || null; } catch (e) { return null; }
}

// التأكيد: بيتسجل مرة لكل نسخة (إعادة التأكيد على نفس النسخة مش بتعمل صف تاني).
function confirm(partyCode, user, version, note) {
  ensure();
  const party = String(partyCode || '').trim();
  if (!party) throw Object.assign(new Error('محتاج حساب عميل'), { status: 400 });
  const v = Math.trunc(Number(version || VERSION));
  const by = (user && user.username) || null;
  const at = D.now();
  const had = D.db.prepare('SELECT 1 FROM client_org_ack WHERE party=? AND version=?').get(party, v);
  if (!had) D.db.prepare('INSERT INTO client_org_ack(party,version,by_user,at,note) VALUES(?,?,?,?,?)').run(party, v, by, at, note ? String(note).slice(0, 200) : null);
  try { D.audit(by || 'client', 'client_org_roles_confirm', 'parties', party, { version: v, repeat: !!had }); } catch (e) {}
  return { ok: true, party: party, version: v, at: at, repeat: !!had };
}

function view(partyCode) {
  const ack = ackOf(partyCode);
  return { version: VERSION, roles: rolesOf(partyCode), ack: ack, ack_current: !!(ack && Number(ack.version) === VERSION), labels: { roles: ROLE_LABELS, perms: PERM_LABELS } };
}

module.exports = { VERSION, ROLE_LABELS, PERM_LABELS, ensure, rolesOf, ackOf, confirm, view };
