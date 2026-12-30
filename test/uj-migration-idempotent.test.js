'use strict';
// test/uj-migration-idempotent.test.js — UJ-PARTY-EMAIL: الميجريشن محروسة (idempotent).
// بيتأكد إن كل ALTER TABLE على parties محروس بفحص PRAGMA، وبيجرّب نفس المنطق مرتين
// على قاعدة مؤقتة — لازم ينجح مرتين من غير خطأ.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DB = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) الشكل: كل ALTER على parties محروس
const alters = DB.match(/ALTER TABLE "parties" ADD COLUMN[^'"]*"[a-z_]+" [A-Z]+/g) || [];
ok(alters.length >= 2, 'فيه ميجريشنات على parties (' + alters.length + ')');
for (const a of alters) {
  const col = (a.match(/ADD COLUMN "([a-z_]+)"/) || [])[1];
  ok(new RegExp("if \\(!hpa\\.has\\('" + col + "'\\)\\)").test(DB), 'العمود ' + col + ' محروس بفحص PRAGMA');
}
ok(/const hpa = new Set\(db\.prepare\('PRAGMA table_info\("parties"\)'\)\.all\(\)\.map\(r => r\.name\)\)/.test(DB), 'الفحص بيقرا أعمدة الجدول الحقيقية قبل الإضافة');

// ٢) السلوك: نفس المنطق مرتين على قاعدة مؤقتة
let DatabaseSync = null;
try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) { DatabaseSync = null; }
if (!DatabaseSync) { console.log('SKIP: node:sqlite غير متاح — الشكل اتفحص فوق بس'); }
else {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE "parties" (id INTEGER PRIMARY KEY, name TEXT)');
  const migrate = () => {
    const hpa = new Set(db.prepare('PRAGMA table_info("parties")').all().map((r) => r.name));
    if (!hpa.has('email')) db.exec('ALTER TABLE "parties" ADD COLUMN "email" TEXT');
    if (!hpa.has('owner_class')) db.exec('ALTER TABLE "parties" ADD COLUMN "owner_class" TEXT');
  };
  let threw = null;
  try { migrate(); migrate(); } catch (e) { threw = e.message; }
  ok(!threw, 'التشغيل مرتين متكسرش', threw);
  const cols = db.prepare('PRAGMA table_info("parties")').all().map((r) => r.name);
  ok(cols.includes('email') && cols.includes('owner_class'), 'الأعمدة اتضافت مرة واحدة', cols);
  db.prepare('INSERT INTO "parties" (name, email) VALUES (?, ?)').run('شركة النور', 'ops@alnoor.com');
  const row = db.prepare('SELECT name, email FROM "parties"').get();
  ok(row.email === 'ops@alnoor.com', 'العمود بيخزّن البريد فعلًا', row);
  db.close();
}

console.log('\nuj-migration-idempotent: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
