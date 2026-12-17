'use strict';
// dashgate.js — بوابة قفل السجل (2026-12-11). أي تحويل لـ«خلص» أو «معتمد» لازم يعدي التلاتة:
// (١) مرفق إثبات نوعه من الأربعة: لينك · صورة · فيديو · توقيع مستشار  (RUL-011)
// (٢) منفّذ مسمّى على البند  (٣) reviewed_by مش فاضي
// كل محاولة — نجحت أو اترفضت — بتتسجل في action_log.
const D = require('./db');
const db = D.db;
const EVIDENCE_TYPES = ['لينك', 'صورة', 'فيديو', 'توقيع مستشار'];
const LOCK_STATUSES = ['خلص', 'معتمد'];

function evidenceRows(code) {
  const out = [];
  try {
    for (const r of db.prepare('SELECT type,ref,sha256 FROM dash_evidence WHERE code=?').all(code)) out.push({ type: String(r.type || '').trim(), ref: r.ref, sha: r.sha256 });
  } catch (e) { /* الجدول لسه مش موجود — مفيش إثبات */ }
  try {
    for (const r of db.prepare("SELECT mime,stored FROM attachments WHERE entity='dash_items' AND ref_code=?").all(code)) {
      const m = String(r.mime || '').toLowerCase();
      const t = m.startsWith('image/') ? 'صورة' : m.startsWith('video/') ? 'فيديو' : null;
      if (t) out.push({ type: t, ref: r.stored });
    }
  } catch (e) {}
  return out;
}

function check(item, nextStatus) {
  const missing = [];
  const code = String((item && item.code) || '');
  const ev = evidenceRows(code);
  const okEv = ev.filter(e => EVIDENCE_TYPES.includes(e.type));
  if (!ev.length) missing.push('لا يوجد مرفق إثبات على البند. والإثبات المقبول أربعة أنواع فقط: لينك · صورة · فيديو · توقيع مستشار');
  else if (!okEv.length) missing.push('مرفق الإثبات موجود بس نوعه (' + [...new Set(ev.map(e => e.type).filter(Boolean))].join(' · ') + ') مش من الأربعة المقبولين: لينك · صورة · فيديو · توقيع مستشار');
  if (!String((item && item.executor) || '').trim()) missing.push('مفيش منفّذ مسمّى على البند. لازم اسم اللي نفّذ قبل القفل');
  if (!String((item && item.reviewed_by) || '').trim()) missing.push('reviewed_by فاضي. لازم اسم اللي راجع البند قبل القفل');
  return { ok: missing.length === 0, missing, code, next: nextStatus, evidence: ev };
}

function log(ok, code, next, actor, detail) {
  try {
    db.prepare("INSERT INTO action_log(at,username,role,ip,surface,action,entity,entity_id,item_code,output_ref,before_json,after_json,detail,request_id,ok) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(new Date().toISOString().replace(/\.\d+Z$/, 'Z'), String(actor || 'system'), 'agent', null, 'gate',
        ok ? 'dash_gate_pass' : 'dash_gate_block', 'dash_items', code, code, null, null, null,
        JSON.stringify(detail).slice(0, 900), null, ok ? 1 : 0);
  } catch (e) { console.error('dashgate log failed:', e.message); }
}

// بيرمي خطأ لو الشرط ناقص. الرسالة بالعربي وبتسمّي كل شرط ناقص.
function enforce(item, nextStatus, actor) {
  if (!LOCK_STATUSES.includes(String(nextStatus || ''))) return { ok: true, missing: [] };
  const r = check(item, nextStatus);
  log(r.ok, r.code, nextStatus, actor, { status: nextStatus, missing: r.missing, evidence: r.evidence });
  if (!r.ok) {
    const err = new Error('لا يمكن أن يتحول البند «' + nextStatus + '»:\n- ' + r.missing.join('\n- '));
    err.statusCode = 422; err.code = 'GATE_BLOCK'; err.missing = r.missing;
    throw err;
  }
  return r;
}

module.exports = { check, enforce, evidenceRows, EVIDENCE_TYPES, LOCK_STATUSES };
