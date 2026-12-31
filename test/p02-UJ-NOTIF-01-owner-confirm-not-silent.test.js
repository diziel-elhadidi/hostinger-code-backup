'use strict';
// test/p02-UJ-NOTIF-01-owner-confirm-not-silent.test.js — UJ-NOTIF-01
//   العيب: إشعار تأكيد المالك بيسكت — العميل/الموظف بيفتكر الطلب عدّى.
//   التيست بيشغّل بوابة تأكيد المالك الحقيقية (ownerconfirm.createPayGate) على قاعدة حقيقية،
//   ويخلّي notify يرمي خطأ: لازم الرد يقول notified:false + notify_error، ويتسجل صف في notify_failures.
const H = require('./_evharness').boot('p02-notif01');

(async () => {
  const D = require('../db');
  try { const np = require.resolve('../notify'); require.cache[np] = { id: np, filename: np, loaded: true, exports: { notify: () => { throw new Error('boom-notify'); } } }; } catch (e) {}
  const gate = require('../ownerconfirm')({ db: D.db, audit: D.audit || (() => {}), roles: require('../moneyroles').APPROVE, settings: () => D.getSettings() || {}, now: () => new Date().toISOString() });

  // مستخدم admin نشط عشان مسار الإشعار يشتغل فعلاً (مش «مفيش مستلمين»)
  try { H.user('p02-admin-notif', 'admin', { email_verified: 1 }); } catch (e) {}

  const r = gate.request({ entity: 'expenses', entityId: 'EXP-P02-1', amount: 9000, cur: 'EGP', reason: 'فحص إشعار', requester: 'p02-user' });
  H.ok(r && r.ok === true, '١) الطلب اتسجل', r && r.status);
  H.ok(r && r.notified === false, '٢) الإشعار مابقاش بيسكت — الرد بيقول notified:false', r && { notified: r.notified, err: r.notify_error });
  H.ok(r && r.notify_error, '٣) سبب الفشل بيرجع في الرد (notify رمى خطأ فعلًا)', r && r.notify_error);
  H.ok(r && r.notified === false && /boom-notify/.test(String(r.notify_error || '')), '٣-ب) مسار «الإشعار بيرمي خطأ» متغطي', r && { notified: r.notified, err: r.notify_error });

  let rows = [];
  try { rows = D.db.prepare('SELECT module, ref FROM notify_failures').all(); } catch (e) { rows = []; }
  H.ok(rows.some((x) => String(x.module) === 'ownerconfirm'), '٤) فشل الإشعار اتسجل في notify_failures', rows.slice(0, 3));

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
