'use strict';
// ============================================================================
// test/missing-tables-swallow-writes.test.cjs — MISSING-TABLES-SWALLOW-WRITES (بند ٥٥)
//   العيب: الإقلاع بينفّذ schemaboot بـ{schema:false} (أعمدة بس)، فأي جدول اتضاف لـschema.sql
//   بعد ما القاعدة اتعملت عمره ما بيتعمل، والكود بيكتب فيه والخطأ بيتبلع ⇒ الشاشة بتقول «تم»
//   ومفيش حاجة اتحفظت.
//   الإصلاح: 9f6ca56 — schemaboot.createMissingTables(db) بينشئ **الجداول الناقصة بس** عند الإقلاع.
//   الدليل: على 4ee0661 بيفشل، على 9f6ca56 بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

let SB = null, loadErr = null;
try { SB = require('../schemaboot'); } catch (e) { loadErr = e; }
ok(!!SB, 'MISSING-TABLES-SWALLOW-WRITES: موديول schemaboot بيتحمّل', loadErr && loadErr.message);
ok(SB && typeof SB.createMissingTables === 'function', 'MISSING-TABLES-SWALLOW-WRITES: createMissingTables موجود (الإقلاع بينشئ الناقص)', SB && Object.keys(SB));

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT)");
db.exec("INSERT INTO users (username) VALUES ('u1')");
const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
ok(!has('content_items'), 'MISSING-TABLES-SWALLOW-WRITES: الجدول content_items ناقص قبل الإقلاع (زي برود)', null);

let out = null, err = null;
try { out = SB && SB.createMissingTables(db); } catch (e) { err = e; }
ok(!err, 'MISSING-TABLES-SWALLOW-WRITES: createMissingTables بيشتغل على قاعدة موجودة', err && String(err.message).slice(0, 140));
ok(has('content_items'), 'MISSING-TABLES-SWALLOW-WRITES: content_items اتعمل عند الإقلاع', out && out.created && out.created.slice(0, 5));
ok(has('campaigns') || has('debt_plans'), 'MISSING-TABLES-SWALLOW-WRITES: جدول تاني من schema.sql اتعمل كمان', out && out.created && out.created.length);
ok(!(out && out.failed && out.failed.length), 'MISSING-TABLES-SWALLOW-WRITES: مفيش جدول فشل إنشاؤه', out && out.failed);

// مفيش لمس لجدول موجود: البيانات لسه هناك
const u = db.prepare('SELECT username FROM users').get();
ok(u && u.username === 'u1', 'MISSING-TABLES-SWALLOW-WRITES: الجداول الموجودة ما اتلمستش (البيانات زي ما هي)', u);

// الكتابة في الجدول الجديد بقت بتنجح (مش بتتبلع)
let werr = null;
try { db.exec("INSERT INTO content_items (id) VALUES (1)"); } catch (e) { werr = e; }
ok(!werr || /no column|NOT NULL|constraint/i.test(String(werr.message)), 'MISSING-TABLES-SWALLOW-WRITES: الجدول موجود فمفيش «no such table» عند الكتابة', werr && String(werr.message).slice(0, 120));

const DB = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
ok(/schemaboot'\)\.createMissingTables\(db\)/.test(DB), 'MISSING-TABLES-SWALLOW-WRITES: الإقلاع في db.js بينادي createMissingTables', false);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
