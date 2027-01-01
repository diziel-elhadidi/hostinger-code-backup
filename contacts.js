'use strict';
// ============================================================================
// contacts.js — إدارة جهات الاتصال (CONTACTS-MANAGEMENT — ٢٩ ديسمبر ٢٠٢٦)
//   دفتر جهات اتصال على حساب العميل: إضافة · تعديل · حذف · بحث · استيراد من الجهاز ·
//   تصدير JSON · ودعوة مباشرة من جهة الاتصال (على نفس مسار /api/invite-links الموجود).
// القواعد:
//   ١) الملكية من الجلسة: الطرف بييجي من `u.party` — ممنوع من جسم الطلب (باب خلفي).
//   ٢) الرقم بيتطبع ويتراجع (٨–١٥ رقم)، والتكرار على نفس الطرف بيترفض برسالة فيها اسم المحفوظ.
//   ٣) كل تعديل بيتسجل في التدقيق، وأي كتابة بتنادي D.bump().
//   ٤) السقف ٥٠٠ جهة اتصال للطرف — رسالة واضحة بدل ما الدفتر يتضخم.
// ============================================================================
const D = require('./db');

const MAX_CONTACTS = 500;
const LIST_LIMIT = 1000;
const ROLES_WITH_BOOK = ['portal', 'agent', 'owner'];

function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS party_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)");
  D.db.exec('CREATE INDEX IF NOT EXISTS party_contacts_party ON party_contacts(party)');
  try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS party_contacts_party_phone ON party_contacts(party, phone)'); } catch (e) { }
}
function err(status, msg, code) { const e = new Error(msg); e.status = status; if (code) e.code = code; return e; }
const phoneNorm = (v) => String(v == null ? '' : v).replace(/[^\d+]/g, '').trim();
function partyOf(u) {
  const p = String((u && u.party) || '').trim();
  if (!p) throw err(403, 'حسابك مش مربوط بطرف في النظام — كلّم الشركة عشان يظبطوا الحساب.', 'NO_PARTY');
  return p;
}
const clean = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);
function rowOut(r) {
  return { id: r.id, name: r.name, phone: r.phone, email: r.email || '', note: r.note || '', at: r.created_at || null, updated_at: r.updated_at || null };
}

function list({ u }) {
  ensure();
  const party = partyOf(u);
  const rows = D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE party=? ORDER BY name LIMIT ' + LIST_LIMIT).all(party));
  // علامة «دعوة اتبعتت» من نفس جدول الدعوات — الرقم المحفوظ اللي عليه كود ساري
  const invited = new Map();
  try {
    const IV = require('./invites');
    for (const l of IV.listContact(u) || []) {
      const ph = phoneNorm(l.phone || l.recipient);
      if (ph && !l.signup_at) invited.set(ph, { code: l.code, expires_at: l.expires_at || null });
    }
  } catch (e) { }
  const out = rows.map((r) => Object.assign(rowOut(r), { invite: invited.get(phoneNorm(r.phone)) || null }));
  return { ok: true, party, count: out.length, max: MAX_CONTACTS, contacts: out };
}

function add({ u, body }) {
  ensure();
  const party = partyOf(u);
  const b = body || {};
  const name = clean(b.name, 80);
  if (name.length < 2) throw err(400, 'اكتب اسم جهة الاتصال (حرفين على الأقل).', 'NAME_REQUIRED');
  const phone = phoneNorm(b.phone);
  if (!/^\+?\d{8,15}$/.test(phone)) throw err(400, 'رقم غير صحيح — اكتب ٨ أرقام على الأقل (وممكن يبدأ بـ+).', 'PHONE_INVALID');
  const email = clean(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw err(400, 'الإيميل مكتوب غلط — راجعه أو سيبه فاضي.', 'EMAIL_INVALID');
  const note = clean(b.note, 200);
  const n = D.withTest(() => D.db.prepare('SELECT COUNT(*) c FROM party_contacts WHERE party=?').get(party).c);
  if (n >= MAX_CONTACTS) throw err(400, 'الدفتر وصل حده (' + MAX_CONTACTS + ' جهة اتصال). امسح اللي مش محتاجه الأول.', 'LIMIT');
  const dup = D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE party=? AND phone=?').get(party, phone));
  if (dup) throw err(409, 'الرقم ده محفوظ بالفعل باسم «' + dup.name + '». عدّله بدلًا من إضافته مرة أخرى.', 'DUPLICATE');
  const id = Number(D.withTest(() => D.db.prepare('INSERT INTO party_contacts(party,name,phone,email,note,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?)').run(party, name, phone, email || null, note || null, D.now(), String(u.username || ''), D.now(), String(u.username || ''))).lastInsertRowid);
  try { D.audit(String(u.username || ''), 'contact_add', 'party_contacts', String(id), { party, phone }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return { ok: true, contact: rowOut(D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE id=?').get(id))) };
}

function own(u, id) {
  const party = partyOf(u);
  const r = D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE id=? AND party=?').get(Number(id), party));
  if (!r) throw err(404, 'جهة الاتصال غير موجودة في دفترك.', 'NOT_FOUND');
  return { party, row: r };
}

function edit({ u, id, body }) {
  ensure();
  const { party, row } = own(u, id);
  const b = body || {};
  const name = b.name == null ? row.name : clean(b.name, 80);
  if (String(name).length < 2) throw err(400, 'اكتب اسم جهة الاتصال (حرفين على الأقل).', 'NAME_REQUIRED');
  const phone = b.phone == null ? row.phone : phoneNorm(b.phone);
  if (!/^\+?\d{8,15}$/.test(phone)) throw err(400, 'رقم غير صحيح — اكتب ٨ أرقام على الأقل (وممكن يبدأ بـ+).', 'PHONE_INVALID');
  const email = b.email == null ? (row.email || '') : clean(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw err(400, 'الإيميل مكتوب غلط — راجعه أو سيبه فاضي.', 'EMAIL_INVALID');
  const note = b.note == null ? (row.note || '') : clean(b.note, 200);
  if (phone !== row.phone) {
    const dup = D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE party=? AND phone=? AND id<>?').get(party, phone, row.id));
    if (dup) throw err(409, 'الرقم ده محفوظ بالفعل باسم «' + dup.name + '».', 'DUPLICATE');
  }
  D.withTest(() => D.db.prepare('UPDATE party_contacts SET name=?, phone=?, email=?, note=?, updated_at=?, updated_by=? WHERE id=?').run(name, phone, email || null, note || null, D.now(), String(u.username || ''), row.id));
  try { D.audit(String(u.username || ''), 'contact_edit', 'party_contacts', String(row.id), { party, before: { name: row.name, phone: row.phone }, after: { name, phone } }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return { ok: true, contact: rowOut(D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE id=?').get(row.id))) };
}

function remove({ u, id }) {
  ensure();
  const { party, row } = own(u, id);
  D.withTest(() => D.db.prepare('DELETE FROM party_contacts WHERE id=?').run(row.id));
  try { D.audit(String(u.username || ''), 'contact_delete', 'party_contacts', String(row.id), { party, name: row.name, phone: row.phone }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return { ok: true, id: row.id };
}

// استيراد دفعة من جهاز المستخدم: كل صف بيتحقق لوحده — الصف الغلط بيترفض بسببه والباقي بيتحفظ
function importMany({ u, body }) {
  ensure();
  const party = partyOf(u);
  const rows = Array.isArray((body || {}).contacts) ? body.contacts.slice(0, MAX_CONTACTS) : [];
  if (!rows.length) throw err(400, 'مفيش جهات اتصال في الطلب.', 'EMPTY');
  const out = { ok: true, added: 0, skipped: 0, invalid: [], contacts: [] };
  const have = new Set(D.withTest(() => D.db.prepare('SELECT phone FROM party_contacts WHERE party=?').all(party)).map((r) => r.phone));
  let n = have.size;
  for (const raw of rows) {
    const name = clean(raw && raw.name, 80), phone = phoneNorm(raw && raw.phone);
    if (name.length < 2 || !/^\+?\d{8,15}$/.test(phone)) { out.invalid.push({ name: name || '', phone: phone || '', why: 'اسم أو رقم غير صالح' }); continue; }
    if (have.has(phone)) { out.skipped++; continue; }
    if (n >= MAX_CONTACTS) { out.invalid.push({ name, phone, why: 'الدفتر وصل حده' }); continue; }
    const id = Number(D.withTest(() => D.db.prepare('INSERT INTO party_contacts(party,name,phone,email,note,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?)').run(party, name, phone, clean(raw.email, 120) || null, null, D.now(), String(u.username || ''), D.now(), String(u.username || ''))).lastInsertRowid);
    have.add(phone); n++; out.added++;
    out.contacts.push(rowOut(D.withTest(() => D.db.prepare('SELECT * FROM party_contacts WHERE id=?').get(id))));
  }
  try { D.audit(String(u.username || ''), 'contact_import', 'party_contacts', party, { added: out.added, skipped: out.skipped, invalid: out.invalid.length }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return out;
}

// تصدير دفتر جهات الاتصال — نفس بيانات الشاشة، ملف JSON ينزل عند المستخدم
function exportAll({ u }) {
  const d = list({ u });
  return { ok: true, party: d.party, exported_at: D.now(), count: d.count, contacts: d.contacts.map((c) => ({ name: c.name, phone: c.phone, email: c.email, note: c.note, added_at: c.at })) };
}

module.exports = { MAX_CONTACTS, ROLES_WITH_BOOK, ensure, list, add, edit, remove, importMany, exportAll, phoneNorm, partyOf };
