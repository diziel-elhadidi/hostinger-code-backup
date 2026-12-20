'use strict';
// UJ-PLAN-14 — كل طلب مسجل تحت خطته
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');
const r = p.order('CL01', a.id, {}, 'client1');
const row = db.prepare('SELECT * FROM offers WHERE code=?').get(r.offer);
ok(row.plan_id === a.id, 'عمود plan_id على الطلب نفسه', String(row.plan_id));
const uses = p.usesOf(a.id);
ok(uses.length === 1 && uses[0].offer === r.offer, 'سطر الاستخدام مسجل');
ok(p.get('CL01', a.id).last_offer === r.offer, 'الخطة بتعرض آخر طلب');
ok(p.get('CL01', a.id).uses === 1, 'الخطة بتعد الطلبات');
const b = p.create('CL01', Object.assign({}, PLAN, { to_place: 'أسيوط' }), 'c');
p.order('CL01', b.id, {}, 'c');
ok(p.usesOf(b.id)[0].offer !== uses[0].offer, 'كل خطة ليها طلبها');
finish();
