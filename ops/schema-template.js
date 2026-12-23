'use strict';
// ops/schema-template.js — 2026-12-23 (أمر-٢٤٦، موافقة محمد 230339354)
// بيبني قالب السكيما اللي db.js بياخده للتيستات، من schema.sql نفسه.
// ليه: db.js بيعمل existsSync على /tmp/dz-schema-template.db وبينسخه — وملف فاضي ٠ بايت
// كان بيعدّي الفحص، فالتيستات تقرا قاعدة فاضية وتعدّي أو تفشل غلط.
// الاستخدام: node ops/schema-template.js <schema.sql> <out.db>
// الخروج: 0 = القالب مبني وعدد جداوله = عدد CREATE TABLE في schema.sql · 3 = مش مطابق · 2 = خطأ استخدام
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node ops/schema-template.js <schema.sql> <out.db>'); process.exit(2); }
const sql = fs.readFileSync(src, 'utf8');
const names = new Set();
const re = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+["`]?([A-Za-z_][A-Za-z0-9_]*)/gi;
let m;
while ((m = re.exec(sql))) names.add(m[1].toLowerCase());
try { fs.rmSync(out, { force: true }); } catch (e) { }
const db = new DatabaseSync(out);
db.exec(sql);
const n = db.prepare("select count(*) c from sqlite_master where type='table' and name not like 'sqlite_%'").get().c;
db.close();
console.log('TPL_NAMES=' + names.size + ' TPL_TABLES=' + n);
process.exit((n > 0 && n === names.size) ? 0 : 3);
