'use strict';
// ============================================================================
// ops/gen-schema-cols.js — يولّد schema-cols.json من schema.sql (٣١ ديسمبر ٢٠٢٦)
//
// ليه: schemaboot بيطبّق schema.sql بـIF NOT EXISTS (فالجدول الموجود مايتغيّرش) وبعدها
//   بيضيف الأعمدة الناقصة من schema-cols.json بس. فأي عمود في schema.sql ومش في الـjson
//   عمره ما بيتضاف لقاعدة موجودة ⇒ الحقل يظهر في الشاشة والقيمة تتبلع في الحفظ.
//   الجرد على ab0dcbd3 لقى ٢٤٤١ عمود كده.
//
// القاعدة: **إضافي بحت**.
//   • الأعمدة والجداول الموجودة في الـjson بتفضل زي ما هي بالحرف (صفر تعديل على نوع أو افتراضي).
//   • اللي بيتضاف: جداول/أعمدة في schema.sql ومش في الـjson.
//   • مفيش حذف ولا تغيير نوع. أي تعارض نوع بيتطبع في التقرير ومش بيتغيّر.
//
// الاستخدام:
//   node ops/gen-schema-cols.js --write           # يكتب schema-cols.json
//   node ops/gen-schema-cols.js --report out.md   # تقرير الفرق بس، بدون كتابة
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const SCHEMA = path.join(ROOT, 'schema.sql');
const COLS = path.join(ROOT, 'schema-cols.json');

function buildFromSchema() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-cols-'));
  const dbp = path.join(dir, 'fresh.db');
  const db = new DatabaseSync(dbp);
  const sql = fs.readFileSync(SCHEMA, 'utf8');
  let warn = null;
  try { db.exec(sql); } catch (e) { warn = (e && e.message) || String(e); }
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  const out = {};
  for (const t of tables) {
    out[t] = db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => ({
      name: r.name, type: String(r.type || '').toUpperCase(), notnull: r.notnull ? 1 : 0, dflt: r.dflt == null ? null : r.dflt, pk: r.pk ? 1 : 0,
    }));
  }
  db.close();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  return { tables: out, warn };
}

function merge(oldJson, fromSchema) {
  const merged = { source: oldJson.source || 'prod app.db (read-only)', tables: {} };
  const addedTables = [], addedCols = [], typeMismatch = [];
  for (const [t, cols] of Object.entries(oldJson.tables || {})) merged.tables[t] = cols.slice();
  for (const [t, cols] of Object.entries(fromSchema)) {
    if (!merged.tables[t]) { merged.tables[t] = cols.slice(); addedTables.push({ table: t, cols: cols.length }); continue; }
    const have = new Map(merged.tables[t].map((c) => [c.name, c]));
    for (const c of cols) {
      if (!have.has(c.name)) { merged.tables[t].push(c); addedCols.push({ table: t, col: c.name, type: c.type }); continue; }
      const old = have.get(c.name);
      if (String(old.type || '').toUpperCase() !== c.type) typeMismatch.push({ table: t, col: c.name, json: old.type, sql: c.type });
    }
  }
  const jsonTables = Object.keys(oldJson.tables || {});
  const dropped = jsonTables.filter((t) => !fromSchema[t]);
  return { merged, addedTables, addedCols, typeMismatch, dropped };
}

function report({ addedTables, addedCols, typeMismatch, dropped }, fromSchema, oldJson, warn) {
  const byTable = {};
  for (const a of addedCols) (byTable[a.table] = byTable[a.table] || []).push(a.col);
  const rows = Object.entries(byTable).sort((a, b) => b[1].length - a[1].length);
  const L = [];
  L.push('# تقرير توليد `schema-cols.json` من `schema.sql`\n');
  L.push('**إضافي بحت:** الجداول والأعمدة الموجودة في الـjson بتفضل بالحرف — مفيش تعديل نوع ولا افتراضي ولا حذف.\n');
  L.push(`- جداول في \`schema.sql\`: **${Object.keys(fromSchema).length}**`);
  L.push(`- جداول في \`schema-cols.json\` (قبل): **${Object.keys(oldJson.tables || {}).length}**`);
  L.push(`- **جداول هتتضاف: ${addedTables.length}**`);
  L.push(`- **أعمدة هتتضاف: ${addedCols.length}**`);
  L.push(`- تعارض نوع (مش هيتغيّر): **${typeMismatch.length}**`);
  L.push(`- جداول في الـjson ومش في \`schema.sql\` (هتفضل زي ما هي): **${dropped.length}**`);
  if (warn) L.push(`\n> تحذير تنفيذ \`schema.sql\`: \`${warn.slice(0, 300)}\``);
  L.push('\n## الجداول اللي هتتضاف\n');
  L.push(addedTables.length ? addedTables.map((t) => `- \`${t.table}\` (${t.cols} عمود)`).join('\n') : '_مفيش_');
  L.push('\n## الأعمدة اللي هتتضاف — أكبر ٣٠ جدول\n');
  L.push('| الجدول | عدد | الأعمدة |\n|---|---|---|');
  for (const [t, cols] of rows.slice(0, 30)) L.push(`| \`${t}\` | ${cols.length} | ${cols.slice(0, 12).join(' · ')}${cols.length > 12 ? ' …' : ''} |`);
  if (typeMismatch.length) {
    L.push('\n## تعارض نوع — **مش هيتغيّر** (للمراجعة بس)\n');
    L.push('| الجدول | العمود | في الـjson | في schema.sql |\n|---|---|---|---|');
    for (const m of typeMismatch.slice(0, 40)) L.push(`| \`${m.table}\` | \`${m.col}\` | ${m.json} | ${m.sql} |`);
  }
  return L.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const ri = args.indexOf('--report');
  const oldJson = JSON.parse(fs.readFileSync(COLS, 'utf8'));
  const { tables: fromSchema, warn } = buildFromSchema();
  const res = merge(oldJson, fromSchema);
  const md = report(res, fromSchema, oldJson, warn);
  if (ri >= 0 && args[ri + 1]) { fs.writeFileSync(args[ri + 1], md); console.log('report → ' + args[ri + 1]); }
  else console.log(md);
  if (write) { fs.writeFileSync(COLS, JSON.stringify(res.merged, null, 1) + '\n'); console.log('written → ' + COLS); }
}
main();
