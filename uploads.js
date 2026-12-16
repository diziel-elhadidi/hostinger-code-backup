'use strict';
// uploads.js — 2026-12-15 (طلب تطبيق الشريك): عقد الرفع الموحّد.
// • بصمة sha256 لكل ملف مرفوع، متخزنة مع الصف، وبترجع في الرد.
// • تحقق قبل الرفع: "الصورة دي موجودة؟" — عشان طابور الرفع مايرفعش حاجة موجودة.
// • منع التكرار: نفس البصمة لنفس المالك = نفس الصف (مفيش نسخة تانية).
const crypto = require('node:crypto');
const D = require('./db');
let ready = false;
function ensure() {
  if (ready) return;
  for (const t of ['attachments', 'trip_chat_files']) {
    try { const c = new Set(D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name)); if (!c.has('sha256')) D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN sha256 TEXT'); } catch (e) {}
  }
  try { D.db.exec('CREATE TABLE IF NOT EXISTS upload_hashes (sha256 TEXT NOT NULL, owner TEXT NOT NULL, entity TEXT, ref_code TEXT, attachment_id INTEGER, at TEXT NOT NULL, PRIMARY KEY(sha256, owner))'); } catch (e) {}
  ready = true;
}
const hashOfB64 = (data) => { try { const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64'); return buf.length ? crypto.createHash('sha256').update(buf).digest('hex') : null; } catch (e) { return null; } };
function findByHash(sha, owner) {
  if (!sha || !owner) return null;
  ensure();
  try { return D.db.prepare('SELECT * FROM upload_hashes WHERE sha256=? AND owner=?').get(String(sha), String(owner)) || null; } catch (e) { return null; }
}
// 2026-12-15 (عيب: ٣ نسخ من نفس الصورة في نفس الثانية): الفحص-ثم-الكتابة مش ذرّي.
// claim بتحجز البصمة قبل الحفظ بمفتاح أساسي (sha256, owner) — أول طلب بيكسب، والتاني بياخد قيد فريد.
function claim(sha, owner, entity, ref) {
  if (!sha || !owner) return true;
  ensure();
  try { D.db.prepare('INSERT INTO upload_hashes(sha256,owner,entity,ref_code,attachment_id,at) VALUES(?,?,?,?,NULL,?)').run(String(sha), String(owner), entity || null, ref || null, D.now()); return true; }
  catch (e) { return false; }
}
// لو الرفع فشل بعد الحجز، الحجز بيترجع عشان إعادة المحاولة تشتغل
function release(sha, owner) {
  if (!sha || !owner) return;
  ensure();
  try { D.db.prepare('DELETE FROM upload_hashes WHERE sha256=? AND owner=? AND attachment_id IS NULL').run(String(sha), String(owner)); } catch (e) {}
}
function remember(sha, owner, entity, ref, id) {
  if (!sha || !owner) return;
  ensure();
  try { D.db.prepare('INSERT OR REPLACE INTO upload_hashes(sha256,owner,entity,ref_code,attachment_id,at) VALUES(?,?,?,?,?,?)').run(String(sha), String(owner), entity || null, ref || null, id || null, D.now()); } catch (e) {}
}
// 2026-12-15 (طلب تطبيق الشريك): قيم kind المسموحة لكل مسار — من نفس مصدر الكود
// 2026-12-15 (قرار محمد): مرادفات نوع المرفق تتطبّع لقيمة واحدة — والنوع الغلط 400 مش «أخرى»
const CANON = {
  'رخصة العربية': 'رخصة عربية', 'رخصة عربية': 'رخصة عربية',
  'رخصة القيادة': 'رخصة قيادة', 'رخصة قيادة': 'رخصة قيادة',
  'رخصة المقطورة': 'رخصة مقطورة', 'رخصة مقطورة': 'رخصة مقطورة',
  'صورة الرقم القومي': 'بطاقة الرقم القومي', 'الرقم القومي': 'بطاقة الرقم القومي', 'بطاقة الرقم القومي': 'بطاقة الرقم القومي',
  'ترخيص': 'رخصة عربية',
};
function canonKind(kind, allowed) {
  const raw = String(kind == null ? '' : kind).trim();
  const k = CANON[raw] || raw;
  if (!allowed || !allowed.length) return k;
  return allowed.includes(k) ? k : null;
}
function kinds() {
  let D_ = [];
  try { const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'driver.js'), 'utf8'); const m = src.match(/const OPT_DOCS = \[([^\]]+)\]/); if (m) D_ = m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean); } catch (e) {}
  let ATT = [];
  try { ATT = (require('./meta').FIXED || {}).attach_kinds || []; } catch (e) {}
  const driver = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'صورة'].concat(D_);
  const trip = ['مصروفات طريق', 'صورة', 'بوليصة شحن', 'إثبات تسليم (POD)'];
  return {
    '/api/driver/profile-docs': { accepted: driver, en: { 'رخصة قيادة': 'Driving licence', 'بطاقة / سجل تجاري': 'ID / commercial register', 'صورة': 'Photo', 'شهادة تحليل مخدرات': 'Drug test certificate', 'فيش جنائي': 'Criminal record', 'تصريح دخول': 'Entry permit', 'تأشيرة': 'Visa' }, unknown: 'KIND_NOT_ALLOWED (400)' },
    '/api/driver/docs': { accepted: trip, en: { 'مصروفات طريق': 'Road expenses', 'صورة': 'Photo', 'بوليصة شحن': 'Waybill', 'إثبات تسليم (POD)': 'Proof of delivery (POD)' }, unknown: 'KIND_NOT_ALLOWED (400)' },
    '/api/portal/docs': { accepted: ['صورة', 'أخرى'], note: 'صور الطلب/النقلة من تطبيق العميل — القيمة الافتراضية أخرى', unknown: 'other (fallback, no error)' },
    '/api/attachments': { accepted: ATT, note: 'المرفقات العامة: رخصة عربية / رخصة مقطورة / التأمين / بطاقة الرقم القومي — على العربية (entity=trucks) والسواق (entity=drivers)', unknown: "أخرى (fallback — مفيش 400)" },
    '/api/chat/<op>/img': { accepted: [], note: 'chat photos have no kind', unknown: 'n/a' },
  };
}
function limits() { try { return require('./imgsrc').limits(); } catch (e) { return { evMb: 2, evPx: 2000, chatMb: 2, chatPx: 2000 }; } }
async function route({ req, res, p, method, u, send, readBody, bad }) {
  if (p[0] !== 'uploads') return false;
  ensure();
  if (method === 'GET' && p[1] === 'limits') {
    const L = limits();
    const K = kinds();
    return send(res, 200, {
      transport: 'json-base64', field: 'data', name_field: 'name',
      max_mb: L.evMb, max_px: L.evPx, chat_max_mb: L.chatMb, chat_max_px: L.chatPx,
      body_limit_mb: 12, types: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'pdf'],
      hash: 'sha256', hash_of: 'decoded_bytes',
      resume: false, idempotency: 'Idempotency-Key header',
      kinds: K,
    }), true;
  }
  if (method === 'POST' && p[1] === 'check') {
    const b = (await readBody(req, 2000)) || {};
    const sha = String(b.sha256 || b.hash || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha)) throw bad('ابعت البصمة sha256 (64 حرف hex) في sha256 أو hash.');
    const owner = String(u.party || u.username || '');
    const hit = findByHash(sha, owner);
    return send(res, 200, { exists: !!hit, sha256: sha, attachment_id: hit ? hit.attachment_id : null, entity: hit ? hit.entity : null, ref_code: hit ? hit.ref_code : null, at: hit ? hit.at : null }), true;
  }
  return false;
}
// فحص الامتداد قبل أي حاجة تانية (التحقق بالبصمة مش لازم يعدّي ملف نوعه غلط)
function checkExt(rawName, allowed, bad) {
  const name = String(rawName || '');
  const ext = (name.slice(name.lastIndexOf('.')) || '').toLowerCase();
  if (!allowed.includes(ext)) {
    const e = bad('نوع الملف غير مسموح. المسموح: ' + allowed.join(' / '));
    e.code = 'FILE_TYPE_NOT_ALLOWED'; e.en = 'File type not allowed. Allowed: ' + allowed.join(' / ');
    throw e;
  }
  return ext;
}
module.exports = { ensure, hashOfB64, findByHash, remember, limits, route, checkExt, canonKind, CANON, claim, release };
