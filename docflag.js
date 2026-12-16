'use strict';
// 2026-12-16 (قرار محمد عبر Main): فلاج «مستند ناقص» على النقلة.
//   السواق لما يكمّل مرحلة وهو مش رافع الإثبات، التطبيق بيعلّم النقلة: نوع المستند + المرحلة + السبب + الوقت.
//   الأوبريشن بيشوفها شارة على النقلة في شاشة العمليات، والفلاج بيختفي أول ما الإثبات يترفع.
//   الحساب وقتي (قراءة بس): الصف في الداتابيز بيفضل علامة، ولو الإثبات موجود الفلاج مبيظهرش — مفيش كتابة جوه أي قراءة.
const D = require('./db');
const COLS = [['missing_doc', 'TEXT'], ['missing_doc_kind', 'TEXT'], ['missing_doc_stage', 'TEXT'], ['missing_doc_reason', 'TEXT'], ['missing_doc_at', 'TEXT'], ['missing_doc_by', 'TEXT']];
function ensureSchema() {
  const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  for (const [c, t] of COLS) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t);
}
ensureSchema();
const KINDS = ['صور التحميل', 'بوليصة موقّعة', 'صور التسليم', 'صورة', 'مستند'];
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
function proof(code, kind) {
  try { return !!D.db.prepare("SELECT 1 AS x FROM attachments WHERE entity='operations' AND ref_code=? AND kind=? LIMIT 1").get(String(code || ''), String(kind || '')); } catch (e) { return false; }
}
function view(row) {
  if (!row || !row.missing_doc) return null;
  if (proof(row.code, row.missing_doc_kind)) return null;
  return { kind: row.missing_doc_kind || '', stage: row.missing_doc_stage || '', reason: row.missing_doc_reason || '', at: row.missing_doc_at || '', by: row.missing_doc_by || '' };
}
function decorate(rows) {
  for (const r of (rows || [])) {
    const f = view(r);
    r.missing_doc = f ? 'ناقص' : '';
    r.missing_doc_kind = f ? f.kind : '';
    r.missing_doc_stage = f ? f.stage : '';
    r.missing_doc_reason = f ? f.reason : '';
    r.missing_doc_at = f ? f.at : '';
    r.missing_doc_why = f ? [f.kind, f.stage, f.reason].filter(Boolean).join(' · ') : '';
  }
  return rows;
}
function set(code, o) {
  o = o || {};
  const op = D.db.prepare('SELECT code, status, driver FROM operations WHERE code=?').get(String(code || ''));
  if (!op) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const kind = clip(o.kind, 60) || 'مستند';
  if (proof(op.code, kind)) return { ok: true, code: op.code, kind: kind, already_resolved: true, missing_document: null };
  const stage = clip(o.stage, 60) || String(op.status || '');
  const reason = clip(o.reason, 300);
  const by = clip(o.by, 60);
  const at = D.now();
  D.db.prepare('UPDATE operations SET missing_doc=?, missing_doc_kind=?, missing_doc_stage=?, missing_doc_reason=?, missing_doc_at=?, missing_doc_by=? WHERE code=?').run('1', kind, stage, reason || null, at, by || null, op.code);
  try { D.bump(); } catch (e) {}
  return { ok: true, code: op.code, kind: kind, stage: stage, reason: reason, at: at, by: by, missing_document: { kind: kind, stage: stage, reason: reason, at: at } };
}
function clear(code, by) {
  const r = D.db.prepare("UPDATE operations SET missing_doc=NULL, missing_doc_kind=NULL, missing_doc_stage=NULL, missing_doc_reason=NULL, missing_doc_at=NULL, missing_doc_by=NULL WHERE code=? AND missing_doc IS NOT NULL").run(String(code || ''));
  if (r.changes) { try { D.bump(); } catch (e) {} }
  return { ok: true, code: String(code || ''), cleared: r.changes, by: clip(by, 60) };
}
module.exports = { ensureSchema, set, clear, view, decorate, proof, KINDS };
