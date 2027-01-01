'use strict';
// test/uj-mon-status.test.js — UJ-MON-STATUS: شاشة «حالة الخدمة» على رد /api/monitor/status الحقيقي.
// القواعد الثلاث: uptime null = «مش متاح» · degraded مستقل عن uptime · status/why من السيرفر زي ما هم.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'public', 'monitorstatus-ui.js'));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'monitor-status-sample.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) null = «مش متاح» — مش صفر ومش ١٠٠
ok(M.uptimeText(null) === 'مش متاح', 'uptime null = «مش متاح»');
ok(M.uptimeText(undefined) === 'مش متاح', 'uptime غير موجود = «مش متاح»');
ok(M.uptimeText('') === 'مش متاح', 'uptime فاضي = «مش متاح»');
ok(M.uptimeText(0) === '0.00٪', 'صفر حقيقي بيتعرض صفر (مش «مش متاح»)');
ok(M.uptimeText(100) === '100.00٪', 'مية حقيقية بتتعرض مية');
const insuff = { availability: { h24: { uptime_pct: null, status: 'insufficient', why: 'تغطية القراءات ٢٠٪ بس', covered_ratio_pct: 20 } } };
const sIns = M.summary(insuff);
ok(sIns.windows[0].uptime_text === 'مش متاح' && sIns.windows[0].uptime_missing === true, 'حالة insufficient بتعرض «مش متاح»');
ok(sIns.windows[0].why === 'تغطية القراءات ٢٠٪ بس', 'why بتتعرض زي ما هي');

// ٢) على النموذج الحقيقي: الجهوزية والمتعثرة رقمين منفصلين
const s = M.summary(SAMPLE);
const h24 = s.windows[0];
ok(h24.uptime_text === '100.00٪', 'h24 جهوزية ١٠٠٪ (من الملف الحقيقي)', h24.uptime_text);
ok(h24.degraded_text === '180 دقيقة' && h24.degraded_pct_text === '12.50٪', 'h24 متعثرة ١٨٠ دقيقة / ١٢.٥٪ جنب بعض', [h24.degraded_text, h24.degraded_pct_text]);
ok(h24.uptime_text.indexOf('180') === -1 && h24.degraded_text.indexOf('100') === -1, 'مفيش دمج بين الرقمين');
const d7 = s.windows[1];
ok(d7.status.key === 'at_risk' && d7.why === 'فضل من ميزانية التوقف 10.4 دقيقة بس', 'd7 في خطر و why زي ما هو من السيرفر', d7.why);
ok(s.windows.length === 3, 'تلات نوافذ: ٢٤ ساعة · ٧ أيام · ٣٠ يوم');

// ٣) الحالات الأربعة
for (const k of ['ok', 'at_risk', 'breach', 'insufficient']) {
  const m = M.statusMeta(k);
  ok(m.known === true && m.label && m.label !== k, 'حالة معروفة: ' + k + ' → ' + m.label);
}
ok(M.statusMeta('something_else').known === false, 'حالة غريبة بتتعرض كنصها مش بتختفي');

// ٤) الحوادث والتنبيهات من نفس الرد
ok(s.incidents.total === 2 && s.incidents.open === 1 && s.incidents.open_over_target === 1, 'عدّادات الحوادث', s.incidents);
ok(s.incidents.mttr_text === '40 دقيقة', 'متوسط زمن الحل', s.incidents.mttr_text);
ok(s.open_alerts.length === 1 && s.open_alerts[0].title.indexOf('كوتة الحساب') > -1, 'التنبيه المفتوح ظاهر بنصه');
ok(s.recent_alerts[0].sent === 0, 'عدد الإرسال في آخر التنبيهات (٠ مش مخفي)');
ok(s.runbook === 'docs/RUNBOOK-INCIDENTS.md', 'دليل الحوادث من الرد');

// ٥) الربط في الشاشة
ok(/async function pageMonitorStatus\(main\)/.test(APP), 'الشاشة موجودة');
ok(/api\('monitor\/status'\)/.test(APP), 'بتقرا /api/monitor/status');
ok(/k === 'monitorstatus'\) await pageMonitorStatus\(main\)/.test(APP), 'الراوت موصول');
ok(/\['monitorstatus', 'حالة الخدمة'\]/.test(APP), 'البند في القايمة');
ok(/window\.dzMonitorStatus/.test(APP), 'بتستخدم منطق monitorstatus-ui');
ok(HTML.indexOf('/monitorstatus-ui.js') > -1 && HTML.indexOf('/monitorstatus-ui.js') < HTML.indexOf('/app.js'), 'الموديول بيتحمّل قبل app.js');
ok(!/uptime_pct \|\| 0|uptime_pct \?\? 0/.test(APP), 'مفيش تحويل null لصفر في الشاشة');

console.log('\nuj-mon-status: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
