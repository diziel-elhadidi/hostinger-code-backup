'use strict';
// h49: الأماكن (تحميل/تنزيل) + مستندات المكان
//   - المكان يتخزن مرة واحدة ويتستخدم في كل الشحنات بعده.
//   - وصف العنوان بالعربي إلزامي (الإحداثيات لوحدها مش كفاية).
//   - مستندات المكان: تصريح دخول / تفويض سيارة وسائق / متطلبات سلامة، بنوع ورقم وجهة مصدرة وتواريخ وملف.
//   - تحذيرات قبل التشغيل: مستند منتهي أو ناقص، أو شاحنة من غير مقطورة/سائق (بتظهر في شاشة الشحنة).
//   - canSeeOpDocs: مكان واحد لقرار مين يشوف مستندات الشحنة والمكان.
const fs = require('node:fs'); const path = require('node:path');
const D = require('./db'); const EX = require('./extras'); const K = require('./compute'); const M = require('./meta');

const READ = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
const WRITE = ['admin', 'executive', 'operations', 'data'];
const DEL = ['admin', 'executive'];
const KINDS = ['تحميل', 'تنزيل', 'تحميل وتنزيل'];
const DOC_KINDS = ['تصريح دخول', 'تفويض سيارة وسائق', 'متطلبات سلامة', 'أخرى'];
const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

const canRead = (u) => READ.includes(u.role);
const canWrite = (u) => WRITE.includes(u.role);

function nextCode() {
  const rows = D.db.prepare("SELECT code FROM places").all();
  let n = 0; for (const r of rows) { const m = /^PL-(\d+)$/.exec(String(r.code || '')); if (m) n = Math.max(n, +m[1]); }
  return 'PL-' + String(n + 1).padStart(3, '0');
}
const num = (v) => (v === null || v === undefined || v === '' ? null : (isFinite(+v) ? +v : null));
const dayOf = (v) => String(v || '').slice(0, 10);
function expiryOf(doc, today) {
  if (!doc.expires_at) return { state: 'غير محدد', days: null };
  const days = Math.round((Date.parse(dayOf(doc.expires_at)) - Date.parse(today)) / 86400000);
  return { state: days < 0 ? 'منتهي' : days <= 30 ? 'ينتهي قريباً' : 'ساري', days };
}

// كل مستندات مكان مع حالة الصلاحية
function docsOf(code, today) {
  const t = today || new Date().toISOString().slice(0, 10);
  return D.db.prepare('SELECT id, place, kind, number, issuer, issued_at, expires_at, name, mime, size, note, created_at, created_by FROM place_docs WHERE place=? ORDER BY id DESC').all(String(code || ''))
    .map(d => Object.assign(d, expiryOf(d, t)));
}
// مكان واحد مع مستنداته
function placeOf(code) { return D.db.prepare('SELECT * FROM places WHERE code=?').get(String(code || '')) || null; }

// تحذيرات مكان: مستند منتهي أو نوع مستند مطلوب ناقص
function placeWarnings(code, today) {
  const p = placeOf(code); if (!p) return [{ kind: 'place_missing', text: `المكان ${code} مش مسجل في الأماكن` }];
  const docs = docsOf(code, today); const out = [];
  const exp = docs.filter(d => d.state === 'منتهي');
  if (exp.length) out.push({ kind: 'place_doc_expired', place: code, text: `مستند منتهي في ${p.name || code}: ${exp.map(d => d.kind + (d.number ? ' ' + d.number : '')).join('، ')}` });
  const soon = docs.filter(d => d.state === 'ينتهي قريباً');
  if (soon.length) out.push({ kind: 'place_doc_soon', place: code, text: `مستند قرب ينتهي في ${p.name || code}: ${soon.map(d => d.kind + ' (' + d.days + ' يوم)').join('، ')}` });
  if (!docs.length) out.push({ kind: 'place_doc_none', place: code, text: `${p.name || code} مفيهوش أي مستندات مسجلة (تصاريح دخول/تفويض/سلامة)` });
  return out;
}

// تحذيرات التشغيل لعملية: المكانين + الشاحنة + السائق
function opWarnings(op, today) {
  if (!op) return [];
  const out = [];
  const truck = op.truck ? K.computeAll().maps.trk.get(op.truck) : null;
  if (op.truck && !op.trailer_code && !op.trailer) out.push({ kind: 'no_trailer', text: `الشاحنة ${truck ? truck.head_plate || truck.code : op.truck} من غير مقطورة` });
  if (!op.driver) out.push({ kind: 'no_driver', text: 'الشحنة من غير سائق' });
  if (op.driver) {
    const d = D.db.prepare('SELECT code, name, license_exp FROM drivers WHERE code=?').get(String(op.driver));
    if (d && d.license_exp && dayOf(d.license_exp) < (today || new Date().toISOString().slice(0, 10))) out.push({ kind: 'driver_license', text: `رخصة السائق ${d.name || d.code} منتهية (${dayOf(d.license_exp)})` });
    if (d && !d.license_exp) out.push({ kind: 'driver_license_none', text: `السائق ${d.name || d.code} من غير تاريخ انتهاء رخصة` });
  }
  const seen = new Set(); for (const code of [...new Set([op.from_place_id, op.to_place_id].filter(Boolean))]) for (const w of placeWarnings(code, today)) { const k = w.kind + '|' + w.text; if (!seen.has(k)) { seen.add(k); out.push(w); } }   // نفس المكان في التحميل والتنزيل = تحذير واحد
  return out;
}

// ===== الرؤية: مكان واحد لقرار مين يشوف مستندات الشحنة والمكان =====
// المكتب والإدارة دايماً. السواق والعميل/المورد بس طول ما العملية مفتوحة وهم معنيين بيها.
// بعد إقفال العملية: يرجع للصلاحيات العادية (السواق ما يفضلش شايف مستندات عميل تاني).
function canSeeOpDocs(u, op) {
  if (!u || !op) return false;
  if (['admin', 'executive', 'operations', 'accountant', 'data', 'sales'].includes(u.role)) return true;
  const open = ACTIVE_OPS.includes(op.status);
  if (!open) return false;
  if (u.role === 'driver') return String(op.driver || '') === String(u.party || '');
  if (u.role === 'portal') { const p = String(u.party || ''); return !!p && (String(op.client || '') === p || String(op.supplier || '') === p); }
  return false;
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'places') return false;
  if (!canRead(u)) throw forbid('الأماكن للتشغيل والإدارة');
  const today = new Date().toISOString().slice(0, 10);

  if (method === 'GET' && !p[1]) {
    const rows = D.db.prepare('SELECT * FROM places ORDER BY code').all().map(r => {
      const docs = docsOf(r.code, today);
      return Object.assign({}, r, { docs: docs.length, expired: docs.filter(d => d.state === 'منتهي').length, soon: docs.filter(d => d.state === 'ينتهي قريباً').length, docs_list: docs });
    });
    return send(res, 200, { rows, kinds: KINDS, doc_kinds: DOC_KINDS }), true;
  }
  if (method === 'GET' && p[1] && p[2] === 'docs' && p[3] && p[4] === 'file') {   // /places/CODE/docs/ID/file
    const d = D.db.prepare('SELECT * FROM place_docs WHERE id=? AND place=?').get(+p[3], String(p[1])); if (!d) throw nf('المستند غير موجود');
    EX.sendStored(res, url, d.stored, d.name || 'file', nf); return true;
  }
  if (method === 'GET' && p[1] === 'warnings') {   // /places/warnings?op=OP-CODE
    const code = String(url.searchParams.get('op') || ''); const op = K.computeAll().R.operations.find(o => o.code === code);
    return send(res, 200, { warnings: opWarnings(op, today), from: op ? op.from_place_id || '' : '', to: op ? op.to_place_id || '' : '' }), true;
  }
  if (method === 'GET' && p[1]) {   // /places/CODE
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    return send(res, 200, Object.assign({}, r, { docs_list: docsOf(r.code, today), doc_kinds: DOC_KINDS })), true;
  }

  const body = method === 'POST' ? await readBody(req, 12e6) : {};
  if (method === 'POST' && !p[1]) {   // إضافة مكان
    if (!canWrite(u)) throw forbid('إضافة الأماكن للتشغيل والإدارة');
    const name = String(body.name || '').trim().slice(0, 120), desc = String(body.addr_desc || '').trim().slice(0, 600);
    if (!name) throw bad('اسم المكان مطلوب');
    if (!desc) throw bad('وصف العنوان بالعربي إلزامي — الإحداثيات لوحدها مش كفاية. اكتب علامة واضحة توصل المكان.');
    const lat = num(body.lat), lng = num(body.lng);
    if (lat != null && (lat < -90 || lat > 90)) throw bad('خط العرض غلط');
    if (lng != null && (lng < -180 || lng > 180)) throw bad('خط الطول غلط');
    // p54h49: نفس الاسم + نفس النقطة = مكان مكرر — نمنعه ونقول للمستخدم يعدّل الموجود
    if (lat != null && lng != null) { const n = name.replace(/\s+/g, ' ').trim(); const same = D.db.prepare('SELECT code, name, lat, lng FROM places').all().find(p => String(p.name || '').replace(/\s+/g, ' ').trim() === n && Math.abs((+p.lat || 0) - lat) < 0.00005 && Math.abs((+p.lng || 0) - lng) < 0.00005);
      if (same) throw bad(`المكان ده مسجل بالفعل (${same.code}) بنفس الاسم والنقطة. عدّله بدل ما تضيفه تاني.`); }
    const kind = KINDS.includes(body.kind) ? body.kind : 'تحميل';
    const code = nextCode(); const now = D.now();
    D.db.prepare('INSERT INTO places (code,name,kind,lat,lng,addr_desc,contact_name,contact_phone,work_hours,notes,active,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, name, kind, lat, lng, desc, String(body.contact_name || '').slice(0, 80), String(body.contact_phone || '').slice(0, 30), String(body.work_hours || '').slice(0, 120), String(body.notes || '').slice(0, 400), 1, now, u.username);
    D.audit(u.username, 'place_create', 'places', code, { name });
    return send(res, 200, { ok: true, code }), true;
  }
  if (method === 'POST' && p[1] === 'link-op') {   // ربط مكانين بشحنة (من شاشة الشحنة)
    if (!canWrite(u)) throw forbid('ربط الأماكن بالشحنة للتشغيل والإدارة');
    const code = String(body.op || '').trim(); const op = K.computeAll().R.operations.find(o => o.code === code);
    if (!op) throw nf('الشحنة غير موجودة');
    const from = body.from === undefined ? op.from_place_id : (String(body.from || '') || null);
    const to = body.to === undefined ? op.to_place_id : (String(body.to || '') || null);
    for (const c of [from, to].filter(Boolean)) if (!placeOf(c)) throw bad('المكان ' + c + ' مش مسجل في الأماكن');
    // تغيير مكان التحميل أو التعتيق بيغيّر بروفايل العطلة: العطلة بالساعات المعتمدة ترجع للاعتماد
    const reopen = K.detHoursRec(op) && op.det_review === 'معتمدة' && ((from || null) !== (op.from_place_id || null) || (to || null) !== (op.to_place_id || null));
    D.tx(() => { D.db.prepare('UPDATE operations SET from_place_id=?, to_place_id=?, updated_at=?, updated_by=? WHERE code=?').run(from, to, D.now(), u.username, code);
      if (reopen) { D.db.prepare("UPDATE operations SET det_review='بانتظار الاعتماد', det_review_by=NULL, det_review_at=NULL, det_hours_amt=NULL, det_hours_c_amt=NULL, det_hours_nights=NULL, det_hours_cfg=NULL, det_hours_s_cur=NULL, det_hours_c_cur=NULL, det_client=NULL, det_client_by=NULL, det_client_at=NULL, det_client_note=NULL WHERE code=?").run(code); D.audit(u.username, 'detention_reopen', 'operations', code, { changed: { from_place_id: { from: op.from_place_id || null, to: from }, to_place_id: { from: op.to_place_id || null, to } }, amount_was: op.det_hours_amt ?? null }); }
      D.audit(u.username, 'op_places_link', 'operations', code, { from, to }); }); D.bump();
    return send(res, 200, { ok: true, warnings: opWarnings(Object.assign({}, op, { from_place_id: from, to_place_id: to }), today) }), true;
  }
  // بروفايل عطلة المكان: سماح وشرايح وبيات وبنود وعملة (المكان الدولي بعملته). null = يرجع للبروفايل المحلي الافتراضي.
  // تعديله ما يغيّرش العطلات المعتمدة قبل كده (مبلغها متثبّت على النقلة)
  if (method === 'POST' && p[1] && p[2] === 'det-profile') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid('بروفايل العطلة للإدارة بس'); const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const pr = body.profile == null ? null : body.profile; if (pr) { const err = M.detProfileError(pr, (D.getSettings().lists || {}).currencies || []); if (err) throw bad('بروفايل العطلة: ' + err); }
    const old = D.db.prepare('SELECT det_profile FROM places WHERE code=?').get(r.code).det_profile; const v = pr ? JSON.stringify(M.detProfileClean(pr)) : null;
    D.db.prepare('UPDATE places SET det_profile=?, updated_at=?, updated_by=? WHERE code=?').run(v, D.now(), u.username, r.code); D.audit(u.username, 'det_profile_place', 'places', r.code, { from: old ? JSON.parse(old) : null, to: v ? JSON.parse(v) : null }); D.bump();
    return send(res, 200, { ok: true, profile: v ? JSON.parse(v) : null }), true;
  }
  if (method === 'POST' && p[1] && !p[2]) {   // تعديل مكان
    if (!canWrite(u)) throw forbid('تعديل الأماكن للتشغيل والإدارة');
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const name = body.name === undefined ? r.name : String(body.name || '').trim().slice(0, 120);
    const desc = body.addr_desc === undefined ? r.addr_desc : String(body.addr_desc || '').trim().slice(0, 600);
    if (!name) throw bad('اسم المكان مطلوب');
    if (!desc) throw bad('وصف العنوان بالعربي إلزامي — الإمكان مايتحفظش من غير وصف');
    D.db.prepare('UPDATE places SET name=?, kind=?, lat=?, lng=?, addr_desc=?, contact_name=?, contact_phone=?, work_hours=?, notes=?, active=?, updated_at=?, updated_by=? WHERE code=?')
      .run(name, KINDS.includes(body.kind) ? body.kind : r.kind, body.lat === undefined ? r.lat : num(body.lat), body.lng === undefined ? r.lng : num(body.lng), desc,
        body.contact_name === undefined ? r.contact_name : String(body.contact_name || '').slice(0, 80), body.contact_phone === undefined ? r.contact_phone : String(body.contact_phone || '').slice(0, 30),
        body.work_hours === undefined ? r.work_hours : String(body.work_hours || '').slice(0, 120), body.notes === undefined ? r.notes : String(body.notes || '').slice(0, 400),
        body.active === undefined ? r.active : (body.active ? 1 : 0), D.now(), u.username, r.code);
    D.audit(u.username, 'place_update', 'places', r.code, { name });
    return send(res, 200, { ok: true }), true;
  }
  if (method === 'POST' && p[2] === 'docs' && !p[3]) {   // إضافة مستند مكان
    if (!canWrite(u)) throw forbid('مستندات المكان للتشغيل والإدارة');
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const kind = DOC_KINDS.includes(body.kind) ? body.kind : 'أخرى';
    if (!body.data) throw bad('الملف مطلوب');
    const up = EX.storeUpload(body.name, body.data, bad);
    const ins = D.db.prepare('INSERT INTO place_docs (place,kind,number,issuer,issued_at,expires_at,name,mime,size,stored,note,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.code, kind, String(body.number || '').slice(0, 80), String(body.issuer || '').slice(0, 120), dayOf(body.issued_at) || null, dayOf(body.expires_at) || null, up.name, up.mime, up.size, up.stored, String(body.note || '').slice(0, 300), D.now(), u.username);
    D.audit(u.username, 'place_doc_add', 'places', r.code, { kind, number: String(body.number || ''), expires: dayOf(body.expires_at) || null });
    return send(res, 200, { ok: true, id: Number(ins.lastInsertRowid) }), true;
  }
  if (method === 'POST' && p[2] === 'docs' && p[3] && p[4] === 'del') {   // حذف مستند
    if (!DEL.includes(u.role)) throw forbid('حذف مستندات المكان للإدارة');
    const d = D.db.prepare('SELECT * FROM place_docs WHERE id=? AND place=?').get(+p[3], String(p[1])); if (!d) throw nf('المستند غير موجود');
    EX.removeStored(d.stored); D.db.prepare('DELETE FROM place_docs WHERE id=?').run(d.id);
    D.audit(u.username, 'place_doc_del', 'places', d.place, { kind: d.kind, number: d.number || '' });
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}

module.exports = { route, canSeeOpDocs, opWarnings, placeWarnings, docsOf, placeOf, DOC_KINDS, KINDS };
