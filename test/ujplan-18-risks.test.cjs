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
const listed = p.list('CL01').find(x => x.id === a.id);
ok(Array.isArray(listed.alerts) && listed.alerts.length >= 2, 'التنبيهات بتيجي مع القايمة كمان مش في التفاصيل بس');
ok(p.serve(['portal','plans','suggest'], 'POST', { u:{username:'c'}, res:{}, send:(r,c2,b2)=>{ global.__sg=b2; return true; }, bad:(m)=>new Error(m), nf:(m)=>new Error(m), forbid:(m)=>new Error(m), context:()=>({kind:'client',p:{code:'CL01'},perms:{}}), b:{tons:20} }) === true, 'راوت الاقتراح شغال على POST');
ok(global.__sg && global.__sg.truck_type === 'فرداني', 'الاقتراح بيرجع نوع عربية', JSON.stringify(global.__sg && global.__sg.truck_type));
finish();
