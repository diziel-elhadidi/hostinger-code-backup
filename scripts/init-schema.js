#!/usr/bin/env node
'use strict';
// ⚠️  مش للتنفيذ على برود. السكربت ده للبيئات الجديدة بس: CI · restore · شجرة تيست جديدة.
// بياخد schema.sql (409 جدول) ويعمله على قاعدة. كل الجمل IF NOT EXISTS، فالتنفيذ التاني مش بيعمل حاجة.
// الاستخدام: node scripts/init-schema.js --db /path/to/app.db
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
function die(m) { console.error('init-schema: ' + m); process.exit(1); }
let dbArg = null;
for (let i = 2; i < process.argv.length; i++) { if (process.argv[i] === '--db') dbArg = process.argv[++i]; }
const target = dbArg || (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'app.db') : null);
if (!target) die('محتاج --db <مسار القاعدة> أو DATA_DIR');
const abs = path.resolve(target);
// حارس برود: أي مسار تحت نطاق الإنتاج يترفض قبل أي فتح للقاعدة
const PROD = [/\/domains\/dashboard\.diziel\.app\//, /\/domains\/diziel\.app\//, /private-backups-diziel/, /\/ops-data\/app\.db$/];
if (process.env.NODE_ENV === 'production' || PROD.some((r) => r.test(abs))) die('مرفوض — ده مسار برود: ' + abs + ' — السكربت للبيئات الجديدة بس');
const count = (d) => d.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c;
const t0 = Date.now();
fs.mkdirSync(path.dirname(abs), { recursive: true });
const db = new DatabaseSync(abs);
const before = count(db);
const sql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
let err = null;
try { db.exec(sql); } catch (e) { err = e; }
const after = count(db);
db.close();
const ms = Date.now() - t0;
console.log('init-schema: ' + abs);
console.log('  قبل=' + before + ' بعد=' + after + ' جديد=' + (after - before) + ' وقت=' + ms + 'ms خطأ=' + (err ? err.message : 'لا'));
if (err) process.exit(1);
if (after < 400) die('عدد الجداول أقل من المتوقع (' + after + ' < 400)');
console.log('OK');
