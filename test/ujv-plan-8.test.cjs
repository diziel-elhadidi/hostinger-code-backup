'use strict';
// UJ-PLAN-8 — تنبيه قبل موعد الخطة المتكررة (٣ أيام)
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-8');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل أسبوع', next_date: '2026-12-23' }), 'c');
const due = p.reminders('2026-12-20');
N.ok(due.length === 1 && due[0].plan === a.id && due[0].days_left === 3, 'موعد بعد ٣ أيام داخل التنبيه', due);
N.ok(!!due[0].alert && /بعد 3 يوم/.test(due[0].alert.text), 'نص التنبيه بيقول باقي كام يوم', due[0].alert && due[0].alert.text);
const far = p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل شهر', next_date: '2027-01-15' }), 'c');
N.ok(p.reminders('2026-12-20').every((x) => x.plan !== far.id), 'موعد بعيد مبيتنبهش', true);
const once = p.create('CL01', PLAN, 'c');
N.ok(p.reminders('2026-12-20').every((x) => x.plan !== once.id), 'خطة «مرة واحدة» ملهاش تنبيه موعد', true);
N.done();
