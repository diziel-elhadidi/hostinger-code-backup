'use strict';
// ============================================================================
// UJ-NOTIF-01 — إشعار تأكيد المالك كان بيسكت (العميل بيفتكر طلبه وصل وهو ماوصلش)
//
//   - طلب تأكيد (ownerconfirm.request) بيبلّغ المالك/الحسابات، **وكمان العميل صاحب الطلب**.
//   - لو إشعار فريق التأكيد فشل، رسالة العميل تقول «لسه ما وصلش» — مفيش طمأنة كاذبة.
//   - لو نجح، رسالة العميل تقول «مستني تأكيد» من غير ما تطلب منه حاجة.
//   - عميل بلا حسابات نشطة: مفيش إشعار ومفيش انهيار، والرد بيقول كده.
//   - الفشل متسجل في notify_failures، والتدقيق فيه client_notified.
//
// التشغيل: node test/uj-notif-01-ownerconfirm-client.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('notif01');
const D = require('../db');
// ownerconfirm.js موديول بحقن تبعيات (factory) — زي الاستخدام المتوقع في هيدره
const OC = require('../ownerconfirm')({ db: D.db, audit: (u, a, e, c, d) => { try { D.audit(u, a, e, c, d); } catch (x) { } }, roles: require('../moneyroles').APPROVE, settings: () => D.getSettings() || {}, now: () => D.now() });
const { ok, done, people } = H;

(async () => {
  const U = people(D, [['a', 'CD-014', 'portal', 'cd014'], ['b', 'CD-015', 'portal', 'cd015']]);
  OC.ensure();
  const notes = (uid) => D.db.prepare('SELECT title,body FROM notifications WHERE user_id=? ORDER BY id').all(uid);

  console.log('== ١) مفيش مستلمين للفريق: العميل لازم يعرف الحقيقة ==');
  const r1 = OC.request({ entity: 'client_transfers', entityId: 'T-1', amount: 60000, cur: 'EGP', reason: 'تحويل مورد', requester: 'cd014', party: 'CD-014', operation: 'OP-1' });
  ok('الطلب اتسجل', r1.ok === true && r1.status === 'بانتظار تأكيد ثاني', JSON.stringify(r1));
  ok('الفريق ماوصلوش (notified=false)', r1.notified === false, JSON.stringify({ n: r1.notified, e: r1.notify_error }));
  ok('والعميل اتبلّغ', r1.client_notified === true && r1.client_accounts === 1, JSON.stringify({ c: r1.client_notified, a: r1.client_accounts }));
  const n1 = notes(U.a.id);
  ok('عند العميل إشعار واحد', n1.length === 1, JSON.stringify(n1.map((x) => x.title)));
  ok('ونصه صادق: «ما وصلش»', /ما وصلش/.test(n1[0].body), n1[0].body.slice(0, 120));
  ok('ومش بيقول «مستني تأكيد» كأنه وصل', !/مستني تأكيد المالك/.test(n1[0].title), n1[0].title);
  ok('الفشل متسجل في notify_failures', D.db.prepare("SELECT COUNT(*) c FROM notify_failures WHERE module='ownerconfirm'").get().c >= 1);
  ok('والتدقيق فيه client_notified', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='money_confirm_client_notified'").get().c >= 1);

  console.log('== ٢) الفريق موجود: العميل بيطمن إنه مستني تأكيد ==');
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(9701, 'adm1', 'admin', null, 1, D.now());
  const r2 = OC.request({ entity: 'client_transfers', entityId: 'T-2', amount: 70000, cur: 'EGP', reason: 'تحويل تاني', requester: 'cd014', party: 'CD-014', operation: 'OP-2' });
  ok('الفريق اتبلّغ', r2.notified === true, JSON.stringify({ n: r2.notified, e: r2.notify_error }));
  ok('والعميل اتبلّغ', r2.client_notified === true, JSON.stringify(r2.client_notified));
  const n2 = notes(U.a.id);
  const last = n2[n2.length - 1];
  ok('رسالة العميل: مستني تأكيد', /مستني تأكيد/.test(last.body), last.body.slice(0, 120));
  ok('وفيها إنه مش محتاج يعمل حاجة', /مش محتاج تعمل حاجة/.test(last.body), last.body.slice(0, 160));

  console.log('== ٣) عميل تاني مايتشعبطش في الإشعار ==');
  ok('عميل ب مالوش إشعارات', notes(U.b.id).length === 0, JSON.stringify(notes(U.b.id)));

  console.log('== ٤) عميل بلا حسابات نشطة: مفيش انهيار ==');
  const r3 = OC.request({ entity: 'client_transfers', entityId: 'T-3', amount: 80000, cur: 'EGP', reason: 'بلا حسابات', requester: 'x', party: 'CD-NOBODY', operation: 'OP-3' });
  ok('الطلب عدّى', r3.ok === true, JSON.stringify(r3));
  ok('ومفيش إشعار عميل (صفر حسابات)', r3.client_notified === false && r3.client_accounts === 0, JSON.stringify({ c: r3.client_notified, a: r3.client_accounts }));

  done('UJ-NOTIF-01');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
