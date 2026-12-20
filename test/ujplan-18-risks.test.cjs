'use strict';
// UJ-PLAN-18 — تنبيه مخاطر الخطة
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'جامبو', tons: 20, permit_req: 'مطلوب تصريح ميناء', permit_exp: '2026-12-01' }), 'c');
const r = p.checkRisks('CL01', a.id, 'c');
const kinds = r.alerts.map(x => x.kind);
ok(kinds.includes('حمولة'), 'حمولة فوق حد العربية اتنبهت');
ok(kinds.includes('تصريح'), 'التصريح المنتهي اتنبه');
const clean = p.create('CL01', Object.assign({}, PLAN, { tons: 25 }), 'c');
ok(p.checkRisks('CL01', clean.id, 'c').alerts.length === 0, 'الخطة السليمة من غير تنبيهات');
const v = p.get('CL01', a.id);
ok(Array.isArray(v.alerts) && v.alerts.length >= 2, 'التنبيهات بتظهر مع الخطة');
finish();
