'use strict';
// شاشة اعتماد صور الوجه (قرار محمد 2026-12-08 عبر Main): صورة مرجعية واحدة لكل سواق، بتتخزن في مستودع المستندات،
// وجدول السواق بيمسك رقم المستند (face_ref_doc) ومين اعتمد وامتى (face_ref_approved) وسبب الرفض (face_ref_note).
// الصورة نفسها مش بتتخزن على جدول السواق، ومفيش مطابقة آلية (faceMatch مؤجلة).
const D = require('./db');
try {
  const cols = new Set(D.db.prepare('PRAGMA table_info(drivers)').all().map((r) => r.name));
  if (!cols.has('face_ref_note')) D.db.exec('ALTER TABLE drivers ADD COLUMN face_ref_note TEXT');
} catch (e) { /* أول تشغيل */ }

const SEE = ['admin', 'executive', 'data', 'operations'];
const ADD = ['admin', 'executive', 'data'];   // تسجيل/استبدال الصورة
const today = () => require('./dzday').today();   // 2026-12-18: يوم القاهرة (dzday)
const stateOf = (r) => (!String(r.face_ref_doc || '').trim() ? 'none' : !String(r.face_ref_approved || '').trim() ? 'pending' : 'approved');

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'face-approvals') return false;
  if (!SEE.includes(u.role)) throw forbid('شاشة اعتماد صور الوجه للإدارة والأسطول');
  if (method === 'GET' && !p[1]) {
    const st = String(url.searchParams.get('st') || '');
    const rows = D.db.prepare('SELECT code,name,phone,status,license_exp,national_id,face_ref_doc,face_ref_approved,face_ref_note FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND COALESCE(is_archived,0)=0 ORDER BY name').all()
      .map((r) => Object.assign({}, r, { state: stateOf(r) }));
    const counts = { all: rows.length, none: rows.filter((r) => r.state === 'none').length, pending: rows.filter((r) => r.state === 'pending').length, approved: rows.filter((r) => r.state === 'approved').length };
    const out = st && counts[st] != null ? rows.filter((r) => r.state === st) : rows;
    // 2026-12-17 (أمر محمد عبر Main): البوابة بقت شغالة دايماً على مسار إسناد النقلات (assigngate) —
    // مفتاح drvgate_enabled بقى للعرض بس، فالشاشة ما تقولش «مقفولة» وهي شغالة.
    return send(res, 200, { rows: out, counts, gate: true, gate_switch: !!require('./drvgate').cfg().on, gate_note: 'شغالة دايماً على مسار إسناد النقلات (رخصة + رقم قومي + صورة وش) — مفتاح drvgate_enabled للعرض بس' }), true;
  }
  if (method === 'POST' && p[1] && p[2]) {
    const code = decodeURIComponent(p[1]); const act = String(p[2]);
    const d = D.db.prepare('SELECT * FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND code=?').get(code);
    if (!d) throw nf('السائق غير موجود');
    if (act === 'doc') {
      if (!ADD.includes(u.role)) throw forbid('تسجيل صورة الوجه للإدارة والأسطول');
      const b = await readBody(req); const doc = String((b && b.doc) || '').trim().slice(0, 120);
      if (!doc) throw bad('رقم مستند الصورة مطلوب — ارفع الصورة الأول');
      { let okDoc = true; try { okDoc = !!D.db.prepare('SELECT 1 FROM documents WHERE code=? AND deleted_at IS NULL').get(doc); } catch (e) { okDoc = true; } if (!okDoc) throw bad('رقم المستند غير موجود في مستودع المستندات: ' + doc); }   // الصورة لازم تكون في المستودع فعلاً
      D.db.prepare('UPDATE drivers SET face_ref_doc=?, face_ref_approved=NULL, face_ref_note=NULL WHERE code=?').run(doc, code);
      D.audit(u.username, 'face_doc', 'drivers', code, { doc }); D.bump();
      return send(res, 200, { ok: true, state: 'pending', doc }), true;
    }
    if (act === 'approve') {
      if (u.role !== 'admin') throw forbid('اعتماد صورة الوجه لمدير النظام فقط');
      if (!String(d.face_ref_doc || '').trim()) throw bad('مفيش صورة مسجلة للسواق ده — ارفع الصورة الأول');
      const by = (u.name || u.username) + ' — ' + today();
      D.db.prepare('UPDATE drivers SET face_ref_approved=?, face_ref_note=NULL WHERE code=?').run(by, code);
      D.audit(u.username, 'face_approve', 'drivers', code, { doc: d.face_ref_doc, by }); D.bump();
      return send(res, 200, { ok: true, state: 'approved', by }), true;
    }
    if (act === 'reject') {
      if (u.role !== 'admin') throw forbid('رفض صورة الوجه لمدير النظام فقط');
      if (!String(d.face_ref_doc || '').trim()) throw bad('مفيش صورة مسجلة للسواق ده — مفيش حاجة تترفض');
      const b = await readBody(req); const reason = String((b && b.reason) || '').trim().slice(0, 300);
      if (!reason) throw bad('اكتب سبب الرفض');
      const note = 'مرفوضة: ' + reason + ' — ' + (u.name || u.username) + ' ' + today();
      D.db.prepare('UPDATE drivers SET face_ref_approved=NULL, face_ref_note=? WHERE code=?').run(note, code);
      D.audit(u.username, 'face_reject', 'drivers', code, { reason, doc: d.face_ref_doc }); D.bump();
      return send(res, 200, { ok: true, state: 'pending', note }), true;
    }
    throw nf('إجراء غير معروف');
  }
  return false;
}
module.exports = { route, stateOf };
