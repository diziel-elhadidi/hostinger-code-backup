'use strict';
// UJ-PLAN-7 — تنبيه تغيّر سعر الخط (حد ١٠٪)
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-7');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');
const logPrice = (v) => db.prepare("INSERT INTO price_log (at,side,from_place,to_place,per_truck,currency) VALUES ('2026-12-20','عميل',?,?,?,'EGP')").run(PLAN.from_place, PLAN.to_place, v);
logPrice(2100); logPrice(2200);
const r = p.priceCheck('CL01', a.id, 'c');
N.ok(r.market && r.market.avg === 2150, 'وسط السوق من سجل الأسعار ٢١٥٠', r.market);
N.ok(r.delta === 7.5, 'الفرق ٧٫٥٪ أقل من الحد', r.delta);
N.ok(r.alert === null, '٧٫٥٪ مبيطلّعش تنبيه', r.alert);
logPrice(2600); logPrice(2600);
const r2 = p.priceCheck('CL01', a.id, 'c');
N.ok(r2.delta === 18.75, 'الفرق بقى ١٨٫٧٥٪ (وسط ٢٣٧٥ من ٢٠٠٠)', r2.delta);
N.ok(!!r2.alert && /18.75%/.test(r2.alert.text), 'التنبيه اتسجل ونصه فيه نسبة التغير', r2.alert && r2.alert.text);
N.ok(r2.alert.level === 'تحذير', 'ارتفاع السعر تحذير', r2.alert && r2.alert.level);
N.done();
