'use strict';
// مسح القاعدة القديمة (للأدمن من #/accounts-import): قراءة فقط. بيعرض كل جداولها وأعمدتها وعدد صفوفها وعينة صغيرة، ومقارنة بجداول النظام الجديد. مفيش أي كتابة ومفيش افتراض لأسماء جداول.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'); const { DatabaseSync } = require('node:sqlite'); const D = require('./db'); const LI = require('./leadsimport');
const q = (n) => '"' + String(n).replace(/"/g, '""') + '"';
function scan() {
  const OLD = LI.oldPath(); const out = { old_path: OLD, found: fs.existsSync(OLD) };
  if (!out.found) return { ...out, error: 'ملف القاعدة القديمة غير موجود على هذا المسار.' };
  if (OLD === path.resolve(D.DATA_DIR, 'app.db')) return { ...out, error: 'المسار هو قاعدة النظام الحالي: وقف.' };
  const tmp = path.join(os.tmpdir(), 'dz-oldscan-' + process.pid + '-' + Date.now() + '.db'); const cleanup = () => { for (const x of ['', '-wal', '-shm', '-journal']) { try { fs.unlinkSync(tmp + x); } catch {} } };
  let old; try { fs.copyFileSync(OLD, tmp); if (fs.existsSync(OLD + '-wal')) fs.copyFileSync(OLD + '-wal', tmp + '-wal'); old = new DatabaseSync(tmp); } catch (e) { cleanup(); return { ...out, error: 'تعذر فتح القديمة للقراءة: ' + String(e.message).slice(0, 100) }; }
  try {
    const mine = new Map(D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => [r.name, new Set(D.db.prepare('PRAGMA table_info(' + q(r.name) + ')').all().map(c => c.name))]));
    const tables = old.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(t => {
      const cols = old.prepare('PRAGMA table_info(' + q(t.name) + ')').all().map(c => c.name); let rows = null, sample = [], err = null;
      try { rows = old.prepare('SELECT COUNT(*) c FROM ' + q(t.name)).get().c; sample = old.prepare('SELECT * FROM ' + q(t.name) + ' LIMIT 2').all().map(r => Object.fromEntries(Object.entries(r).slice(0, 8).map(([k, v]) => [k, v == null ? null : String(v).slice(0, 40)]))); } catch (e) { err = String(e.message).slice(0, 80); }
      const m = mine.get(t.name); return { name: t.name, rows, columns: cols, in_new: !!m, shared_columns: m ? cols.filter(c => m.has(c)).length : 0, only_old_columns: m ? cols.filter(c => !m.has(c) && c !== 'id') : [], sample, error: err };
    });
    return { ...out, size_bytes: fs.statSync(OLD).size, wal_bytes: fs.existsSync(OLD + '-wal') ? fs.statSync(OLD + '-wal').size : 0, tables, total_rows: tables.reduce((s, t) => s + (t.rows || 0), 0) };
  } catch (e) { return { ...out, error: 'فشل مسح القاعدة القديمة: ' + String(e.message).slice(0, 140) }; } finally { try { old.close(); } catch {} cleanup(); }
}
module.exports = { scan };
