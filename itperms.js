'use strict';
// صلاحيات IT التفصيلية (قرار المالك 50293499 + اعتماد 8:03 م عبر Main، تنفيذ p54h18):
// 8 أقسام مقفولة افتراضيًا على الأدمن، السوبر أدمن (المالك) يمنحها لأدمن بعينه، المنحة 30 يوم وتنتهي تلقائيًا.
// الإعدادات البريدية للمالك فقط (لا تُمنح)، والمستخدمون والأجهزة والـIP الكامل والمفاتيح للمالك فقط.
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS admin_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  section TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_by TEXT,
  UNIQUE(username, section, granted_at)
)`);

const DAYS = 30;
const SECTIONS = {
  backup: 'النسخ الاحتياطي',
  actlog: 'سجل النشاط',
  import: 'الاستيراد',
  demo: 'بيانات العرض',
  settings: 'الإعدادات',
  mail: 'البريد',
  defects: 'سجل العيوب',
  health: 'فحص الصحة',
};
const OWNER_ONLY = ['mail'];   // قرار المالك: البريد للمالك فقط ولا يُمنح لأي أدمن

const isOwner = (u) => require('./backupx').ownerNames().includes(String(u.username).toLowerCase());
// بند 521 (2026-12-17): مفيش حساب أدمن جديد قبل ما يكون فيه مالك مسجل في النظام
function adminOwnerReady() { try { return require('./backupx').ownerNames().length > 0; } catch (e) { return false; } }


// DEF-PERMS-ONE-TABLE (٣١ ديسمبر ٢٠٢٦): perm_grant بقى مرجع الصلاحيات (قرار main).
// بنقرا منه الأول — منحة `it:<section>` بنفس الاسم — وcaps بيفضل fallback لحد ما الهجرة تتأكد على برود.
// صفر تداخل بين الجدولين وقت الهجرة: caps كله `it:*` (٢١) وperm_grant كله شاشات (٢٢).
function itGranted(u, section) {
  const cap = 'it:' + section;
  try {
    const g = D.db.prepare("SELECT 1 AS ok FROM perm_grant WHERE lower(username)=lower(?) AND screen=? AND revoked_at IS NULL AND (to_at IS NULL OR to_at>?)")
      .get(String(u.username || ''), cap, new Date().toISOString());
    if (g) return true;
  } catch (e) { /* perm_grant لسه ما اتعملش — نكمّل بالمسار القديم */ }
  try { return require('./caps').can(u, cap); } catch (e) { return false; }
}

function has(u, section) {
  if (!SECTIONS[section]) return false;
  if (!u) return false;
  if (isOwner(u)) return true;
  if (OWNER_ONLY.includes(section)) return false;
  // 2026-12-19 (طلب محمد): المنحة الصريحة من الشاشة تُفعَّل لأي دور، مش للأدمن بس.
  // admin_grants هي المصدر: شغالة = مش مسحوبة ولسه ما انتهتش.
  try {
    const g = D.db.prepare('SELECT 1 AS ok FROM admin_grants WHERE username=? AND section=? AND revoked_at IS NULL AND expires_at > ?')
      .get(String(u.username || '').toLowerCase(), section, Date.now());
    if (g) return true;
  } catch (e) { /* الجدول لسه ما اتعملش — نكمّل بالمسار القديم */ }
  if (u.role !== 'admin') return false;
  return itGranted(u, section);
}

// يرجع null لو مسموح، أو رسالة الرفض (السيرفر يرميها كـ403)
function need(u, section) {
  if (has(u, section)) return null;
  return OWNER_ONLY.includes(section)
    ? 'هذا القسم («' + SECTIONS[section] + '») للمالك فقط ولا يُمنح لأي أدمن'
    : 'هذا القسم («' + (SECTIONS[section] || section) + '») مقفول: محتاج منحة من المالك (30 يوم) من شاشة صلاحيات IT';
}

function list() {
  const t = Date.now();
  const rows = D.db.prepare('SELECT * FROM admin_grants ORDER BY granted_at DESC').all().map(r => ({
    id: r.id, username: r.username, section: r.section, section_ar: SECTIONS[r.section] || r.section,
    granted_by: r.granted_by, granted_at: new Date(r.granted_at).toISOString(),
    expires_at: new Date(r.expires_at).toISOString(),
    active: !r.revoked_at && r.expires_at > t,
    expired: !r.revoked_at && r.expires_at <= t,
    revoked: !!r.revoked_at, revoked_by: r.revoked_by || '',
  }));
  // 2026-12-19 (طلب محمد): الشاشة كانت بتعرض حسابات admin بس، فحساب reviewer (claude) مش ظاهر خالص.
  // بقت تعرض كل حساب شغال مع دوره — والعرض مش تنفيذ: has() لسه بيقصر التنفيذ على admin.
  const admins = D.db.prepare("SELECT username, name, role FROM users WHERE active=1 AND role NOT IN ('driver','portal','applicant','agent','client','customer') ORDER BY (role='admin') DESC, username").all()
    .map(a => ({ username: a.username, name: a.name || a.username, role: a.role, grantable: a.role === 'admin', is_owner: isOwner(a) }));
  return { sections: Object.entries(SECTIONS).map(([k, v]) => ({ key: k, label: v, owner_only: OWNER_ONLY.includes(k) })), admins, rows, days: DAYS };
}

function grant(by, username, section, days) {
  if (!SECTIONS[section]) return { err: 'قسم غير معروف' };
  if (OWNER_ONLY.includes(section)) return { err: 'هذا القسم («' + SECTIONS[section] + '») للمالك فقط ولا يُمنح' };
  const t = D.db.prepare("SELECT username, role, active FROM users WHERE username=?").get(String(username || '').toLowerCase());
  // 2026-12-19 (طلب محمد): المنح لأي حساب شغال — كان مقصور على admin فحساب reviewer ما كانش يقدر ياخد حاجة.
  if (!t || !t.active) return { err: 'لازم حساب شغال' };
  if (isOwner(t)) return { err: 'المالك لديه كل الصلاحيات أصلًا، ولا يحتاج منحة' };
  const _days = Math.max(1, Math.min(365, parseInt(days, 10) || DAYS));
  let now = Date.now(); const exp = now + _days * 24 * 3600 * 1000;
  // UJ-ORG-8 (2026-12-22): منحتين في نفس المللي ثانية كانوا بيرموا UNIQUE على (username,section,granted_at)
  try { let bump = 0; while (D.db.prepare('SELECT 1 FROM admin_grants WHERE username=? AND section=? AND granted_at=?').get(t.username, section, now + bump) && bump < 1000) bump++; now += bump; } catch (e) {}
  const old = D.db.prepare('SELECT id, expires_at FROM admin_grants WHERE username=? AND section=? AND revoked_at IS NULL AND expires_at > ?').get(t.username, section, now);
  if (old) D.db.prepare('UPDATE admin_grants SET revoked_at=?, revoked_by=? WHERE id=?').run(now, by + ' (تجديد)', old.id);
  D.db.prepare('INSERT INTO admin_grants(username, section, granted_by, granted_at, expires_at) VALUES(?,?,?,?,?)').run(t.username, section, by, now, exp);
  // UJ-ORG-8 (2026-12-22): السجل بيسجل «من إيه» — انتهاء المنحة القديمة قبل التجديد
  D.audit(by, 'it_grant', 'users', t.username, { section, expires: new Date(exp).toISOString(), from: old ? new Date(+old.expires_at).toISOString() : null, to: new Date(exp).toISOString() });
  try { require('./caps').grant({ subject: t.username, cap: 'it:' + section, by: by, until: new Date(exp).toISOString(), note: 'itperms.grant' }); } catch (e) {}
  return { ok: true, expires_at: new Date(exp).toISOString() };
}

function revoke(by, id) {
  const r = D.db.prepare('SELECT * FROM admin_grants WHERE id=?').get(+id);
  if (!r || r.revoked_at) return { err: 'المنحة غير موجودة أو مسحوبة بالفعل' };
  D.db.prepare('UPDATE admin_grants SET revoked_at=?, revoked_by=? WHERE id=?').run(Date.now(), by, r.id);
  D.audit(by, 'it_revoke', 'users', r.username, { section: r.section });
  try { require('./caps').revoke({ subject: r.username, cap: 'it:' + r.section, by: by, reason: 'itperms.revoke' }); } catch (e) {}
  return { ok: true };
}

const mapFor = (u) => { const o = {}; for (const k of Object.keys(SECTIONS)) o[k] = has(u, k); return o; };
module.exports = { adminOwnerReady, SECTIONS, OWNER_ONLY, DAYS, isOwner, has, need, list, grant, revoke, mapFor };
