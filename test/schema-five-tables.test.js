'use strict';
// SCHEMA-MISSING-COLUMNS-29 (٢٠٢٦-١٢-٢٥): خمسة جداول كانت بتتعمل من موديولاتها بس، فقاعدة مبنية من
// schema.sql لوحدها كانت ناقصاها: debt_plans · debt_installments · debt_invoices · deposit_receipts · client_truck_asks.
// الهدف: قاعدة من schema.sql **لوحدها** تشتغل من غير أي موديول يعمل جدول.
require('./_harness').prepare('five-tables');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const TABLES = ['debt_plans', 'debt_installments', 'debt_invoices', 'deposit_receipts', 'client_truck_asks'];

// قاعدة فاضية تمامًا: schema.sql بس، مفيش db.js ومفيش أي موديول
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-five-'));
fs.writeFileSync(path.join(dir, '.drill'), '');
const db = new DatabaseSync(path.join(dir, 'schema-only.db'));
const r = require('../schemaboot').applyOn(db);
ok(!r.failed || r.failed.length === 0, 'SCHEMA-MISSING-COLUMNS-29: تطبيق schema.sql على قاعدة فاضية من غير فشل', r.failed && r.failed.slice(0, 3));

// ١) الجداول الخمسة موجودة من schema.sql لوحده
const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((x) => x.name));
for (const t of TABLES) ok(have.has(t), 'SCHEMA-MISSING-COLUMNS-29: ' + t + ' موجود في قاعدة مبنية من schema.sql لوحده');

// ٢) الأعمدة الحقيقية اللي الموديولات بتقراها موجودة
const cols = (t) => new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name));
const EXPECT = {
  debt_plans: ['code', 'party', 'op_code', 'total', 'count', 'status', 'contract_ref', 'is_test'],
  debt_installments: ['plan', 'seq', 'due_date', 'amount', 'status', 'paid_at', 'pay_ref', 'is_test'],
  debt_invoices: ['contract_ref', 'plan', 'party', 'kind', 'total', 'status', 'issued_at', 'is_test'],
  deposit_receipts: ['code', 'ledger_code', 'party', 'operation', 'amount', 'received_at', 'status', 'void_reason', 'is_test'],
  client_truck_asks: ['op', 'client', 'truck', 'driver', 'at', 'users', 'note', 'is_test'],
};
for (const [t, want] of Object.entries(EXPECT)) {
  const c = cols(t);
  const missing = want.filter((x) => !c.has(x));
  ok(missing.length === 0, 'SCHEMA-MISSING-COLUMNS-29: ' + t + ' فيه الأعمدة اللي الموديول بيستخدمها', missing);
}

// ٣) كتابة وقراءة حقيقية على كل جدول (مش وجود الاسم بس)
const w = (t, sql, ...a) => { try { db.prepare(sql).run(...a); return null; } catch (e) { return String((e && e.message) || e); } };
const errs = [
  w('debt_plans', "INSERT INTO debt_plans(code,party,total,count,status) VALUES('DP1','P1',1000,3,'نشط')"),
  w('debt_installments', "INSERT INTO debt_installments(plan,seq,due_date,amount,status) VALUES('DP1',1,'2026-12-30',333,'مستحق')"),
  w('debt_invoices', "INSERT INTO debt_invoices(contract_ref,plan,party,kind,total,status) VALUES('C1','DP1','P1','فاتورة',1000,'صادرة')"),
  w('deposit_receipts', "INSERT INTO deposit_receipts(code,ledger_code,party,amount,received_at) VALUES('DR1','L1','P1',500,'2026-12-25')"),
  w('client_truck_asks', "INSERT INTO client_truck_asks(op,client,truck,driver,at) VALUES('OP1','P1','T1','D1','2026-12-25')"),
].filter(Boolean);
ok(errs.length === 0, 'SCHEMA-MISSING-COLUMNS-29: كتابة صف على الخمسة جداول من غير خطأ', errs);

// ٤) الموديولات لسه بتعمل ensure() كطبقة أمان (مفيش كسر)
for (const m of ['debtplans', 'depositreceipts', 'clientapprove']) {
  let e = null; try { const mod = require('../' + m); if (typeof mod.ensure === 'function') mod.ensure(); } catch (e2) { e = String((e2 && e2.message) || e2); }
  ok(!e, 'SCHEMA-MISSING-COLUMNS-29: ' + m + '.ensure() لسه شغالة كطبقة أمان', e);
}

db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
console.log('\nschema-five-tables: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
