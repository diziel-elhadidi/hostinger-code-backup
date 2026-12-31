'use strict';
// podpurge.js — حذف تلقائي لصور إثبات التسليم (POD) بعد سنتين من تاريخ التسليم الفعلي.
// محمد وافق 2026-12-11 (تيليجرام 94125123): «ابني الحذف ووحد الكلام».
// البند في الشروط يعد بالحذف بعد سنتين؛ ولا شيء في النظام كان ينفّذه.
//
// القواعد:
//  * التاريخ المعتمد = تاريخ التسليم الفعلي (operations.delivery_date)، لا تاريخ رفع الصورة.
//    لو delivery_date فاضي: بنستخدم آخر حدث مرحلة (op_stage_events) — متأخر أو مساوي للتسليم،
//    فمستحيل أن يحذف مبكرًا. وإن لم يوجد أي تاريخ، لا تُمحى الصورة أصلًا.
//  * ممنوع الحذف في تلات حالات (زي ما النص المنشور بيوعد):
//       ١. نزاع مفتوح        → incidents بنوع ليس شكوى، حالته غير مغلقة
//       ٢. شكوى مفتوحة       → incidents بنوع «شكوى عميل» أو «شكوى مورد»، حالتها غير مغلقة
//      ٣. طلب جهة مختصة     → صف ساري في pod_holds (released_at فاضي)
//  * كل صورة بتتمسح: الملف من التخزين + الصف من attachments + صف في action_log بالسبب والتواريخ.
//  * run({ dry: true }) يحسب فقط ولا يمس شيئًا.
const fs = require('node:fs');
const path = require('node:path');
const D = require('./db');
const db = D.db;
const A = require('./actionlog');
const EX = require('./extras');

const POD_KIND = 'إثبات تسليم (POD)';      // نفس القيمة في compute.js
const YEARS = 2;
// الشكاوى في جدول incidents بأنواع محددة (deficit.js: COMPLAINT_TYPES)
const COMPLAINT_TYPES = ['شكوى عميل', 'شكوى مورد'];
// حالات النزاع/الشكوى المغلقة. أي حالة تانية (أو فاضية) = مفتوح = ممنوع الحذف.
const CLOSED_STATUSES = ['تم الحل', 'مغلق بدون حل', 'مغلق', 'مغلق نهائياً', 'ملغي', 'ملغاة'];
const DAY_MS = 86400000;

// جدول أوامر الاحتفاظ (طلب جهة مختصة / أي منع إداري). بيمنع الحذف لحد ما released_at يتسجّل.
const HOLDS_DDL = `CREATE TABLE IF NOT EXISTS pod_holds (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  op           TEXT,
  attachment_id INTEGER,
  kind         TEXT NOT NULL,
  authority    TEXT,
  ref_no       TEXT,
  reason       TEXT,
  at           TEXT NOT NULL,
  by           TEXT,
  released_at  TEXT,
  released_by  TEXT
)`;
try { db.exec(HOLDS_DDL); db.exec('CREATE INDEX IF NOT EXISTS pod_holds_op ON pod_holds(op, released_at)'); } catch (e) { console.error('podpurge: pod_holds DDL:', e && e.message); }

// تاريخ القطع: أي تسليم قبل اليوم ده يعتبر أقدم من سنتين
function cutoffDate(nowMs) {
  const d = new Date(nowMs == null ? Date.now() : nowMs);
  d.setUTCFullYear(d.getUTCFullYear() - YEARS);
  return d.toISOString().slice(0, 10);
}

// مسار الملف على التخزين — بنفس طريقة extras.sendStored (اسم ملف مجرد جوه FILES_DIR)
function filePath(stored) {
  if (!stored) return null;
  const base = path.basename(String(stored));
  if (!base || base === '.' || base === '..') return null;
  return path.join(EX.FILES_DIR, base);
}

const isClosed = (st) => { const s = String(st || '').trim(); return !!s && CLOSED_STATUSES.some((c) => s === c || s.indexOf(c) === 0); };

// نزاعات مفتوحة على النقلة (أي نوع ليس شكوى)
function openDispute(opCode) {
  const code = String(opCode || '');
  if (!code) return [];
  let rows = [];
  try { rows = db.prepare("SELECT code, type, status, date, title FROM incidents WHERE ifnull(operation,'')=?").all(code); }
  catch (e) { if (!/no such table/i.test(String(e && e.message))) console.error('podpurge: incidents read failed:', e.message); return []; }
  return rows.filter((r) => !COMPLAINT_TYPES.includes(String(r.type || '').trim()) && !isClosed(r.status));
}

// شكاوى مفتوحة على النقلة
function openComplaint(opCode) {
  const code = String(opCode || '');
  if (!code) return [];
  let rows = [];
  try { rows = db.prepare("SELECT code, type, status, date, title FROM incidents WHERE ifnull(operation,'')=?").all(code); }
  catch (e) { return []; }
  return rows.filter((r) => COMPLAINT_TYPES.includes(String(r.type || '').trim()) && !isClosed(r.status));
}

// أوامر احتفاظ سارية (طلب جهة مختصة أو غيره) — على النقلة أو على الصورة نفسها
function activeHolds(opCode, attachmentId) {
  const code = String(opCode || '');
  try {
    const rows = db.prepare('SELECT id, op, attachment_id, kind, authority, ref_no, reason, at FROM pod_holds WHERE released_at IS NULL').all();
    return rows.filter((h) => {
      const onAtt = h.attachment_id != null && Number(h.attachment_id) === Number(attachmentId);
      const onOp = (h.attachment_id == null) && String(h.op || '') === code;
      return onAtt || onOp;
    });
  } catch (e) { console.error('podpurge: holds read failed:', e.message); return []; }
}

// إضافة أمر احتفاظ (يستخدمه الستاف عند ورود طلب من جهة مختصة)
function addHold(o) {
  const rec = {
    op: o.op ? String(o.op) : null,
    attachment_id: o.attachment_id != null ? Number(o.attachment_id) : null,
    kind: String(o.kind || 'جهة مختصة'),
    authority: o.authority ? String(o.authority) : null,
    ref_no: o.ref_no ? String(o.ref_no) : null,
    reason: o.reason ? String(o.reason) : null,
    at: new Date().toISOString(),
    by: o.by ? String(o.by) : 'system',
  };
  const r = db.prepare('INSERT INTO pod_holds(op,attachment_id,kind,authority,ref_no,reason,at,by) VALUES(?,?,?,?,?,?,?,?)')
    .run(rec.op, rec.attachment_id, rec.kind, rec.authority, rec.ref_no, rec.reason, rec.at, rec.by);
  A.log({ surface: 'system', action: 'pod_hold_add', entity: 'operations', entity_id: rec.op || '', username: rec.by, item_code: 'POD-PURGE', detail: JSON.stringify(rec).slice(0, 480), ok: 1 });
  return Object.assign({ id: Number(r.lastInsertRowid) }, rec);
}

function releaseHold(id, by) {
  db.prepare('UPDATE pod_holds SET released_at=?, released_by=? WHERE id=? AND released_at IS NULL').run(new Date().toISOString(), String(by || 'system'), Number(id));
  A.log({ surface: 'system', action: 'pod_hold_release', entity: 'operations', entity_id: '', username: String(by || 'system'), item_code: 'POD-PURGE', detail: 'release hold ' + id, ok: 1 });
}

// الصور المستحقة للحذف (قبل أي فلترة منع)
function due(nowMs) {
  const cut = cutoffDate(nowMs);
  let rows = [];
  try {
    rows = db.prepare(
      "SELECT a.id, a.ref_code, a.stored, a.name, a.created_at, a.created_by, " +
      "       COALESCE(NULLIF(TRIM(o.delivery_date),''), " +
      "                (SELECT MAX(e.event_at) FROM op_stage_events e WHERE e.op=a.ref_code AND ifnull(e.void,0)=0)) AS delivered_at " +
      "FROM attachments a LEFT JOIN operations o ON o.code=a.ref_code " +
      "WHERE a.entity='operations' AND a.kind=?"
    ).all(POD_KIND);
  } catch (e) { console.error('podpurge: due query failed:', e.message); return []; }
  return rows.filter((r) => {
    const d = String(r.delivered_at || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;       //     لا تاريخ تسليم معروف = لا تُمحى
    return d < cut;
  });
}

function run(opts) {
  const dry = !!(opts && opts.dry);
  const nowMs = (opts && opts.now) || Date.now();
  const cut = cutoffDate(nowMs);
  const rows = due(nowMs);
  const rep = { at: new Date(nowMs).toISOString(), cutoff: cut, dry, pod_kind: POD_KIND, candidates: rows.length, deleted: 0, skipped_dispute: 0, skipped_complaint: 0, skipped_hold: 0, missing_file: 0, failed: 0, items: [] };

  for (const r of rows) {
    const dis = openDispute(r.ref_code);
    const cmp = openComplaint(r.ref_code);
    const hold = activeHolds(r.ref_code, r.id);
    if (dis.length || cmp.length || hold.length) {
      if (dis.length) rep.skipped_dispute++;
      if (cmp.length) rep.skipped_complaint++;
      if (hold.length) rep.skipped_hold++;
      rep.items.push({
        id: r.id, op: r.ref_code, name: r.name, delivered_at: r.delivered_at, action: 'skip',
        disputes: dis.map((x) => x.code + ':' + (x.status || 'بدون حالة')),
        complaints: cmp.map((x) => x.code + ':' + (x.status || 'بدون حالة')),
        holds: hold.map((h) => h.id + ':' + h.kind + (h.ref_no ? '/' + h.ref_no : '')),
      });
      continue;
    }
    const full = filePath(r.stored);
    const exists = !!(full && fs.existsSync(full));
    if (dry) {
      rep.items.push({ id: r.id, op: r.ref_code, name: r.name, delivered_at: r.delivered_at, action: 'would_delete', file: full, exists });
      continue;
    }
    try {
      if (exists) require('./actionlog').purgeFileSafe(full, 'تنضيف ملفات البود', { by: 'system', role: 'system' });
      else rep.missing_file++;
      require('./db').deleteAttachment(r.id);   // DOC-ACCESS-FK-DANGLING
      rep.deleted++;
      const detail = {
        attachment_id: r.id, op: r.ref_code, name: r.name, stored: r.stored,
        delivered_at: r.delivered_at, uploaded_at: r.created_at, uploaded_by: r.created_by,
        reason: 'حذف تلقائي: إثبات تسليم أقدم من ' + YEARS + ' سنين من تاريخ التسليم (' + String(r.delivered_at).slice(0, 10) + ' < ' + cut + ')',
        file_removed: exists,
      };
      A.log({ surface: 'system', action: 'pod_purge_delete', entity: 'operations', entity_id: r.ref_code, username: 'system', item_code: 'POD-PURGE', detail: JSON.stringify(detail).slice(0, 490), ok: 1 });
      rep.items.push({ id: r.id, op: r.ref_code, name: r.name, delivered_at: r.delivered_at, action: 'deleted', file_removed: exists });
    } catch (e) {
      rep.failed++;
      rep.items.push({ id: r.id, op: r.ref_code, name: r.name, action: 'failed', error: String(e && e.message || e) });
      A.log({ surface: 'system', action: 'pod_purge_delete', entity: 'operations', entity_id: r.ref_code, username: 'system', item_code: 'POD-PURGE', detail: 'فشل الحذف: ' + String(e && e.message || e).slice(0, 200), ok: 0, err: String(e && e.message || e).slice(0, 200) });
    }
  }
  try {
    const line = rep.at + ' podpurge dry=' + (dry ? 1 : 0) + ' cutoff=' + cut + ' candidates=' + rep.candidates + ' deleted=' + rep.deleted + ' skip_dispute=' + rep.skipped_dispute + ' skip_complaint=' + rep.skipped_complaint + ' skip_hold=' + rep.skipped_hold + ' missing_file=' + rep.missing_file + ' failed=' + rep.failed + '\n';
    fs.appendFileSync(path.join(D.DATA_DIR, 'podpurge.log'), line);
  } catch (e) { /* اللوج على القرص اختياري — action_log هو السجل الرسمي */ }
  return rep;
}

// نفس نمط باقي المهام اليومية (licalert وغيره): تشغيل أول بعد دقيقة، وبعدها كل ٢٤ ساعة
function start() {
  if (!require('./autodelete').allowed()) { try { fs.appendFileSync(path.join(D.DATA_DIR, 'podpurge.log'), new Date().toISOString() + ' podpurge: off - auto delete disabled\n'); } catch (e) {} return; }
  const tick = () => { try { run(); } catch (e) { console.error('podpurge:', e && e.message); } };
  setTimeout(tick, 60 * 1000).unref();
  setInterval(tick, 24 * 3600 * 1000).unref();
}

module.exports = { run, due, openDispute, openComplaint, activeHolds, addHold, releaseHold, cutoffDate, filePath, start, POD_KIND, YEARS, COMPLAINT_TYPES, CLOSED_STATUSES, DAY_MS };
