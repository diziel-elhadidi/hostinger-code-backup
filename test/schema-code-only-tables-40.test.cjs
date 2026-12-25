'use strict';
// ============================================================================
// test/schema-code-only-tables-40.test.cjs — SCHEMA-CODE-ONLY-TABLES-40
//   العيب: ٢٩ جدول الكود بيكتب فيهم وهم موجودين على برود بس، مش في schema.sql — فقاعدة جديدة
//   (أو استرجاع) بتطلع ناقصة والكتابة بتتبلع.
//   الإصلاح: 2ae7546. الدليل: على 5a6fea78 بيفشل، على 2ae7546 بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const sql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
const NEED = ['agent_actions', 'credit_notes', 'money_events', 'knowledge_entries', 'ops_roles', 'owner_incentive_rules',
  'payment_demands', 'plan_proofs', 'plan_decisions', 'offer_price_approvals', 'task_notes', 'roadmap_imports',
  'truck_plate_ops', 'seo_speed', 'op_issue_alerts', 'idem_keys', 'campaign_views', 'backup_otp'];
const missingInFile = NEED.filter((t) => !new RegExp('CREATE TABLE IF NOT EXISTS\\s+"?' + t + '"?\\s*\\(', 'i').test(sql));
ok(missingInFile.length === 0, 'SCHEMA-CODE-ONLY-TABLES-40: كل الجداول المطلوبة مكتوبة في schema.sql', missingInFile);

const db = new DatabaseSync(':memory:');
let err = null;
try { db.exec(sql); } catch (e) { err = e; }
ok(!err, 'SCHEMA-CODE-ONLY-TABLES-40: schema.sql بينفّذ كامل من غير خطأ', err && String(err.message).slice(0, 160));
const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const missingInDb = NEED.filter((t) => !has(t));
ok(missingInDb.length === 0, 'SCHEMA-CODE-ONLY-TABLES-40: قاعدة جديدة فيها كل الجداول دي فعلًا', missingInDb);

// الكتابة في واحد منهم بقت بتنجح مش بتتبلع
let werr = null;
try { db.exec("INSERT INTO task_notes (id) VALUES (1)"); } catch (e) { werr = e; }
ok(!werr || !/no such table/i.test(String(werr.message)), 'SCHEMA-CODE-ONLY-TABLES-40: الكتابة في task_notes مش «no such table»', werr && String(werr.message).slice(0, 120));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
