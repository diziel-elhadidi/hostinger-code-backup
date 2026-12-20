'use strict';
// UJ-PLAN-16 — تحليل الخطوط المتكررة ومتوسط سعرها والوفر
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');
const b = p.create('CL01', Object.assign({}, PLAN, { tons: 22 }), 'c');
p.order('CL01', a.id, {}, 'c');
db.prepare("INSERT INTO price_log (at,side,from_place,to_place,per_truck,currency) VALUES (?,?,?,?,?,?)").run('2026-12-19', 'عميل', PLAN.from_place, PLAN.to_place, 2400, 'EGP');
const an = p.analyze('CL01');
ok(an.length === 1, 'الخط الواحد اتجمع في سطر واحد', String(an.length));
ok(an[0].plans === 2 && an[0].used === 1, 'عدد الخطط والاستخدام صح');
ok(an[0].avg_price === 2000, 'متوسط السعر محسوب', String(an[0].avg_price));
ok(an[0].market_avg === 2400, 'وسط السوق على نفس الخط');
ok(an[0].saving_vs_market === 400, 'الوفر محسوب (فرق السوق × مرات الاستخدام)', String(an[0].saving_vs_market));
ok(p.analyze('CL02').length === 0, 'عميل تاني مالوش تحليل هنا');
finish();
