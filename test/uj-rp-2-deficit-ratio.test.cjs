'use strict';
// test/uj-rp-2-deficit-ratio.test.cjs — بند UJ-RP-2 «نسبة العجز».
// المطلوب: العجز بيتحسب لكل نقلة في الإقفال وبيظهر في تقرير الإقفال والنزاعات؛ مفيش نسبة مجمّعة لكل وكيل/عميل/شهر.
const H = require('./_ujops');
const { D } = H.boot('rp002');
const t = H.harness();
const K = require('../kpi');
K.setDb({ db: D.db, getSettings: D.getSettings, setSetting: D.setSetting, noTest: D.noTest });

const s = H.seed(D);
D.db.prepare("UPDATE operations SET status='تم التسليم', delivery_date='2026-12-20', load_weight=30000, unload_weight=29500 WHERE code=?").run(s.op);
const op2 = D.insert('operations', { client: s.client, supplier: s.supplier, truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: '2026-12-21', delivery_date: '2026-12-21', c_rate: 5000, s_rate: 4000, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test');
const op3 = D.insert('operations', { client: s.client, supplier: s.supplier, truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: '2026-12-22', delivery_date: '2026-12-22', c_rate: 5000, s_rate: 4000, c_cur: 'جنيه', s_cur: 'جنيه', load_weight: 20000, unload_weight: 20000 }, 'test');
D.db.prepare("INSERT INTO shortages(date,operation,c_amount,status,details) VALUES('2026-12-21',?,500,'بانتظار القرار','فرق وزن')").run(op2);
D.db.prepare("INSERT INTO shortages(date,operation,c_amount,status,details) VALUES('2026-12-22',?,900,'مرفوض','بلاغ مرفوض')").run(op3);

const sum = K.summary('2026-12');
const df = sum.deficit || {};
t.ok(df.delivered === 3, 'بيعدّ النقلات المسلَّمة في الشهر', String(df.delivered));
t.ok(df.ops === 2, 'بيعدّ النقلات اللي عليها عجز (فرق وزن + بلاغ عجز)', String(df.ops));
t.ok(df.weight_only === 1, 'يفرّق بين عجز الوزن من النقلة وبلاغ العجز المسجّل', String(df.weight_only));
t.ok(df.amount === 500, 'البلاغ المرفوض مش داخل في مبلغ العجز', String(df.amount));
t.ok(typeof df.pct_ops === 'number' && df.pct_ops > 0 && df.pct_ops <= 100, 'نسبة العجز محسوبة كنسبة من النقلات', String(df.pct_ops));
t.ok(Math.round(df.pct_ops) === 67, 'النسبة الحسابية صحيحة (٢ من ٣)', String(df.pct_ops));
const keys = Object.keys(df);
t.ok(!keys.some((k) => /agent|party|client|supplier/.test(k)), 'مفيش نسبة مجمّعة لكل وكيل/عميل — العجز على مستوى النقلة والشهر', JSON.stringify(keys));
t.ok(keys.includes('revenue') && typeof df.pct_amount === 'number', 'نسبة العجز من الإيراد ظاهرة كمان', String(df.pct_amount));
const rep = K.report('2026-12');
t.ok(!!(rep.quality && rep.quality.deficit && rep.quality.deficit.ops === 2), 'العجز ظاهر في تقرير الشهر (قسم الجودة)', JSON.stringify(rep.quality && rep.quality.deficit && rep.quality.deficit.ops));
t.done();
