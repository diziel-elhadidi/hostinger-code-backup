// بند AUTH-TOKENS-SCHEMA-TEST-RED — أعمدة auth_tokens (revoked_at/replaced_by/last_used/created_at) موجودة وensure مكررة آمنة (authtok.js). متحقق على برود 3c375fa7 كمان.
'use strict';
// ============================================================================
// حارس أعمدة auth_tokens — ١٦ ديسمبر ٢٠٢٦
//
// العطل الذي حدث: جدول auth_tokens على برود أُنشئ بنسخة قديمة (created_at فقط،
// دون replaced_by و last_used). و`CREATE TABLE IF NOT EXISTS` **لا تعدّل
// جدولًا موجودًا**، فأصبح الكود يكتب في أعمدة غير موجودة، ويفشل التوكن، وبقي الجدول
// فارغًا أسابيع دون أن ينتبه أحد لأن الخطأ كان مبلوعًا.
//
// الاختبار يعيد الشكل القديم بالحرف، ويتأكد أن ensure() تصلحه، وأن **كل عمود
// يكتب فيه الكود** موجود في الجدول فعلًا.
//   node test/auth_tokens_schema.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// 2026-12-19: db.js (عن طريق authtok) بيفحص envguard وقت التحميل — فلازم DATA_DIR يكون دريل قبل الـrequire.
const dir = require('./_drill').mk('authtok-');
process.env.DATA_DIR = dir;
const AT = require('../authtok');

let fails = 0;
const ok = (c, l, x) => {
  if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); }
};

const db = new DatabaseSync(path.join(dir, 'app.db'));

// الشكل القديم بالحرف زي ما كان على برود
// TEST-EDIT-CITES-DECISION: authtok.js:19 — الموديول بيعمل CREATE TABLE IF NOT EXISTS auth_tokens في مسار
// الإقلاع، فالجدول موجود قبل الزرع. التيست بيقيس ترقية مخطط قديم، فلازم يمسح الموجود الأول
// (DROP قبل الزرع بس — مفيش أي تغيير في الكود، ومفيش تليين: نفس المخطط القديم بيتزرع زي ما هو).
db.exec('DROP TABLE IF EXISTS auth_tokens');
db.exec('CREATE TABLE auth_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT, kind TEXT, expires TEXT, revoked_at TEXT, device TEXT, created_at TEXT)');
const cols = () => new Set(db.prepare('PRAGMA table_info(auth_tokens)').all().map((r) => String(r.name)));

const before = cols();
ok(!before.has('replaced_by'), 'الجدول القديم ناقص replaced_by فعلًا');
ok(!before.has('last_used'), 'الجدول القديم ناقص last_used فعلًا');
ok(before.has('created_at'), 'الجدول القديم فيه created_at');

AT.ensure(db);
const after = cols();
for (const [name] of AT.COLUMNS) ok(after.has(name), 'ensure() ضافت/لقت العمود: ' + name);

// كل عمود يكتب فيه الكود يجب أن يكون موجودًا — هذا ما كان سيمنع العطل من الأول
const src = fs.readFileSync(path.join(__dirname, '..', 'authtok.js'), 'utf8');
const used = new Set();
for (const m of src.matchAll(/INSERT INTO auth_tokens\(([^)]*)\)/g)) {
  m[1].split(',').forEach((c) => used.add(c.trim()));
}
for (const m of src.matchAll(/UPDATE auth_tokens SET ([^W]*?)WHERE/g)) {
  m[1].split(',').forEach((p) => used.add(p.split('=')[0].trim()));
}
ok(used.size >= 6, 'لقى أعمدة في الكود: ' + Array.from(used).join(', '));
for (const c of used) ok(after.has(c), 'عمود الكود موجود في الجدول: ' + c);

let threw = null;
try { AT.ensure(db); AT.ensure(db); } catch (e) { threw = e; }
ok(!threw, 'ensure() بتشتغل مكررة من غير ما ترمي', threw && threw.message);

let insErr = null;
try {
  db.prepare('INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created_at) VALUES(?,?,?,?,?,?)')
    .run(7, 'h', 'refresh', '2099-01-01T00:00:00.000Z', 'probe', new Date().toISOString());
} catch (e) { insErr = e; }
ok(!insErr, 'INSERT بالشكل الذي يكتبه الكود ينجح', insErr && insErr.message);

let updErr = null;
try {
  db.prepare('UPDATE auth_tokens SET revoked_at=?, replaced_by=?, last_used=? WHERE user_id=?')
    .run('x', '1', 'x', 7);
} catch (e) { updErr = e; }
ok(!updErr, 'UPDATE بـ replaced_by/last_used بينجح', updErr && updErr.message);

db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* مش مهم */ }

console.log(fails ? '\n' + fails + ' فشل' : '\nكله تمام');
process.exit(fails ? 1 : 0);
