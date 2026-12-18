'use strict';
// test/loginlock-24h.test.js — قاعدة الـ24 ساعة (قرار main 17:03Z):
// 20 فشل على نفس الحساب في 24 ساعة = تنبيه + قفل 15 دقيقة، بغض النظر عن الإيقاع وعن الـIP، ومن غير مساس بالجلسات.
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
  const D = { db, audit: (user, action, entity, code, detail) => audited.push({ user, action, detail }) };
  LL.ensure(D);
  return { D, audited };
}
const T0 = Date.parse('2026-12-17T00:00:00Z');
const HALF_HOUR = 30 * 60e3;

t('slow_bot_never_trips_15min_rule', () => {
  const { D } = mkdb();
  let last = null;
  for (let i = 0; i < 19; i++) last = LL.noteFailAccount(D, 'elhadidi', '196.154.24.142', T0 + i * HALF_HOUR);
  assert.strictEqual(LL.accountLockedFor(D, 'elhadidi', T0 + 19 * HALF_HOUR), 0, '15-min rule fired on a slow bot (should not)');
  assert.strictEqual(LL.accountLocked24For(D, 'elhadidi', T0 + 19 * HALF_HOUR), 0, '24h lock fired at 19 fails');
  assert.strictEqual(last.fails24, 19);
});

t('20th_slow_fail_locks_for_15_minutes', () => {
  const { D } = mkdb();
  let last = null;
  for (let i = 0; i < 20; i++) last = LL.noteFailAccount(D, 'elhadidi', '196.154.24.142', T0 + i * HALF_HOUR);
  assert.strictEqual(last.alert, true, 'no alert at 20 fails');
  assert.strictEqual(last.alert24, true);
  assert.strictEqual(last.rule, '24h');
  const tLock = T0 + 19 * HALF_HOUR;
  const left = LL.accountLocked24For(D, 'elhadidi', tLock + 1000);
  assert.ok(left > 0 && left <= 900, 'lock duration wrong: ' + left);
});

t('24h_lock_blocks_password_but_not_approved_device', () => {
  const { D } = mkdb();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'elhadidi', '196.154.24.142', T0 + i * HALF_HOUR);
  const tLock = T0 + 19 * HALF_HOUR + 1000;
  const b = LL.passwordBlocked(D, 'elhadidi', '196.154.24.142', { t: tLock });
  assert.strictEqual(b.blocked, true);
  assert.strictEqual(b.reason, 'account_lock_24h');
  const a = LL.passwordBlocked(D, 'elhadidi', '196.154.24.142', { approvedDevice: true });
  assert.strictEqual(a.blocked, false);
});

t('24h_lock_expires_and_does_not_extend_forever', () => {
  const { D } = mkdb();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'bob', '198.51.100.1', T0 + i * HALF_HOUR);
  const tLock = T0 + 19 * HALF_HOUR + 1000;
  assert.ok(LL.accountLocked24For(D, 'bob', tLock) > 0);
  assert.strictEqual(LL.accountLocked24For(D, 'bob', tLock + 16 * 60e3), 0, '24h lock outlived 15 minutes');
});

t('success_clears_24h_counter_and_lock', () => {
  const { D } = mkdb();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'carol', '198.51.100.1', T0 + i * HALF_HOUR);
  LL.resetAccount(D, 'carol', T0 + 20 * HALF_HOUR + 1000);
  assert.strictEqual(LL.accountLocked24For(D, 'carol', T0 + 20 * HALF_HOUR + 2000), 0);
  const r = LL.noteFailAccount(D, 'carol', '198.51.100.1', T0 + 20 * HALF_HOUR + 3000);
  assert.strictEqual(r.fails24, 1, '24h counter not reset by success');
});

t('24h_window_rolls_off_after_a_day', () => {
  const { D } = mkdb();
  for (let i = 0; i < 19; i++) LL.noteFailAccount(D, 'dave', '198.51.100.1', T0 + i * HALF_HOUR);
  const r = LL.noteFailAccount(D, 'dave', '198.51.100.1', T0 + 25 * 3600e3);   // بعد 24 ساعة من أول محاولة
  assert.strictEqual(r.fails24, 1, '24h window did not roll off: ' + r.fails24);
  assert.strictEqual(r.alert, false);
});

t('24h_rule_ignores_ip_changes', () => {
  const { D } = mkdb();
  let last = null;
  for (let i = 0; i < 20; i++) last = LL.noteFailAccount(D, 'erin', '203.0.113.' + i, T0 + i * HALF_HOUR);
  assert.strictEqual(last.alert, true, 'changing IP defeated the 24h rule');
  assert.ok(last.ips24 >= 15, 'distinct ip count not tracked: ' + last.ips24);
});

t('other_accounts_unaffected_by_24h_rule', () => {
  const { D } = mkdb();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'frank', '198.51.100.1', T0 + i * HALF_HOUR);
  const tLock = T0 + 19 * HALF_HOUR + 1000;
  assert.ok(LL.accountLocked24For(D, 'frank', tLock) > 0);
  assert.strictEqual(LL.accountLocked24For(D, 'grace', tLock), 0);
});

t('24h_lock_is_audited_with_its_own_action', () => {
  const { D, audited } = mkdb();
  let last = null;
  for (let i = 0; i < 20; i++) last = LL.noteFailAccount(D, 'heidi', '198.51.100.1', T0 + i * HALF_HOUR);
  const line = LL.auditLock(D, 'heidi', '198.51.100.1', last, null);
  assert.ok(/rule=24h/.test(line), 'alert line missing rule: ' + line);
  assert.strictEqual(audited.length, 1);
  assert.strictEqual(audited[0].action, 'login_lock_account_24h');
  assert.strictEqual(audited[0].detail.fails24, 20);
});

t('24h_rule_touches_no_sessions_and_no_users', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(require.resolve('../loginlock.js'), 'utf8');
  assert.ok(!/DELETE\s+FROM\s+sessions/i.test(src), 'touches sessions');
  assert.ok(!/UPDATE\s+users/i.test(src), 'touches users');
  assert.ok(/ACC24_MAX\s*=\s*20/.test(src), 'threshold is not 20');
  assert.ok(/ACC24_LOCK_MS\s*=\s*15\s*\*\s*60e3/.test(src), 'lock is not 15 minutes');
  assert.ok(/ACC24_WINDOW_MS\s*=\s*24\s*\*\s*3600e3/.test(src), 'window is not 24 hours');
});

console.log(`RESULT ${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
