'use strict';
// ============================================================================
// MISSING-15-TABLES (DEF-138) — الجداول اللي الكود بيعملها لنفسه لازم تكون في schema.sql
//
// العيب: ١٢ جدول كانوا بيتعملوا «كسول» جوه الموديول المالك (CREATE TABLE IF NOT EXISTS عند أول
//   استخدام) ⇒ قاعدة مبنية من schema.sql لوحدها (دريل/تيست/بيئة نضيفة) كانت ناقصاهم، وأول قراءة
//   فيهم ترمي «no such table» — والفيوين v_ledger_unified وv_fin_by_currency كانوا في schema.sql خلاص.
//   الإصلاح: الـDDL اتكتب صريح في schema.sql (كلهم IF NOT EXISTS، إضافة بس).
//
// الملف ده بيسقط على الكود القديم (١٢ جدول ناقصين) وبينجح بعد الإصلاح، وبيفضل حارس:
//   أي جدول بيتعمل جوه واحد من الموديولات المالكة ومش في schema.sql = فشل.
//   node test/MISSING-15-TABLES.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 300) : '')); } };

// قايمة البند: ١٢ جدول + ٢ فيو
const TABLES = ['request_steps', 'wallet_accounts', 'wallet_entries', 'wallet_moves', 'wallet_refunds', 'wallet_topups',
  'trip_diversions', 'track_revocations', 'user_prefs', 'weather_alerts', 'shipments', 'shipment_seq'];
const VIEWS = ['v_ledger_unified', 'v_fin_by_currency'];
// الموديولات المالكة — الحارس بيقرا منها أسماء الجداول اللي بتعملها
const OWNERS = ['reqsteps.js', 'wallet.js', 'clientwallet.js', 'diversions.js', 'pubtrack.js', 'clientprefs.js', 'weather.js', 'shipmentno.js'];

// قاعدة من schema.sql لوحده — مفيش db.js ومفيش أي موديول
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-missing15-'));
fs.writeFileSync(path.join(dir, '.drill'), '');
const dbFile = path.join(dir, 'schema-only.db');
const db = new DatabaseSync(dbFile);
const applied = require('../schemaboot').applyOn(db);

ok(!applied || !applied.failed || applied.failed.length === 0, '١) schema.sql بينفّذ كامل من غير فشل', applied && applied.failed && applied.failed.slice(0, 3));

const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%'").all().map((r) => String(r.name)));
const missingT = TABLES.filter((t) => !have.has(t));
ok(missingT.length === 0, '٢) الـ١٢ جدول موجودين في قاعدة مبنية من schema.sql لوحدها', missingT);
const missingV = VIEWS.filter((v) => !have.has(v));
ok(missingV.length === 0, '٣) الفيوين موجودين', missingV);

// ٤) مش وجود الاسم بس — كتابة وقراءة حقيقية على كل جدول
const write = (sql, ...a) => { try { db.prepare(sql).run(...a); return null; } catch (e) { return String((e && e.message) || e); } };
const read = (sql, ...a) => { try { return db.prepare(sql).get(...a); } catch (e) { return { err: String((e && e.message) || e) }; } };

ok(write("INSERT INTO request_steps (party_code, shipment, contact, insurance, updated_at) VALUES ('CD-1','S-1','0100','x','2027-01-01')") === null, '٤) request_steps بتقبل كتابة');
ok((read("SELECT party_code FROM request_steps WHERE party_code='CD-1'") || {}).party_code === 'CD-1', '٤) request_steps بترجّع الصف');

ok(write("INSERT INTO wallet_accounts (owner_type, owner_code, currency, created_at) VALUES ('party','CD-1','جنيه','2027-01-01')") === null, '٤) wallet_accounts بتقبل كتابة');
const w = read("SELECT id FROM wallet_accounts WHERE owner_code='CD-1'");
ok(w && Number(w.id) > 0, '٤) wallet_accounts بترجّع الصف');
ok(write("INSERT INTO wallet_entries (wallet_id, at, direction, amount, currency, channel, ref_type, created_at) VALUES (?,?,?,?,?,?,?,?)", Number(w.id), '2027-01-01', 'in', 100, 'جنيه', 'cash', 'manual', '2027-01-01') === null, '٤) wallet_entries بتقبل كتابة');

ok(write("INSERT INTO wallet_moves (party_code, kind, amount, direction, at) VALUES ('CD-1','topup',100,'in','2027-01-01')") === null, '٤) wallet_moves بتقبل كتابة');
ok(write("INSERT INTO wallet_topups (party_code, amount, method, created_at) VALUES ('CD-1',100,'cash','2027-01-01')") === null, '٤) wallet_topups بتقبل كتابة');
ok(write("INSERT INTO wallet_refunds (party_code, amount, created_at) VALUES ('CD-1',50,'2027-01-01')") === null, '٤) wallet_refunds بتقبل كتابة');
ok(write("INSERT INTO user_prefs (user_id, theme) VALUES (1,'dark')") === null, '٤) user_prefs بتقبل كتابة');
ok(write("INSERT INTO weather_alerts (op, metric, day, at) VALUES ('OP-1','wind','2027-01-01','2027-01-01')") === null, '٤) weather_alerts بتقبل كتابة');
ok(write("INSERT INTO track_revocations (track_no, at, by) VALUES ('TR-1','2027-01-01','qa')") === null, '٤) track_revocations بتقبل كتابة');
ok(write("INSERT INTO shipments (shipment_no, op_code, created_at) VALUES ('SH-1','OP-1','2027-01-01')") === null, '٤) shipments بتقبل كتابة');
ok(write("INSERT INTO shipment_seq (year, last) VALUES (2027, 1)") === null, '٤) shipment_seq بتقبل كتابة');
ok(write("INSERT INTO trip_diversions (op_code, party_code, new_to, reason, requested_at, updated_at) VALUES ('OP-1','CD-1','أسوان','اختبار','2027-01-01','2027-01-01')") === null, '٤) trip_diversions بتقبل كتابة');

// ٥) الحارس: أي جدول بيتعمل جوه موديول مالك ومش في schema.sql = فشل
const schemaSql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const inSchema = new Set();
for (const m of schemaSql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi)) { if (!/^(IF|NOT|EXISTS|TABLE)$/i.test(m[1])) inSchema.add(m[1]); }
const created = new Set();
for (const f of OWNERS) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of src.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi)) {
    if (/^[A-Za-z_]\w*$/.test(m[1]) && !/^(IF|NOT|EXISTS|TABLE)$/i.test(m[1])) created.add(f + ':' + m[1]);
  }
}
const notInSchema = [...created].filter((x) => !inSchema.has(x.split(':')[1]));
ok(notInSchema.length === 0, '٥) كل جدول بيعمله موديول مالك مكتوب في schema.sql', notInSchema);
const notBuilt = [...created].filter((x) => !have.has(x.split(':')[1]));
ok(notBuilt.length === 0, '٥) كل جدول بيعمله موديول مالك موجود فعلًا بعد بناء schema.sql لوحده', notBuilt);

db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}

console.log(fail ? '\nFAILED MISSING-15-TABLES — ' + fail + '/' + (pass + fail) : '\nOK MISSING-15-TABLES — ' + pass + '/' + pass + ' فحص: ١٢ جدول + ٢ فيو في schema.sql، وقاعدة من schema.sql لوحدها بتقرا وتكتب فيهم');
process.exit(fail ? 1 : 0);
