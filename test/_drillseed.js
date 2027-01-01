'use strict';
// 2026-12-22 (أمر main): تدريب التيستات يبدأ من نسخة حقيقية (548 جدول) بدل قاعدة فاضية (82).
// قبل كده كل تيست كان بياخد مجلد فاضي، فـ«أخضر» كانت معناها «أخضر على مخطط ناقص ٤٦٦ جدول».
// التنضيف إلزامي: أسماء · تليفونات · إيميلات · عناوين · أرقام قومية · مستندات.
// الـIDs والعلاقات ما بتتلمسش عشان الاختبارات ما تقعش. النسخة بتتحذف بعد كل تيست.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');

// DEF-138 (٣١ ديسمبر ٢٠٢٦): المسار كان مثبّت على سيرفر الاختبار، فخارج السيرفر `ensureTemplate` بيفشل
//   بـ«unable to open database file» والفحص الرابع في schema-gaps بيدور على قاعدة مش موجودة ويعتبره نجاح.
//   بقى قابل للتغيير من البيئة، والافتراضي زي ما هو على السيرفر.
const DRILL_ROOT = process.env.DZ_DRILL_ROOT || '/home/u203575446/domains/test.diziel.app';
const TEMPLATE = path.join(DRILL_ROOT, 'restore-drill-seed-template.db');
const MAX_TEMPLATE_AGE_MS = 60 * 60 * 1000;
// DRILL-SCHEMA-PARITY (١ يناير ٢٠٢٧، أمر main): prod-schema-1226.sql أنقص من برود (٤٣ عمود في operations
// و٨٥ جدول)، فكل التيستات كانت بتثبت على سكيما مش زي برود. القالب بيتكمّل من بصمة برود
// (schema-cols.json عن طريق schemaboot)، والتحقق يفشل — مش بيحذّر — لو التعادد مش مطابق.
const PROD_PARITY = { tables: 679, operations_columns: 306 };
function completeFromProdFingerprint(file) {
  const db = openDb(file);
  if (!db) return { ok: false, reason: 'node:sqlite غير متاح' };
  try {
    try { require('../schemaboot').applyOn(db); }
    catch (e) { return { ok: false, reason: 'schemaboot: ' + ((e && e.message) || e) }; }
    const tables = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c;
    const ops = db.prepare('PRAGMA table_info("operations")').all().map((r) => r.name);
    return {
      ok: tables >= PROD_PARITY.tables && ops.length >= PROD_PARITY.operations_columns,
      tables: tables, operations_columns: ops.length,
      want_tables: PROD_PARITY.tables, want_operations_columns: PROD_PARITY.operations_columns,
    };
  } finally { try { db.close(); } catch (e) { } }
}

// أعمدة البيانات الشخصية — بالاسم، مش بالنوع، ومحددة عشان ما نكسرش أعمدة منطق
const PII = /^(name|full_name|client_name|party_name|driver_name|customer_name|contact_person|contact_name|owner_name|supplier_name|employee_name|payee|username_display)$|^(phone|phone2|mobile|whatsapp|tel|telephone|contact_phone)$|^(email|email2|contact_email)$|^(address|address_line|street|district|city|governorate|region|postal_code)$|^(national_id|nid|passport_no|passport|license_no|license_number|plate_no|plate|iban|account_no|card_no|tax_id|cr_no)$|^(filename|original_name|extracted_text)$/i;

// جداول بنية تحتية — أسماؤها مش بيانات شخصية، وتنضيفها بيكسر الإقلاع (schema_migrations) أو بيرمي UNIQUE
// 2026-12-22 (أمر main): النص الحر هو اللي بيتخبى فيه الاسم والتليفون («كلم أحمد على 010…»).
// بنقنّع الأنماط مش الأسماء: أسماء لوحدها مش مفتاح، لكن رقم تليون أو إيميل أو رقم قومي مفتاح.
const RX_EMAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
const RX_PHONE = /(?<!\d)01\d{9}(?!\d)/g;
const RX_NID = /(?<!\d)\d{14}(?!\d)/g;
const MASK_EMAIL = 'user@example.test';
const MASK_PHONE = '01000000000';
const MASK_NID = '00000000000000';
const NO_MASK_TABLES = /^(schema_migrations|secrets_registry|settings|lists|meta|schema_meta|dept_party|buttons)$|^geo_/i;

function latestBackup() { return null; }   // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:١٢ص): القالب مابيقراش باك أب برود

function openDb(file) {
  try { const { DatabaseSync } = require('node:sqlite'); return new DatabaseSync(file); }
  catch (e) { return null; }
}

function scrub(file) {
  const db = openDb(file);
  if (!db) return { error: 'node:sqlite غير متاح' };
  // 2026-12-22: جداول كتير عليها trigger «audit_no_update» بيرمي RAISE(ABORT) على أي UPDATE،
  // فالتنضيف كان بيفشل بصمت على parties/users. بنشيل المشغلات جوّه transaction ونرجّعها زي ما هي.
  let trig = [];
  try { trig = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL").all(); } catch (e) { trig = []; }
  let dropped = 0, restored = 0;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  let cols = 0, rows = 0, failed = [];
  const hits = { email: 0, phone: 0, nid: 0, rows: 0, cols: 0 };
  try {
    db.exec('BEGIN IMMEDIATE');
    for (const t of trig) { try { db.exec('DROP TRIGGER IF EXISTS "' + String(t.name).replace(/"/g, '""') + '"'); dropped++; } catch (e) {} }
    for (const t of tables) {
      if (NO_MASK_TABLES.test(String(t))) continue;
      let info = [];
      try { info = db.prepare('PRAGMA table_info("' + t.replace(/"/g, '""') + '")').all(); } catch (e) { continue; }
      for (const c of info) {
        const name = String(c.name || ''); const type = String(c.type || '').toUpperCase();
        if (!PII.test(name)) continue;
        const val = /INT|REAL|NUM/.test(type) ? 0 : '—';
        const q = '"' + t.replace(/"/g, '""') + '"';
        const qc = '"' + name.replace(/"/g, '""') + '"';
        const where = qc + ' IS NOT NULL AND ' + qc + "<>'' AND " + qc + "<>'—' AND " + qc + '<>0';
        try {
          const r = db.prepare('UPDATE ' + q + ' SET ' + qc + '=? WHERE ' + where).run(val);
          if (r && r.changes) { cols++; rows += Number(r.changes) || 0; }
        } catch (e) {
          // عمود عليه UNIQUE: نستخدم قيمة فريدة لكل صف بدل قيمة واحدة
          try {
            const r2 = db.prepare("UPDATE " + q + " SET " + qc + "='—'||rowid WHERE " + where).run();
            if (r2 && r2.changes) { cols++; rows += Number(r2.changes) || 0; }
          } catch (e2) { failed.push(t + '.' + name + ': ' + String((e2 && e2.message) || e2).slice(0, 80)); }
        }
      }
    }
    // (٢) قناع الأنماط على أعمدة النص الحر — تليفون / إيميل / رقم قومي
    for (const t of tables) {
      if (NO_MASK_TABLES.test(String(t))) continue;
      let info = [];
      try { info = db.prepare('PRAGMA table_info("' + t.replace(/"/g, '""') + '")').all(); } catch (e) { continue; }
      for (const c of info) {
        const name = String(c.name || ''); const type = String(c.type || '').toUpperCase();
        if (!/TEXT|CHAR|CLOB/.test(type) || PII.test(name)) continue;
        const q = '"' + t.replace(/"/g, '""') + '"';
        const qc = '"' + name.replace(/"/g, '""') + '"';
        let rows = [];
        try { rows = db.prepare('SELECT rowid AS r, ' + qc + ' AS v FROM ' + q + ' WHERE ' + qc + " IS NOT NULL AND typeof(" + qc + ")='text' AND " + qc + " LIKE '%_%'").all(); } catch (e) { continue; }
        const upd = (() => { try { return db.prepare('UPDATE ' + q + ' SET ' + qc + '=? WHERE rowid=?'); } catch (e) { return null; } })();
        if (!upd) continue;
        let changed = 0;
        for (const row of rows) {
          const v = String(row.v || '');
          if (v.length > 4000) continue;
          let nv = v;
          const e1 = nv.replace(RX_EMAIL, () => { hits.email++; return MASK_EMAIL; });
          const e2 = e1.replace(RX_PHONE, () => { hits.phone++; return MASK_PHONE; });
          const e3 = e2.replace(RX_NID, () => { hits.nid++; return MASK_NID; });
          if (e3 !== v) { try { upd.run(e3, row.r); changed++; } catch (e) {} }
        }
        if (changed) { hits.rows += changed; hits.cols++; }
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (e2) {}
    db.close();
    return { error: 'scrub transaction: ' + String((e && e.message) || e) };
  }
  for (const t of trig) { try { db.exec(String(t.sql)); restored++; } catch (e) { failed.push('trigger ' + t.name); } }
  try { db.exec('VACUUM;'); } catch (e) {}
  db.close();
  return { cols, rows, triggers_dropped: dropped, triggers_restored: restored, patterns: hits, failed: failed.slice(0, 5), failed_count: failed.length };
}

function tableCount(file) {
  const db = openDb(file); if (!db) return -1;
  try { return db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c; }
  catch (e) { return -1; } finally { db.close(); }
}

// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:١٢ص — (ج)): القالب بيتبنى من **مخطط برود الفاضي** —
// جداول وأعمدة وindexes بس، صفر صفوف. مفيش قراءة من private-backups ولا أي باك أب، ومفيش نسخ ولا scrub.
const SCHEMA_FILE = path.join(__dirname, 'prod-schema-1226.sql');
// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٤٦ص): القايمة دي = **ملفات النشرة بالترتيب**، مش «الملف اللي افتكرناه».
// قبل كده كانت مكتوبة بالاسم (mig-schema بس) فـapproved_by2 اللي في ملف منفصل فات، والقالب بنى على سكيما ناقصة عمود.
// أي ملف هنا مش موجود على القرص ⇒ MIGRATION_MISSING <file> والقالب مايتبنيش (مفيش سكوت).
// خارج القايمة بقصد: 20261225-gl-fin-audit-triggers.sql (خارج النشرة — موافقة لوحدها) و
// 20261225-snapshot-trip-rates.sql (متجاوَز: بيعمل INSERT في op_split ⇒ القالب مايبقاش صفر صفوف؛ اتقسم لـmig-op-split + mig-snapshot-trip-rates-1226).
const MIGRATIONS = [
  'mig-op-split-1226.sql',                      // ١) جدول op_split
  'mig-schema-1226.sql',                        // ٢) ١٨ جدول + ٤ indexes + ٨ أعمدة
  'mig-ratios-cases-1226.sql',                  // ٣) نسب sales_layer.cases (UPDATE — صفر أثر على قالب فاضي)
  'mig-snapshot-trip-rates-1226.sql',           // ٤) صفر SQL (الشق الجدولي في mig-op-split)
  '2026-12-25-owner-accounts-approved-by2.sql', // ٥) owner_pay_accounts.approved_by2
];
const MIGRATIONS_TAG = MIGRATIONS.join(',');

function buildFromSchema(target) {
  let DatabaseSync = null;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) { return { ok: false, reason: 'node:sqlite غير متاح' }; }
  let db = null;
  try {
    db = new DatabaseSync(target);
    db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
    for (const m of MIGRATIONS) {
      const mp = path.join(__dirname, '..', 'migrations', m);
      if (!fs.existsSync(mp)) {   // ٢٦ ديسمبر ٢٠٢٦: مفيش سكوت — ملف ترحيل ناقص = فشل صريح
        try { db.close(); } catch (x) {} db = null;
        try { fs.rmSync(target, { force: true }); } catch (x) {}
        return { ok: false, reason: 'MIGRATION_MISSING ' + m };
      }
      const txt = fs.readFileSync(mp, 'utf8');
      const clean = txt.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');   // تعليقات السطور بتتكسر قبل التقسيم
      try { db.exec(clean); } catch (e0) {
        for (const stmt of clean.split(';')) {
          const q = stmt.trim(); if (!q) continue;
          try { db.exec(q + ';'); } catch (e) { if (!/duplicate column|already exists/i.test(String(e && e.message))) { db.close(); return { ok: false, reason: m + ': ' + (e && e.message) }; } }
        }
      }
    }
    const cnt = (t) => { try { return db.prepare('SELECT count(*) c FROM "' + t + '"').get().c; } catch (e) { return -1; } };
    const rows = { operations: cnt('operations'), drivers: cnt('drivers'), parties: cnt('parties'), users: cnt('users'), settings: cnt('settings') };
    db.close(); db = null;
    return { ok: true, rows };
  } catch (e) { try { if (db) db.close(); } catch (x) {} return { ok: false, reason: String((e && e.message) || e) }; }
}

// ٢٨ ديسمبر ٢٠٢٦ (أمر main): القالب بيتبنى من مخطط **قاعدة التيست** الحيّة (جداول وأعمدة بس، صفر صفوف)
// بدل ملف مخطط مجمّد — أي عمود/جدول جديد يدخل الكود يدخل القالب معاه تلقائيًا. مفيش أي قراءة أو كتابة على برود.
const TEST_DB = String(process.env.DZ_DRILL_SOURCE || "/home/u203575446/domains/test.diziel.app/ops-data/app.db");

function testSchemaTag() {
  let db = null;
  try {
    const { DatabaseSync } = require("node:sqlite");
    db = new DatabaseSync(TEST_DB, { readOnly: true });
    const t = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c;
    let cols = 0;
    for (const r of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
      try { cols += db.prepare("SELECT count(*) c FROM pragma_table_info(?)").get(r.name).c; } catch (e) {}
    }
    return "testdb:t" + t + "c" + cols;
  } catch (e) { return "testdb:err"; } finally { try { if (db) db.close(); } catch (e) {} }
}

function buildFromTestSchema(target) {
  let db = null, src = null;
  try {
    const { DatabaseSync } = require("node:sqlite");
    src = new DatabaseSync(TEST_DB, { readOnly: true });
    db = new DatabaseSync(target);
    const rows = src.prepare("SELECT type, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 1 WHEN 'index' THEN 2 WHEN 'view' THEN 3 ELSE 4 END").all();
    let applied = 0, failed = [];
    for (const r of rows) { try { db.exec(r.sql); applied++; } catch (e) { failed.push(String(e && e.message).slice(0, 80)); } }
    const tables = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c;
    return { ok: tables > 100, tables, applied, failed: failed.slice(0, 5), reason: tables > 100 ? null : "TABLES_LOW " + tables };
  } catch (e) { return { ok: false, reason: String((e && e.message) || e) }; }
  finally { try { if (db) db.close(); } catch (e) {} try { if (src) src.close(); } catch (e) {} }
}

function ensureTemplate(opts) {
  const o = opts || {};
  try { fs.mkdirSync(DRILL_ROOT, { recursive: true }); } catch (e) { }   // DEF-138: المجلد مش موجود = القالب عمره ما يتبني
  // ٢٦ ديسمبر ٢٠٢٦: إعادة الاستخدام مشروطة كمان إن القالب اتبنى بنفس قايمة الترحيلات الحالية —
  // قالب قديم (<ساعة) بقايمة قديمة كان هيتعاد استخدامه بصمت ويرجّعنا لنفس الغلط.
  try {
    if (!o.force && fs.existsSync(TEMPLATE)) {
      const age = Date.now() - fs.statSync(TEMPLATE).mtimeMs;
      let tag = null; try { tag = fs.readFileSync(TEMPLATE + '.migrations', 'utf8').trim(); } catch (e) {}
      const wantTag = MIGRATIONS_TAG + "|" + testSchemaTag();
      if (age < MAX_TEMPLATE_AGE_MS && tag === wantTag) return { template: TEMPLATE, reused: true, empty: true, tables: tableCount(TEMPLATE) };
    }
  } catch (e) {}
  const wantTag2 = MIGRATIONS_TAG + "|" + testSchemaTag();
  try { if (fs.existsSync(TEMPLATE)) fs.copyFileSync(TEMPLATE, TEMPLATE + ".bak"); } catch (e) {}
  try { fs.rmSync(TEMPLATE, { force: true }); } catch (e) {}
  let r = buildFromTestSchema(TEMPLATE);
  if (!r.ok || !fs.existsSync(TEMPLATE)) r = buildFromSchema(TEMPLATE);
  if (!r.ok || !fs.existsSync(TEMPLATE)) return { template: null, reason: r.reason || 'فشل بناء القالب' };
  // تكملة من بصمة برود + تعادد صارم: أقل من برود = مفيش قالب يتسلّم
  const _parity = completeFromProdFingerprint(TEMPLATE);
  if (!_parity.ok) { try { fs.rmSync(TEMPLATE, { force: true }); } catch (e) { } return { template: null, reason: 'SCHEMA_PARITY_FAILED ' + JSON.stringify(_parity) }; }
  try { fs.writeFileSync(TEMPLATE + ".migrations", (MIGRATIONS_TAG + "|" + testSchemaTag())); } catch (e) {}
  return { template: TEMPLATE, source: 'prod-schema-1226.sql + ' + MIGRATIONS.join(','), empty: true, rows: r.rows, tables: tableCount(TEMPLATE) };
}

// تجهيز مجلد تدريب لتيست واحد
function seedDrill(dd, template) {
  fs.mkdirSync(dd, { recursive: true });
  fs.writeFileSync(path.join(dd, '.drill'), '');
  if (!template) return { seeded: false };
  try { fs.copyFileSync(template, path.join(dd, 'app.db')); return { seeded: true, tables: tableCount(path.join(dd, 'app.db')) }; }
  catch (e) { return { seeded: false, reason: String((e && e.message) || e) }; }
}

function dropTemplate() { try { fs.rmSync(TEMPLATE, { force: true }); } catch (e) {} }

module.exports = { ensureTemplate, buildFromSchema, buildFromTestSchema, seedDrill, dropTemplate, latestBackup, tableCount, scrub, completeFromProdFingerprint, PROD_PARITY, TEMPLATE, SCHEMA_FILE, DRILL_ROOT, MIGRATIONS, MIGRATIONS_TAG };
