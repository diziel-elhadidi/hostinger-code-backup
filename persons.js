'use strict';
// persons: سجل الأشخاص (قرار محمد 2026-12-10) — الرقم القومي إجباري للأشخاص الطبيعيين،
// والمسؤول عن أي حساب هو اللي فتحه (صف في person_links بدور «المسؤول اللي فاتح الحساب»).
const D = require('./db');
const OPENER_ROLE = 'المسؤول اللي فاتح الحساب';

function normNid(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
function isCompanyKind(kind) { return ['شركة', 'مؤسسة', 'company'].includes(String(kind || '').trim()); }
function validNid(v) { const s = normNid(v); if (s.length !== 14) return false; return /^[1-9]$/.test(s[0]); }

function nextCode() {
  const r = D.db.prepare("SELECT code FROM persons WHERE code LIKE 'P-%' ORDER BY code DESC LIMIT 1").get();
  const n = r ? parseInt(String(r.code).slice(2), 10) : 0;
  return 'P-' + String(n + 1).padStart(6, '0');
}

// إنشاء شخص. الحقول: الاسم (إجباري) + الرقم القومي (إجباري إلا لو النوع شركة) + تليفون ونوع اختياريين
function create(b, by) {
  const name = String(b && b.name || '').trim().slice(0, 120);
  const kind = String(b && b.kind || 'فرد').trim().slice(0, 20);
  const phone = String(b && b.phone || '').trim().slice(0, 20) || null;
  const nid = normNid(b && b.national_id);
  if (!name) { const e = new Error('اسم الشخص مطلوب'); e.status = 400; throw e; }
  if (!isCompanyKind(kind)) {
    if (!nid) { const e = new Error('الرقم القومي إجباري للشخص الطبيعي'); e.status = 400; throw e; }
    if (!validNid(nid)) { const e = new Error('الرقم القومي لازم يكون 14 رقم صحيح'); e.status = 400; throw e; }
  }
  if (nid) { const dup = D.db.prepare('SELECT code,name FROM persons WHERE national_id=?').get(nid); if (dup) { const e = new Error('الرقم القومي مسجل بالفعل على ' + dup.name); e.status = 400; throw e; } }
  const code = nextCode();
  D.db.prepare('INSERT INTO persons(code,kind,name,national_id,phone,created_at) VALUES(?,?,?,?,?,?)')
    .run(code, kind, name, nid || null, phone, D.now());
  try { D.audit(by || 'system', 'person_create', 'persons', code, { kind }); } catch (e) {}
  return D.db.prepare('SELECT * FROM persons WHERE code=?').get(code);
}

// ربط حساب بشخص. بيرجّع {linked:true} أو {linked:false, reason}
function linkAccount(o) {
  const entityType = String(o.entity_type || '').trim(), entityCode = String(o.entity_code || '').trim();
  if (!entityType || !entityCode) return { linked: false, reason: 'لا يوجد كيان للربط' };
  const role = String(o.role || OPENER_ROLE).trim();
  let personCode = String(o.person_code || '').trim();
  if (!personCode) {
    if (!personCode) {
      const l = D.db.prepare("SELECT person_code FROM person_links WHERE entity_type=? AND entity_code=? ORDER BY id LIMIT 1").get(entityType, entityCode);
      personCode = l ? String(l.person_code || '') : '';
    }
  }
  if (!personCode) return { linked: false, reason: 'مفيش شخص مسجل للكيان — سجّل الشخص الأول' };
  // person_links فيها قيد UNIQUE على (entity_type, entity_code) — صف واحد لكل كيان
  const row = D.db.prepare('SELECT id,person_code,role FROM person_links WHERE entity_type=? AND entity_code=?').get(entityType, entityCode);
  if (!row) { D.db.prepare('INSERT INTO person_links(person_code,entity_type,entity_code,role,created_at) VALUES(?,?,?,?,?)').run(personCode, entityType, entityCode, role, D.now()); return { linked: true, person_code: personCode, role, created: true }; }
  if (String(row.person_code) === personCode) {
    if (String(row.role || '') !== role) D.db.prepare('UPDATE person_links SET role=? WHERE id=?').run(role, row.id);
    return { linked: true, person_code: personCode, role, created: false };
  }
  return { linked: false, reason: 'الكيان مربوط بالفعل بالشخص ' + row.person_code };
}

// الدالة الموحّدة اللي كل مسارات فتح الحساب بتناديها
// كل حساب جديد = صف في person_links على (user, username) بدور «المسؤول اللي فاتح الحساب»،
// والشخص هو الشخص المسجل للطرف صاحب الحساب. قيد person_links فريد على (entity_type,entity_code) فالحساب بياخد صفه هو.
function onAccountCreated(o) {
  try {
    const username = String(o.username || '').trim();
    if (!username) return { linked: false, reason: 'مفيش اسم مستخدم' };
    let personCode = String(o.person_code || '').trim();
    if (!personCode) {
      const et = String(o.entity || 'party'), ec = String(o.entity_code || o.party || '');
      if (ec) { const l = D.db.prepare('SELECT person_code FROM person_links WHERE entity_type=? AND entity_code=?').get(et, ec); personCode = l ? String(l.person_code || '') : ''; }
    }
    if (!personCode) return { linked: false, reason: 'مفيش شخص مسجل للطرف — سجّل الشخص الأول' };
    return linkAccount({ person_code: personCode, entity_type: 'user', entity_code: username, role: String(o.role || OPENER_ROLE) });
  } catch (e) { return { linked: false, reason: 'خطأ في الربط' }; }
}

module.exports = { create, linkAccount, onAccountCreated, validNid, normNid, OPENER_ROLE };
