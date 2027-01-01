'use strict';
// persons: سجل الأشخاص (قرار محمد 2026-12-10) — الرقم القومي إجباري للأشخاص الطبيعيين،
// والمسؤول عن أي حساب هو من فتحه (صف في person_links بدور «المسؤول الذي فتح الحساب»).
const D = require('./db');
const OPENER_ROLE = 'المسؤول اللي فاتح الحساب';

function normNid(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
// 2026-12-22 (أمر محمد، أمر-180): الشركة مش شخص طبيعي — أوراقها سجل تجاري + بطاقة الممثل القانوني،
// والسجل التجاري مايترفضش عشان مش ١٤ رقم. الكشف لازم يمسك أي نوع فيه «شركة»/«مؤسسة» (شركة نقل، مؤسسة مقاولات…).
function isCompanyKind(kind) { return /شركة|مؤسسة|company|corporation|\bcorp\b|\bltd\b/i.test(String(kind || '').trim()); }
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
  // أمر-180: فردي = بطاقة رقم قومي ١٤ رقم · شركة = سجل تجاري + بطاقة الممثل القانوني.
  // والرسالة بتسمّي الناقص بالاسم — مش 400 مبهم.
  const company = isCompanyKind(kind);
  const cr = String((b && (b.commercial_reg || b.cr)) || '').trim().slice(0, 40) || null;
  if (company) {
    if (!cr && !nid) { const e = new Error('أوراق الشركة ناقصة: السجل التجاري + بطاقة الممثل القانوني. سجّل السجل التجاري على الأقل.'); e.status = 422; e.code = 'PAPERS_REQUIRED'; throw e; }
  } else {
    if (!nid) { const e = new Error('أوراق الشخص ناقصة: بطاقة الرقم القومي (١٤ رقم).'); e.status = 422; e.code = 'NID_REQUIRED'; throw e; }
    if (!validNid(nid)) { const e = new Error('الرقم القومي لازم ١٤ رقم صحيح — اللي اتكتب ' + String(nid).length + ' رقم.'); e.status = 422; e.code = 'NID_INVALID'; throw e; }
  }
  if (nid) { const dup = D.db.prepare('SELECT code,name FROM persons WHERE national_id=?').get(nid); if (dup) { const e = new Error((company ? 'السجل التجاري' : 'الرقم القومي') + ' ده مسجل بالفعل على ' + dup.name); e.status = 422; e.code = 'NID_DUPLICATE'; throw e; } }
  const code = nextCode();
  { const _row = { code: code, kind: kind, name: name, national_id: nid || null, phone: phone, created_at: D.now() };
    if (cr) _row.commercial_reg = cr;
    let _have = []; try { _have = D.db.prepare('PRAGMA table_info(persons)').all().map((r) => r.name); } catch (e) { _have = []; }
    const _ks = Object.keys(_row).filter((k) => !_have.length || _have.includes(k));
    D.db.prepare('INSERT INTO persons(' + _ks.map((k) => '"' + k + '"').join(',') + ') VALUES(' + _ks.map(() => '?').join(',') + ')').run(..._ks.map((k) => _row[k])); }
  try { D.audit(by || 'system', 'person_create', 'persons', code, { kind }); } catch (e) {}
  return D.db.prepare('SELECT * FROM persons WHERE code=?').get(code);
}

// ربط حساب بشخص. بيرجّع {linked:true} أو {linked:false, reason}
function linkAccount(o) {
  const entityType = normEntityType(o.entity_type), entityCode = String(o.entity_code || '').trim();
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
  if (!row) { D.db.prepare('INSERT INTO person_links(person_code,entity_type,entity_code,role,created_at) VALUES(?,?,?,?,?)').run(personCode, entityType, entityCode, role, D.now()); if (entityType === 'user') setUserPersonCode(entityCode, personCode); return { linked: true, person_code: personCode, role, created: true }; }
  if (String(row.person_code) === personCode) {
    if (String(row.role || '') !== role) D.db.prepare('UPDATE person_links SET role=? WHERE id=?').run(role, row.id);
    if (entityType === 'user') setUserPersonCode(entityCode, personCode);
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
      const et = normEntityType(o.entity || 'party'), ec = String(o.entity_code || o.party || '');
      if (ec) { const l = D.db.prepare('SELECT person_code FROM person_links WHERE entity_type=? AND entity_code=?').get(et, ec); personCode = l ? String(l.person_code || '') : ''; }
    }
    if (!personCode) return { linked: false, reason: 'لا شخص مسجل للطرف — سجّل الشخص أولًا' };
    return linkAccount({ person_code: personCode, entity_type: 'user', entity_code: username, role: String(o.role || OPENER_ROLE) });
  } catch (e) { return { linked: false, reason: 'خطأ في الربط' }; }
}



// 2026-12-22: أسماء الكيانات بتيجي مفردة من مسارات مختلفة ('party'/'driver'/'agent') والجداول جمع.
// من غير التوحيد ده الربط كان بيرجع «لا شخص مسجل للطرف» وperson_code يفضل فاضي.
const ENTITY_ALIAS = { party: 'parties', parties: 'parties', driver: 'drivers', drivers: 'drivers', agent: 'agents', agents: 'agents', user: 'user' };
function normEntityType(t) { const k = String(t || '').trim().toLowerCase(); return ENTITY_ALIAS[k] || k; }

// كل حساب مربوط بشخص = users.person_code يتكتب. ده اللي بيخلي «كيان واحد بأدوار» حقيقي.
function setUserPersonCode(username, personCode) {
  try { if (username && personCode) D.db.prepare('UPDATE users SET person_code=? WHERE username=?').run(String(personCode), String(username)); } catch (e) { 
    console.error('[swallow-fixed] persons.js:97 — الكتابة فشلت:', e && e.message);
}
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
// أمر-180: الناقص بيرجع برسالة واضحة (422) مش 400 مبهم
function httpErr(code, msg, status) { const e = new Error(msg); e.status = status || 422; e.code = code; return e; }

function enforceEntity(e, obj, opts) {
  if (!ENTITIES.includes(e)) return obj;
  const strict = !!(opts && opts.strict);
  const o = Object.assign({}, obj || {});
  const kind = String(o.kind || o.type || '').trim();
  // UJ-VENDOR-06 (١ يناير ٢٠٢٧): مزود الخدمة/المورد «عام» أو «خدمة» كيان تجاري (سجل تجاري + بطاقة ضريبية)،
  //   مش شخص طبيعي — فمش بنطلب منه رقم قومي. «فرد» بس هو اللي بطاقة الرقم القومي إجبارية له.
  const _supplierCompany = /مورد/.test(kind) && ['عام', 'خدمة'].includes(String(o.supplier_class == null ? '' : o.supplier_class).trim());
  const company = isCompanyKind(kind) || /شركة|مؤسسة/.test(kind) || _supplierCompany;
  const nid = normNid(o.national_id);
  if (!nid) {
    if (company) return o;
    if (!strict) return o;
    throw httpErr('NID_REQUIRED', 'أوراق الشخص ناقصة: بطاقة الرقم القومي (١٤ رقم) إجبارية لكل شخص طبيعي — ومن غيرها مينفعش يتفتح كيان.');
  }
  if (!validNid(nid)) {
    // أمر-180: الشركة سجلها التجاري مش رقم قومي — مايترفضش عشان مش ١٤ رقم
    if (company) { o.national_id = String(o.national_id == null ? '' : o.national_id).trim(); return o; }
    // غير صارم (مسارات داخلية/استيراد قديمة): منرميش — بنسيب القيمة زي ما هي والبوابة الصارمة هي اللي بترفض
    if (!strict) return o;
    throw httpErr('NID_INVALID', 'الرقم القومي لازم ١٤ رقم صحيح — اللي اتكتب ' + String(nid).length + ' رقم.');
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
  // 2026-12-22: العدّاد كان بيعدّ محاولات الإنشاء مش الصفوف اللي اتكتبت فعلًا — بنقيس فرق الجدول
  let personsBefore = 0; try { personsBefore = D.db.prepare('SELECT COUNT(*) n FROM persons').get().n; } catch (e) { personsBefore = 0; }
  for (const e of ENTITIES) {
    let rows = [];
    try { rows = D.db.prepare('SELECT * FROM "' + e + '"').all(); } catch (err) { rows = []; }
    for (const r of rows) {
      const nid = normNid(r.national_id);
      if (!nid) { out.no_nid.push(e + ':' + r.code); continue; }
      const _kind = String(r.kind || r.type || '');
      if (!validNid(nid)) {
        // الشركات مش داخلة قاعدة الرقم القومي — اللي في خانتها غالبًا سجل تجاري أو بطاقة ضريبية
        if (!(isCompanyKind(_kind) || /شركة|مؤسسة/.test(_kind))) out.invalid_nid.push(e + ':' + r.code + '=' + nid);
        continue;
      }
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
  try { out.persons_created_count = D.db.prepare('SELECT COUNT(*) n FROM persons').get().n - personsBefore; } catch (err) { out.persons_created_count = 0; }
  out.persons_created = Array.from(new Set(out.persons_created));
  // تعبئة users.person_code من الروابط القائمة (كيان الطرف/السواق + رابط الحساب نفسه)
  try {
    const targets = D.db.prepare("SELECT id,username,party,role FROM users WHERE active=1 AND COALESCE(TRIM(person_code),'')=''").all();
    for (const u of targets) {
      const et = u.role === 'driver' ? 'drivers' : (u.role === 'portal' || u.role === 'agent') ? 'parties' : null;
      let pc = null;
      try { const l = D.db.prepare('SELECT person_code FROM person_links WHERE entity_type=? AND entity_code=?').get(et, String(u.party || '')); pc = l ? l.person_code : null; } catch (err) { pc = null; }
      if (!pc) { try { const l2 = D.db.prepare("SELECT person_code FROM person_links WHERE entity_type='user' AND entity_code=?").get(u.username); pc = l2 ? l2.person_code : null; } catch (err) { pc = null; } }
      if (!pc) continue;
      out.person_code_needed = (out.person_code_needed || 0) + 1;
      if (apply) { setUserPersonCode(u.username, pc); out.person_code_set = (out.person_code_set || 0) + 1; }
    }
  } catch (err) { }

  return out;
}

module.exports = { create, linkAccount, onAccountCreated, validNid, normNid, OPENER_ROLE, enforceEntity, linkAfterInsert, repair, ENTITIES, normEntityType, setUserPersonCode };
