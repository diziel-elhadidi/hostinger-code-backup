'use strict';
// test/uj-rp-9-monthly-report.test.cjs — بند UJ-RP-9 «تقرير شهري مجمّع».
// المطلوب: تقرير شهر واحد بيجمع كل الأقسام (حجم الشغل، الجودة، الطاقة، المبيعات، المهام، العملاء، الخطوط، التنبيهات).
const H = require('./_ujops');
const { D } = H.boot('rp009');
const t = H.harness();
const K = require('../kpi');
K.setDb({ db: D.db, getSettings: D.getSettings, setSetting: D.setSetting, noTest: D.noTest });

const s = H.seed(D);
D.db.prepare("UPDATE operations SET status='تم التسليم', delivery_date='2026-12-20', load_weight=30000, unload_weight=29900, on_time='نعم' WHERE code=?").run(s.op);
const nov = D.insert('operations', { client: s.client, supplier: s.supplier, truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: '2026-11-10', delivery_date: '2026-11-10', c_rate: 7000, s_rate: 6000, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test');
const dec2 = D.insert('operations', { client: s.client, supplier: s.supplier, truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: '2026-12-23', delivery_date: '2026-12-23', c_rate: 3000, s_rate: 2500, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test');

const r = K.report('2026-12');
t.ok(!!r && r.month === '2026-12', 'التقرير بيتبني لشهر محدد', r && r.month);
const secs = ['volume', 'quality', 'capacity', 'sales', 'tasks', 'clients', 'routes', 'alerts'];
t.ok(secs.every((k) => r[k] !== undefined), 'التقرير مجمّع: حجم + جودة + طاقة + مبيعات + مهام + عملاء + خطوط + تنبيهات', JSON.stringify(Object.keys(r)));
t.ok(r.period && r.period.from === '2026-12-01' && r.period.to === '2026-12-31', 'الفترة = أول وآخر يوم في الشهر', JSON.stringify(r.period));
t.ok(r.volume.ops === 2, 'بيعدّ نقلات الشهر بس (نقلة نوفمبر مش داخلة)', String(r.volume.ops));
t.ok(r.volume.delivered === 2, 'المسلَّم في الشهر', String(r.volume.delivered));
t.ok(typeof r.volume.revenue === 'number' && typeof r.volume.margin === 'number', 'الإيراد والهامش في نفس التقرير', JSON.stringify({ rev: r.volume.revenue, margin: r.volume.margin }));
t.ok(Array.isArray(r.clients) && r.clients.length >= 1 && r.clients[0].key, 'تجميع العملاء ظاهر', JSON.stringify(r.clients && r.clients[0]));
t.ok(Array.isArray(r.routes) && r.routes.length >= 1, 'تجميع الخطوط ظاهر', JSON.stringify(r.routes && r.routes[0]));
t.ok(r.quality && r.quality.on_time && typeof r.quality.on_time.pct !== 'undefined', 'الالتزام بالمواعيد داخل التقرير', JSON.stringify(r.quality && r.quality.on_time));
t.ok(Array.isArray(r.alerts), 'التنبيهات جزء من التقرير', JSON.stringify(r.alerts));
t.ok(!!r.sales && !!r.sales.totals && !!r.tasks && !!r.tasks.totals, 'المبيعات والمهام داخل نفس التقرير', '');

const r2 = K.report('2026-11');
t.ok(r2.volume.ops === 1, 'شهر تاني بيرجّع نقلاته هو (مش نفس أرقام ديسمبر)', String(r2.volume.ops));
t.done();
