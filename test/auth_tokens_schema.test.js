'use strict';
// ============================================================================
// حارس أعمدة auth_tokens — ١٧ ديسمبر ٢٠٢٦ (النسخة التانية)
//
// العطل الأصلي (١٦ ديسمبر): الجدول على برود اتخلق بنسخة قديمة (created_at بس،
// من غير replaced_by و last_used)، و`CREATE TABLE IF NOT EXISTS` مش بتعدّل جدول
// موجود، فالتوكن كان بيفشل في الصمت.
//
// القرار الجديد (قرار محمد ١٦-١٧ ديسمبر): مفيش ALTER وقت التشغيل. الترحيل هو
// الطريق الوحيد لتغيير السكيما، والكود **يقف بصوت عالي** لو الأعمدة ناقصة.
// الاختبار ده بيحرس الاتنين: إن ensure() مبقتش تضيف أعمدة، وإن checkColumns()
// بترفض برسالة واضحة، وإن كل عمود الكود بيكتب فيه معروف في COLUMNS.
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

// ١) ensure() مبقتش تضيف أعمدة — السكيما مش بتتغيّر وقت التشغيل
AT.ensure(db);
const after = cols();
ok(!after.has('replaced_by') && !after.has('last_used'), 'ensure() مبقتش تضيف أعمدة وقت التشغيل');

// ٢) checkColumns() بترفض بصوت عالي وبتسمّي الناقص
let msg = '';
try { AT.checkColumns(db); } catch (e) { msg = String(e && e.message || ''); }
ok(!!msg, 'checkColumns() بترفض الجدول الناقص');
ok(msg.indexOf('replaced_by') >= 0 && msg.indexOf('last_used') >= 0, 'الرسالة بتسمّي العمودين الناقصين', msg);
ok(msg.indexOf('2026-12-16-auth_tokens-columns.sql') >= 0, 'الرسالة بتقول اسم الترحيل المطلوب', msg);

// ٣) بعد الترحيل (بالإيد هنا) — checkColumns() بتعدّي
db.exec('ALTER TABLE auth_tokens ADD COLUMN replaced_by TEXT');
db.exec('ALTER TABLE auth_tokens ADD COLUMN last_used TEXT');
let passed = false;
try { passed = AT.checkColumns(db) === true; } catch (e) { passed = false; }
ok(passed, 'checkColumns() بتعدّي بعد الترحيل');

// ٤) كل عمود الكود بيكتب فيه معروف في COLUMNS
const names = AT.COLUMNS.map((c) => c[0]);
for (const n of ['created_at', 'replaced_by', 'last_used']) ok(names.indexOf(n) >= 0, 'COLUMNS فيه: ' + n);

try { db.close(); } catch (e) {}
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}

if (fails) { console.log('FAILED: ' + fails); process.exit(1); }
console.log('OK auth_tokens_schema');
