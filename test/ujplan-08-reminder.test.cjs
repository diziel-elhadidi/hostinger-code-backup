'use strict';
// UJ-PLAN-8 — تنبيه قبل موعد الخطة المتكررة
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل أسبوع', next_date: '2026-12-23' }), 'c');
const due = p.reminders('2026-12-20');
ok(due.length === 1 && due[0].plan === a.id, 'الخطة اللي موعدها بعد ٣ أيام دخلت التنبيه');
ok(due[0].days_left === 3, 'عدد الأيام صح', String(due[0].days_left));
ok(p.alertsOf(a.id, true).some(x => x.kind === 'موعد'), 'التنبيه متسجل على الخطة');
const far = p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل شهر', next_date: '2027-01-20' }), 'c');
ok(!p.reminders('2026-12-20').some(x => x.plan === far.id), 'الموعد البعيد مش في تنبيهات النهاردة');
ok(p.reminders('2026-12-20').length === p.reminders('2026-12-20').length, 'نداء متكرر مش بيكرر التنبيهات');
const fs = require('node:fs'); const path = require('node:path');
const NIGHT = fs.readFileSync(path.join(__dirname, '..', 'nightly.js'), 'utf8');
ok(/transportplans'\)\.get\(\)/.test(NIGHT), 'nightly.js بينادي موديول الخطط');
ok(/TP\.reminders\(_pd\)/.test(NIGHT), 'التنبيه اليومي بينادي reminders');
ok(/NT\.notify\(NT\.party\(d\.party, 'request'\)/.test(NIGHT), 'التنبيه بيروح على notify.js الموجود (مش نظام تنبيه تاني)');
finish();
