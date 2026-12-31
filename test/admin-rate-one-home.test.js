'use strict';
// ============================================================================
// admin-rate-one-home.test.js — قاعدة الإداري ليها بيت واحد: adminfee.rateFor.
//   invoices.js كان فيه نسخة طبق الأصل. القاعدة: أي مكان تاني بينادي، مش يعيد الحساب.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('invoices مابيعملش resolve للإداري بنفسه', () => {
  const s = read('invoices.js');
  assert.ok(!/rv\.source === 'trip' && rv\.pct && rv\.pct\.admin_fee_pct/.test(s),
    'لسه فيه نسخة محلية من قاعدة تجاوز النقلة');
});

test('invoices بينده adminfee.rateFor', () => {
  assert.ok(/require\('\.\/adminfee'\)\.rateFor\(opCode\)/.test(read('invoices.js')),
    'invoices مابيندش adminfee.rateFor');
});

test('التدقيق موجود في البيت الواحد', () => {
  assert.ok(read('adminfee.js').includes("'invoice_admin_rate_failed'"),
    'التدقيق مش في adminfee');
});

test('مفيش fallback للإداري مكتوب في invoices', () => {
  assert.ok(!/return \+require\('\.\/pricelayer'\)\.adminPct\(\) \|\| 0;/.test(read('invoices.js')),
    'لسه فيه fallback محلي في invoices');
});
