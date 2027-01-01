'use strict';
// UJ-PLAN-18 — تنبيه مخاطر الخطة من أول لحظة (حمولة + تصريح)
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-18');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'جامبو', tons: 20, permit_req: 'مطلوب تصريح نقل' }), 'c');
const alerts = p.alertsOf(a.id, true);
N.ok(alerts.some((x) => x.kind === 'حمولة'), 'حمولة فوق الحد اتنبهت', alerts.map((x) => x.kind));
N.ok(alerts.some((x) => x.kind === 'تصريح'), 'تصريح ناقص/منتهي اتنبه', alerts.map((x) => x.kind));
N.ok(a.id > 0, 'الخطر مامنعش حفظ الخطة', a.id);
const card = p.list('CL01')[0];
N.ok(Array.isArray(card.alerts) && card.alerts.length >= 2, 'التنبيهات بتظهر مع كارت الخطة', card.alerts && card.alerts.length);
const clean = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'تريلا ستارة', tons: 25 }), 'c');
N.ok(p.alertsOf(clean.id, true).filter((x) => x.kind === 'حمولة').length === 0, 'خطة سليمة مفيش تنبيه حمولة', true);
N.done();
