'use strict';
// إثبات استرجاع من غير مفتاح: كل أرشيف بيحمل أعداد صفوفه وقت البناء، والجدول الغلط بيبان.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

let M = {};
try { M = require(path.join(root, 'archivemeta')); } catch (e) { console.log('load archivemeta: ' + e.message); M = {}; }

ok(typeof M.countKeyTables === 'function', 'archivemeta بيصدّر countKeyTables');
ok(Array.isArray(M.KEY_TABLES) && M.KEY_TABLES.indexOf('operations') >= 0, 'قائمة الجداول الكبيرة فيها operations');

const dir = path.join(os.tmpdir(), 'dz-test-archivemeta-' + process.pid);
fs.mkdirSync(dir, { recursive: true });
const dbPath = path.join(dir, 'app.db');
const db = new DatabaseSync(dbPath);
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY); CREATE TABLE operations(id INTEGER PRIMARY KEY); CREATE TABLE offers(id INTEGER PRIMARY KEY);');
db.exec("INSERT INTO users(id) VALUES (1),(2),(3); INSERT INTO operations(id) VALUES (1),(2); INSERT INTO offers(id) VALUES (1),(2),(3),(4);");
if (typeof M.countKeyTables === 'function') {
  const c = M.countKeyTables(db, ['users', 'operations', 'offers', 'invoices']);
  ok(c.users === 3 && c.operations === 2 && c.offers === 4, 'بيعدّ الصفوف صح (3 · 2 · 4)');
  ok(c.invoices === null, 'جدول مش موجود → null مش صفر كدب');
  const d = M.diffMeta({ tables: 544, bytes: 100, rows: { users: 262, offers: 178 } }, { tables: 540, bytes: 90, rows: { users: 262, offers: 150 } });
  ok(d.tables[0] === 544 && d.tables[1] === 540, 'diffMeta بيطلّع فرق عدد الجداول');
  ok(d.rows.offers && d.rows.offers[0] === 178 && d.rows.offers[1] === 150, 'diffMeta بيطلّع فرق الصفوف');
  ok(!d.rows.users, 'الصفوف اللي متطابقة مش بتتحسب فرق');
}
db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}

const ba = fs.readFileSync(path.join(root, 'backuparchive.js'), 'utf8');
ok(/require\('\.\/archivemeta'\)/.test(ba), 'backuparchive بيستعمل archivemeta');
ok(/countKeyTables\(v\)/.test(ba), 'الأرشيف بيسجّل rows في الميتاداتا');
ok(/rows/.test(ba.slice(ba.indexOf('const meta ='), ba.indexOf('const meta =') + 400)), 'rows جوّه الـmeta اللي بيتكتب في latest.json');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
