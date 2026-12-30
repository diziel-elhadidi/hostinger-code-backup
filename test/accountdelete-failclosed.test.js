'use strict';
// 2026-12-17: الفحص اللي بيقع في حذف الحساب لازم يقفل (fail-closed).
// الاختبار بيوقّع فشل استعلام **حقيقي** جوه blocked() (جدول اتغيّر اسمه)، مش throw من عند المستدعي.
require('./_portal1217')(async ({ D, call, ok, uid, party }) => {
  const rows = () => D.db.prepare('SELECT COUNT(*) c FROM account_delete_requests WHERE user_id=?').get(uid).c;
  const logs = () => D.db.prepare("SELECT COUNT(*) c FROM action_log WHERE action='account_delete_check_failed'").get().c;

  // ١) مانع حقيقي: فاتورة صادرة غير مسددة على الطرف ← 409 وصفر طلبات
  D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,status,total,issue_date,created_at) VALUES('INV-CF-1',?,?,'صادرة',4200,?,?)")
    .run(party, 'عميل اختبار 1217', D.now(), D.now());
  let r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 409, 'موانع موجودة ← 409', [r.status, r.j]);
  ok(rows() === 0, 'موانع موجودة ← مفيش طلب اتسجل', rows());
  D.db.prepare("DELETE FROM invoices WHERE invoice_no='INV-CF-1'").run();

  // ٢) فشل استعلام حقيقي جوه blocked(): جدول العهدة بيتغيّر اسمه
  const before = logs();
  D.db.prepare('ALTER TABLE custody RENAME TO custody_cf_hidden').run();
  r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 503, 'استعلام وقع جوه blocked ← مرفوض (503)', [r.status, r.j]);
  ok(rows() === 0, 'استعلام وقع ← مفيش طلب اتسجل', rows());
  ok(logs() === before + 1, 'استعلام وقع ← اتسجل في action_log', [before, logs()]);
  const home = await call('GET', '/api/portal/home');
  ok(home.status === 200, 'الجلسة لسه شغالة بعد الرفض', home.status);
  D.db.prepare('ALTER TABLE custody_cf_hidden RENAME TO custody').run();

  // ٣) مفيش موانع — المسار العادي لسه شغال
  r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 200, 'مفيش موانع ← 200', [r.status, r.j]);
  ok(rows() === 1, 'مفيش موانع ← طلب واحد اتسجل', rows());
});
