'use strict';
// UJ-PLAN-16 — تحليل الخطوط المتكررة ومتوسط سعرها والوفر
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-16');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');
p.order('CL01', a.id, {}, 'c');
db.prepare("INSERT INTO price_log (at,side,from_place,to_place,per_truck,currency) VALUES ('2026-12-20','عميل',?,?,2400,'EGP')").run(PLAN.from_place, PLAN.to_place);
const an = p.analyze('CL01');
N.ok(Array.isArray(an) && an.length === 1, 'خط واحد في التحليل', an);
const line = an[0];
N.ok(line.from_place === PLAN.from_place && line.to_place === PLAN.to_place, 'التحليل مجمّع على المسار', line);
N.ok(line.plans === 1 && line.used === 1, 'عدد الخطط والاستخدامات', [line.plans, line.used]);
N.ok(line.avg_price === 2000, 'متوسط سعر الخط من الاستخدامات الفعلية', line.avg_price);
N.ok(line.market_avg === 2400, 'وسط السوق من السجل', line.market_avg);
N.ok(line.saving_vs_market === 400, 'الوفر = (السوق − المتوسط) × الاستخدامات', line.saving_vs_market);
N.done();
