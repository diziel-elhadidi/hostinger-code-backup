'use strict';
// 2026-12-17: الفحص اللي بيقع في حذف الحساب لازم يقفل (fail-closed) — الحذف عملية مالية/قانونية.
// موانع ← 409 وصفر طلبات · الفحص نفسه بيرمي ← مرفوض وصفر طلبات · مفيش موانع ← 200 وطلب واحد.
require('./_portal1217')(async ({ D, call, ok, uid }) => {
  const ADel = require('../account-delete');
  const orig = ADel.blocked;
  const rows = () => D.db.prepare('SELECT COUNT(*) c FROM account_delete_requests WHERE user_id=?').get(uid).c;
  const logs = () => D.db.prepare("SELECT COUNT(*) c FROM action_log WHERE action='account_delete_check_failed'").get().c;

  // ١) موانع حقيقية
  ADel.blocked = () => [{ why: 'مديونية', msg: 'عليك مديونية مفتوحة' }];
  let r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 409, 'موانع موجودة ← 409', [r.status, r.j]);
  ok(rows() === 0, 'موانع موجودة ← مفيش طلب اتسجل', rows());

  // ٢) الفحص نفسه بيرمي — ده اللي كان fail-open
  const before = logs();
  ADel.blocked = () => { throw new Error('boom-check'); };
  r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 503, 'الفحص وقع ← مرفوض (503)', [r.status, r.j]);
  ok(rows() === 0, 'الفحص وقع ← مفيش طلب اتسجل', rows());
  ok(logs() === before + 1, 'الفحص وقع ← اتسجل في action_log', [before, logs()]);

  // ٣) مفيش موانع — المسار العادي لسه شغال
  ADel.blocked = () => [];
  r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 200, 'مفيش موانع ← 200', [r.status, r.j]);
  ok(rows() === 1, 'مفيش موانع ← طلب واحد اتسجل', rows());

  ADel.blocked = orig;
});
