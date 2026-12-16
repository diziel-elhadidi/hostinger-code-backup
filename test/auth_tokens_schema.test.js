'use strict';
// ============================================================================
// حارس أعمدة auth_tokens — ١٦ ديسمبر ٢٠٢٦
//
// العطل اللي حصل: جدول auth_tokens على برود اتخلق بنسخة قديمة (created_at بس،
// من غير replaced_by و last_used). و`CREATE TABLE IF NOT EXISTS` **مش بتعدّل
// جدول موجود**، فالكود بقى بيكتب في أعمدة مش موجودة، والتوكن بيفشل، والجدول فضل
// فاضي أسابيع من غير ما حد ياخد باله لأن الخطأ كان مبلوع.
//
// الاختبار بيعيد الشكل القديم بالحرف، وبيتأكد إن ensure() ما بتلمسوش وإن ملف الترحيل بيكمّله، وإن **كل عمود
// الكود بيكتب فيه** موجود في الجدول فعلًا.
//   node test/auth_tokens_schema.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const AT = require('../authtok');

let fails = 0;
const ok = (c, l, x) => {
  if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); }
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'authtok-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));

// الشكل القديم بالحرف زي ما كان على برود
db.exec('CREATE TABLE auth_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT, kind TEXT, expires TEXT, revoked_at TEXT, device TEXT, created_at TEXT)');
const cols = () => new Set(db.prepare('PRAGMA table_info(auth_tokens)').all().map((r) => String(r.name)));

const before = cols();
ok(!before.has('replaced_by'), 'الجدول القديم ناقص replaced_by فعلًا');
ok(!before.has('last_used'), 'الجدول القديم ناقص last_used فعلًا');
ok(before.has('created_at'), 'الجدول القديم فيه created_at');

// 2026-12-16 (قرار محمد): ensure() مبقتش بتضيف أعمدة. الشكل بيتغيّر بالترحيل بس.
AT.ensure(db);
const mid = cols();
ok(mid.size === before.size && !mid.has('replaced_by'), 'ensure() ما لمستش أعمدة الجدول الموجود');

// 2026-12-16 (قرار محمد): فحص التشغيل لازم يرمي برسالة واضحة على الشكل القديم
let ckErr = null; try { AT.checkColumns(db); } catch (e) { ckErr = e; }
ok(!!ckErr && /replaced_by/.test(ckErr.message) && /last_used/.test(ckErr.message) && /2026-12-16-auth_tokens-columns\.sql/.test(ckErr.message), 'checkColumns() بيرمي على الشكل القديم ويسمّي الأعمدة والترحيل', ckErr && ckErr.message);
ok(cols().size === before.size, 'checkColumns() ما ضافتش أعمدة');

// الترحيل نفسه: ملف القواعد الموجودة بيكمّل الجدول القديم
db.exec(fs.readFileSync(path.join(__dirname, '..', 'schema', 'migrations', '2026-12-16-auth_tokens-columns.sql'), 'utf8'));
const after = cols();
for (const [name] of AT.COLUMNS) ok(after.has(name), 'ملف الترحيل ضاف/لقى العمود: ' + name);
let ck2 = null; try { AT.checkColumns(db); } catch (e) { ck2 = e; }
ok(!ck2, 'checkColumns() بيعدّي بعد الترحيل', ck2 && ck2.message);
{ const fresh = new DatabaseSync(':memory:'); let e3 = null; try { AT.checkColumns(fresh); } catch (e) { e3 = e; } ok(!e3, 'checkColumns() بيعدّي على قاعدة فاضية (ensure بيعمل الجدول كامل)', e3 && e3.message); fresh.close(); }

// ملف المخطط (قاعدة فاضية) فيه نفس الأعمدة
const snap = fs.readFileSync(path.join(__dirname, '..', 'schema', 'prod-schema-20261216.sql'), 'utf8').match(/CREATE TABLE IF NOT EXISTS auth_tokens\(([^;]*)\);/);
for (const [name] of AT.COLUMNS) ok(!!snap && new RegExp('\\b' + name + '\\b').test(snap[1]), 'ملف المخطط فيه العمود: ' + name);

// كل عمود الكود بيكتب فيه لازم يكون موجود — ده اللي كان هيمنع العطل من الأول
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
ok(!insErr, 'INSERT بالشكل اللي الكود بيكتبه بينجح', insErr && insErr.message);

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
