'use strict';
// 2026-12-15 (قرار main): إدخال بيانات الرخصة — فردي وجماعي، والحد القانوني المتوقع جنب الحقول،
// وسجل مين أدخل ومين اعتمد وامتى. الكتابة على trucks بس: type / gross_kg / empty_kg / axles / axle_config.
// الاعتماد مش شرط للحفظ (المسودة مسموحة)، بس الحاسبة بتفضل مقفولة لحد ما docsgate يقول doc_ok.

const D = require('./db');
const ID = require('./identity');
const M = require('./meta');

const ENTER_ROLES = ['admin', 'executive', 'operations'];   // M28 (قرار محمد): مسؤول البيانات قراءة وتصدير بس — مفيش إدخال/استيراد تراخيص
// 2026-12-17 (قرار محمد): مدير التشغيل (ops_mgr بيتحوّل لـoperations جوه الجلسة) يعتمد في الطابور. ops_mgr مش بيتضاف بالاسم لأنه مش بيوصل للسيرفر كده.
const APPROVE_ROLES = ['admin', 'executive', 'operations'];
// 2026-12-17 (قرار محمد): الرفض لازم سبب من قايمة — مش «مرفوض» صامت، وإعادة الرفع مسموحة دايماً.
const REJECT_REASONS = ['صورة غير واضحة', 'بيانات الرخصة مش مطابقة', 'الرخصة منتهية', 'التأمين منتهي', 'صورة الوش مش واضحة', 'مستند ناقص'];

function lists() {
  try { const S = D.getSettings() || {}; return S.lists || M.DEFAULT_LISTS || {}; } catch (e) { return M.DEFAULT_LISTS || {}; }
}
function types() { return lists().truck_types || []; }
function specOf(type) {
  try { return (M.truckSpecs(lists()) || {})[String(type || '').trim()] || null; } catch (e) { return null; }
}

// الحد القانوني المتوقع من النوع (ومنه المحاور) — بيتعرض جنب الحقول قبل الحفظ
function expectedLimit(type, axles) {
  const sp = specOf(type);
  const out = { type: String(type || '').trim(), axles: Number(axles) > 0 ? Number(axles) : (sp && Number(sp.axles) > 0 ? Number(sp.axles) : null), gross_kg: null, empty_kg: null, max_load_kg: null, source: null, needs_confirm: true };
  if (!sp) return out;
  if (Number(sp.gross_kg) > 0) { out.gross_kg = Number(sp.gross_kg); out.source = 'truck_type_spec'; }
  if (Number(sp.empty_kg) > 0) out.empty_kg = Number(sp.empty_kg);
  if (sp.max_load_kg != null) out.max_load_kg = Number(sp.max_load_kg);
  out.needs_confirm = sp.needs_confirm !== false;
  return out;
}

function rowOf(code) { try { return D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function rowByPlate(plate) {
  const k = ID.plateKey(plate);
  if (!k) return null;
  try {
    const all = D.db.prepare("SELECT code, head_plate FROM trucks WHERE COALESCE(is_archived,0)=0").all();
    const hits = all.filter((r) => ID.plateKey(r.head_plate) === k);
    return hits.length === 1 ? hits[0].code : hits.length > 1 ? 'AMBIGUOUS' : null;
  } catch (e) { return null; }
}

function validate(b) {
  const errs = [];
  const out = {};
  const T = types();
  if (b.type !== undefined && b.type !== null) {
    const t = String(b.type).trim();
    if (!t) errs.push('النوع مطلوب');
    else if (T.indexOf(t) < 0) errs.push('النوع «' + t + '» مش في قايمة الأنواع');
    else out.type = t;
  }
  const num = (k, ar) => {
    if (b[k] === undefined || b[k] === null || String(b[k]).trim() === '') return;
    const v = Number(b[k]);
    if (!isFinite(v) || v <= 0) { errs.push(ar + ' لازم رقم أكبر من صفر'); return; }
    out[k] = Math.round(v);
  };
  num('gross_kg', 'الوزن الإجمالي');
  num('empty_kg', 'الوزن الفارغ');
  if (b.axles !== undefined && b.axles !== null && String(b.axles).trim() !== '') {
    const v = Number(b.axles);
    if (!(v >= 1 && v <= 12)) errs.push('عدد المحاور لازم بين ١ و١٢');
    else out.axles = Math.round(v);
  }
  // 2026-12-16 (قرار محمد): انتهاء رخصة العربية — العمود trucks.license_exp نازل بترحيل، والشاشة دي هي اللي بتكتب فيه
  if (b.license_exp !== undefined && b.license_exp !== null && String(b.license_exp).trim() !== '') {
    const v = String(b.license_exp).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) errs.push('تاريخ انتهاء الرخصة لازم يكون YYYY-MM-DD');
    else out.license_exp = v;
  }
  if (out.gross_kg && out.empty_kg && out.empty_kg >= out.gross_kg) errs.push('الوزن الفارغ لازم أقل من الإجمالي');
  if (b.axle_config !== undefined && b.axle_config !== null) {
    const v = String(b.axle_config).trim();
    if (v) {
      const AX = require('./axleload');
      if (!AX.resolve(v)) errs.push('تركيبة المحاور «' + v + '» مش معروفة');
      else out.axle_config = v;
    }
  }
  return { errs: errs, patch: out };
}

function snapshot(t) {
  return { type: t.type || '', gross_kg: t.gross_kg == null ? null : Number(t.gross_kg), empty_kg: t.empty_kg == null ? null : Number(t.empty_kg), axles: t.axles == null ? null : Number(t.axles), axle_config: t.axle_config || '', license_exp: t.license_exp || null };
}

function warningsFor(patch, cur) {
  const exp = expectedLimit(patch.type || cur.type, patch.axles || cur.axles);
  const out = [];
  if (exp.gross_kg && patch.gross_kg && Math.abs(patch.gross_kg - exp.gross_kg) / exp.gross_kg > 0.15) out.push({ code: 'gross_vs_type', ar: 'الوزن الإجمالي بعيد عن المعتاد للنوع (' + exp.gross_kg + ' كجم) — راجع الرخصة', en: 'Gross weight differs from the type default (' + exp.gross_kg + ' kg), check the licence' });
  if (exp.empty_kg && patch.empty_kg && Math.abs(patch.empty_kg - exp.empty_kg) / exp.empty_kg > 0.25) out.push({ code: 'empty_vs_type', ar: 'الوزن الفارغ بعيد عن المعتاد للنوع (' + exp.empty_kg + ' كجم) — راجع الرخصة', en: 'Empty weight differs from the type default (' + exp.empty_kg + ' kg), check the licence' });
  if (exp.needs_confirm && exp.gross_kg) out.push({ code: 'type_needs_confirm', ar: 'الرقم القانوني للنوع ده لسه محتاج تأكيد', en: 'The legal figure for this type still needs confirmation' });
  return out;
}

// S20: مستند الرخصة مبيتحفظش من غير تاريخ انتهاء — صورة بلا تاريخ = استيراد صامت
function expiryProblem(row, truck) {
  const raw = String((row && row.head_exp) || '').slice(0, 10).trim();
  if (raw) return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? null : 'تاريخ انتهاء الرخصة لازم يكون بصيغة YYYY-MM-DD';
  const has = String((truck && truck.head_exp) || '').slice(0, 10).trim();
  return has ? null : 'تاريخ انتهاء الرخصة مطلوب مع مستند الرخصة (head_exp)';
}

function write(code, patch, u, source) {
  const now = new Date().toISOString();
  const sets = [];
  const vals = [];
  for (const k of ['type', 'gross_kg', 'empty_kg', 'axles', 'axle_config', 'license_exp']) if (patch[k] !== undefined) { sets.push(k + '=?'); vals.push(patch[k]); }
  if (!sets.length) return 0;
  sets.push('license_entered_by=?', 'license_entered_at=?', 'license_source=?', 'updated_at=?', 'updated_by=?');
  vals.push(u.username || 'system', now, source || 'manual', now, u.username || 'system');
  vals.push(code);
  const r = D.db.prepare('UPDATE trucks SET ' + sets.join(', ') + ' WHERE code=?').run(...vals);
  // 2026-12-15 (مراجعة main): من غير bump الحسابات بتفضل شايفة القيم القديمة
  D.bump();
  return r.changes;
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!u) return false;
  const role = String(u.role || '');

  // قايمة الانتظار: نفس قايمة النواقص + الحد المتوقع لكل عربية
  if (method === 'GET' && p[0] === 'trucks' && p[1] === 'license-queue') {
    if (ENTER_ROLES.indexOf(role) < 0 && role !== 'reviewer') throw forbid('الشاشة دي مش متاحة لنوع حسابك.');
    const DG = require('./docsgate');
    const dm = DG.loadAll();
    const rows = D.db.prepare("SELECT t.code, t.head_plate, t.owner1, t.owner_name, t.type, t.gross_kg, t.empty_kg, t.axles, t.axle_config, t.license_exp, t.license_approved_at, (SELECT count(*) FROM operations o WHERE o.truck=t.code AND COALESCE(o.is_test,0)=0) AS trips FROM trucks t WHERE COALESCE(t.is_archived,0)=0 AND COALESCE(t.is_test,0)=0").all();
    const pn = new Map();
    try { for (const x of D.db.prepare('SELECT code, name FROM parties').all()) pn.set(String(x.code), x.name || ''); } catch (e) { }
    const out = [];
    for (const t of rows) {
      const st = DG.stateFrom(dm.get(t.code) || [], t);
      if (st.status_code === 'doc_ok' && t.license_approved_at) continue;
      out.push({
        code: t.code, plate: t.head_plate || '', owner_code: t.owner1 || null,
        owner_name: t.owner1 ? (pn.get(String(t.owner1)) || '') : (t.owner_name || ''),
        trips: Number(t.trips || 0), status_code: st.status_code, status_label: st.label,
        missing_docs: st.missing_docs, missing_fields: st.missing_fields.map((f) => ({ k: f.k, label: { ar: f.ar, en: f.en } })),
        current: { type: t.type || '', gross_kg: t.gross_kg == null ? null : Number(t.gross_kg), empty_kg: t.empty_kg == null ? null : Number(t.empty_kg), axles: t.axles == null ? null : Number(t.axles), axle_config: t.axle_config || '', license_exp: t.license_exp || null },
        expected: expectedLimit(t.type, t.axles),
        approved: !!t.license_approved_at
      });
    }
    out.sort((a, b) => b.trips - a.trips || String(a.code).localeCompare(String(b.code)));
    return send(res, 200, { count: out.length, with_trips: out.filter((r) => r.trips > 0).length, rows: out }), true;
  }

  // إدخال بيانات رخصة عربية واحدة
  if (method === 'POST' && p[0] === 'trucks' && p[1] && p[2] === 'license' && !p[3]) {
    if (ENTER_ROLES.indexOf(role) < 0) throw forbid('إدخال بيانات الرخصة مش من صلاحيتك.');
    const t = rowOf(p[1]);
    if (!t) throw nf('العربية غير موجودة');
    const b = (await readBody(req)) || {};
    const v = validate(b);
    if (v.errs.length) throw bad(v.errs.join(' · '));
    if (!Object.keys(v.patch).length) throw bad('مفيش أي حقل بيتكتب');
    const before = snapshot(t);
    const changes = write(t.code, v.patch, u, b.source || 'manual');
    const after = snapshot(rowOf(t.code) || t);
    D.audit(u.username, 'truck_license_enter', 'trucks', t.code, { before: before, after: after, source: b.source || 'manual' });
    return send(res, 200, { ok: true, code: t.code, changes: changes, before: before, after: after, expected: expectedLimit(after.type, after.axles), warnings: warningsFor(v.patch, t) }), true;
  }

  // اعتماد بيانات الرخصة — لمحمد أو صلاحية محددة بس
  if (method === 'POST' && p[0] === 'trucks' && p[1] && p[2] === 'license' && p[3] === 'reject') {   // 2026-12-17 (قرار محمد): رفض بسبب مكتوب من قايمة
    const role = String(u.role || '');
    if (APPROVE_ROLES.indexOf(role) < 0) throw forbid('رفض الرخصة للأدمن والتنفيذي ومدير التشغيل بس.');
    const t = rowOf(p[1]); if (!t) throw nf('العربية مش موجودة');
    const b = (await readBody(req)) || {};
    const why = String(b.reason || '').trim();
    if (REJECT_REASONS.indexOf(why) < 0) throw bad('اختار سبب رفض من القايمة: ' + REJECT_REASONS.join(' · '));
    D.db.prepare('UPDATE trucks SET license_approved_by=NULL, license_approved_at=NULL, approval_note=?, updated_at=?, updated_by=? WHERE code=?').run(why, D.now(), u.username, t.code);
    try { D.bump(); } catch (e) {}
    require('./actionlog').log({ action: 'truck_license_reject', entity: 'trucks', entity_id: String(t.code), item_code: t.code, before: { approved_at: t.license_approved_at || null }, after: { reason: why }, detail: 'رفض بيانات الرخصة: ' + why, username: u.username, role: role, surface: 'staff' });
    D.audit(u.username, 'truck_license_reject', 'trucks', t.code, { reason: why });
    return send(res, 200, { ok: true, code: t.code, reason: why, reasons: REJECT_REASONS }), true;
  }
  if (method === 'POST' && p[0] === 'trucks' && p[1] && p[2] === 'license' && p[3] === 'approve') {
    if (APPROVE_ROLES.indexOf(role) < 0) throw forbid('اعتماد بيانات الرخصة للأدمن والتنفيذي ومدير التشغيل بس.');
    const t = rowOf(p[1]);
    if (!t) throw nf('العربية غير موجودة');
    const DG = require('./docsgate');
    const st = DG.stateOf(t.code);
    if (st.status_code === 'no_doc') throw bad('مفيش صورة رخصة على العربية — ارفعها الأول، الاعتماد مش بديل عن المستند.');
    if (st.status_code === 'doc_unreadable') throw bad('بيانات الرخصة ناقصة (' + st.missing_fields.map((f) => f.ar).join('، ') + ') — كمّلها قبل الاعتماد.');
    const now = new Date().toISOString();
    D.db.prepare('UPDATE trucks SET license_approved_by=?, license_approved_at=?, updated_at=?, updated_by=? WHERE code=?').run(u.username, now, now, u.username, t.code);
    D.audit(u.username, 'truck_license_approve', 'trucks', t.code, { type: t.type, gross_kg: t.gross_kg, empty_kg: t.empty_kg, axles: t.axles });
    return send(res, 200, { ok: true, code: t.code, approved_by: u.username, approved_at: now }), true;
  }

  // استيراد جماعي من جدول درايف — dry_run افتراضي، والكتابة بس لما apply=true
  if (method === 'POST' && p[0] === 'trucks' && p[1] === 'license-import') {
    if (ENTER_ROLES.indexOf(role) < 0) throw forbid('الاستيراد مش من صلاحيتك.');
    const b = (await readBody(req, 2000000)) || {};
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length) throw bad('مفيش صفوف في الملف');
    const apply = b.apply === true;
    const force = b.force === true;
    const res1 = { apply: apply, total: rows.length, matched: 0, updated: 0, skipped_existing: 0, not_found: 0, ambiguous: 0, invalid: 0, errors: [] };
    for (const raw of rows) {
      const r = raw || {};
      const label = String(r.code || r.plate || '').trim();
      let code = String(r.code || '').trim();
      if (code && !rowOf(code)) code = '';
      if (!code && r.plate) { const hit = rowByPlate(r.plate); if (hit === 'AMBIGUOUS') { res1.ambiguous++; res1.errors.push({ row: label, why: 'لوحة مكررة على أكتر من عربية' }); continue; } code = hit || ''; }
      if (!code) { res1.not_found++; res1.errors.push({ row: label, why: 'مفيش عربية بالكود أو اللوحة دي' }); continue; }
      res1.matched++;
      const t = rowOf(code);
      const v = validate(r);
      if (v.errs.length) { res1.invalid++; res1.errors.push({ row: label, code: code, why: v.errs.join(' · ') }); continue; }
      if (!Object.keys(v.patch).length) { res1.invalid++; res1.errors.push({ row: label, code: code, why: 'الصف فاضي' }); continue; }
      const _xp = expiryProblem(r, t);
      if (_xp) { res1.invalid++; res1.errors.push({ row: label, code: code, why: _xp }); continue; }
      const hasData = Number(t.gross_kg) > 0 && Number(t.empty_kg) > 0;
      if (hasData && !force) { res1.skipped_existing++; continue; }
      if (r.drive_file_id) { try { D.db.prepare('UPDATE trucks SET license_drive_file_id=? WHERE code=?').run(String(r.drive_file_id), code); } catch (e) { } }
      if (apply) {
        const before = snapshot(t);
        write(code, v.patch, u, 'import:drive-' + (b.batch || 'license'));
        D.audit(u.username, 'truck_license_import', 'trucks', code, { before: before, after: snapshot(rowOf(code) || t), batch: b.batch || null, drive_file_id: r.drive_file_id || null });
      }
      res1.updated++;
    }
    return send(res, 200, res1), true;
  }

  // رفع صورة الرخصة أو التأمين على العربية من شاشة الإدخال
  if (method === 'POST' && p[0] === 'trucks' && p[1] && p[2] === 'license' && p[3] === 'doc') {
    if (ENTER_ROLES.indexOf(role) < 0) throw forbid('رفع مستند الرخصة مش من صلاحيتك.');
    const t = rowOf(p[1]);
    if (!t) throw nf('العربية غير موجودة');
    const b = (await readBody(req, 12e6)) || {};
    const _xpDoc = expiryProblem(b, t);
    if (_xpDoc) throw bad(_xpDoc + ' — المستند مبيتحفظش من غير تاريخ انتهاء.');
    const UP = require('./uploads');
    const EX = require('./extras');
    const DG = require('./docsgate');
    const kind = UP.CANON[String(b.kind || 'رخصة عربية')] || 'رخصة عربية';
    if (['رخصة عربية', 'التأمين'].indexOf(kind) < 0) throw bad('نوع المستند لازم «رخصة عربية» أو «التأمين».');
    UP.checkExt(b.name, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf'], bad);
    const sha = UP.hashOfB64(b.data);
    if (sha) { const dup = UP.findByHash(sha, t.code); if (dup && dup.attachment_id) return send(res, 200, { ok: true, id: dup.attachment_id, duplicate: true, sha256: sha, docs: DG.stateOf(t.code) }), true; }
    const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);
    const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('trucks', t.code, kind, f.name, f.mime, f.size, f.stored, String(b.note || '').trim().slice(0, 200) || 'رفع من شاشة إدخال الرخصة', D.now(), u.username, sha || null).lastInsertRowid);
    try { UP.remember(sha, t.code, 'trucks', t.code, id); } catch (e) { }
    const _he = String(b.head_exp || '').slice(0, 10).trim();
    if (_he) { try { D.db.prepare('UPDATE trucks SET head_exp=?, head_exp_source=?, updated_at=?, updated_by=? WHERE code=?').run(_he, 'license_doc', D.now(), u.username, t.code); D.bump(); } catch (e) {} }
    D.audit(u.username, 'truck_license_doc', 'trucks', t.code, { id: id, kind: kind, name: f.name, sha256: sha || null });
    return send(res, 200, { ok: true, id: id, kind: kind, name: f.name, docs: DG.stateOf(t.code) }), true;
  }

  // استيراد جماعي لصور الرخصة مع ربطها بالعربية عن طريق drive_file_id — الملف بيوصل base64
  if (method === 'POST' && p[0] === 'trucks' && p[1] === 'license-docs-ingest') {
    if (ENTER_ROLES.indexOf(role) < 0) throw forbid('استيراد المستندات مش من صلاحيتك.');
    const b = (await readBody(req, 40e6)) || {};
    const items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) throw bad('مفيش ملفات في الطلب');
    const UP = require('./uploads');
    const EX = require('./extras');
    const DG = require('./docsgate');
    const out = { total: items.length, attached: 0, duplicate: 0, not_found: 0, ambiguous: 0, invalid: 0, errors: [] };
    for (const it of items) {
      const r = it || {};
      const label = String(r.drive_file_id || r.plate || r.code || '?');
      let code = String(r.code || '').trim();
      if (code && !rowOf(code)) code = '';
      if (!code && r.plate) { const hit = rowByPlate(r.plate); if (hit === 'AMBIGUOUS') { out.ambiguous++; out.errors.push({ row: label, why: 'لوحة على أكتر من عربية — مفيش تخمين' }); continue; } code = hit || ''; }
      if (!code) { out.not_found++; out.errors.push({ row: label, why: 'مفيش عربية مطابقة' }); continue; }
      try {
        const kind = UP.CANON[String(r.kind || 'رخصة عربية')] || 'رخصة عربية';
        UP.checkExt(r.name, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf'], bad);
        const _xpIng = expiryProblem(r, rowOf(code) || null);
        if (_xpIng) { out.invalid++; out.errors.push({ row: label, why: _xpIng }); continue; }
        const sha = UP.hashOfB64(r.data);
        if (sha) { const dup = UP.findByHash(sha, code); if (dup && dup.attachment_id) { out.duplicate++; continue; } }
        const f = EX.storeUpload(r.name, r.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);
        const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('trucks', code, kind, f.name, f.mime, f.size, f.stored, 'استيراد من درايف ' + label, D.now(), u.username, sha || null).lastInsertRowid);
        try { UP.remember(sha, code, 'trucks', code, id); } catch (e) { }
        try { D.db.prepare('INSERT OR REPLACE INTO license_docs_map(drive_file_id,truck,attachment_id,at,by) VALUES(?,?,?,?,?)').run(String(r.drive_file_id || ''), code, id, D.now(), u.username); } catch (e) { }
        D.audit(u.username, 'truck_license_doc_ingest', 'trucks', code, { id: id, kind: kind, drive_file_id: r.drive_file_id || null, name: f.name });
        out.attached++;
      } catch (e) { out.invalid++; out.errors.push({ row: label, code: code, why: String(e && e.message || e) }); }
    }
    return send(res, 200, out), true;
  }

  return false;
}

module.exports = { route, expectedLimit, validate, write, expiryProblem, ENTER_ROLES, APPROVE_ROLES, REJECT_REASONS };
