'use strict';
// UJ-PLAN-7 — تنبيه تغيّر سعر الخط
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');   // سعر تقديري 2000
ok(p.priceCheck('CL01', a.id, 'c').alert === null, 'من غير أسعار سوق مفيش تنبيه');
db.prepare("INSERT INTO price_log (at,side,from_place,to_place,per_truck,currency) VALUES (?,?,?,?,?,?)").run('2026-12-19', 'عميل', PLAN.from_place, PLAN.to_place, 2600, 'EGP');
const r = p.priceCheck('CL01', a.id, 'c');
ok(r.alert && r.alert.kind === 'سعر', 'ارتفاع ٣٠٪ عمل تنبيه سعر');
ok(r.delta === 30, 'النسبة محسوبة صح', String(r.delta));
ok(/اتغير/.test(r.alert.text), 'نص التنبيه مفهوم', r.alert.text);
const again = p.priceCheck('CL01', a.id, 'c');
ok(again.alert.id === r.alert.id, 'مفيش تنبيه مكرر لنفس التغيير');
const calm = boot();
const c2 = calm.p.create('CL01', PLAN, 'c');
calm.db.prepare("INSERT INTO price_log (at,side,from_place,to_place,per_truck,currency) VALUES (?,?,?,?,?,?)").run('2026-12-20', 'عميل', PLAN.from_place, PLAN.to_place, 2010, 'EGP');
ok(calm.p.priceCheck('CL01', c2.id, 'c').alert === null, 'تغير ٠٫٥٪ مبيعملش تنبيه');
finish();
