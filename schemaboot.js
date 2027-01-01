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

function splitCreateTables(sql) {
  const out = [];
  const kw = 'CREATE TABLE IF NOT EXISTS';
  let i = sql.toUpperCase().indexOf(kw);
  while (i >= 0) {
    const start = i;
    let j = i + kw.length;
    while (j < sql.length && /\s/.test(sql[j])) j++;
    let name = '';
    if (sql[j] === '"' || sql[j] === '`' || sql[j] === '[') {
      const q = sql[j] === '[' ? ']' : sql[j]; let k = j + 1;
      while (k < sql.length && sql[k] !== q) k++;
      name = sql.slice(j + 1, k); j = k + 1;
    } else {
      let k = j; while (k < sql.length && !/[\s(]/.test(sql[k])) k++;
      name = sql.slice(j, k); j = k;
    }
    while (j < sql.length && /\s/.test(sql[j])) j++;
    if (sql[j] !== '(') { i = sql.toUpperCase().indexOf(kw, start + kw.length); continue; }
    let depth = 0, end = -1;
    for (let k = j; k < sql.length; k++) {
      const ch = sql[k];
      if (ch === '(') depth++;
      else if (ch === ')') { depth--; if (depth === 0) { end = k; break; } }
    }
    if (end < 0) break;
    let semi = sql.indexOf(';', end);
    if (semi < 0) semi = sql.length - 1;
    out.push({ name: name, sql: sql.slice(start, semi + 1) });
    i = sql.toUpperCase().indexOf(kw, semi + 1);
  }
  return out;
}

function createMissingTables(db, opts = {}) {
  const schemaPath = opts.schemaPath || path.join(__dirname, 'schema.sql');
  if (!fs.existsSync(schemaPath)) return { skipped: 'no schema.sql at ' + schemaPath, created: [], failed: [] };
  // LAZY-TABLES-SILENT-EMPTY (١ يناير ٢٠٢٧): ٦٢ جدول بتتعمل كسول في ensure() بتاعة وحداتها — يعني
  // قبل أول فتح لشاشتهم مفيش الجدول خالص، وأي قراءة عليه بترجع فاضي في صمت (دفتر اليومية مثلًا).
  // الحل: الجداول دي بتتعمل عند الإقلاع مع باقي الجداول من schema-lazy.sql (مستخرجة حرفيًا من الوحدات).
  // schema.sql نفسها مولّدة من برود ومابتتعدلش بإيد — عشان كده الملف منفصل.
  const paths = [schemaPath];
  const lazyPath = opts.lazyPath || path.join(__dirname, 'schema-lazy.sql');
  if (opts.lazyTables !== false && lazyPath && fs.existsSync(lazyPath)) paths.push(lazyPath);
  const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => String(r.name)));
  const out = { created: [], failed: [] };
  const sql = paths.map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  for (const t of splitCreateTables(sql)) {
    if (have.has(t.name)) continue;
    try { db.exec(t.sql); out.created.push(t.name); have.add(t.name); }
    catch (e) { out.failed.push(t.name + ': ' + String((e && e.message) || e)); }
  }
  // الفهارس اللي معاها (منها UNIQUE — قيد سلامة مش أداء بس): بتتعمل على الجداول اللي بقت موجودة
  if (paths.length > 1) {
    for (const m of fs.readFileSync(lazyPath, 'utf8').matchAll(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS[^;]*;/gm)) {
      try { db.exec(m[0]); } catch (e) { out.failed.push('index: ' + m[0].slice(0, 60) + ' — ' + String((e && e.message) || e)); }
    }
  }
  if (out.created.length) console.log('[schemaboot] جداول ناقصة اتعملت (' + out.created.length + '): ' + out.created.join(', '));
  if (out.failed.length) console.error('[schemaboot] فشل إنشاء جداول ناقصة: ' + out.failed.join(' | '));
  return out;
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
      try {
        const mt = createMissingTables(db, { schemaPath });
        out.createdTables += (mt.created || []).length;
        if (mt.failed && mt.failed.length) out.failed.push(...mt.failed.map((x) => 'createMissingTables: ' + x));
      } catch (e) { out.failed.push('createMissingTables: ' + (e && e.message)); }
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

module.exports = { apply, applyOn, createMissingTables, splitCreateTables, DATA_DIR };

if (require.main === module) {
  const r = apply();
  console.log('SCHEMABOOT ' + JSON.stringify(r));
  if (r.failed && r.failed.length) process.exitCode = 2;
}
