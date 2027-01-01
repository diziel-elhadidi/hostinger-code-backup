'use strict';
// ============================================================================
// clientprice-admin-one-home.test.js — نسبة الإداري في clientprice من البيت الواحد.
//   قبل: tripsplit.resolve(op).pct.admin_fee_pct — وده مثبّت على 'single'.
//   بعد: adminfee.rateFor — بيتبع default_case زي باقي النظام.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'clientprice.js'), 'utf8');

test('clientprice مابيقراش pct.admin_fee_pct مباشرة', () => {
  assert.ok(!/rv\.pct\.admin_fee_pct/.test(src), 'لسه فيه قراءة مباشرة لـpct.admin_fee_pct');
});

test('clientprice بينده adminfee.rateFor', () => {
  assert.ok(/require\('\.\/adminfee'\)\.rateFor\(op\.code\)/.test(src), 'مفيش نداء لـadminfee.rateFor');
});

test('مفيش سقوط على null في مسار الإداري', () => {
  assert.ok(!/adminPct = null;/.test(src), 'لسه فيه adminPct = null (مسار قديم)');
});
