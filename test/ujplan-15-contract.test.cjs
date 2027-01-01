'use strict';
// UJ-PLAN-15 — تحويل الخطة لعقد سعر ثابت
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');
const r = p.toContract('CL01', a.id, { duration: '٣ شهور' }, 'c');
ok(r.contract > 0, 'العقد اتعمل');
const c = db.prepare('SELECT * FROM client_contracts WHERE id=?').get(r.contract);
ok(c.kind === 'fixed', "نوع العقد 'fixed' — مش بيتلخبط مع عقد مفتوح", c.kind);
ok(c.price === 2000 && c.price_cur === 'EGP', 'سعر الخطة بقى سعر العقد');
ok(c.duration === '٣ شهور', 'المدة محفوظة');
ok(/خطة نقل #/.test(c.notes), 'العقد مكتوب عليه رقم الخطة');
ok(p.usesOf(a.id).some(x => x.contract === r.contract), 'العقد مسجل على الخطة');
const b = p.create('CL01', { from_place: 'العاشر', to_place: 'قنا' }, 'c');
throws(() => p.toContract('CL01', b.id, {}, 'c'), 'خطة من غير سعر مينفعش تبقى عقد');
finish();
