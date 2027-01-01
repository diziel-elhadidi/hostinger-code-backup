'use strict';
// imgretain.js — 2026-12-15 (قرار محمد): سياسة احتفاظ الصور في مكان واحد + مسح ليلي.
// • الدليل (مستندات/رخص/إيصالات/بوالص/POD): evidence_retention_years — **١٢ شهر** (قرار محمد ١ يناير ٢٠٢٧،
//   meta.js:226: «الاحتفاظ ١٢ شهر بدل ٥ سنين»). التعليق هنا كان لسه بيقول ٥ سنين — تصحيح توثيق بس،
//   السلوك بيتقرا من الإعداد مش من السطر ده. يُحسب ولا يُمسح في الوضع الحالي (dry-run).
// • صور المحادثة: chat_photo_keep_days (٣٠ يوم) نسخة السيرفر.
// • استثناء إجباري: أي صورة مربوطة بنزاع مفتوح أو نقلة مفتوحة مايتلمسش.
// • الوضع الافتراضي dry-run: يعدّ ويبلّغ، ولا يمسح. والحذف يعمل فقط إن كان img_retention_mode='on'.
const D = require('./db');
const fs = require('node:fs');
const path = require('node:path');
const OPEN_STATES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const S = () => { let s = {}; try { s = D.getSettings() || {}; } catch (e) { s = {}; } return s; };
const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
const keepDays = () => num(S().chat_photo_keep_days, 30);
const mode = () => String(S().img_retention_mode || 'dry-run');

function openOps() {
  const out = new Set();
  try { for (const r of D.db.prepare("SELECT code FROM operations WHERE status IN (" + OPEN_STATES.map(() => '?').join(',') + ") AND COALESCE(is_archived,0)=0").all(...OPEN_STATES)) out.add(String(r.code)); } catch (e) {}
  try { for (const r of D.db.prepare("SELECT op_code FROM bols b JOIN operations o ON o.code=b.op_code WHERE COALESCE(o.dispute_open,0)=1").all()) out.add(String(r.op_code)); } catch (e) {}
  return out;
}
function chatPhotos() {
  try { return D.db.prepare("SELECT f.id, f.op, f.stored, f.thumb, f.size, f.created_at FROM trip_chat_files f JOIN trip_chat c ON c.id=f.chat_id WHERE c.kind='img' ORDER BY f.id").all(); } catch (e) { return []; }
}
function plan() {
  const days = keepDays(), cutoff = Date.now() - days * 86400000, open = openOps();
  const all = chatPhotos(); const due = [], kept = { open_trip: 0, fresh: 0 };
  let bytes = 0;
  for (const f of all) {
    const at = Date.parse(String(f.created_at || '')) || 0;
    if (at >= cutoff) { kept.fresh++; continue; }
    if (open.has(String(f.op || ''))) { kept.open_trip++; continue; }
    due.push(f); bytes += Number(f.size) || 0;
  }
  return { mode: mode(), keep_days: days, chat_photos: all.length, due: due.length, due_mb: Math.round(bytes / 1048576 * 100) / 100, kept, rows: due };
}
function stats() {
  let n = 0, bytes = 0, big = 0, top = [];
  try {
    const rows = D.db.prepare('SELECT id, entity, ref_code, kind, name, mime, size, created_at FROM attachments ORDER BY COALESCE(size,0) DESC').all();
    n = rows.length; for (const r of rows) { const s = Number(r.size) || 0; bytes += s; if (s > 2 * 1048576) big++; }
    top = rows.slice(0, 10).map((r) => ({ id: r.id, entity: r.entity, ref: r.ref_code, kind: r.kind, mime: r.mime, mb: Math.round((Number(r.size) || 0) / 1048576 * 100) / 100, at: r.created_at }));
  } catch (e) {}
  let files = 0, diskBytes = 0;
  try { const dir = path.join(D.DATA_DIR, 'files'); for (const f of fs.readdirSync(dir)) { files++; try { diskBytes += fs.statSync(path.join(dir, f)).size; } catch (e) {} } } catch (e) {}
  return { attachments: n, attachments_mb: Math.round(bytes / 1048576 * 100) / 100, over_2mb: big, top10: top, disk_files: files, disk_mb: Math.round(diskBytes / 1048576 * 100) / 100 };
}
function run() {
  const p = plan();
  const line = (o) => { try { fs.appendFileSync(path.join(D.DATA_DIR, 'img-retention.log'), new Date().toISOString() + ' ' + JSON.stringify(o) + '\n'); } catch (e) {} };
  if (p.mode !== 'on') { const out = { dry_run: true, ...p, rows: undefined, ran_at: new Date().toISOString() }; line(out); return out; }
  let deleted = 0, freed = 0;
  for (const f of p.rows) {
    try { for (const s of [f.stored, f.thumb]) { if (!s) continue; try { fs.unlinkSync(path.join(D.DATA_DIR, 'files', String(s))); } catch (e) {} } } catch (e) {}
    // 2026-12-15 (قرار محمد): لا حذف صف — نعلّم purged=1 ونمسح البايتات من القرص، ويبقى الصف كأثر تدقيقي
    try {
      const cols = D.db.prepare('PRAGMA table_info(trip_chat_files)').all().map((r) => r.name);
      if (cols.indexOf('purged') < 0) D.db.exec('ALTER TABLE trip_chat_files ADD COLUMN purged INTEGER NOT NULL DEFAULT 0');
      if (cols.indexOf('purged_at') < 0) D.db.exec('ALTER TABLE trip_chat_files ADD COLUMN purged_at TEXT');
      D.db.prepare('UPDATE trip_chat_files SET purged=1, purged_at=? WHERE id=?').run(new Date().toISOString(), f.id);
      deleted++; freed += Number(f.size) || 0;
    } catch (e) { /* أي منع: يتسجل ومايتعداش */ }
  }
  const out = { dry_run: false, deleted, freed_mb: Math.round(freed / 1048576 * 100) / 100, ran_at: new Date().toISOString() };
  line(out); return out;
}
function start() { /* بيتشغّل من الوظيفة الليلية */ }
module.exports = { plan, run, stats, start, keepDays, mode };
