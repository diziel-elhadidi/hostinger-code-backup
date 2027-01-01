'use strict';
// test/perms17-maint-orders-owner.test.js — PERMS-17 · UJ-MT-03 (أمر صيانة)
// العيب: READ_ROLES/WRITE_ROLES مفيهمش صاحب العربية، فالشيت بيقول الدور «مالك» والكود بيرفضه 403.
// الإصلاح: صاحب العربية بيقرا أوامر عربيته ويفتح أمر عليها؛ تحريك الأمر واعتماد التكلفة يفضل للتشغيل والحسابات.
const H = require('./_perms17');
H.setOwners({ 'OW-1': ['TR-1'], 'OW-2': ['TR-2'] });
const MO = require('../maintorders');

const OWNER1 = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const OWNER2 = { id: 3, username: 'ow2', role: 'portal', party: 'OW-2' };
const STAFF = { id: 1, username: 'op1', role: 'operations' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  let r = await H.call(MO.route, H.ctx(['maint-orders'], 'GET', OWNER1));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'UJ-MT-03: صاحب العربية يقرا قايمة أوامر الصيانة → 200', r.err && r.err.message);
  H.ok(r.sent && Array.isArray(r.sent.b.rows), 'القايمة بترجع صفوف (مش 403)');
  r = await H.call(MO.route, H.ctx(['maint-orders', 'MO-1'], 'GET', OWNER1));
  H.ok(H.passed(r), 'صاحب العربية على أمر مش بتاعه: الحارس عدّى والفلترة بتحصل على العربية', r.err && r.err.message);
  r = await H.call(MO.route, H.ctx(['maint-orders'], 'POST', OWNER1, { truck: 'TR-1', kind: 'فرامل', description: 'تيل' }));
  H.ok(H.passed(r), 'صاحب العربية يفتح أمر صيانة على عربيته → مفيش 403', r.err && r.err.message);
  r = await H.call(MO.route, H.ctx(['maint-orders'], 'POST', OWNER1, { truck: 'TR-2', kind: 'فرامل' }));
  H.ok(!!r.err && r.err.status === 403, 'صاحب العربية يفتح أمر على عربية مش بتاعته → 403', r.err && r.err.message);
  r = await H.call(MO.route, H.ctx(['maint-orders'], 'POST', OWNER2, { truck: 'TR-2', kind: 'فرامل' }));
  H.ok(H.passed(r), 'صاحب TR-2 يفتح أمر على عربيته → مفيش 403');
  r = await H.call(MO.route, H.ctx(['maint-orders'], 'GET', STAFF));
  H.ok(H.passed(r), 'التشغيل زي ما هو → 200');
  r = await H.call(MO.route, H.ctx(['maint-orders', 'report'], 'GET', OWNER1));
  H.ok(!!r.err && r.err.status === 403, 'تقرير التكاليف المجمّع يفضل للتشغيل (صاحب العربية ممنوع)', r.err && r.err.message);
  r = await H.call(MO.route, H.ctx(['maint-orders'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من أوامر الصيانة');
  r = await H.call(MO.route, H.ctx(['maint-orders', 'MO-1', 'start'], 'POST', OWNER1, {}));
  H.ok(!!r.err && r.err.status === 403, 'تحريك/اعتماد أمر صيانة يفضل للتشغيل — صاحب العربية ممنوع', r.err && r.err.message);
  H.done('PERMS17-MAINT-ORDERS');
})();
