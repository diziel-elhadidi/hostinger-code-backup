'use strict';
// ============================================================================
// SCHEMA-CODE-ONLY-63 (١ يناير ٢٠٢٧، أمر main) — ٦٣ جدول بيعملهم الكود لنفسهم لازم يتعملوا وقت البوت
//
// العيب: ٥١ جدول (فوق الـ١٢ في MISSING-15-TABLES) بيتعملوا CREATE داخل الموديول عند التحميل أو أول
//   استخدام ⇒ قاعدة نضيفة ترمي «no such table» لحد أول استخدام، والإنشاء الكسول بيتبلع في try/catch.
// الحل المعتمد: **مفيش DDL للجداول دي في schema.sql** (لو اتكتبت هناك، الموديولات بتلاقي الجدول موجود
//   فتتخطى ترقيات الأعمدة اللي جوه catch ⇒ DEF-138 طلع ٢٨ فرق). بدلها ملف `schema-code-only.sql`
//   بيتنفّذ **آخر خطوة في إقلاع db.js** (بعد كل الترقيات) بـCREATE TABLE IF NOT EXISTS.
//   node test/SCHEMA-CODE-ONLY-63.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 400) : '')); } };

// ١) ملف الـDDL موجود ومتوصّل في الإقلاع
const ddlPath = path.join(ROOT, 'schema-code-only.sql');
ok(fs.existsSync(ddlPath), '١) schema-code-only.sql موجود');
const ddl = fs.readFileSync(ddlPath, 'utf8');
const ddlTables = [...ddl.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi)].map((m) => m[1]);
ok(ddlTables.length === 51, '١) فيه ٥١ جدول في الملف', ddlTables.length);
const dbjs = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
ok(/schema-code-only\.sql/.test(dbjs) && /createMissingTables\(db, \{ schemaPath:/.test(dbjs), '١) الإقلاع بينفّذه كخطوة DDL واحدة (db.js)');

// ٢) مفيش DDL للجداول دي في schema.sql (قاعدة main)
const schemaSql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const inSchema = new Set([...schemaSql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi)].map((m) => m[1]));
const leaked = ddlTables.filter((t) => inSchema.has(t));
ok(leaked.length === 0, '٢) ولا واحد منهم اتكتب في schema.sql', leaked);

// ٣) قاعدة مبنية بالبوت فيها الـ٥١ كلهم + الأعمدة اللي كانت بتقع
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-codeonly63-'));
fs.writeFileSync(path.join(dir, '.drill'), '');
const prev = process.env.DATA_DIR;
process.env.DATA_DIR = dir;
let db;
try {
  delete require.cache[require.resolve('../db')];
  require('../db');
  db = new DatabaseSync(path.join(dir, 'app.db'));
} finally {
  if (prev === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prev;
}
const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => String(r.name)));
const notBuilt = ddlTables.filter((t) => !have.has(t));
ok(notBuilt.length === 0, '٣) كل الـ٥١ جدول موجودين بعد البوت', notBuilt);

const cols = (t) => new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
ok(cols('client_penalties').has('collected_amount'), '٣) client_penalties.collected_amount موجود (كان بيقع)', [...cols('client_penalties')]);
ok(cols('party_contacts').has('phone') && cols('operating_units').has('truck'), '٣) party_contacts/operating_units بأعمدتها');

// ٤) والـ١٢ في MISSING-15-TABLES لسه في schema.sql (مالهمش علاقة بالقرار ده)
const twelve = ['request_steps', 'wallet_accounts', 'wallet_entries', 'wallet_moves', 'wallet_refunds', 'wallet_topups', 'trip_diversions', 'track_revocations', 'user_prefs', 'weather_alerts', 'shipments', 'shipment_seq'];
ok(twelve.every((t) => inSchema.has(t)), '٤) الـ١٢ جدول بتوع MISSING-15-TABLES لسه في schema.sql', twelve.filter((t) => !inSchema.has(t)));
ok(twelve.every((t) => have.has(t)), '٤) والـ١٢ موجودين بعد البوت', twelve.filter((t) => !have.has(t)));

db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}

console.log(fail ? '\nFAILED SCHEMA-CODE-ONLY-63 — ' + fail + '/' + (pass + fail) : '\nOK SCHEMA-CODE-ONLY-63 — ' + pass + '/' + pass + ' فحص: ٥١ جدول بيتعملوا وقت البوت من ملف واحد، ومفيش DDL ليهم في schema.sql');
process.exit(fail ? 1 : 0);
