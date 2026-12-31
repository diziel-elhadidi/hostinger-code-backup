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
// أنواع مستندات العميل من `docreq.js` (مصدر واحد للمستندات المعتمدة) + البطاقة.
function clientKinds() {
  try {
    const R = require('./docreq');
    const out = ['بطاقة الرقم القومي'];
    // STAFF-PARTY-DOCS (٣١ ديسمبر ٢٠٢٦): أوراق الشركة اللي بوابة الوثائق بتطلبها كانت **مش** في القايمة،
    // فالتشغيل ماكانش يقدر يرفعها (KIND_NOT_ALLOWED) ⇒ وثائق العميل ما بتعدّيش أبدًا ⇒ التسعير ٤٠٩.
    for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الممثل القانوني', 'عقد التوريد الموقّع']) if (out.indexOf(k) < 0) out.push(k);
    for (const k of [R.CLIENT_SERVICE_CONTRACT, R.CREDIT_ACK, R.NDA]) if (k && out.indexOf(k) < 0) out.push(k);
    out.push(OTHER);
    return out;
  } catch (e) { return ['بطاقة الرقم القومي', OTHER]; }
}
const EXPIRED = 'منتهية';
const MAX_BYTES = 8 * 1024 * 1024;   // سقف واضح للمستند — واللي فوقه بيترفض برسالة
const KINDS = ['رخصة عربية', 'رخصة سواق', 'بطاقة الرقم القومي', 'عقد', 'بوليصة', 'فاتورة', OTHER];
const TYPE_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.pdf': 'application/pdf' };
// STAFF-PARTY-DOCS (٣١ ديسمبر ٢٠٢٦): المحاسب والبيانات بيراجعوا أوراق الأطراف كمان (قرار main)،
// ورفع الستاف للطرف من المكتب بقى متاح في target() — عشان عميل جديد يتفتح له ملف من غير حساب بوابة.
const REVIEW_ROLES = ['operations', 'ops_mgr', 'accountant', 'data', 'admin', 'executive'];
const STAFF_UPLOAD_ROLES = ['operations', 'ops_mgr', 'accountant', 'data', 'admin', 'executive'];

function filesDir() { return path.join(D.DATA_DIR, 'files'); }
function err(status, msg, code) { const e = new Error(msg); e.status = status; if (code) e.code = code; return e; }
function driverCode(u) { try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u && u.id); return r ? String(r.code || '') : ''; } catch (e) { return ''; } }
function trucksOf(party) { try { return D.db.prepare('SELECT code, head_plate FROM trucks WHERE owner1=? OR owner2=? OR supplier=? ORDER BY code').all(String(party), String(party), String(party)); } catch (e) { return []; } }

// مين صاحب الرفع؟ (الملكية من الحساب، والاختيار مطلوب لو أكتر من عربية)
function target(u, truckCode, partyCode) {
  const role = String((u && u.role) || '');
  // STAFF-PARTY-DOCS (٣١ ديسمبر ٢٠٢٦): الستاف المختص بيرفع ورق الطرف من المكتب — الهدف كود طرف في جسم
  // الطلب (مش من الحساب، لأن حساب الستاف مالوش party). مين رفع بيتسجل في created_by والتدقيق.
  // مش فتح عام: قايمة أدوار محددة بس، وكود الطرف لازم يكون موجود.
  if (STAFF_UPLOAD_ROLES.includes(role) && String(partyCode || '').trim()) {
    const pc = String(partyCode).trim();
    const prow = D.db.prepare('SELECT code, name FROM parties WHERE code=?').get(pc);
    if (!prow) throw err(404, 'الطرف غير موجود — راجع الكود.', 'PARTY_NOT_FOUND');
    return { entity: 'parties', code: prow.code, label: prow.name || prow.code, staff: true };
  }
  if (role === 'driver') {
    const c = driverCode(u);
    if (!c) throw err(403, 'حسابك مش مربوط بسجل سواق — كلّم التشغيل.', 'NOT_A_DRIVER');
    return { entity: 'drivers', code: c, label: c };
  }
  // العميل: هدف واحد دايمًا — طرفه هو. مفيش اختيار ومفيش تخمين.
  if (role === 'portal' || role === 'client') {
    const pc = String((u && u.party) || '').trim();
    if (!pc) throw err(403, 'حسابك مش مربوط بطرف في النظام — كلّم التشغيل عشان يظبطوا الحساب. الرفع مقفول لحد ساعتها.', 'NO_PARTY');
    return { entity: 'parties', code: pc, label: pc };
  }
  if (!u || !u.party) throw err(403, 'الرفع متاح للعميل والمالك والسواق بس.', 'ROLE_NOT_ALLOWED');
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
    const text = String(r.text || '');
    const EX = require('./docextract');
    const t = EX.detectType(text);
    // تاريخ الانتهاء كاقتراح كمان (المستخدم يأكده) — عشان «منتهية» تبان من غير إدخال يدوي
    let expiry = null;
    try { const ex = EX.extract(text) || {}; const f = (ex.fields || []).find((x) => x.key === 'expiry_date'); if (f && f.value) expiry = String(f.value).slice(0, 10); } catch (e) { expiry = null; }
    if (!t && !expiry) return null;
    return { key: t ? t.key : null, title: t ? t.title : null, expiry };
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
  const t = target(u, b.truck || b.truck_code, b.party || b.party_code || b.client);
  if (t.needs_choice) return { ok: false, needs_choice: true, choices: t.choices, message: 'عندك أكتر من عربية — اختار العربية الأول.' };
  const name = path.basename(String(b.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150);
  const ext = path.extname(name).toLowerCase();
  if (!name || !TYPE_EXT[ext]) throw err(400, 'نوع الملف غير مسموح. المسموح: JPG / PNG / WEBP / HEIC / PDF', 'FILE_TYPE_NOT_ALLOWED');
  const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw err(400, 'الملف فارغ.', 'FILE_EMPTY');
  if (buf.length > MAX_BYTES) throw err(400, 'الحد الأقصى للمستند ٨ ميجابايت — الملف ده ' + (buf.length / 1048576).toFixed(1) + ' ميجا. صوّر المستند من جديد أو صغّر الصورة.', 'FILE_TOO_BIG');
  const chosen = String(b.kind || '').trim();
  const ALLOWED = t.entity === 'parties' ? clientKinds() : KINDS;
  if (chosen && ALLOWED.indexOf(chosen) < 0) throw err(400, 'نوع مستند غير معروف: «' + chosen + '». اختار من القايمة.', 'KIND_NOT_ALLOWED');
  const stored = crypto.randomBytes(16).toString('hex') + ext;
  const dir = filesDir();
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, stored);
  fs.writeFileSync(full, buf, { mode: 0o600 });
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const sug = await (suggestFn || suggest)(full);
  const kind = chosen || (sug && sug.title) || OTHER;
  // تاريخ الانتهاء: من المستخدم أو من قراءة المستند (اقتراح) — بصيغة YYYY-MM-DD أو null
  const _exp = String(b.expiry || (sug && sug.expiry) || '').trim().slice(0, 10);
  const expiry = /^\d{4}-\d{2}-\d{2}$/.test(_exp) ? _exp : null;
  const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,sha256,review,expiry) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(t.entity, t.code, kind, name, TYPE_EXT[ext], buf.length, stored, 'رفع من ' + (t.staff ? ('المكتب — ' + String(u.role || '')) : (String(u.role) === 'driver' ? 'تطبيق السواق' : 'تطبيق الشريك')), D.now(), String(u.username || ''), t.staff ? 'staff_upload' : (String(u.role) === 'driver' ? 'driver_app' : 'owner_app'), sha, PENDING, expiry).lastInsertRowid);
  try { D.audit(String(u.username || ''), 'party_doc_upload', 'attachments', String(id), { entity: t.entity, ref: t.code, suggested: sug ? sug.title : null, suggested_key: sug ? sug.key : null, chosen: chosen || null, kind, auto: false, sha256: sha }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id, entity: t.entity, ref_code: t.code, label: t.label, kind, review: PENDING, suggested_kind: sug ? sug.title : null, suggested_key: sug ? sug.key : null, suggested_expiry: (sug && sug.expiry) || null, expiry, kinds: ALLOWED, max_mb: 8, sha256: sha, needs_kind_confirm: !chosen, message: chosen ? 'المستند اترفع ومستني اعتماد التشغيل.' : (sug ? 'النوع المقترح: ' + sug.title + ' — أكّده أو غيّره.' : 'مش عارفين نوع المستند — اختار النوع من القايمة.') };
}

// تأكيد/تغيير النوع (المستخدم) — بيتسجل جنب المقترح في التدقيق
function setKind({ u, id, kind }) {
  const { a, mine } = ownRow(u, id);
  if (!mine) throw err(403, 'المستند ده مش على حسابك.', 'NOT_YOURS');
  if (String(a.review || '') !== PENDING) throw err(409, 'المستند اتراجع خلاص — التغيير بأمر من التشغيل.', 'ALREADY_REVIEWED');
  const k = String(kind || '').trim();
  const ALLOWED = String(a.entity) === 'parties' ? clientKinds() : KINDS;
  if (ALLOWED.indexOf(k) < 0) throw err(400, 'نوع مستند غير معروف: «' + k + '». اختار من القايمة.', 'KIND_NOT_ALLOWED');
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
  if (['drivers', 'trucks', 'parties'].indexOf(String(a.entity)) < 0) throw err(400, 'المستند ده مش من مستندات الأطراف.', 'NOT_PARTY_DOC');
  if (ok === true) {
    const today = D.now().slice(0, 10);
    if (a.expiry && String(a.expiry).slice(0, 10) < today) throw err(409, 'المستند منتهي (انتهى في ' + String(a.expiry).slice(0, 10) + ') — ارفع نسخة سارية قبل الاعتماد.', 'EXPIRED');
    D.db.prepare('UPDATE attachments SET review=?, review_by=?, review_at=?, review_note=? WHERE id=?').run(APPROVED, String(u.username || ''), D.now(), null, a.id);
  } else {
    const why = String(reason || '').trim();
    if (why.length < 5) throw err(400, 'سبب الرفض إجباري (٥ حروف على الأقل) — صاحب المستند لازم يعرف يصلح إيه.', 'REASON_REQUIRED');
    D.db.prepare('UPDATE attachments SET review=?, review_by=?, review_at=?, review_note=? WHERE id=?').run(REJECTED, String(u.username || ''), D.now(), why.slice(0, 300), a.id);
  }
  // DOC-SINGLE-SOURCE (٣١ ديسمبر ٢٠٢٦): الاعتماد من الطابور كان بيكتب على attachments بس، وdocscore_approvals
  // (اللي بوابة وثائق الطرف بتقرا منه) يفضل فاضي ⇒ العميل «وثائقه ما عدّتش» رغم إن أوراقه معتمدة.
  // دلوقتي بنمرّ على docscore.approve/reject — نفس المصدر الواحد.
  try {
    const DS = require('./docscore');
    if (ok === true) DS.approve({ entity: a.entity, code: a.ref_code, kind: a.kind, attachment_id: a.id, by: String(u.username || ''), expires_at: a.expiry || null });
    else DS.reject({ entity: a.entity, code: a.ref_code, kind: a.kind, attachment_id: a.id, by: String(u.username || ''), note: String(reason || '').slice(0, 300) });
  } catch (e) { try { D.audit(String(u.username || ''), 'party_doc_docscore_sync_failed', 'attachments', String(a.id), { err: String((e && e.message) || e).slice(0, 200) }); } catch (x) {} }
  try { D.audit(String(u.username || ''), ok === true ? 'party_doc_approve' : 'party_doc_reject', 'attachments', String(a.id), { entity: a.entity, ref: a.ref_code, reason: ok === true ? null : String(reason || '').slice(0, 300) }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id: a.id, review: ok === true ? APPROVED : REJECTED, reason: ok === true ? null : String(reason || '').trim().slice(0, 300) };
}

// طابور التشغيل: كل مستندات الأطراف المستنية اعتماد (أو الكل لو فلتر)
function queue({ u, review }) {
  const role = String((u && u.role) || '');
  if (REVIEW_ROLES.indexOf(role) < 0) throw err(403, 'طابور المستندات للتشغيل بس.', 'ROLE_NOT_ALLOWED');
  // review=1 (أو فاضي) = «مستني اعتماد» — الطابور كان بياخد "1" كنص حالة فبيرجّع صفر صفوف.
  const _rq = String(review == null ? '' : review).trim();
  const want = (!_rq || _rq === '1' || _rq === 'pending') ? PENDING : _rq;
  const rows = D.db.prepare("SELECT id, entity, ref_code, kind, name, review, review_note, created_at, expiry, created_by FROM attachments WHERE entity IN ('drivers','trucks','parties') AND COALESCE(NULLIF(review,''),?) = ? ORDER BY id DESC LIMIT 200").all(PENDING, want);
  const today = D.now().slice(0, 10);
  return {
    ok: true, review: want, count: rows.length,
    docs: rows.map((r) => ({
      id: r.id, entity: r.entity, ref_code: r.ref_code, kind: r.kind, name: r.name,
      review: String(r.review || PENDING), expired: !!(r.expiry && String(r.expiry).slice(0, 10) < today),
      expiry: r.expiry || null, reason: r.review_note || null, at: r.created_at, by: r.created_by,
    })),
  };
}

// قايمة مستندات صاحب الحساب — المرفوض بيظهر بسببه (مش بيختفي)
// CLIENT-DOCS-COMPANY (٢٩ ديسمبر ٢٠٢٦): نفس القايمة بتحمل كمان اللي ديزل رفعته على العميل (source='ops')
// بعلامة from_company، وأنواع مستندات الشركة بتبقى في company_kinds عشان الشاشة تفصل القسمين.
function mine({ u, truck }) {
  const t = target(u, truck);
  if (t.needs_choice) return { ok: false, needs_choice: true, choices: t.choices };
  const rows = D.db.prepare('SELECT id, kind, name, review, review_note, created_at, expiry, source, note FROM attachments WHERE entity=? AND ref_code=? ORDER BY id DESC LIMIT 50').all(t.entity, t.code);
  const today = D.now().slice(0, 10);
  let companyKinds = [];
  try { companyKinds = require('./clientdocs').KINDS; } catch (e) { companyKinds = []; }
  return {
    ok: true, entity: t.entity, ref_code: t.code, label: t.label, kinds: t.entity === 'parties' ? clientKinds() : KINDS, company_kinds: companyKinds,
    docs: rows.map((r) => {
      const review = String(r.review || PENDING);
      const expired = !!(r.expiry && String(r.expiry).slice(0, 10) < today);
      // منتهي الصلاحية بيبان «منتهية» حتى لو معتمد — الإنذار مش هيفيد لو المعتمد بيفضل معتمد
      const state = expired ? EXPIRED : review;
      return { id: r.id, kind: r.kind, name: r.name, review, state, expired, expiry: r.expiry || null, reason: r.review_note || null, at: r.created_at, from_company: String(r.source || '') === 'ops', note: r.note || '' };
    }),
  };
}

module.exports = { queue, clientKinds, PENDING, APPROVED, REJECTED, EXPIRED, OTHER, MAX_BYTES, KINDS, REVIEW_ROLES, target, suggest, upload, setKind, decide, mine };
