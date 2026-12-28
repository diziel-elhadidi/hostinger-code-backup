'use strict';
// ============================================================================
// partydocs.js — مستندات الأطراف: المالك والسواق (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main)
// القواعد:
//   ١) الـentity والملكية من **الحساب نفسه** — ممنوع ييجوا من جسم الطلب (باب خلفي).
//      سواق ⇒ drivers بكوده · مالك/مورد ⇒ عربيته؛ ولو عنده أكتر من عربية بيرجع الاختيارات
//      ومحدش يخمن عربية.
//   ٢) النوع **اقتراح مش اعتماد**: الملف بيتحفظ بحالة «مستني اعتماد» والنوع اللي النظام
//      شافه بيتسجل في التدقيق، والمستخدم يأكد أو يغيّر. مفيش اعتماد تلقائي.
//   ٣) الاعتماد من التشغيل بس (`decide`)، والرفض **بسبب** — والملف بيفضل ظاهر لصاحبه
//      بحالته وسببه (مش بيختفي).
//   ٤) كل النوعين (المقترح والمختار) بيتسجلوا في التدقيق بنفس attachment id عشان نقدر
//      نحسّن الاقتراح بعدين.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const D = require('./db');

const PENDING = 'مستني اعتماد';
const APPROVED = 'معتمد';
const REJECTED = 'مرفوض';
const OTHER = 'غير معروف';
const KINDS = ['رخصة عربية', 'رخصة سواق', 'بطاقة الرقم القومي', 'عقد', 'بوليصة', 'فاتورة', OTHER];
const TYPE_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.pdf': 'application/pdf' };
const REVIEW_ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];

function filesDir() { return path.join(D.DATA_DIR, 'files'); }
function err(status, msg, code) { const e = new Error(msg); e.status = status; if (code) e.code = code; return e; }
function driverCode(u) { try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u && u.id); return r ? String(r.code || '') : ''; } catch (e) { return ''; } }
function trucksOf(party) { try { return D.db.prepare('SELECT code, head_plate FROM trucks WHERE owner1=? OR owner2=? OR supplier=? ORDER BY code').all(String(party), String(party), String(party)); } catch (e) { return []; } }

// مين صاحب الرفع؟ (الملكية من الحساب، والاختيار مطلوب لو أكتر من عربية)
function target(u, truckCode) {
  const role = String((u && u.role) || '');
  if (role === 'driver') {
    const c = driverCode(u);
    if (!c) throw err(403, 'حسابك مش مربوط بسجل سواق — كلّم التشغيل.', 'NOT_A_DRIVER');
    return { entity: 'drivers', code: c, label: c };
  }
  if (!u || !u.party) throw err(403, 'الرفع متاح للمالك والسواق بس.', 'ROLE_NOT_ALLOWED');
  const list = trucksOf(u.party);
  if (!list.length) throw err(400, 'مفيش عربية مربوطة بحسابك — كلّم التشغيل.', 'NO_TRUCK');
  if (truckCode) {
    const hit = list.find((t) => String(t.code) === String(truckCode));
    if (!hit) throw err(403, 'العربية دي مش على حسابك.', 'NOT_YOUR_TRUCK');
    return { entity: 'trucks', code: hit.code, label: hit.head_plate || hit.code };
  }
  if (list.length > 1) return { needs_choice: true, choices: list.map((t) => ({ code: t.code, label: t.head_plate || t.code })) };
  return { entity: 'trucks', code: list[0].code, label: list[0].head_plate || list[0].code };
}

// الاقتراح: OCR ثم detectType. أي فشل (مفيش OCR · ملف مش مقروء · نوع مش متأكد) = null.
async function suggest(file) {
  try {
    const OCR = require('./dococr');
    const st = OCR.status();
    if (!st || !st.ok) return null;
    const r = await OCR.read(file, {});
    if (!r || !r.ok) return null;
    const t = require('./docextract').detectType(r.text || '');
    return t ? { key: t.key, title: t.title } : null;
  } catch (e) { return null; }
}

function ownRow(u, id) {
  const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(Number(id));
  if (!a) throw err(404, 'المستند غير موجود.', 'NOT_FOUND');
  const t = (() => { try { return target(u, a.entity === 'trucks' ? a.ref_code : null); } catch (e) { return null; } })();
  const mine = !!t && !t.needs_choice && t.entity === a.entity && String(t.code) === String(a.ref_code);
  return { a, mine };
}

// رفع مستند: بيرجع الاقتراح + القايمة، والحالة «مستني اعتماد»
async function upload({ u, body, suggestFn }) {
  const b = body || {};
  const t = target(u, b.truck || b.truck_code);
  if (t.needs_choice) return { ok: false, needs_choice: true, choices: t.choices, message: 'عندك أكتر من عربية — اختار العربية الأول.' };
  const name = path.basename(String(b.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150);
  const ext = path.extname(name).toLowerCase();
  if (!name || !TYPE_EXT[ext]) throw err(400, 'نوع الملف غير مسموح. المسموح: JPG / PNG / WEBP / HEIC / PDF', 'FILE_TYPE_NOT_ALLOWED');
  const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw err(400, 'الملف فارغ.', 'FILE_EMPTY');
  if (buf.length > 8 * 1024 * 1024) throw err(400, 'الحد الأقصى للملف ٨ ميجابايت.', 'FILE_TOO_BIG');
  const chosen = String(b.kind || '').trim();
  if (chosen && KINDS.indexOf(chosen) < 0) throw err(400, 'نوع مستند غير معروف: «' + chosen + '». اختار من القايمة.', 'KIND_NOT_ALLOWED');
  const stored = crypto.randomBytes(16).toString('hex') + ext;
  const dir = filesDir();
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, stored);
  fs.writeFileSync(full, buf, { mode: 0o600 });
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const sug = await (suggestFn || suggest)(full);
  const kind = chosen || (sug && sug.title) || OTHER;
  const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,sha256,review) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(t.entity, t.code, kind, name, TYPE_EXT[ext], buf.length, stored, 'رفع من ' + (String(u.role) === 'driver' ? 'تطبيق السواق' : 'تطبيق الشريك'), D.now(), String(u.username || ''), String(u.role) === 'driver' ? 'driver_app' : 'owner_app', sha, PENDING).lastInsertRowid);
  try { D.audit(String(u.username || ''), 'party_doc_upload', 'attachments', String(id), { entity: t.entity, ref: t.code, suggested: sug ? sug.title : null, suggested_key: sug ? sug.key : null, chosen: chosen || null, kind, auto: false, sha256: sha }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id, entity: t.entity, ref_code: t.code, label: t.label, kind, review: PENDING, suggested_kind: sug ? sug.title : null, suggested_key: sug ? sug.key : null, kinds: KINDS, sha256: sha, needs_kind_confirm: !chosen, message: chosen ? 'المستند اترفع ومستني اعتماد التشغيل.' : (sug ? 'النوع المقترح: ' + sug.title + ' — أكّده أو غيّره.' : 'مش عارفين نوع المستند — اختار النوع من القايمة.') };
}

// تأكيد/تغيير النوع (المستخدم) — بيتسجل جنب المقترح في التدقيق
function setKind({ u, id, kind }) {
  const { a, mine } = ownRow(u, id);
  if (!mine) throw err(403, 'المستند ده مش على حسابك.', 'NOT_YOURS');
  if (String(a.review || '') !== PENDING) throw err(409, 'المستند اتراجع خلاص — التغيير بأمر من التشغيل.', 'ALREADY_REVIEWED');
  const k = String(kind || '').trim();
  if (KINDS.indexOf(k) < 0) throw err(400, 'نوع مستند غير معروف: «' + k + '». اختار من القايمة.', 'KIND_NOT_ALLOWED');
  D.db.prepare('UPDATE attachments SET kind=? WHERE id=?').run(k, a.id);
  try { D.audit(String(u.username || ''), 'party_doc_kind', 'attachments', String(a.id), { before: a.kind, chosen: k }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id: a.id, kind: k, review: String(a.review || PENDING), message: 'النوع اتسجل. المستند مستني اعتماد التشغيل.' };
}

// قرار التشغيل: اعتماد أو رفض **بسبب** — والملف يفضل ظاهر لصاحبه
function decide({ u, id, ok, reason }) {
  const role = String((u && u.role) || '');
  if (REVIEW_ROLES.indexOf(role) < 0) throw err(403, 'اعتماد المستندات للتشغيل بس.', 'ROLE_NOT_ALLOWED');
  const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(Number(id));
  if (!a) throw err(404, 'المستند غير موجود.', 'NOT_FOUND');
  if (['drivers', 'trucks'].indexOf(String(a.entity)) < 0) throw err(400, 'المستند ده مش من مستندات الأطراف.', 'NOT_PARTY_DOC');
  if (ok === true) {
    D.db.prepare('UPDATE attachments SET review=?, review_by=?, review_at=?, review_note=? WHERE id=?').run(APPROVED, String(u.username || ''), D.now(), null, a.id);
  } else {
    const why = String(reason || '').trim();
    if (why.length < 5) throw err(400, 'سبب الرفض إجباري (٥ حروف على الأقل) — صاحب المستند لازم يعرف يصلح إيه.', 'REASON_REQUIRED');
    D.db.prepare('UPDATE attachments SET review=?, review_by=?, review_at=?, review_note=? WHERE id=?').run(REJECTED, String(u.username || ''), D.now(), why.slice(0, 300), a.id);
  }
  try { D.audit(String(u.username || ''), ok === true ? 'party_doc_approve' : 'party_doc_reject', 'attachments', String(a.id), { entity: a.entity, ref: a.ref_code, reason: ok === true ? null : String(reason || '').slice(0, 300) }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id: a.id, review: ok === true ? APPROVED : REJECTED, reason: ok === true ? null : String(reason || '').trim().slice(0, 300) };
}

// قايمة مستندات صاحب الحساب — المرفوض بيظهر بسببه (مش بيختفي)
function mine({ u, truck }) {
  const t = target(u, truck);
  if (t.needs_choice) return { ok: false, needs_choice: true, choices: t.choices };
  const rows = D.db.prepare('SELECT id, kind, name, review, review_note, created_at FROM attachments WHERE entity=? AND ref_code=? ORDER BY id DESC LIMIT 50').all(t.entity, t.code);
  return { ok: true, entity: t.entity, ref_code: t.code, label: t.label, kinds: KINDS, docs: rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, review: r.review || PENDING, reason: r.review_note || null, at: r.created_at })) };
}

module.exports = { PENDING, APPROVED, REJECTED, OTHER, KINDS, REVIEW_ROLES, target, suggest, upload, setKind, decide, mine };
