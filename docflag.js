'use strict';
// 2026-12-16 (قرار محمد عبر Main): فلاج «مستند ناقص» على النقلة — قايمة مش مستند واحد.
//   نقلة واحدة ممكن تفقد أكتر من مستند في مراحل مختلفة، فكل مستند صف في جدول op_missing_docs.
//   الفلاج بيتشال لكل نوع لوحده أول ما مرفق من نفس النوع يترفع للنقلة (فحص وقت الحساب — قراءة بس).
//   idempotency: client_event_id فريد، وإعادة نفس المفتاح بترجع نفس الرد المحفوظ بالحرف.
const D = require('./db');
const TABLE = 'op_missing_docs';
function ensureSchema() {
  D.db.exec('CREATE TABLE IF NOT EXISTS ' + TABLE + ' ('
    + 'id INTEGER PRIMARY KEY AUTOINCREMENT, '
    + 'op TEXT NOT NULL, kind TEXT NOT NULL, stage TEXT, reason TEXT, '
    + 'at TEXT NOT NULL, by TEXT, client_event_id TEXT UNIQUE, resp TEXT, resolved_at TEXT)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ' + TABLE + '_op ON ' + TABLE + '(op, kind)');
}
ensureSchema();
const KINDS = ['صور التحميل', 'بوليصة موقّعة', 'صور التسليم', 'صورة', 'مستند'];
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
function proofSet() {
  const s = new Set();
  try { for (const r of D.db.prepare("SELECT ref_code, kind FROM attachments WHERE entity='operations'").all()) s.add(String(r.ref_code) + '|' + String(r.kind)); } catch (e) {}
  return s;
}
function activeMap() {
  const ps = proofSet(); const m = new Map();
  try {
    for (const r of D.db.prepare('SELECT op, kind, stage, reason, at, by FROM ' + TABLE + ' WHERE resolved_at IS NULL ORDER BY id').all()) {
      if (ps.has(String(r.op) + '|' + String(r.kind))) continue;
      const k = String(r.op); if (!m.has(k)) m.set(k, []);
      m.get(k).push({ kind: r.kind, stage: r.stage || '', reason: r.reason || '', at: r.at || '', by: r.by || '' });
    }
  } catch (e) {}
  return m;
}
function view(code) { return activeMap().get(String(code || '')) || []; }
function decorate(rows) {
  const m = activeMap();
  for (const r of (rows || [])) {
    const list = m.get(String(r.code)) || [];
    r.missing_doc = list.length ? ('ناقص' + (list.length > 1 ? ' (' + list.length + ')' : '')) : '';
    r.missing_doc_count = list.length;
    r.missing_doc_why = list.map((f) => [f.kind, f.stage, f.reason].filter(Boolean).join(' · ')).join(' | ');
    r.missing_doc_kind = list.length ? list[0].kind : '';
    r.missing_doc_stage = list.length ? list[0].stage : '';
    r.missing_doc_reason = list.length ? list[0].reason : '';
    r.missing_doc_at = list.length ? list[0].at : '';
  }
  return rows;
}
function set(code, o) {
  o = o || {};
  const op = D.db.prepare('SELECT code, status, driver FROM operations WHERE code=?').get(String(code || ''));
  if (!op) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const ceid = clip(o.client_event_id, 120) || null;
  if (ceid) {
    const prev = D.db.prepare('SELECT resp FROM ' + TABLE + ' WHERE client_event_id=?').get(ceid);
    if (prev && prev.resp) { try { return Object.assign(JSON.parse(prev.resp), { idempotent_replay: true }); } catch (e) {} }
  }
  const kind = clip(o.kind, 60) || 'مستند';
  if (proofSet().has(String(op.code) + '|' + kind)) return { ok: true, code: op.code, kind: kind, already_resolved: true, count: 0, missing_documents: [] };
  const stage = clip(o.stage, 60) || String(op.status || '');
  const reason = clip(o.reason, 300);
  const by = clip(o.by, 60);
  const at = D.now();
  const cur = D.db.prepare('SELECT id FROM ' + TABLE + ' WHERE op=? AND kind=? AND resolved_at IS NULL').get(op.code, kind);
  let id;
  if (cur) {
    D.db.prepare('UPDATE ' + TABLE + ' SET stage=?, reason=?, at=?, by=?, client_event_id=COALESCE(?, client_event_id) WHERE id=?').run(stage, reason || null, at, by || null, ceid, cur.id);
    id = cur.id;
  } else {
    const r = D.db.prepare('INSERT INTO ' + TABLE + '(op,kind,stage,reason,at,by,client_event_id) VALUES(?,?,?,?,?,?,?)').run(op.code, kind, stage, reason || null, at, by || null, ceid);
    id = Number(r.lastInsertRowid);
  }
  const list = view(op.code);
  const out = { ok: true, code: op.code, kind: kind, stage: stage, reason: reason, at: at, by: by, count: list.length, missing_documents: list };
  if (ceid) { try { D.db.prepare('UPDATE ' + TABLE + ' SET resp=? WHERE id=?').run(JSON.stringify(out), id); } catch (e) {} }
  try { D.bump(); } catch (e) {}
  return out;
}
function clear(code, o) {
  o = o || {};
  const op = String(code || ''); const kind = clip(o.kind, 60);
  const r = kind
    ? D.db.prepare('UPDATE ' + TABLE + ' SET resolved_at=? WHERE op=? AND kind=? AND resolved_at IS NULL').run(D.now(), op, kind)
    : D.db.prepare('UPDATE ' + TABLE + ' SET resolved_at=? WHERE op=? AND resolved_at IS NULL').run(D.now(), op);
  if (r.changes) { try { D.bump(); } catch (e) {} }
  return { ok: true, code: op, kind: kind || null, cleared: r.changes, by: clip(o.by, 60), remaining: view(op).length };
}
module.exports = { ensureSchema, set, clear, view, decorate, proofSet, KINDS, TABLE };
