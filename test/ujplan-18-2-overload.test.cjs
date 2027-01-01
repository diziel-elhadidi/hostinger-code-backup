'use strict';
// UJ-PLAN-18.2 — حمولة فوق الحد
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const over = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'جامبو', tons: 20 }), 'c');
const a = p.checkRisks('CL01', over.id, 'c').alerts;
ok(a.some(x => x.kind === 'حمولة'), '٢٠ طن على جامبو (٨ طن) اتنبهت');
ok(a.find(x => x.kind === 'حمولة').level === 'خطر', 'درجة الخطر');
ok(/8 طن/.test(a.find(x => x.kind === 'حمولة').text), 'التنبيه بيقول الحد', a.find(x => x.kind === 'حمولة').text);
const fit = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'تريلا ستارة', tons: 25 }), 'c');
ok(!p.checkRisks('CL01', fit.id, 'c').alerts.some(x => x.kind === 'حمولة'), '٢٥ طن على تريلا ٣٠ → سليم');
const unknown = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'أخرى', tons: 50 }), 'c');
ok(!p.checkRisks('CL01', unknown.id, 'c').alerts.some(x => x.kind === 'حمولة'), 'نوع من غير حمولة معروفة مبيطلعش تنبيه غلط');
finish();
