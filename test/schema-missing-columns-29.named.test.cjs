'use strict';
// SCHEMA-MISSING-COLUMNS-29: قاعدة مبنية من schema.sql لوحده لازم فيها الخمس جداول الناقصة.
const N = require('./_named')('SCHEMA-MISSING-COLUMNS-29');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
N.req('schemaboot').applyOn(db);
const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
const miss = ['debt_plans', 'debt_installments', 'debt_invoices', 'deposit_receipts', 'client_truck_asks'].filter((t) => !have.has(t));
N.ok(miss.length === 0, 'الخمس جداول موجودة', 'ناقص=' + miss.join(','));
N.done();
