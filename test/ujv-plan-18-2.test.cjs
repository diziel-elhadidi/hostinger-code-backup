'use strict';
// UJ-PLAN-18.2 — حمولة فوق الحد
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-18-2');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const over = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'جامبو', tons: 20 }), 'c');
const a = p.alertsOf(over.id, true).find((x) => x.kind === 'حمولة');
N.ok(!!a && a.level === 'خطر', '٢٠ طن على جامبو → خطر', a && a.level);
N.ok(!!a && /8 طن/.test(a.text), 'التنبيه بيقول حمولة النوع', a && a.text);
const fit = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'تريلا ستارة', tons: 25 }), 'c');
N.ok(!p.alertsOf(fit.id, true).some((x) => x.kind === 'حمولة'), '٢٥ طن على تريلا ٣٠ → سليم', true);
const unk = p.create('CL01', Object.assign({}, PLAN, { truck_type: 'أخرى', tons: 50 }), 'c');
N.ok(!p.alertsOf(unk.id, true).some((x) => x.kind === 'حمولة'), 'نوع مجهول السعة مبيطلّعش تنبيه غلط', true);
N.done();
