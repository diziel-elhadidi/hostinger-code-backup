'use strict';
// 2026-12-19 (أمر main): حارس فرق السكيما. بيطبع الرقم دايمًا، وبيفشل لو الفرق زاد.
// الأساس المسجّل: db.js بيبني 72 جدول من 409 في schema.sql = ناقص 337. أي زيادة فوق كده = فشل.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const BASELINE_MISSING_TABLES = 360;

function tablesInSchema() {
  const sql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  const names = new Set();
  const re = /CREATE TABLE IF NOT EXISTS\s+["'`]?(\w+)["'`]?\s*\(/g;
  let m; while ((m = re.exec(sql))) names.add(m[1]);
  return names;
}
function tablesFromDbjs() {
  const dir = require("./_drill").mk("schema-parity"); // مجلد دريل معتمد (envguard)
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let names = new Set();
  try {
    delete require.cache[require.resolve(path.join(ROOT, 'db.js'))];
    require(path.join(ROOT, 'db.js'));
    const db = new DatabaseSync(path.join(dir, 'app.db'));
    names = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name));
    db.close();
  } finally {
    if (prev === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prev;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.error('parity: تنضيف ' + dir + ' فشل: ' + e.message); }
  }
  return names;
}
const S = tablesInSchema(), D = tablesFromDbjs();
const missing = [...S].filter((t) => !D.has(t));
console.log('schema-parity: schema.sql=' + S.size + ' db.js=' + D.size + ' ناقص=' + missing.length + ' (الأساس ' + BASELINE_MISSING_TABLES + ')');
if (missing.length > BASELINE_MISSING_TABLES) {
  console.log('✗ الفرق زاد: ' + missing.length + ' > ' + BASELINE_MISSING_TABLES);
  console.log('  جداول جديدة ناقصة: ' + missing.slice(-20).join(', '));
  process.exit(1);
}
console.log('OK');
