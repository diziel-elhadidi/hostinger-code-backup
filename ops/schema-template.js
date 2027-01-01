'use strict';
// 2026-01-01 (أمر main): المولّد ده بناء قالب، مش تشغيل — بيعرّف نفسه للحارس قبل أي require لـdb.
process.env.DZ_SCHEMA_TEMPLATE_BUILD = '1';
// ops/schema-template.js — 2026-12-23 (أمر-٢٤٦، موافقة محمد 230339354)
// بيبني قالب السكيما اللي db.js بياخده للتيستات، من schema.sql نفسه.
// ليه: db.js بيعمل existsSync على /tmp/dz-schema-template.db وبينسخه — وملف فاضي ٠ بايت
// كان بيعدّي الفحص، فالتيستات تقرا قاعدة فاضية وتعدّي أو تفشل غلط.
// الاستخدام: node ops/schema-template.js <schema.sql> <out.db>
// الخروج: 0 = القالب مبني وعدد جداوله = عدد CREATE TABLE في schema.sql · 3 = مش مطابق · 2 = خطأ استخدام
//
// DRILL-TEMPLATE (2026-12-25، أمر main): العدّ كان بيعدّ «CREATE TABLE» اللي جوه تعليق كجدول،
// فـschema.sql الحقيقي كان بيطلع TPL_NAMES=599 وTPL_TABLES=598 والبواية ترفض كل ران.
// سببين: (١) التعليقات ماب تتشالش قبل العدّ، (٢) مجموعة «IF NOT EXISTS» الاختيارية كانت بترجع
// وتخلي الاسم الملتقط كلمة «if» نفسها. دلوقتي التعليقات بتتشال (بدون ما تلمس النصوص المحفوظة)،
// والعدّ بيعدّ CREATE TABLE الحقيقية بس.
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node ops/schema-template.js <schema.sql> <out.db>'); process.exit(2); }
const sql = fs.readFileSync(src, 'utf8');

// يشيل تعليقات SQL (-- لآخر السطر · /* */) من غير ما يلمس النص جوه '...' أو "..." أو `...`
function stripComments(s) {
  let out = '';
  let i = 0;
  const n = s.length;
  let quote = null;
  while (i < n) {
    const c = s[i];
    const d = s[i + 1];
    if (quote) {
      out += c;
      if (c === quote) {
        if (d === quote) { out += d; i += 2; continue; }
        quote = null;
      }
      i += 1;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; out += c; i += 1; continue; }
    if (c === '-' && d === '-') { while (i < n && s[i] !== '\n') i += 1; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(s[i] === '*' && s[i + 1] === '/')) i += 1; i += 2; continue; }
    out += c;
    i += 1;
  }
  return out;
}

const names = new Set();
const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([A-Za-z_][A-Za-z0-9_]*)/gi;
let m;
while ((m = re.exec(stripComments(sql)))) names.add(m[1].toLowerCase());
try { fs.rmSync(out, { force: true }); } catch (e) { }
const db = new DatabaseSync(out);
db.exec(sql);
// DRILL-SCHEMA-PARITY (١ يناير ٢٠٢٧، أمر main): schema.sql أنقص من برود — القالب بيتكمّل من بصمة برود
// (schema-cols.json عن طريق schemaboot) والتعادد لازم يطابق: ٦٧٩ جدول · ٣٠٦ عمود operations.
try { require('../schemaboot').applyOn(db); } catch (e) { console.error('TPL_COMPLETE_FAILED ' + ((e && e.message) || e)); }
const n = db.prepare("select count(*) c from sqlite_master where type='table' and name not like 'sqlite_%'").get().c;
const _opsCols = db.prepare('PRAGMA table_info("operations")').all().length;
const PARITY = { tables: 679, operations_columns: 306 };
if (n < PARITY.tables || _opsCols < PARITY.operations_columns) {
  console.error('TPL_PARITY_FAILED tables=' + n + '/' + PARITY.tables + ' operations_columns=' + _opsCols + '/' + PARITY.operations_columns);
  db.close(); try { fs.rmSync(out, { force: true }); } catch (e) { }
  process.exit(4);
}
db.close();
console.log('TPL_NAMES=' + names.size + ' TPL_TABLES=' + n + ' TPL_OPS_COLS=' + _opsCols);
process.exit((n > 0 && n >= PARITY.tables) ? 0 : 3);
