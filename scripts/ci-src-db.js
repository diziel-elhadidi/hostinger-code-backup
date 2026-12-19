'use strict';
// 2026-12-19 (أمر main): قاعدة مصدر للـCI مبنية من schema.sql.
// التيستات اللي بتنسخ ../ops-data/app.db (daily-archive · login-audit-truth · loginlock-authmethod ·
// mcp-key-init · account-delete-audit-scrub) كانت محجوبة في الـCI لأن الملف مش في الريبو.
// السكيما المصدر: schema.sql — دي اللي برود مبني عليها، وفيها أعمدة tasks الكاملة.
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'ops-data');
const DBF = path.join(OUT, 'app.db');
fs.mkdirSync(OUT, { recursive: true });
try { fs.rmSync(DBF, { force: true }); } catch (e) { }
const sql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const db = new DatabaseSync(DBF);
db.exec(sql);
const t = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c;
const v = db.prepare("SELECT count(*) c FROM pragma_table_info('tasks')").get().c;
db.close();
console.log('ci-src-db: ' + DBF + ' tables=' + t + ' tasks_cols=' + v + ' bytes=' + fs.statSync(DBF).size);
if (t < 10 || v < 20) { console.log('FAILED: السكيما ناقصة'); process.exit(1); }
console.log('OK');
