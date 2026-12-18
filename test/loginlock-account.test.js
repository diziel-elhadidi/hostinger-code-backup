'use strict';
// test/loginlock-account.test.js — قفل الحساب نفسه (بند 481 + تصحيح main 16:16Z):
// 10 محاولات فاشلة على نفس اسم المستخدم في 15 دقيقة = قفل كلمة السر 15 دقيقة، بغض النظر عن الـIP.
const assert = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const LL = require('../loginlock');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log('PASS ' + name); pass++; }
  catch (e) { console.log('FAIL ' + name + ' -> ' + (e && e.message)); fail++; }
}
function mkdb() {
  const db = new DatabaseSync(':memory:');
  const audited = [];
  const D = { db, audit: (user, action, entity, code, detail) => audited.push({ user, action, entity, code, detail }) };
  LL.ensure(D);
  return { D, audited };
}

t('lock_after_10_fails_from_different_ips', () => {
  const { D, audited } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  let last = null;
  for (let i = 0; i < 10; i++) {
    const ip = '203.0.113.' + (10 + i);            // 10 عناوين مختلفة
    last = LL.noteFailAccount(D, 'elhadidi', ip, t0 + i * 30e3);
  }
  assert.strictEqual(last.fails, 10);
  assert.ok(last.locked_until, 'no lock after 10 fails across different IPs');
  assert.strictEqual(last.alert, true, 'no alert on lock');
  assert.ok(last.ips >= 9, 'distinct ip count wrong: ' + last.ips);
  const left = LL.accountLockedFor(D, 'elhadidi', t0 + 10 * 30e3);
  assert.ok(left > 800 && left <= 900, 'remaining lock seconds off: ' + left);
  const line = LL.auditLock(D, 'elhadidi', '203.0.113.19', last, { headers: { 'user-agent': 'diziel-ai-staff/1' } });
  assert.ok(/ALERT_ACCOUNT_LOCK/.test(line));
  assert.strictEqual(audited.length, 1);
  assert.strictEqual(audited[0].action, 'login_lock_account');
  assert.strictEqual(audited[0].detail.ua, 'diziel-ai-staff/1');
});

t('nine_fails_no_lock', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 9; i++) LL.noteFailAccount(D, 'bob', '198.51.100.' + i, t0 + i * 1000);
  assert.strictEqual(LL.accountLockedFor(D, 'bob', t0 + 10e3), 0);
});

t('lock_expires_after_15_minutes', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 10; i++) LL.noteFailAccount(D, 'carol', '198.51.100.' + i, t0 + i * 1000);
  assert.ok(LL.accountLockedFor(D, 'carol', t0 + 20e3) > 0);
  assert.strictEqual(LL.accountLockedFor(D, 'carol', t0 + 16 * 60e3), 0, 'lock outlived 15 minutes');
});

t('window_resets_after_15_minutes', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 9; i++) LL.noteFailAccount(D, 'dave', '198.51.100.1', t0 + i * 1000);
  const r = LL.noteFailAccount(D, 'dave', '198.51.100.1', t0 + 16 * 60e3);   // بره النافذة
  assert.strictEqual(r.fails, 1, 'counter did not reset after window');
  assert.strictEqual(r.locked_until, null);
});

t('success_resets_account_counter', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 9; i++) LL.noteFailAccount(D, 'erin', '198.51.100.' + i, t0 + i * 1000);
  LL.resetAccount(D, 'erin', t0 + 10e3);
  assert.strictEqual(LL.accountLockedFor(D, 'erin', t0 + 11e3), 0);
  const r = LL.noteFailAccount(D, 'erin', '198.51.100.9', t0 + 12e3);
  assert.strictEqual(r.fails, 1, 'counter not reset by success');
});

t('other_accounts_unaffected', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 10; i++) LL.noteFailAccount(D, 'frank', '198.51.100.' + i, t0 + i * 1000);
  assert.ok(LL.accountLockedFor(D, 'frank', t0 + 20e3) > 0);
  assert.strictEqual(LL.accountLockedFor(D, 'grace', t0 + 20e3), 0);
});

t('case_and_spacing_do_not_bypass', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 5; i++) LL.noteFailAccount(D, 'Heidi', '198.51.100.' + i, t0 + i * 1000);
  for (let i = 5; i < 10; i++) LL.noteFailAccount(D, ' heidi ', '198.51.100.' + i, t0 + i * 1000);
  assert.ok(LL.accountLockedFor(D, 'HEIDI', t0 + 20e3) > 0, 'case/space variants bypassed the account counter');
});

t('approved_device_bypasses_password_block', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 10; i++) LL.noteFailAccount(D, 'ivan', '198.51.100.' + i, t0 + i * 1000);
  const blocked = LL.passwordBlocked(D, 'ivan', '198.51.100.50', { approvedDevice: true });
  assert.strictEqual(blocked.blocked, false);
  assert.strictEqual(blocked.reason, 'approved_device');
  const normal = LL.passwordBlocked(D, 'ivan', '198.51.100.50', {});
  assert.strictEqual(normal.blocked, true);
  assert.strictEqual(normal.reason, 'account_lock');
});

t('pair_rule_still_works_and_is_reported_separately', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 10; i++) LL.noteFail(D, '198.51.100.7', 'judy', t0 + i * 1000);
  const p = LL.passwordBlocked(D, 'judy', '198.51.100.7', {});
  assert.strictEqual(p.blocked, true);
  assert.ok(['account_lock', 'pair_lock'].includes(p.reason));
});

t('no_session_or_data_writes_in_lock_path', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(require.resolve('../loginlock.js'), 'utf8');
  assert.ok(!/DELETE\s+FROM\s+sessions/i.test(src), 'lock path touches sessions');
  assert.ok(!/UPDATE\s+users/i.test(src), 'lock path writes to users');
  assert.ok(/ACC_LOCK_MS\s*=\s*15\s*\*\s*60e3/.test(src), 'lock is not 15 minutes');
});

t('lock_is_audited_once_per_lock_not_per_fail', () => {
  const { D, audited } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  let alerts = 0;
  for (let i = 0; i < 15; i++) {
    const r = LL.noteFailAccount(D, 'ken', '198.51.100.' + (i % 7), t0 + i * 1000);
    if (r.alert) { LL.auditLock(D, 'ken', '198.51.100.1', r, null); alerts++; }
  }
  assert.strictEqual(alerts, 1, 'lock alerted more than once: ' + alerts);
  assert.strictEqual(audited.length, 1);
});

t('prune_keeps_active_lock', () => {
  const { D } = mkdb();
  const t0 = Date.parse('2026-12-17T16:00:00Z');
  for (let i = 0; i < 10; i++) LL.noteFailAccount(D, 'laura', '198.51.100.' + i, t0 + i * 1000);
  LL.prune(D, t0 + 60e3);
  assert.ok(LL.accountLockedFor(D, 'laura', t0 + 61e3) > 0, 'prune removed an active lock');
});

console.log(`RESULT ${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
