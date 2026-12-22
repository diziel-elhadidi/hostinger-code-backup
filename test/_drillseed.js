'use strict';
// 2026-12-22 (أمر main): تدريب التيستات يبدأ من نسخة حقيقية (548 جدول) بدل قاعدة فاضية (82).
// قبل كده كل تيست كان بياخد مجلد فاضي، فـ«أخضر» كانت معناها «أخضر على مخطط ناقص ٤٦٦ جدول».
// التنضيف إلزامي: أسماء · تليفونات · إيميلات · عناوين · أرقام قومية · مستندات.
// الـIDs والعلاقات ما بتتلمسش عشان الاختبارات ما تقعش. النسخة بتتحذف بعد كل تيست.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');

const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const BACKUP_DIR = '/home/u203575446/private-backups-diziel/db';
const TEMPLATE = path.join(DRILL_ROOT, process.env.TEMPLATE_NAME || 'restore-drill-seed-template-v2.db'); // 2026-12-22: قالب منفصل لكل ران
const MAX_TEMPLATE_AGE_MS = 60 * 60 * 1000;
const MIN_TABLES = 500;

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

function latestBackup() {
  try {
    const rows = fs.readdirSync(BACKUP_DIR)
      .filter((n) => /^app-\d{8}T\d{6}Z\.db$/.test(n))
      .map((n) => ({ n, t: fs.statSync(path.join(BACKUP_DIR, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    return rows.length ? path.join(BACKUP_DIR, rows[0].n) : null;
  } catch (e) { return null; }
}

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

// 2026-12-22: القالب يتفضّى من صفوف العمل — بنسيب جداول الإقلاع بس.
const KEEP_ROWS = /^(schema_migrations|secrets_registry|settings|lists|meta|schema_meta|dept_party|buttons)$|^geo_/i;
function purge(file) {
  const db = openDb(file); if (!db) return { error: 'node:sqlite غير متاح' };
  let trig = []; try { trig = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL").all(); } catch (e) { trig = []; }
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  let cleared = 0, rows = 0, failed = [];
  try {
    db.exec('BEGIN IMMEDIATE');
    for (const t of trig) { try { db.exec('DROP TRIGGER IF EXISTS "' + String(t.name).replace(/"/g, '""') + '"'); } catch (e) {} }
    for (const t of tables) {
      if (KEEP_ROWS.test(String(t))) continue;
      try { const r = db.prepare('DELETE FROM "' + t.replace(/"/g, '""') + '"').run(); if (r && r.changes) { cleared++; rows += Number(r.changes) || 0; } }
      catch (e) { failed.push(t); }
    }
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} db.close(); return { error: 'purge transaction: ' + String((e && e.message) || e) }; }
  for (const t of trig) { try { db.exec(String(t.sql)); } catch (e) {} }
  try { db.exec('VACUUM;'); } catch (e) {}
  db.close();
  return { cleared_tables: cleared, cleared_rows: rows, failed: failed.slice(0, 8), failed_count: failed.length };
}

function tableCount(file) {
  const db = openDb(file); if (!db) return -1;
  try { return db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c; }
  catch (e) { return -1; } finally { db.close(); }
}

// يبني قالب منضّف مرة واحدة (أو يعيد استخدامه لو لسه طازة)
function ensureTemplate(opts) {
  const o = opts || {};
  try {
    if (!o.force && fs.existsSync(TEMPLATE)) {
      const age = Date.now() - fs.statSync(TEMPLATE).mtimeMs;
      const n = tableCount(TEMPLATE);
      if (age < MAX_TEMPLATE_AGE_MS && n >= MIN_TABLES) return { template: TEMPLATE, reused: true, tables: n };
      console.log('TEMPLATE rebuild: tables=' + n + ' age_min=' + Math.round(age / 60000));
    }
  } catch (e) {}
  const src = latestBackup();
  if (!src) return { template: null, reason: 'مفيش نسخة احتياطية في ' + BACKUP_DIR };
  try { fs.rmSync(TEMPLATE, { force: true }); } catch (e) {}
  const r = spawnSync('sqlite3', [src, ".backup '" + TEMPLATE + "'"], { encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(TEMPLATE)) return { template: null, reason: 'فشل النسخ من ' + src + ' · ' + String((r.stderr || '').slice(0, 160)) };
  const sc = scrub(TEMPLATE);
  const pg = purge(TEMPLATE);
  const n = tableCount(TEMPLATE);
  if (n < MIN_TABLES) return { template: null, reason: 'القالب طلع ' + n + ' جدول (الحد ' + MIN_TABLES + ')', tables: n };
  return { template: TEMPLATE, source: src, scrubbed: sc, purged: pg, tables: n };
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

module.exports = { ensureTemplate, seedDrill, dropTemplate, latestBackup, tableCount, scrub, TEMPLATE, DRILL_ROOT };
