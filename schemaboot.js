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

// بيقرا schema.sql ويطلع كل CREATE TABLE كامل (بقوس متوازن) — وبيعمل بس اللي جدوله مش موجود.
// مش بينفّذ الملف كله: مفيش triggers/views/indexes هنا، عشان الإقلاع يفضل خفيف وآمن على قاعدة قديمة.
function createMissingTables(db, schemaPath) {
  let text;
  try { text = fs.readFileSync(schemaPath, 'utf8'); } catch (e) { return 0; }
  const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`\[]?([A-Za-z_][A-Za-z0-9_]*)["'`\]]?\s*\(/gi;
  let n = 0, m;
  while ((m = re.exec(text))) {
    const name = m[1];
    if (have.has(name)) continue;
    const open = m.index + m[0].length - 1;
    let depth = 0, i = open, qc = null;
    for (; i < text.length; i++) {
      const ch = text[i];
      if (qc) { if (ch === qc) qc = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { qc = ch; continue; }
      if (ch === '(') depth++;
      else if (ch === ')') { depth--; if (depth === 0) break; }
    }
    if (depth !== 0) continue;
    let stmt = text.slice(m.index, i + 1).trim();
    const tail = text.slice(i + 1).match(/^\s*;/);
    stmt += ';';
    if (tail) re.lastIndex = i + 1 + tail[0].length;
    try { db.exec(stmt); have.add(name); n++; }
    catch (e) { /* الجدول هيتبني في الـfull schema أو في ensure بتاع الموديول */ }
  }
  return n;
}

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
    // 2026-12-25 (SILENT-CATCH-MASKS-SCHEMA): الإقلاع كان بيضيف أعمدة بس (schema:false)، فقاعدة
    // جديدة كانت بتفتقد ~٤٦٠ جدول موجودين في schema.sql. الجداول دي كان الكود بيعملها في ensure()
    // جوه try/catch بيرجّع null، و ALTER TABLE ... ADD COLUMN is_test عليها كان بيفشل بصمت
    // («[SCHEMA] جدول ناقص» + procsafe swallowed_write). هنا بنعمل **الجداول الناقصة بس** من
    // schema.sql (مش الـtriggers/views/full file) عشان مفيش تغيير على قاعدة قديمة كل جداولها موجودة.
    if (opts.createMissingTables !== false) {
      try { out.createdTables += createMissingTables(db, schemaPath); }
      catch (e) { out.failed.push('createMissingTables: ' + (e && e.message)); }
      addMissing();
    }
    if (!skipSchema) db.exec(schema);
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
