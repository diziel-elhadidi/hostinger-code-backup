'use strict';
// ============================================================================
// clientdocs.js — شاشة الأوبس لرفع مستندات ديزل على العميل (٢٩ ديسمبر ٢٠٢٦)
//   الاتجاه هنا عكس partydocs: العميل بيرفع ورق **عليه**، والتشغيل بيعتمد.
//   هنا التشغيل بيرفع ورق **من ديزل للعميل** (عقد موقّع · فاتورة · إشعار دائن · كشف حساب ·
//   بوليصة · تصريح دخول · شهادة تأمين · مستند آخر) — والملف بيظهر في «مستنداتي» عند العميل
//   في نفس القايمة اللي بيعرضها partydocs.mine، بعلامة إنه من الشركة.
// القواعد:
//   ١) الصلاحية: التشغيل والماليات بس — والعميل مالوش أي طريق للرفع من هنا (المسار بيرفضه).
//   ٢) مفيش اعتماد مطلوب: اللي بيرفع هو الشركة، فالمستند بيتحفظ «معتمد» على طول (source='ops').
//   ٣) الملفات في DATA_DIR/files بره أي مسار عام، والتنزيل بمسار واحد بيراجع الملكية:
//      التشغيل بيشوف الكل، والعميل بيشوف اللي على طرفه بس.
//   ٤) كل رفع/حذف بيتسجل في التدقيق، وأي كتابة بتنادي D.bump().
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const D = require('./db');

// 2026-12-31 (PARTY-DOCS-STAFF): أوراق الطرف نفسها (السجل التجاري · البطاقة الضريبية · البطاقة الوطنية)
// كانت ناقصة من القايمة، فبوابة التسعير (orderflow.docsInfo) بتطلب أنواع مفيش طريق لرفعها من شاشة الموظفين
// ⇒ كل عرض كان بيقف DOCS_NOT_PASSED. الأنواع دي بتترفع **مستنية مراجعة** ومحتاجة اعتماد من docscore
// (POST /api/docscore/approve بصلاحيات الإدارة/التشغيل) — مش اعتماد تلقائي زي مستندات ديزل على العميل.
const PARTY_KINDS = ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي'];
const KINDS = ['عقد موقّع', 'فاتورة', 'إشعار دائن', 'كشف حساب', 'بوليصة', 'تصريح دخول', 'شهادة تأمين', 'مستند آخر'].concat(PARTY_KINDS);
const ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'sales', 'sales_mgr', 'followup'];
const APPROVED = 'معتمد';
const SOURCE = 'ops';
const MAX_BYTES = 8 * 1024 * 1024;
const TYPE_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.pdf': 'application/pdf' };

function filesDir() { return path.join(D.DATA_DIR, 'files'); }
function err(status, msg, code) { const e = new Error(msg); e.status = status; if (code) e.code = code; return e; }
const canOps = (u) => !!u && ROLES.indexOf(String(u.role || '')) >= 0;
function opsOnly(u) { if (!canOps(u)) throw err(403, 'رفع مستندات ديزل على العميل للتشغيل والماليات بس — حسابك مالوش الصلاحية دي.', 'ROLE_NOT_ALLOWED'); }

// بحث الأطراف لاختيار العميل (اسم · كود · موبايل) — العملاء بس، لأن الرفع «على العميل»
function searchParties({ u, q }) {
  opsOnly(u);
  const term = String(q || '').trim().slice(0, 60);
  const rows = D.withTest(() => {
    const like = '%' + term + '%';
    const sql = 'SELECT code, name, type, phone, status FROM parties WHERE (name LIKE ? OR code LIKE ? OR COALESCE(phone,\'\') LIKE ?) ORDER BY name LIMIT 40';
    return D.db.prepare(sql).all(like, like, like);
  });
  return { ok: true, q: term, count: rows.length, parties: rows.filter((r) => /عميل/.test(String(r.type || ''))) };
}

function partyRow(code) {
  const c = String(code || '').trim();
  if (!c) throw err(400, 'اختار العميل الأول — المستند بيترفع على طرف بالكود.', 'PARTY_REQUIRED');
  const p = D.withTest(() => D.db.prepare('SELECT code, name, type, phone FROM parties WHERE code=?').get(c));
  if (!p) throw err(404, 'الطرف غير موجود — راجع الكود أو ابحث بالاسم.', 'PARTY_NOT_FOUND');
  return p;
}

function decorate(r) {
  const today = String(D.now()).slice(0, 10);
  const expired = !!(r.expiry && String(r.expiry).slice(0, 10) < today);
  return { id: r.id, kind: r.kind, name: r.name, note: r.note || '', expiry: r.expiry || null, expired, at: r.created_at, by: r.created_by, size: r.size || null, mime: r.mime || null, from_company: true, review: String(r.review || ''), needs_review: String(r.review || '') !== APPROVED };
}

// قايمة مستندات ديزل على عميل (للتشغيل)
function list({ u, party }) {
  opsOnly(u);
  const p = partyRow(party);
  const rows = D.withTest(() => D.db.prepare("SELECT id, kind, name, note, expiry, created_at, created_by, size, mime, review, review_by, review_at FROM attachments WHERE entity='parties' AND ref_code=? AND source=? ORDER BY id DESC LIMIT 200").all(String(p.code), SOURCE));
  // 2026-12-31: الاعتماد بيتم من نفس الشاشة جنب المستند — بنقول للواجهة مين يقدر يعتمد (نفس أدوار docscore)
  let canApprove = false; try { canApprove = require('./docscore').CAN_APPROVE.indexOf(String(u.role || '')) >= 0; } catch (e) { canApprove = false; }
  return { ok: true, party: { code: p.code, name: p.name, type: p.type, phone: p.phone || null }, kinds: KINDS, party_kinds: PARTY_KINDS, can_approve: canApprove, docs: rows.map(decorate) };
}

// رفع مستند من ديزل على العميل
function upload({ u, body }) {
  opsOnly(u);
  const b = body || {};
  const p = partyRow(b.party || b.party_code);
  const name = path.basename(String(b.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150);
  const ext = path.extname(name).toLowerCase();
  if (!name || !TYPE_EXT[ext]) throw err(400, 'نوع الملف غير مسموح. المسموح: JPG / PNG / WEBP / HEIC / PDF', 'FILE_TYPE_NOT_ALLOWED');
  const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw err(400, 'الملف فارغ.', 'FILE_EMPTY');
  if (buf.length > MAX_BYTES) throw err(400, 'الحد الأقصى للمستند ٨ ميجابايت — الملف ده ' + (buf.length / 1048576).toFixed(1) + ' ميجا.', 'FILE_TOO_BIG');
  const kind = String(b.kind || '').trim();
  if (KINDS.indexOf(kind) < 0) throw err(400, 'نوع المستند غير معروف: «' + kind + '». اختار من القايمة.', 'KIND_NOT_ALLOWED');
  const _exp = String(b.expiry || '').trim().slice(0, 10);
  const expiry = /^\d{4}-\d{2}-\d{2}$/.test(_exp) ? _exp : null;
  const note = String(b.note || '').trim().slice(0, 300);
  const stored = crypto.randomBytes(16).toString('hex') + ext;
  const dir = filesDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, stored), buf, { mode: 0o600 });
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  // أوراق الطرف بتترفع «مستنية مراجعة» — الاعتماد مش من نفس اللي رفعها (docscore.approve)
  const _isPartyDoc = PARTY_KINDS.indexOf(kind) >= 0;
  const _review = _isPartyDoc ? '' : APPROVED;
  const _reviewBy = _isPartyDoc ? null : String(u.username || '');
  const _reviewAt = _isPartyDoc ? null : D.now();
  const id = Number(D.withTest(() => D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,sha256,review,review_by,review_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('parties', String(p.code), kind, name, TYPE_EXT[ext], buf.length, stored, note, D.now(), String(u.username || ''), SOURCE, sha, _review, _reviewBy, _reviewAt)).lastInsertRowid);
  try { D.audit(String(u.username || ''), 'client_doc_upload', 'attachments', String(id), { party: p.code, kind, name, expiry, sha256: sha }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  const row = D.withTest(() => D.db.prepare('SELECT id, kind, name, note, expiry, created_at, created_by, size, mime FROM attachments WHERE id=?').get(id));
  return { ok: true, party: { code: p.code, name: p.name }, doc: decorate(row || {}), needs_review: _isPartyDoc, message: _isPartyDoc ? 'الورقة اترفعت على الطرف — مستنية اعتماد من الإدارة/التشغيل قبل ما تسعّر.' : 'المستند اترفع على العميل وبيظهر في «مستنداتي» عنده.' };
}

// حذف مستند رفعه التشغيل (خطأ رفع) — بيتسجل، والملف بيتشال
function remove({ u, id }) {
  opsOnly(u);
  const a = D.withTest(() => D.db.prepare('SELECT * FROM attachments WHERE id=?').get(Number(id)));
  if (!a || String(a.source || '') !== SOURCE) throw err(404, 'المستند غير موجود في مستندات ديزل على العملاء.', 'NOT_FOUND');
  D.withTest(() => D.db.prepare('DELETE FROM attachments WHERE id=?').run(Number(id)));
  try { fs.unlinkSync(path.join(filesDir(), path.basename(String(a.stored || '')))); } catch (e) { }
  try { D.audit(String(u.username || ''), 'client_doc_delete', 'attachments', String(a.id), { party: a.ref_code, kind: a.kind, name: a.name }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return { ok: true, id: Number(id) };
}

// تنزيل الملف: التشغيل بيشوف الكل، والعميل بيشوف اللي على طرفه بس
function file({ u, id }) {
  const a = D.withTest(() => D.db.prepare('SELECT * FROM attachments WHERE id=?').get(Number(id)));
  if (!a) throw err(404, 'المستند غير موجود.', 'NOT_FOUND');
  const isOps = canOps(u);
  const mine = !!u && String(u.party || '') && String(u.party) === String(a.ref_code) && String(a.entity) === 'parties';
  if (!isOps && !mine) throw err(403, 'المستند ده مش على حسابك.', 'NOT_YOURS');
  const full = path.join(filesDir(), path.basename(String(a.stored || '')));
  if (!fs.existsSync(full)) throw err(404, 'الملف غير موجود على الخادم.', 'FILE_MISSING');
  return { ok: true, path: full, stored: a.stored, name: a.name || 'doc', mime: a.mime || 'application/octet-stream' };
}

module.exports = { KINDS, PARTY_KINDS, ROLES, SOURCE, MAX_BYTES, canOps, searchParties, list, upload, remove, file };
