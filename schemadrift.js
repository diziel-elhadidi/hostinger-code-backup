'use strict';
// schemadrift.js — فحص الانحراف اليومي (ملف جديد، قسم الأمن والـIT)
// بيقارن مخطط البيئة الحية بالمرجع (schema.sql + schema-cols.json) ويطبع الفرق.
// قراءة فقط على القاعدة (mode=ro) — مفيش أي كتابة.
// الخروج بكود 1 لو فيه أي انحراف (جدول/فهرس/تريجر/عمود ناقص)، وكود 0 لو مطابق.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

function refNames(schema) {
  const out = { table: new Set(), index: new Set(), trigger: new Set(), view: new Set() };
  const re = /CREATE\s+(?:UNIQUE\s+)?(TABLE|INDEX|TRIGGER|VIEW)\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`\[]?([A-Za-z0-9_]+)/gi;
  let m;
  while ((m = re.exec(schema))) out[m[1].toLowerCase()].add(m[2]);
  return out;
}

function check(opts = {}) {
  const dir = opts.dataDir || DATA_DIR;
  const dbfile = opts.dbfile || path.join(dir, 'app.db');
  const schema = fs.readFileSync(opts.schemaPath || path.join(__dirname, 'schema.sql'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(opts.colsPath || path.join(__dirname, 'schema-cols.json'), 'utf8'));
  const ref = refNames(schema);
  const db = new DatabaseSync('file:' + dbfile + '?mode=ro', { readOnly: true });
  const have = { table: new Set(), index: new Set(), trigger: new Set(), view: new Set() };
  for (const r of db.prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all()) {
    const t = r.type; if (have[t]) have[t].add(r.name);
  }
  const lines = []; const miss = { table: [], index: [], trigger: [], view: [] };
  for (const t of Object.keys(ref)) for (const n of ref[t]) if (!have[t].has(n)) miss[t].push(n);
  const colsMissing = [];
  for (const [tbl, defs] of Object.entries(manifest.tables || {})) {
    let info;
    try { info = db.prepare('PRAGMA table_info("' + tbl.replace(/"/g, '""') + '")').all(); } catch (e) { continue; }
    if (!info.length) continue;                       // غياب الجدول متسجل فوق
    const names = new Set(info.map(r => r.name));
    for (const c of defs) if (!names.has(c.name)) colsMissing.push(tbl + '.' + c.name);
  }
  const extra = [];
  for (const [tbl, defs] of Object.entries(manifest.tables || {})) {
    let info;
    try { info = db.prepare('PRAGMA table_info("' + tbl.replace(/"/g, '""') + '")').all(); } catch (e) { continue; }
    if (!info.length) continue;
    const known = new Set((defs || []).map(c => c.name));
    for (const r of info) if (!known.has(r.name)) extra.push(tbl + '.' + r.name);
  }
  db.close();
  const total = miss.table.length + miss.index.length + miss.trigger.length + miss.view.length + colsMissing.length;
  lines.push('SCHEMADRIFT db=' + dbfile.replace(process.env.HOME || '', '~') +
    ' tables_missing=' + miss.table.length + ' cols_missing=' + colsMissing.length +
    ' idx_missing=' + miss.index.length + ' trg_missing=' + miss.trigger.length + ' view_missing=' + miss.view.length +
    ' extra_cols=' + extra.length + ' ref_objects=' + (ref.table.size + ref.index.size + ref.trigger.size + ref.view.size));
  for (const t of ['table', 'view', 'index', 'trigger']) for (const n of miss[t].slice(0, 20)) lines.push('DRIFT ' + t + ' ' + n);
  for (const c of colsMissing.slice(0, 30)) lines.push('DRIFT column ' + c);
  if (total > 20) lines.push('DRIFT_MORE ' + (total - 20) + ' additional (see counts above)');
  return { total, lines, miss, colsMissing, extra };
}

module.exports = { check };

if (require.main === module) {
  const r = check();
  console.log(r.lines.join('\n'));
  process.exitCode = r.total ? 1 : 0;
}
