'use strict';
// ============================================================================
// opsaccept-onbehalf.js — المكتب يوافق بدل الطرف (قرار محمد ٣١ ديسمبر ٢٠٢٦، ٣:٣٨ص)
//
// القاعدة: بوابات الموافقة التلاتة (العميل على الشاحنة · المالك على السعر/الشاحنة · السواق على
// الرحلة) كانت بتتكتب من بوابة المالك/تطبيق السواق بس — أي نقلة عربية أو سواق مش مسجلين دخول
// كانت بتقف للأبد ومفيش مسار للمكتب. المسار ده بيدي المكتب نفس القدرة **بشروط**:
//   • مفتاح في الإعدادات `ops_accept_override` (on/off) — الافتراضي «on» لحد ما المستخدمين
//     ياخدوا على المنصة، وبعدها يتقفل من غير نشر.
//   • سبب مكتوب ٥ حروف على الأقل — مفيش تجاوز صامت.
//   • سطر تدقيق بكل تجاوز: مين وافق، بدل مين، والسبب، والقيمة القديمة والجديدة.
//   • الحقل بيتكتب بالقيمة اللي النظام بيقراها فعلًا: client_ok='موافق' · owner_ok='نعم' · driver_ok='نعم'
//     (نفس القيم اللي بوابة التحرك و opsaccept.stateOf بتقراها).
//
//   POST /api/ops-accept/<code>/onbehalf  { who: 'client'|'owner'|'driver'|'all', reason }
//   GET  /api/ops-accept/settings · POST { enabled: true|false }
// ============================================================================
const D = require('./db');

const ROLES = ['admin', 'executive', 'operations', 'ops_mgr'];
const KEY = 'ops_accept_override';
const WHO = { client: 'العميل', owner: 'مالك العربية', driver: 'السواق' };
const FIELDS = {
  client: { col: 'client_ok', v: 'موافق', at: 'client_ok_at', by: 'client_ok_by', note: 'client_ok_note' },
  owner: { col: 'owner_ok', v: 'نعم', at: 'owner_ok_at', by: 'owner_ok_by', note: 'owner_ok_note' },
  driver: { col: 'driver_ok', v: 'نعم', at: 'driver_ok_at', by: 'driver_ok_by', note: 'driver_ok_note' },
};
// الحالات اللي مابيصحّش فيها تجاوز: نقلة خلصت أو اتقفلت أو اتلغت
const CLOSED = ['مقفلة مالياً', 'ملغاة'];

function enabled() {
  let v = null;
  try { v = (D.getSettings() || {})[KEY]; } catch (e) { v = null; }
  if (v == null || v === '') return true;                       // الافتراضي: مفتوح (قرار محمد)
  const s = String(v).trim().toLowerCase();
  if (['off', '0', 'false', 'no', 'مقفول', 'إيقاف'].includes(s)) return false;
  if (['on', '1', 'true', 'yes', 'مفتوح', 'تشغيل'].includes(s)) return true;
  return true;
}

function setEnabled(on, u) {
  D.setSetting(KEY, on ? 'on' : 'off', u);
  try { D.audit((u && u.username) || 'system', 'ops_accept_override_setting', 'settings', KEY, { enabled: !!on }); } catch (e) { }
  return { ok: true, enabled: !!on };
}

function apply(code, who, u, input) {
  const b = input || {};
  const opCode = String(code || '').trim();
  const reason = String(b.reason || '').trim();
  if (!opCode) throw mk(400, 'كود النقلة مطلوب.');
  if (!enabled()) throw mk(403, 'التجاوز مقفول من الإعدادات (' + KEY + ') — الموافقة من صاحبها بس.');
  const list = String(who || 'all').trim().toLowerCase() === 'all' ? Object.keys(WHO) : [String(who || '').trim().toLowerCase()];
  if (!list.length || list.some((k) => !WHO[k])) throw mk(400, 'حدد الطرف: client أو owner أو driver أو all.');
  if (reason.length < 5) throw mk(400, 'سبب التجاوز مكتوب إجباري (٥ حروف على الأقل) — مفيش تجاوز صامت.');
  const row = D.getRow('operations', opCode);
  if (!row) throw mk(404, 'النقلة غير موجودة.');
  if (CLOSED.includes(String(row.status || ''))) throw mk(400, 'النقلة ' + row.status + ' — مفيش تجاوز موافقة بعد الإقفال/الإلغاء.');
  const at = D.now();
  const by = String((u && (u.username || u.name)) || 'system');
  const patch = {}; const changes = [];
  for (const k of list) {
    const f = FIELDS[k];
    if (String(row[f.by] || '').trim()) { changes.push({ who: k, skipped: 'already_recorded', by: row[f.by] }); continue; }
    patch[f.col] = f.v; patch[f.at] = at; patch[f.by] = by + ' (بدل ' + WHO[k] + ')'; patch[f.note] = reason.slice(0, 300);
    changes.push({ who: k, from: row[f.col] == null ? null : row[f.col], to: f.v });
  }
  // الكتابة المباشرة: owner_ok/driver_ok/client_ok معرّفين في meta كحقول محسوبة (C) — D.update بيرميها،
  // والبوابات بتقرا الأعمدة نفسها من الجدول. فبنكتب الأعمدة الأربعة لكل طرف بس.
  if (Object.keys(patch).length) {
    const cols = Object.keys(patch);
    D.db.prepare('UPDATE operations SET ' + cols.map((c) => '"' + c + '"=?').join(',') + ', updated_at=? WHERE code=?')
      .run(...cols.map((c) => patch[c]), at, opCode);
  }
  // ASSIGN-GATE-ORDER (٣١ ديسمبر ٢٠٢٦): ترتيب بوابات الإسناد (assignmentgates.js) بيقرا gates_passed،
  // والترحيل من الحقول القديمة (seed) بيعرف client_ok='موافق' بس — owner_ok='نعم' مش في قايمة APPROVED،
  // فبوابة المالك تفضل «ناقصة» والتحميل يرد ٤٠٩ بعد ما المكتب يوافق. بنسجّل البوابتين بالترتيب هنا.
  try {
    const AG = require('./assignmentgates');
    for (const g of ['client', 'owner']) {
      try { AG.pass(D.getRow('operations', opCode) || {}, g, by + ' (بدل ' + (WHO[g] || g) + ')'); }
      catch (e) { if (!e || e.status !== 409) throw e; }
    }
  } catch (e) { }
  // DEF-OPS-01 (٣١ ديسمبر ٢٠٢٦): الموافقة بالنيابة كانت بتسجّل الأعلام بس وماتحرّكش حالة النقلة —
  // فالنقلة تفضل بلا حالة، وتطبيق السواق بيقول «لا توجد رحلة جارية» ومفيش مرحلة تتسجل.
  // نفس اللي بيعمله قبول المورد من البوابة (pflow.accept): النقلة اللي حالتها فاضية بتبدأ «جاري التنفيذ».
  let started = null;
  try {
    const cur = D.getRow('operations', opCode) || {};
    if (!String(cur.status || '').trim()) {
      D.update('operations', opCode, { status: 'جاري التنفيذ' }, by);
      started = 'جاري التنفيذ';
      D.audit(by, 'op_start_onbehalf', 'operations', opCode, { status: started, who: list.join(','), reason: reason.slice(0, 300) });
    }
  } catch (e) { }
  try {
    D.audit(by, 'ops_accept_onbehalf', 'operations', opCode, {
      who: list.join(','), reason: reason.slice(0, 300), changes,
      note: 'المكتب وافق بدل الطرف — قرار محمد ٣١ ديسمبر ٢٠٢٦',
    });
  } catch (e) { }
  try { D.bump(); } catch (e) { }
  const after = D.getRow('operations', opCode) || {};
  let state = null; try { state = require('./opsaccept').stateOf(after); } catch (e) { state = null; }
  return { ok: true, op: opCode, applied: changes, started, client_ok: after.client_ok || null, owner_ok: after.owner_ok || null, driver_ok: after.driver_ok || null, state };
}

// REJECT-REASON-AND-NEGOTIATION (قرار محمد ٣١ ديسمبر ٢٠٢٦ — 318130306): الرفض لازم سبب مكتوب،
// والنقلة بترجع للتفاوض مش للإلغاء. الحالة الجديدة 'قيد التفاوض' في meta.op_status.
const NEGOTIATING = 'قيد التفاوض';

// اعتماد الإدارة للنقلة: operations.approval محسوب في meta فمفيش شاشة بتكتبه — الراوت ده هو المسار
// الوحيد اللي بيحرّكه (approval.js:9 بيقرا العمود ده). من غيره الفاتورة والقفل والتسوية مقفولين.
function approveOp(opCode, u, reason) {
  const code = String(opCode || '').trim().toUpperCase();
  const row = D.getRow('operations', code) || D.db.prepare('SELECT * FROM operations WHERE code=?').get(code);
  if (!row) throw mk(404, 'النقلة غير موجودة');
  if (String(row.approval || '') === 'معتمد') return { ok: true, op: code, already: true, approval: 'معتمد', by: row.approval_by || null };
  const by = String((u && (u.name || u.username)) || 'system');
  const at = D.now();
  const why = String(reason || '').trim().slice(0, 300);
  D.db.prepare('UPDATE operations SET approval=?, approval_by=?, approval_at=?, approval_note=? WHERE code=?')
    .run('معتمد', by, at, why || null, code);
  try { D.audit(by, 'op_admin_approve', 'operations', code, { reason: why || null, prev: row.approval || null }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return { ok: true, op: code, approval: 'معتمد', by, at };
}

// DISPUTE-ON-TRIP (قرار محمد ٣١ ديسمبر ٢٠٢٦): نزاع/حادث على النقلة نفسها — مش disputeins (تلف بضاعة/تأمين).
// بيتسجل في جدول incidents (اللي tripproblems.js بيقراه فبيظهر كشارة على كارت النقلة فورًا)،
// ملاحظة إجبارية ≥١٠ حروف، ونوع من قايمة محددة. النزاع مايقفلش دورة الحياة — النقلة بتكمل.
const DISPUTE_KINDS = ['عطل', 'حادث', 'نزاع مع العميل', 'نزاع مع المالك', 'أخرى'];
function openDispute(opCode, u, b) {
  const code = String(opCode || '').trim().toUpperCase();
  const row = D.getRow('operations', code) || D.db.prepare('SELECT * FROM operations WHERE code=?').get(code);
  if (!row) throw mk(404, 'النقلة غير موجودة');
  const kind = String((b && b.kind) || '').trim();
  if (!DISPUTE_KINDS.includes(kind)) throw mk(400, 'نوع النزاع مطلوب: ' + DISPUTE_KINDS.join(' · '));
  const note = String((b && (b.note || b.details)) || '').trim();
  if (note.length < 10) throw mk(400, 'ملاحظة النزاع مطلوبة (١٠ حروف على الأقل) — بتتسجل في التدقيق وعلى النقلة.');
  const by = String((u && (u.name || u.username)) || 'system');
  const at = D.now();
  let seq = 1;
  try { const r = D.db.prepare("SELECT COUNT(*) c FROM incidents").get(); seq = (+(r && r.c) || 0) + 1; } catch (e) { seq = 1; }
  const incCode = 'INC-' + String(new Date().getFullYear()) + '-' + String(seq).padStart(4, '0');
  D.db.prepare(`INSERT INTO incidents(code,date,type,severity,status,title,operation,details,lat,lng,reported_by,created_at,created_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(incCode, at.slice(0, 10), kind, 'متوسط', 'مفتوح', kind + ' على النقلة ' + code, code,
    note.slice(0, 600) + (b && b.photo ? ' · صورة: ' + String(b.photo).slice(0, 120) : ''),
    b && b.lat != null && b.lat !== '' ? +b.lat : null, b && b.lng != null && b.lng !== '' ? +b.lng : null, by, at, by);
  try { D.audit(by, 'op_dispute_open', 'operations', code, { incident: incCode, kind, note: note.slice(0, 300), location: (b && b.location) || null, photo: (b && b.photo) || null }); } catch (e) { }
  try { D.bump(); } catch (e) { }
  return { ok: true, incident: incCode, operation: code, kind, status: 'مفتوح', status_op: row.status || null, note: note.slice(0, 300) };
}

function mk(status, msg) { const e = new Error(msg); e.status = status; return e; }

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, bad } = ctx;
  // POST /api/operations/<code>/approve — اعتماد الإدارة للنقلة (admin/executive بس)
  if (p[0] === 'operations' && p[1] && p[2] === 'approve') {
    if (method !== 'POST') return false;
    if (!u || !['admin', 'executive'].includes(String(u.role || ''))) throw forbid('اعتماد النقلة للإدارة (أدمن أو تنفيذي) بس.');
    let b = {}; try { b = (await readBody(req)) || {}; } catch (e) { b = {}; }
    return send(res, 200, approveOp(p[1], u, b.reason)), true;
  }
  // POST /api/operations/<code>/dispute — نزاع/حادث على النقلة (التشغيل والإدارة)
  if (p[0] === 'operations' && p[1] && p[2] === 'dispute') {
    if (method !== 'POST') return false;
    if (!u || !['admin', 'executive', 'operations', 'ops_mgr'].includes(String(u.role || ''))) throw forbid('تسجيل النزاع للتشغيل والإدارة بس.');
    let b = {}; try { b = (await readBody(req)) || {}; } catch (e) { b = {}; }
    return send(res, 200, openDispute(p[1], u, b)), true;
  }
  // POST /api/operations/<code>/cancel { reason } — DEF-LATE-01 (٣١ ديسمبر ٢٠٢٦، قرار محمد عبر main)
  // مسار حفظ النقلة كان بيفلتر cancel_reason قبل الحارس، فالإلغاء كان بيرفض دايمًا «سبب الإلغاء مطلوب»
  // حتى والسبب مبعوت. المسار ده بياخد السبب من الطلب نفسه ويعدي على نفس شروط opcancel.check.
  if (p[0] === 'operations' && p[1] && p[2] === 'cancel') {
    if (method !== 'POST') return false;
    if (!u || !['admin', 'executive', 'ops_mgr'].includes(String(u.role || ''))) throw forbid('إلغاء الرحلة للإدارة أو مدير التشغيل فقط');
    let b = {}; try { b = (await readBody(req)) || {}; } catch (e) { b = {}; }
    return send(res, 200, cancelOp(p[1], u, b)), true;
  }
  if (p[0] !== 'ops-accept') return false;
  if (!u || !ROLES.includes(String(u.role || ''))) throw forbid('تجاوز الموافقات للتشغيل والإدارة فقط.');
  if (p[1] === 'settings') {
    if (method === 'GET') return send(res, 200, { ok: true, enabled: enabled(), key: KEY }), true;
    if (method !== 'POST') return false;
    if (!['admin', 'executive'].includes(String(u.role || ''))) throw forbid('مفتاح التجاوز للإدارة العليا بس.');
    const b = (await readBody(req)) || {};
    return send(res, 200, setEnabled(b.enabled === true || b.enabled === 'on' || b.enabled === 1, u)), true;
  }
  if (p[1] && p[2] === 'onbehalf') {
    if (method !== 'POST') return false;
    let b = {}; try { b = (await readBody(req)) || {}; } catch (e) { throw bad('البيانات مش مقروءة.'); }
    return send(res, 200, apply(p[1], b.who, u, b)), true;
  }
  return false;
}

// إلغاء النقلة بسبب مكتوب — نفس شروط opcancel.check (مفيش دفعات · مفيش تسوية معتمدة · مفيش إيجار مفتوح · مفيش عُهد)
function cancelOp(code, u, b) {
  const opCode = String(code || '').trim();
  const reason = String((b && (b.reason || b.cancel_reason)) || '').trim();
  if (reason.length < 5) throw mk(400, 'سبب الإلغاء مطلوب (٥ حروف على الأقل) — مفيش إلغاء صامت.');
  const row = D.getRow('operations', opCode); if (!row) throw mk(404, 'النقلة غير موجودة.');
  if (String(row.status || '') === 'ملغاة') throw mk(400, 'النقلة ملغاة بالفعل.');
  let ex = null; try { ex = require('./compute').computeAll().maps.ops.get(opCode) || null; } catch (e) { ex = null; }
  const full = Object.assign({}, row, { status: 'ملغاة', cancel_reason: reason });
  const chk = require('./opcancel').check(full, ex);
  if (!chk.ok) throw mk(400, chk.msg);
  const who = String((u && (u.username || u.name)) || 'system');
  D.tx(() => {
    D.db.prepare('UPDATE operations SET status=?, cancel_reason=?, updated_at=? WHERE code=?').run('ملغاة', reason.slice(0, 300), D.now(), opCode);
    try { D.audit(who, 'op_cancel', 'operations', opCode, { reason: reason.slice(0, 300), from: row.status || null }); } catch (e) {}
  });
  try { D.bump(); } catch (e) {}
  return { ok: true, code: opCode, status: 'ملغاة', reason: reason.slice(0, 300) };
}

module.exports = { route, apply, approveOp, openDispute, cancelOp, DISPUTE_KINDS, enabled, setEnabled, WHO, KEY, ROLES, NEGOTIATING };
