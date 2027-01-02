'use strict';
// شاشة اعتماد صور الوجه (قرار محمد 2026-12-08 عبر Main): صورة مرجعية واحدة لكل سواق، بتتخزن في مستودع المستندات،
// وجدول السواق بيمسك رقم المستند (face_ref_doc) ومين اعتمد وامتى (face_ref_approved) وسبب الرفض (face_ref_note).
// الصورة نفسها لا تُخزن على جدول السواق، ولا مطابقة آلية (faceMatch مؤجلة).
const D = require('./db');
try {
  const cols = new Set(D.db.prepare('PRAGMA table_info(drivers)').all().map((r) => r.name));
  if (!cols.has('face_ref_note')) D.db.exec('ALTER TABLE drivers ADD COLUMN face_ref_note TEXT');
} catch (e) { /* أول تشغيل */ }

const SEE = ['admin', 'executive', 'data', 'operations', 'ops_mgr'];   // OPS-MGR-DRIVER-FILE (٢ يناير ٢٠٢٧): مدير التشغيل يفتح الشاشة ويسجّل الصورة — الاعتماد أدمن بس
const ADD = ['admin', 'executive', 'data', 'ops_mgr'];   // تسجيل/استبدال الصورة   // OPS-MGR-DRIVER-FILE: مدير التشغيل يسجّل الصورة (إدخال) — الاعتماد تحت، أدمن بس
const today = () => require('./dzday').today();   // 2026-12-18: يوم القاهرة (dzday)
const stateOf = (r) => (!String(r.face_ref_doc || '').trim() ? 'none' : !String(r.face_ref_approved || '').trim() ? 'pending' : 'approved');

// FACE-REF-NOT-LINKED: صورة الوجه المعتمدة من «مستندات السواق» ماكانتش بتربط بصف السواق
// (drivers.face_ref_doc / face_ref_approved)، فبوابة الوجه ونسبة التوثيق بيقولوا «مفيش صورة»
// وهي معتمدة فعلًا. الدالة دي بتزامن الصف من المرفق المعتمد — عيب ربط مش امتثال.
function linkApprovedFaces() {
  let n = 0;
  try {
    const rows = D.db.prepare(
      "SELECT a.ref_code AS code, a.id AS id, a.review_by AS review_by, a.review_at AS review_at " +
      "FROM attachments a JOIN drivers d ON d.code = a.ref_code " +
      "WHERE a.entity='drivers' AND a.kind IN ('صورة','صورة وجه','وش') AND COALESCE(a.review,'')='معتمد' " +
      "AND (d.face_ref_doc IS NULL OR TRIM(d.face_ref_doc)='' OR d.face_ref_approved IS NULL OR TRIM(d.face_ref_approved)='') " +
      "GROUP BY a.ref_code"
    ).all();
    for (const r of rows) {
      const by = 'اعتماد من مستندات السواق — ' + String(r.review_by || 'admin') + ' ' + String(r.review_at || '').slice(0, 10);
      D.db.prepare("UPDATE drivers SET face_ref_doc=?, face_ref_approved=COALESCE(NULLIF(TRIM(face_ref_approved),''), ?) WHERE code=?").run(String(r.id), by, r.code);
      try { D.audit('system', 'face_ref_linked', 'drivers', r.code, { attachment_id: r.id, by: by }); } catch (e) {}
      n++;
    }
  } catch (e) { return 0; }
  return n;
}

// OPS-MGR-DRIVER-FILE: «مدير التشغيل» = operations + lead بعد التطبيع — القايمة بتسمّيه ops_mgr
const _hasRole = (list, u) => { if (!u) return false; const R = require('./roles'); const n = R.normalizeRole(u.role); const lead = !!(u.lead || n.lead); const leadKey = Object.keys(R.LEAD || {}).find((k) => R.LEAD[k] === n.role) || null; return list.includes(u.role) || list.includes(n.role) || !!(lead && leadKey && list.includes(leadKey)); };

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'face-approvals') return false;
  if (!_hasRole(SEE, u)) throw forbid('شاشة اعتماد صور الوجه للإدارة والأسطول');
  if (method === 'GET' && !p[1]) {
    try { linkApprovedFaces(); } catch (e) {}   // FACE-REF-NOT-LINKED: مصالحة الربط قبل العرض
    const st = String(url.searchParams.get('st') || '');
    const rows = D.db.prepare('SELECT code,name,phone,status,license_exp,national_id,face_ref_doc,face_ref_approved,face_ref_note FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND COALESCE(is_archived,0)=0 ORDER BY name').all()
      .map((r) => Object.assign({}, r, { national_id: require('./nidguard').forDisplay(r.national_id, u), state: stateOf(r) }));   // NATIONAL-ID-EXPOSURE: الشاشة دي مفتوحة للتشغيل والبيانات — الرقم الكامل لصاحب الصلاحية بس
    const counts = { all: rows.length, none: rows.filter((r) => r.state === 'none').length, pending: rows.filter((r) => r.state === 'pending').length, approved: rows.filter((r) => r.state === 'approved').length };
    const out = st && counts[st] != null ? rows.filter((r) => r.state === st) : rows;
    // 2026-12-17 (أمر محمد عبر Main): البوابة بقت شغالة دايماً على مسار إسناد النقلات (assigngate) —
    // مفتاح drvgate_enabled بقى للعرض بس، فالشاشة ما تقولش «مقفولة» وهي شغالة.
    return send(res, 200, { rows: out, counts, gate: true, gate_switch: !!require('./drvgate').cfg().on, gate_note: 'شغالة دايماً على مسار إسناد النقلات (رخصة + رقم قومي + صورة وجه) — مفتاح drvgate_enabled للعرض بس' }), true;
  }
  if (method === 'POST' && p[1] && p[2]) {
    const code = decodeURIComponent(p[1]); const act = String(p[2]);
    const d = D.db.prepare('SELECT * FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND code=?').get(code);
    if (!d) throw nf('السائق غير موجود');
    if (act === 'doc') {
      if (!_hasRole(ADD, u)) throw forbid('تسجيل صورة الوجه للإدارة والأسطول');
      const b = await readBody(req); const doc = String((b && b.doc) || '').trim().slice(0, 120);
      if (!doc) throw bad('رقم مستند الصورة مطلوب — ارفع الصورة الأول');
      // 2026-12-22 (أمر main): الحارس بيفشل مقفول — أي خطأ في الاستعلام = «مش موجود»، مش «مقبول».
      if (!require('./docref').docRefExists(doc)) throw bad('رقم المستند غير موجود في مستودع المستندات: ' + doc);
      D.db.prepare('UPDATE drivers SET face_ref_doc=?, face_ref_approved=NULL, face_ref_note=NULL WHERE code=?').run(doc, code);
      D.audit(u.username, 'face_doc', 'drivers', code, { doc }); D.bump();
      return send(res, 200, { ok: true, state: 'pending', doc }), true;
    }
    if (act === 'approve') {
      if (u.role !== 'admin') throw forbid('اعتماد صورة الوجه لمدير النظام فقط');
      if (!String(d.face_ref_doc || '').trim()) throw bad('لا صورة مسجلة لهذا السواق — ارفع الصورة أولًا');
      const by = (u.name || u.username) + ' — ' + today();
      D.db.prepare('UPDATE drivers SET face_ref_approved=?, face_ref_note=NULL WHERE code=?').run(by, code);
      D.audit(u.username, 'face_approve', 'drivers', code, { doc: d.face_ref_doc, by }); D.bump();
      return send(res, 200, { ok: true, state: 'approved', by }), true;
    }
    if (act === 'reject') {
      if (u.role !== 'admin') throw forbid('رفض صورة الوجه لمدير النظام فقط');
      if (!String(d.face_ref_doc || '').trim()) throw bad('لا صورة مسجلة لهذا السواق — لا شيء يُرفض');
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
module.exports = { route, stateOf, linkApprovedFaces };
