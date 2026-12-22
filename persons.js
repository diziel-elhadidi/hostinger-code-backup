'use strict';
// persons: سجل الأشخاص (قرار محمد 2026-12-10) — الرقم القومي إجباري للأشخاص الطبيعيين،
// والمسؤول عن أي حساب هو من فتحه (صف في person_links بدور «المسؤول الذي فتح الحساب»).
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
  if (!personCode) return { linked: false, reason: 'لا شخص مسجل للكيان — سجّل الشخص أولًا' };
  // person_links فيها قيد UNIQUE على (entity_type, entity_code) — صف واحد لكل كيان
  const row = D.db.prepare('SELECT id,person_code,role FROM person_links WHERE entity_type=? AND entity_code=?').get(entityType, entityCode);
  if (!row) { D.db.prepare('INSERT INTO person_links(person_code,entity_type,entity_code,role,created_at) VALUES(?,?,?,?,?)').run(personCode, entityType, entityCode, role, D.now()); return { linked: true, person_code: personCode, role, created: true }; }
  if (String(row.person_code) === personCode) {
    if (String(row.role || '') !== role) D.db.prepare('UPDATE person_links SET role=? WHERE id=?').run(role, row.id);
    return { linked: true, person_code: personCode, role, created: false };
  }
  return { linked: false, reason: 'الكيان مربوط بالفعل بالشخص ' + row.person_code };
}

// الدالة الموحّدة التي تناديها كل مسارات فتح الحساب
// كل حساب جديد = صف في person_links على (user, username) بدور «المسؤول الذي فتح الحساب»،
// والشخص هو الشخص المسجل للطرف صاحب الحساب. قيد person_links فريد على (entity_type,entity_code) فالحساب يأخذ صفه هو.
function onAccountCreated(o) {
  try {
    const username = String(o.username || '').trim();
    if (!username) return { linked: false, reason: 'لا اسم مستخدم' };
    let personCode = String(o.person_code || '').trim();
    if (!personCode) {
      const et = String(o.entity || 'party'), ec = String(o.entity_code || o.party || '');
      if (ec) { const l = D.db.prepare('SELECT person_code FROM person_links WHERE entity_type=? AND entity_code=?').get(et, ec); personCode = l ? String(l.person_code || '') : ''; }
    }
    if (!personCode) return { linked: false, reason: 'لا شخص مسجل للطرف — سجّل الشخص أولًا' };
    return linkAccount({ person_code: personCode, entity_type: 'user', entity_code: username, role: String(o.role || OPENER_ROLE) });
  } catch (e) { return { linked: false, reason: 'خطأ في الربط' }; }
}


// ---------- 2026-12-22: بوابة الكيانات (UJ-VR-06 / UJ-VR-11) ----------
// كل سواق/طرف/وكيل لازم يعدّي من هنا: الرقم القومي إجباري للشخص الطبيعي، 14 رقم، ومينفعش يتكرر
// على كيانين من نفس النوع. والكيان بيتربط بالشخص في person_links، فالشخص الواحد بيقدر يكون
// سواق ومالك ووكيل في نفس الوقت من غير ما يتعمل مرتين.
const ENTITIES = ['drivers', 'parties', 'agents'];
const ENTITY_ROLE = { drivers: 'سائق', agents: 'وكيل' };
function roleForParty(type) {
  const t = String(type || '');
  if (/مالك/.test(t)) return 'مالك';
  if (/مورد/.test(t)) return 'مورد';
  if (/وكيل/.test(t)) return 'وكيل';
  if (/عميل/.test(t)) return 'عميل';
  return 'طرف';
}
function httpErr(code, msg) { const e = new Error(msg); e.status = 400; e.code = code; return e; }

function enforceEntity(e, obj, opts) {
  if (!ENTITIES.includes(e)) return obj;
  const strict = !!(opts && opts.strict);
  const o = Object.assign({}, obj || {});
  const kind = String(o.kind || o.type || '').trim();
  const company = isCompanyKind(kind) || /شركة|مؤسسة/.test(kind);
  const nid = normNid(o.national_id);
  if (!nid) {
    if (company) return o;
    if (!strict) return o;
    throw httpErr('NID_REQUIRED', 'الرقم القومي إجباري لكل شخص — من غيره مينفعش يتفتح كيان');
  }
  if (!validNid(nid)) {
    // غير صارم (مسارات داخلية/استيراد قديمة): منرميش — بنسيب القيمة زي ما هي والبوابة الصارمة هي اللي بترفض
    if (!strict) return o;
    throw httpErr('NID_INVALID', 'الرقم القومي لازم 14 رقم صحيح');
  }
  let dup = null;
  try { dup = D.db.prepare('SELECT code,name FROM "' + e + '" WHERE REPLACE(COALESCE(national_id,\'\'),\' \',\'\')=? LIMIT 1').get(nid); } catch (err) { dup = null; }
  if (dup) {
    if (!strict) return o;
    throw httpErr('NID_DUPLICATE', 'الرقم القومي ده مسجل بالفعل على ' + (dup.name || '') + ' (' + dup.code + ') — نفس الشخص مايتعملش مرتين');
  }
  o.national_id = nid;
  return o;
}

// بعد الإدخال: دور الشخص + ربط الكيان. لو الشخص مش مسجل بيتسجل بالرقم القومي، والكيان بيتضاف كدور تاني عليه.
function linkAfterInsert(e, code, obj) {
  try {
    if (!ENTITIES.includes(e)) return { linked: false, reason: 'not-entity' };
    const nid = normNid(obj && obj.national_id);
    if (!nid) return { linked: false, reason: 'no-nid' };
    let person = D.db.prepare('SELECT code,name FROM persons WHERE national_id=?').get(nid);
    let created = false;
    if (!person) {
      const row = create({ name: String((obj && obj.name) || '').trim() || ('شخص ' + code), kind: String((obj && (obj.kind || obj.type)) || 'فرد'), national_id: nid, phone: obj && obj.phone }, 'system');
      person = { code: row.code, name: row.name }; created = true;
    }
    const role = ENTITY_ROLE[e] || roleForParty(obj && obj.type);
    const r = linkAccount({ person_code: person.code, entity_type: e, entity_code: code, role });
    try { D.audit('system', 'person_link', e, code, { person: person.code, role, created }); } catch (err) { }
    return Object.assign({ created, person_code: person.code }, r);
  } catch (err) {
    try { console.error('person link: ' + (err && err.message)); } catch (x) { }
    return { linked: false, reason: String((err && err.message) || err) };
  }
}

// إصلاح البيانات القائمة: يسجّل الشخص ويربط الكيان. من غير {apply:true} بيعدّ ويبلّغ بس (dry run).
function repair(opts) {
  const apply = !!(opts && opts.apply);
  const out = { apply, links_needed: [], links_done: [], persons_created: [], no_nid: [], invalid_nid: [], orphans: [], users_without_person: 0 };
  for (const e of ENTITIES) {
    let rows = [];
    try { rows = D.db.prepare('SELECT * FROM "' + e + '"').all(); } catch (err) { rows = []; }
    for (const r of rows) {
      const nid = normNid(r.national_id);
      if (!nid) { out.no_nid.push(e + ':' + r.code); continue; }
      if (!validNid(nid)) { out.invalid_nid.push(e + ':' + r.code + '=' + nid); continue; }
      const has = D.db.prepare('SELECT person_code FROM person_links WHERE entity_type=? AND entity_code=?').get(e, r.code);
      if (has) continue;
      if (!apply) { out.links_needed.push(e + ':' + r.code); continue; }
      const res = linkAfterInsert(e, r.code, r);
      if (res.created) out.persons_created.push(res.person_code);
      if (res.linked) out.links_done.push(e + ':' + r.code);
    }
  }
  try { out.orphans = out.orphans.concat(D.db.prepare("SELECT username, role FROM users u WHERE u.active=1 AND u.role='driver' AND NOT EXISTS(SELECT 1 FROM drivers d WHERE d.code=u.party OR d.user_id=u.id)").all()); } catch (err) { }
  try { out.orphans = out.orphans.concat(D.db.prepare("SELECT username, role FROM users u WHERE u.active=1 AND u.role='portal' AND COALESCE(TRIM(u.party),'')<>'' AND NOT EXISTS(SELECT 1 FROM parties p WHERE p.code=u.party)").all()); } catch (err) { }
  try { out.users_without_person = D.db.prepare("SELECT COUNT(*) n FROM users WHERE active=1 AND COALESCE(TRIM(person_code),'')=''").get().n; } catch (err) { }
  return out;
}

module.exports = { create, linkAccount, onAccountCreated, validNid, normNid, OPENER_ROLE, enforceEntity, linkAfterInsert, repair, ENTITIES };
