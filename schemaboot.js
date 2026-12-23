'use strict';
// schemaboot.js — المخطط القانوني عند الإقلاع (ملف جديد، قسم الأمن والـIT)
// بيطبّق schema.sql (كله IF NOT EXISTS) + يضيف الأعمدة الناقصة من schema-cols.json.
// مفيش أي كتابة على البيانات: CREATE TABLE/INDEX/TRIGGER/VIEW و ALTER TABLE ADD COLUMN بس.
// مفيش DROP، ومفيش DELETE، ومفيش UPDATE.
//
// طريقتين للاستخدام:
//   require('./schemaboot').applyOn(db)   // على اتصال مفتوح بالفعل (التوصيل المفضّل: db.js بعد فتح القاعدة)
//   require('./schemaboot').apply()       // تفتح القاعدة بنفسها من DATA_DIR (تشغيل يدوي/سكربت)
const fs = require('node:fs');
const path = require('node:path');

// 2026-12-22 (أمر main): التيست اللي مبيحطش DATA_DIR ميعملش قاعدة جوه شجرة الكود —
// ياخد مجلد معزول تحت /tmp (dz-test-*). برود والتيست المنشور بيحطوا DATA_DIR بنفسهم فمش متأثرين.
const _osT = require('node:os');
const _isTestTree = /\/domains\/test\.diziel\.app\//.test(__dirname + '/') || fs.existsSync(path.join(__dirname, '.dz-test-env'));
const DATA_DIR = process.env.DATA_DIR || (_isTestTree
  ? path.join(_osT.tmpdir(), 'dz-test-' + path.basename(__dirname) + '-' + process.pid)
  : path.join(__dirname, 'data'));
// حارس 2026-12-22 (أمر main): /tmp مسموح (معزول)؛ الممنوع هو DATA_DIR جوه شجرة برود من كود مش برود.
// استثناء 2026-12-18 (أمر main): الـCI بس — الشرطين في ops/tmpguard.js (كود تحت /home/runner/work + بيانات جوه RUNNER_TEMP).
const { tmpRefusedByGuard } = require('./ops/tmpguard');
if (tmpRefusedByGuard(DATA_DIR, __dirname)) {
  throw new Error('DATA_DIR inside a prod tree refused: ' + DATA_DIR + ' — tests must not point at prod data (/tmp is fine)');
}

function q(name) { return '"' + String(name).replace(/"/g, '""') + '"'; }

function applyOn(db, opts = {}) {
  const schemaPath = opts.schemaPath || path.join(__dirname, 'schema.sql');
  const colsPath = opts.colsPath || path.join(__dirname, 'schema-cols.json');
  if (!fs.existsSync(schemaPath)) return { skipped: 'no schema.sql at ' + schemaPath };
  const skipSchema = opts.schema === false;   // 2026-12-19 (CI): الإقلاع يضيف أعمدة بس — مش بينفّذ schema.sql كامل
  const schema = skipSchema ? '' : fs.readFileSync(schemaPath, 'utf8');
  const manifest = fs.existsSync(colsPath) ? JSON.parse(fs.readFileSync(colsPath, 'utf8')) : { tables: {} };
  const out = { createdTables: 0, createdOther: 0, colsAdded: 0, failed: [] };
  const snap = () => new Set(db.prepare("SELECT type || ':' || name AS k FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all().map(r => r.k));
  const before = snap();
  try { db.exec('PRAGMA busy_timeout=5000;'); } catch (e) {}
  db.exec('BEGIN');
  try {
    // 2026-12-19 (CI): الأعمدة الناقصة بتتضاف **قبل** schema.sql — لأن schema.sql فيها triggers/views
    // بتشاور على أعمدة جديدة (auto_key مثلًا)، فقاعدة قديمة كانت بتفشل كلها وترجع من غير أي عمود.
    const addMissing = () => {
      for (const [tbl, defs] of Object.entries(manifest.tables || {})) {
        let have;
        try { have = new Set(db.prepare('PRAGMA table_info(' + q(tbl) + ')').all().map(r => r.name)); } catch (e) { continue; }
        if (!have.size) continue;
        for (const c of defs) {
          if (have.has(c.name)) continue;
          const type = c.type || 'TEXT';
          const def = c.dflt !== null && c.dflt !== undefined ? ' DEFAULT ' + c.dflt : '';
          try { db.exec('ALTER TABLE ' + q(tbl) + ' ADD COLUMN ' + q(c.name) + ' ' + type + def); out.colsAdded++; }
          catch (e) { out.failed.push(tbl + '.' + c.name + ': ' + e.message); }
        }
      }
    };
    addMissing();
    if (!skipSchema) db.exec(schema);
    // FX-CENTER (2026-12-23): الإقلاع بيمشي بـschema:false (أعمدة بس)، فالـviews اللي في schema.sql
    //   ما كانتش بتتنفّذ أبدًا — فشاشة مركز العملات بتقع على v_fin_by_currency وv_ledger_unified.
    //   الـviews بتتنفّذ دايمًا: كلها IF NOT EXISTS، وفشل واحدة بيتسجل ومش بيوقف الإقلاع.
    try {
      const _vsrc = fs.readFileSync(schemaPath, 'utf8');
      const _views = _vsrc.match(/CREATE\s+VIEW[\s\S]*?;/gi) || [];
      for (const _v of _views) {
        try { db.exec(_v); } catch (e) {
          const _n = (_v.match(/VIEW\s+IF\s+NOT\s+EXISTS\s+[\"']?(\w+)/i) || [null, '?'])[1];
          out.failed.push('view ' + _n + ': ' + e.message);
        }
      }
    } catch (e) { out.failed.push('views: ' + e.message); }
    const after = snap();
    for (const k of after) if (!before.has(k)) { if (k.startsWith('table:')) out.createdTables++; else out.createdOther++; }
    for (const [tbl, defs] of Object.entries(manifest.tables || {})) {
      let have;
      try { have = new Set(db.prepare('PRAGMA table_info(' + q(tbl) + ')').all().map(r => r.name)); } catch (e) { continue; }
      if (!have.size) continue;                       // الجدول لسه مش موجود — schema.sql مسؤولة عنه
      for (const c of defs) {
        if (have.has(c.name)) continue;
        const type = c.type || 'TEXT';
        const def = c.dflt !== null && c.dflt !== undefined ? ' DEFAULT ' + c.dflt : '';
        try { db.exec('ALTER TABLE ' + q(tbl) + ' ADD COLUMN ' + q(c.name) + ' ' + type + def); out.colsAdded++; }
        catch (e) { out.failed.push(tbl + '.' + c.name + ': ' + e.message); }
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (e2) {}
    out.failed.push('script: ' + (e && e.message));
  }
  return out;
}

function apply(opts = {}) {
  const { DatabaseSync } = require('node:sqlite');
  const dir = opts.dataDir || DATA_DIR;
  const dbfile = opts.dbfile || path.join(dir, 'app.db');
  if (!fs.existsSync(dbfile)) return { skipped: 'no db at ' + dbfile };
  const db = new DatabaseSync(dbfile);
  const out = applyOn(db, opts);
  db.close();
  return out;
}

module.exports = { apply, applyOn, DATA_DIR };

if (require.main === module) {
  const r = apply();
  console.log('SCHEMABOOT ' + JSON.stringify(r));
  if (r.failed && r.failed.length) process.exitCode = 2;
}
