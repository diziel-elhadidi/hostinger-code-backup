'use strict';
// ops/integrity-audit.js — نزاهة البيانات: قيود المفاتيح الأجنبية والصفوف اليتيمة (٢٢ ديسمبر).
//
// السؤال: كل جدول فيه عمود مرجعي (op_code · client · truck · party · driver · offer…) —
// هل فيه قيد يمنع صف يتيم؟ وكام صف يتيم موجود فعلًا؟
//
// قراءة بس: مابيكتبش ولا بيحذف. بيشتغل على أي قاعدة (برود/تيست) بالمسار.
//   node ops/integrity-audit.js [--db <path>] [--json]
// على السيرفر: node ops/integrity-audit.js --db <DATA_DIR>/app.db
const path = require('node:path');

// العمود المرجعي → الجدول الأب وعموده
const REFS = [
  { col: 'op_code', parent: 'operations', key: 'code' },
  { col: 'operation', parent: 'operations', key: 'code' },
  { col: 'client', parent: 'parties', key: 'code' },
  { col: 'party', parent: 'parties', key: 'code' },
  { col: 'truck', parent: 'trucks', key: 'code' },
  { col: 'trailer', parent: 'trailers', key: 'code' },
  { col: 'driver', parent: 'drivers', key: 'code' },
  { col: 'offer', parent: 'offers', key: 'code' },
  { col: 'supplier', parent: 'parties', key: 'code' },
  { col: 'owner', parent: 'parties', key: 'code' },
  { col: 'agent', parent: 'parties', key: 'code' },
];

function tables(db) {
  try { return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name); } catch (e) { return []; }
}

function columns(db, t) {
  try { return db.prepare("SELECT name FROM pragma_table_info('" + t + "')").all().map((r) => r.name); } catch (e) { return []; }
}

function fkCols(db, t) {
  try { return new Set(db.prepare("SELECT \"from\" AS c FROM pragma_foreign_key_list('" + t + "')").all().map((r) => r.c)); } catch (e) { return new Set(); }
}

function triggers(db, t) {
  try { return db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name=?").all(t).map((r) => r.name); } catch (e) { return []; }
}

function parentExists(db, p) {
  try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(p); } catch (e) { return false; }
}

// opts: { db, refs }
function audit(opts) {
  const o = opts || {};
  const db = o.db;
  if (!db) throw new Error('integrity-audit: محتاج db');
  const refs = o.refs || REFS;
  const all = tables(db);
  const out = [];
  for (const t of all) {
    const cols = columns(db, t);
    if (!cols.length) continue;
    const fks = fkCols(db, t);
    const trg = triggers(db, t);
    for (const r of refs) {
      if (cols.indexOf(r.col) < 0) continue;
      const hasFk = fks.has(r.col);
      const hasTrigger = trg.length > 0;
      let orphans = null;
      if (parentExists(db, r.parent)) {
        try {
          orphans = Number(db.prepare('SELECT COUNT(*) c FROM "' + t + '" WHERE "' + r.col + '" IS NOT NULL AND TRIM("' + r.col + '")<>\'\' AND NOT EXISTS (SELECT 1 FROM "' + r.parent + '" p WHERE p."' + r.key + '" = "' + t + '"."' + r.col + '")').get().c) || 0;
        } catch (e) { orphans = null; }
      }
      out.push({ table: t, column: r.col, parent: r.parent, has_fk: hasFk, has_trigger: hasTrigger, orphans, protected: hasFk || hasTrigger });
    }
  }
  const unprotected = out.filter((x) => !x.protected);
  const withOrphans = out.filter((x) => Number(x.orphans || 0) > 0);
  return {
    tables: all.length,
    refs_checked: out.length,
    unprotected,
    with_orphans: withOrphans,
    orphans_total: withOrphans.reduce((s, x) => s + Number(x.orphans || 0), 0),
    rows: out,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dbIdx = args.indexOf('--db');
  const dbPath = dbIdx >= 0 ? args[dbIdx + 1] : path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'app.db');
  let db = null;
  try { const { DatabaseSync } = require('node:sqlite'); db = new DatabaseSync(dbPath, { readOnly: true }); }
  catch (e) { console.error('مقدرتش أفتح القاعدة: ' + dbPath + ' — ' + ((e && e.message) || e)); process.exit(2); }
  const r = audit({ db });
  if (args.indexOf('--json') >= 0) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  console.log('جداول: ' + r.tables + ' · أعمدة مرجعية مفحوصة: ' + r.refs_checked);
  console.log('بلا قيد ولا مشغّل: ' + r.unprotected.length);
  for (const x of r.unprotected.slice(0, 40)) console.log('  - ' + x.table + '.' + x.column + ' → ' + x.parent + (x.orphans == null ? ' (الأب مش موجود)' : ' · يتامى ' + x.orphans));
  console.log('صفوف يتيمة: ' + r.orphans_total + ' في ' + r.with_orphans.length + ' عمود');
  for (const x of r.with_orphans.slice(0, 40)) console.log('  ! ' + x.table + '.' + x.column + ' = ' + x.orphans);
  process.exit(r.orphans_total ? 1 : 0);
}

module.exports = { audit, REFS };
