'use strict';
// حارس فرق السكيما — SCHEMA-MISSING-COLUMNS-29 (2026-12-25، قرار main: الاتجاه «ب»)
//
// الخلفية: التيست ده كان بيقارن `schema.sql` بقاعدة بيبنيها `db.js` من الصفر، و`db.js:482` بينادي
// `schemaboot.applyOn(db, {schema:false})` — أعمدة بس. فالفرق طلع ٤٦٣ و«الأساس» ٣٦٠، والتيست بقى أحمر
// على `release` نفسه (اتأكد في نسخة نضيفة قبل أي تعديل).
//
// القاعدة الجديدة:
//   ١) `schema.sql` لازم يبني قاعدة كاملة من الصفر — ده اللي أي بيئة جديدة (تيست/دريل) بتعتمد عليه.
//   ٢) `db.js` لوحده **مش كفاية** لبناء قاعدة: بيعمل جداول الكيانات بس. الفرق بين الاتنين **قايمة شغل**، مش فشل.
//   ٣) لو فيه قاعدة مصدر متاحة (قالب الدريل أو DZ_SRC_DB) بنقارن بيها كمان — دي الحقيقة اللي على السيرفر.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

function tablesInSchema() {
  const sql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  const names = new Set();
  const re = /CREATE TABLE IF NOT EXISTS\s+["'`]?(\w+)["'`]?\s*\(/g;
  let m; while ((m = re.exec(sql))) names.add(m[1]);
  return names;
}

// قاعدة من الصفر بـschema.sql كامل (سكيما فقط، من غير أي كتابة بيانات)
function tablesFromSchemaSql() {
  const dir = require('./_drill').mk('parity-schema');
  const file = path.join(dir, 'schema-only.db');
  let names = new Set();
  try {
    const db = new DatabaseSync(file);
    const r = require('../schemaboot').applyOn(db);
    names = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((x) => x.name));
    db.close();
    if (r && r.failed && r.failed.length) console.log('parity: schemaboot فشل في ' + r.failed.length + ' عنصر — أول واحد: ' + String(r.failed[0]).slice(0, 120));
  } catch (e) {
    console.log('parity: بناء قاعدة من schema.sql فشل — ' + (e && e.message));
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.error('parity: تنضيف ' + dir + ' فشل: ' + e.message); }
  }
  return names;
}

function tablesFromDbjs() {
  const dir = require('./_drill').mk('schema-parity');
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let names = new Set();
  try {
    delete require.cache[require.resolve(path.join(ROOT, 'db.js'))];
    require(path.join(ROOT, 'db.js'));
    const db = new DatabaseSync(path.join(dir, 'app.db'));
    names = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name));
    db.close();
  } finally {
    if (prev === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prev;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.error('parity: تنضيف ' + dir + ' فشل: ' + e.message); }
  }
  return names;
}

// مرجع ثابت من الريبو نفسه — مش من متغيّر بيئة.
// قبل كده كان بياخد DZ_SRC_DB، والبوابة هي الوحيدة اللي بتصدّره، فالفحص التالت كان بيشتغل جوّه البوابة
// ويتخطى لوحده: نفس الكوميت كان بيدي نتيجتين حسب مين شغّله. المرجع بقى هو نفس اللي قالب الدريل بيتبني منه:
// test/prod-schema-1226.sql + الترحيلات — بيتعمل هنا في مجلد تدريل وبيتمسح بعده.
function tablesFromReference() {
  const dir = require('./_drill').mk('parity-ref');
  const file = path.join(dir, 'reference.db');
  try {
    const built = require('./_drillseed').buildFromSchema(file);
    if (!built || !built.ok) {
      console.log('parity: بناء القاعدة المرجعية فشل — ' + ((built && built.reason) || 'سبب غير معروف'));
      return null;
    }
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const names = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name));
      return { file: 'test/prod-schema-1226.sql + migrations', tables: names };
    } finally { db.close(); }
  } catch (e) {
    console.log('parity: المرجع مش مقروء — ' + String((e && e.message) || e));
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.error('parity: تنضيف ' + dir + ' فشل: ' + e.message); }
  }
}

const S = tablesInSchema();
const B = tablesFromSchemaSql();
const D = tablesFromDbjs();

// ١) schema.sql كامل: أي بيئة بتتبنى من الصفر لازم تطلع منها القاعدة كلها
ok(S.size >= 500, 'SCHEMA-MISSING-COLUMNS-29: schema.sql فيه ' + S.size + ' جدول (>= ٥٠٠)', S.size);
ok(B.size >= S.size - 5, 'SCHEMA-MISSING-COLUMNS-29: تطبيق schema.sql على قاعدة فاضية بينشئ الجداول كلها (' + B.size + ' من ' + S.size + ')', { schema: S.size, built: B.size });

// ٢) db.js لوحده بقى كفاية لبناء قاعدة — SILENT-CATCH-MASKS-SCHEMA (2026-12-25)
//    قبل كده كان الإقلاع بينادي schemaboot بـschema:false (أعمدة بس)، فقاعدة جديدة كانت بتطلع
//    بـ٨٧ جدول من ٥٦٢. ده كان عيب مش قاعدة: الجداول الناقصة كانت بتتعمل في ensure() جوه try/catch
//    بيرجّع null، و is_test عليها كان بيفشل بصمت. الفحص القديم كان بيثبّت العيب كأنه سلوك مطلوب.
const notFromDbjs = [...S].filter((t) => !D.has(t));
ok(D.size > 0, 'SCHEMA-MISSING-COLUMNS-29: db.js بيعمل جداول الكيانات (' + D.size + ')', D.size);
ok(notFromDbjs.length === 0, 'SCHEMA-MISSING-COLUMNS-29: db.js لوحده بيعمل كل جداول schema.sql — ناقص ' + notFromDbjs.length, notFromDbjs.slice(0, 10));
console.log('   قايمة شغل (جداول في schema.sql مش من db.js): ' + notFromDbjs.length + ' — أول ١٠: ' + notFromDbjs.slice(0, 10).join(', '));

// ٣) المرجع (سكيما برود + الترحيلات): كل جدول فيه لازم يكون في schema.sql — ده الفرق الحقيقي اللي بيوجع
const SRC = tablesFromReference();
if (!SRC) {
  ok(false, 'SCHEMA-MISSING-COLUMNS-29: القاعدة المرجعية (prod-schema-1226 + الترحيلات) اتبنت — الفحص التالت لازم يتقاس مش يتخطى');
} else {
  const absent = [...SRC.tables].filter((t) => !S.has(t));
  ok(absent.length === 0, 'SCHEMA-MISSING-COLUMNS-29: كل جدول في القاعدة المرجعية موجود في schema.sql (' + SRC.tables.size + ' جدول)', absent.slice(0, 20));
}

console.log('\nschema-parity: schema.sql=' + S.size + ' · من schema.sql=' + B.size + ' · db.js=' + D.size + ' · ناقص من db.js=' + notFromDbjs.length + (SRC ? (' · المرجع=' + SRC.tables.size) : ' · المرجع=فشل'));
console.log('\nschema-parity: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
