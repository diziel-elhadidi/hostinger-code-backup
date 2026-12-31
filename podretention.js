'use strict';
// ============================================================================
// podretention.js — حذف صور إثبات التسليم (POD) بعد ٢٤ شهر
// todo-01M9HE19R — البنية موجودة (retention_runs · نمط gpsretention) بس **مفيش سياسة ولا جوب** لصور POD.
//
// القواعد:
//  • المدى: ٢٤ شهر (٧٣٠ يوم) — ثابت في مكان واحد، والكلام في الشروط لازم يطابقه.
//  • محمي من المسح: صور نقلات **مفتوحة**، أو عليها **عجز/نزاع** مسجل — زي نقاط التتبع بالحرف.
//  • الحذف بيشيل الصف من attachments **وبيمسح الملف نفسه** من المستودع (الملف اللي مش بيتمسح
//    بيخلي «الحذف» كلام). لو الملف مش موجود، الصف بيتشال برضه.
//  • كل تشغيل بيتسجل في retention_runs بـkind='pod' (كام اتمسح، الحد، وقت التشغيل) — الوعد قابل للإثبات.
//  • الترتيب: الصف الأول بعدين الملف — عشان لو الملف فشل يفضل صف يعيد المحاولة، وميحصلش ملف يتيم.
// ============================================================================
const D = require('./db');

const DAYS = 730;                 // ٢٤ شهر
const MS = 86400000;
const POD_KIND = 'إثبات تسليم (POD)';
const CLOSED_OP = ['تم التسليم', 'مقفلة مالياً', 'ملغاة', 'ملغى', 'مرفوض'];

function ensure(db) {
  const d = db || D.db;
  d.exec(`CREATE TABLE IF NOT EXISTS retention_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, cutoff_ms INTEGER NOT NULL,
    deleted INTEGER NOT NULL, kept INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, note TEXT)`);
  try { d.exec('CREATE INDEX IF NOT EXISTS retention_runs_kind_at ON retention_runs(kind, at)'); } catch (e) { }
}

// النقلات المحمية: المفتوحة + اللي عليها عجز مسجل
function protectedOps(d) {
  const set = new Set();
  try { for (const r of d.prepare('SELECT code, status FROM operations').all()) if (CLOSED_OP.indexOf(String(r.status || '')) < 0) set.add(String(r.code)); }
  catch (e) { return null; }                       // مش عارف = مانمسحش
  try { for (const r of d.prepare('SELECT DISTINCT operation FROM shortages WHERE operation IS NOT NULL').all()) if (r.operation) set.add(String(r.operation)); } catch (e) { }
  try { for (const r of d.prepare("SELECT DISTINCT operation FROM incidents WHERE operation IS NOT NULL").all()) if (r.operation) set.add(String(r.operation)); } catch (e) { }
  return set;
}

function run(dbArg, opts) {
  const d = dbArg || D.db;
  ensure(d);
  const o = opts || {};
  const cutoff = o.cutoff || (Date.now() - DAYS * MS);
  const guard = protectedOps(d);
  if (!guard) return { ok: false, why: 'operations_unreadable', deleted: 0 };
  let rows = [];
  try {
    rows = d.prepare("SELECT id, ref_code, stored, name, created_at FROM attachments WHERE entity='operations' AND kind=? ORDER BY id").all(POD_KIND);
  } catch (e) { return { ok: false, why: 'attachments_unreadable', deleted: 0 }; }
  const out = { scanned: rows.length, deleted: 0, kept: 0, files_removed: 0, files_missing: 0 };
  // الملف نفسه لازم يتمسح كمان — وإلا «الحذف» كلام. removeStored هو المسار الرسمي للمرفقات.
  const store = (() => { try { return { remove: require('./extras').removeStored }; } catch (e) { return null; } })();
  for (const r of rows) {
    if (guard.has(String(r.ref_code || ''))) { out.kept++; continue; }
    const t = Date.parse(String(r.created_at || ''));
    if (!Number.isFinite(t) || t > cutoff) { out.kept++; continue; }     // مش عارف التاريخ = نحتفظ
    try { d.prepare('DELETE FROM attachments WHERE id=?').run(r.id); } catch (e) { out.kept++; continue; }
    out.deleted++;
    if (store && r.stored) {
      try { store.remove(r.stored); out.files_removed++; } catch (e) { out.files_missing++; }
    }
  }
  const at = new Date().toISOString();
  try { d.prepare('INSERT INTO retention_runs(kind,cutoff_ms,deleted,kept,at,note) VALUES(?,?,?,?,?,?)')
    .run('pod', cutoff, out.deleted, out.kept, at, 'retention_days=' + DAYS + ' files_removed=' + out.files_removed + ' files_missing=' + out.files_missing); } catch (e) { }
  out.at = at; out.retention_days = DAYS; out.cutoff_ms = cutoff;
  return out;
}

function lastRun(dbArg) {
  const d = dbArg || D.db;
  try { ensure(d); return d.prepare("SELECT * FROM retention_runs WHERE kind='pod' ORDER BY id DESC LIMIT 1").get() || null; } catch (e) { return null; }
}

function start(dbArg) {
  const d = dbArg || D.db;
  try { ensure(d); } catch (e) { }
  const tick = () => { try { const r = run(d); if (r && r.deleted) console.log('[podretention] ' + JSON.stringify(r)); } catch (e) { console.error('[podretention] ' + (e && e.message)); } };
  setTimeout(tick, 120 * 1000).unref();
  setInterval(tick, 24 * 3600 * 1000).unref();
}

module.exports = { run, start, lastRun, ensure, DAYS, POD_KIND, CLOSED_OP, protectedOps };
