'use strict';
// test/schema-code-only-tables.test.js — SCHEMA-CODE-ONLY-TABLES-40 (2026-12-25)
//
// القاعدة اللي البند بيقفلها: **مفيش جدول «مش عارف»**.
// كل `CREATE TABLE` في الكود لازم يكون واحد من اتنين:
//   (أ) موجود في schema.sql  ⇒ أي بيئة جديدة بتتبني منه
//   (ب) استثناء مكتوب صراحةً: تعليق `schema-exempt: <السبب>` في نفس الملف فوق الـCREATE
//
// الاستثناءات الحالية (٢) كلها ميجريشن بالـRENAME:
//   document_access_log_v2 (docacl-migrate2.js) · part_items_new (parts.js)
//
//   node test/schema-code-only-tables.test.js

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const schemaText = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const db = new DatabaseSync(':memory:');
db.exec(schemaText);
const inSchema = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
db.close();

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    // test/ مستثنى: التيستات بتعمل جداول مؤقتة لنفسها (fixtures) مش جزء من مخطط التشغيل
    if (['node_modules', '.git', 'data', '.testdata', 'public', 'app-private', 'test'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const codeOnly = [];
const exempt = [];
for (const f of walk(ROOT, [])) {
  const src = fs.readFileSync(f, 'utf8');
  const lines = src.split('\n');
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?([A-Za-z_][A-Za-z0-9_]*)["'`]?\s*\(/gi;
  let m;
  while ((m = re.exec(src))) {
    const t = m[1];
    if (inSchema.has(t)) continue;
    const line = src.slice(0, m.index).split('\n').length;
    const window = lines.slice(Math.max(0, line - 4), line).join('\n');
    const rec = path.relative(ROOT, f) + ':' + line + ' (' + t + ')';
    if (/schema-exempt\s*:/.test(window)) exempt.push(rec); else codeOnly.push(rec);
  }
}

ok(codeOnly.length === 0, 'SCHEMA-CODE-ONLY-TABLES-40: كل CREATE TABLE في الكود إما في schema.sql أو ليه schema-exempt — الباقي ' + codeOnly.length, codeOnly);
ok(exempt.length >= 2, 'SCHEMA-CODE-ONLY-TABLES-40: الاستثناءات المكتوبة موجودة (' + exempt.length + ')', exempt);

// الاستثناءان بعينهم لسه في مكانهم وسببهم مكتوب
for (const [file, table] of [['docacl-migrate2.js', 'document_access_log_v2'], ['parts.js', 'part_items_new']]) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const i = src.indexOf('CREATE TABLE ' + table);
  const before = i > 0 ? src.slice(Math.max(0, i - 600), i) : '';
  ok(i > 0 && /schema-exempt\s*:/.test(before), 'SCHEMA-CODE-ONLY-TABLES-40: ' + table + ' في ' + file + ' عليه schema-exempt مكتوب');
}

// الجداول الـ٢٩ اللي اتضافت بتبني فعلاً من schema.sql
const ADDED = ['agent_actions', 'backup_otp', 'bk_confirm_code', 'campaign_views', 'dz_coord', 'credit_notes', 'dz_customer_owner',
  'idem_keys', 'ka_tier_log', 'ka_credit_reviews', 'ka_manager_log', 'money_events', 'agent_nudges', 'knowledge_entries',
  'ops_roles', 'ops_role_runs', 'owner_incentive_rules', 'owner_incentive_awards', 'payment_demands', 'plan_proofs', 'plan_upload',
  'plan_decisions', 'offer_price_approvals', 'task_notes', 'task_edits', 'roadmap_imports', 'truck_plate_ops', 'seo_speed', 'op_issue_alerts'];
const missing = ADDED.filter((t) => !inSchema.has(t));
ok(missing.length === 0, 'SCHEMA-CODE-ONLY-TABLES-40: الـ٢٩ جدول كلهم بيتبنوا من schema.sql', missing);

console.log('\nSCHEMA-CODE-ONLY-TABLES-40: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
