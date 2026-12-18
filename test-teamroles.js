'use strict';
/* اختبار بنود ٢٥٣ · ٢٥٤ · ٢٥٥ · ٢٥٦ · ٢٥٨ — يرجّع YES/NO */
const { DEFS, create } = require('./teamroles');
let fails = [];
const need = (c, m) => { if (!c) fails.push(m); };

// ١) كل دور مذكور ببنده ووصفه وسchedule
for (const [k, d] of Object.entries(DEFS)) {
  need(d.item && d.title && d.job && d.schedule, `دور ${k} ناقص بيانات`);
  need(Array.isArray(d.screens) && d.screens.length > 0, `دور ${k} بلا شاشات`);
  need(Array.isArray(d.auditEvents) && d.auditEvents.length > 0, `دور ${k} بلا حدث تدقيق`);
}
// ٢) الأدوار المجدولة ليها ميعاد، وغير المجدولة من غير ميعاد
need(DEFS.reports.at === '09:00', 'مسؤول التقارير لازم 9:00');
need(DEFS.infosec.at === '08:00', 'أمن المعلومات لازم 8:00');
need(DEFS.followup.at === '09:30', 'مسؤول المتابعة لازم 9:30 (قرار قابل للتغيير)');
need(DEFS.office.at === null, 'مساعدة المكتب حسب الطلب — بلا ميعاد');

// ٣) تشغيل التقارير + سجل التدقيق
const logged = [];
const fake = { prepare: () => ({ get: () => ({ trips: 7, open_tasks: 3, sessions: 2, pending_devices: 1 }) }) };
const T = create({ db: fake, audit: (who, ev, ent, code, meta) => logged.push({ who, ev, ent, code, meta }) });
const r1 = T.runReport('reports', '2026-12-18');
const r2 = T.runReport('infosec', '2026-12-18');
need(r1.ok && r1.at === '09:00' && r1.payload.trips === 7, 'تقرير التقارير ما اشتغلش صح');
need(r2.ok && r2.at === '08:00' && r2.payload.sessions === 2, 'تقرير الأمن ما اشتغلش صح');
need(logged.length === 2 && logged[0].ev === 'daily_report' && logged[1].ev === 'security_report', 'سجل التدقيق ما اتكتبش');
const r3 = T.runReport('followup', '2026-12-18');
need(r3.ok && r3.at === '09:30' && r3.payload.amounts === null, 'تقرير المتابعة 9:30 بلا مبالغ');
need(logged.length === 3 && logged[2].ev === 'followup_report', 'سطر تدقيق تقرير المتابعة ناقص');

// ٤) نطاق الصلاحيات: شاشة مسموحة وشاشة ممنوعة
need(T.can('reports', 'reports') === true, 'صلاحية reports مرفوضة غلط');
need(T.can('reports', 'accounts') === false, 'صلاحية accounts اتفتحت غلط لمسؤول التقارير');
need(T.can('infosec', 'audit') === true, 'صلاحية audit مرفوضة غلط');
need(T.can('office', 'accounts') === false, 'صلاحية accounts اتفتحت غلط لمساعدة المكتب');
const s = T.scopeOf('infosec');
need(s && s.money === false && s.pii === false && s.screens.includes('sessions'), 'نطاق أمن المعلومات ناقص (لازم أعداد ومعرّفات بس)');
const sf = T.scopeOf('followup');
need(sf && sf.money === false, 'مسؤول المتابعة مايشوفش مبالغ');

console.log(fails.length ? 'NO — ' + fails.length + ' فشل:\n  - ' + fails.join('\n  - ') : 'YES — ٥ بنود متحققة: ٢٥٣ · ٢٥٤ · ٢٥٥ · ٢٥٦ · ٢٥٨');
process.exit(fails.length ? 1 : 0);
