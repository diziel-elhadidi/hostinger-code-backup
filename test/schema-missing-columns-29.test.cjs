'use strict';
// ============================================================================
// test/schema-missing-columns-29.test.cjs — SCHEMA-MISSING-COLUMNS-29
//   العيب: جداول/أعمدة الكود بيقراها وبيكتب فيها وهي مش في schema.sql، فقاعدة جديدة بتطلع ناقصة
//   والكتابة بتتبلع. الإصلاح: 766718e — خمسة جداول (debt_plans · debt_installments · debt_invoices ·
//   deposit_receipts · client_truck_asks) اتضافوا لـschema.sql.
//   الدليل: على cfb48d8c بيفشل، على 766718e بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const SCHEMA = path.join(__dirname, '..', 'schema.sql');
const sql = fs.readFileSync(SCHEMA, 'utf8');
const NEED = ['debt_plans', 'debt_installments', 'debt_invoices', 'deposit_receipts', 'client_truck_asks'];
for (const t of NEED) ok(new RegExp('CREATE TABLE IF NOT EXISTS\\s+"?' + t + '"?\\s*\\(', 'i').test(sql), 'SCHEMA-MISSING-COLUMNS-29: الجدول ' + t + ' موجود في schema.sql', null);

// بناء قاعدة من الملف نفسه — الجداول لازم تتcreate فعلًا
const db = new DatabaseSync(':memory:');
let execErr = null;
try { db.exec(sql); } catch (e) { execErr = e; }
ok(!execErr, 'SCHEMA-MISSING-COLUMNS-29: schema.sql بينفّذ كامل من غير خطأ', execErr && String(execErr.message).slice(0, 160));
const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
for (const t of NEED) ok(has(t), 'SCHEMA-MISSING-COLUMNS-29: قاعدة جديدة فيها جدول ' + t, null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
