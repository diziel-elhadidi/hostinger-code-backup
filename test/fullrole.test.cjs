'use strict';
// test/fullrole.test.cjs — fullRole بيرجع نفس النتيجة سواء الصف عدّى على view() ولا لأ
const assert = require('node:assert');
const { fullRole } = require('../roles');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok   - ' + name); }
  catch (e) { fail++; console.log('FAIL - ' + name + ': ' + e.message); }
}

t('صف من غير role_full (دور كامل خام) يرجع الدور الكامل', () => {
  assert.strictEqual(fullRole({ role: 'ops_mgr' }), 'ops_mgr');
});

t('صف فيه role_full (بعد view) يرجع نفس النتيجة', () => {
  assert.strictEqual(fullRole({ role: 'operations', role_full: 'ops_mgr' }), 'ops_mgr');
});

t('الاتنين متساويين — ده اللي كان بيسقط بصمت', () => {
  const raw = { role: 'acc_mgr' };
  const viewed = { role: 'accountant', role_full: 'acc_mgr' };
  assert.strictEqual(fullRole(raw), fullRole(viewed));
  assert.strictEqual(fullRole(raw), 'acc_mgr');
});

t('صف فاضي أو null مايرميش', () => {
  assert.strictEqual(fullRole(null), '');
  assert.strictEqual(fullRole({}), '');
  assert.strictEqual(fullRole(undefined), '');
});

t('role_full بيكسب لو الاتنين موجودين', () => {
  assert.strictEqual(fullRole({ role: 'sales', role_full: 'sales_mgr' }), 'sales_mgr');
});

console.log('\nPASSED — ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
