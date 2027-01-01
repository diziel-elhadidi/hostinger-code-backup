'use strict';
// ============================================================================
// بندا ٧٤ و١٦٣ — سجل المخاطر/الأعطال داخل النظام (dev_defects) وربطه ببنود الخطة
//   node test/74-163-risk-register.test.js
// بيشتغل على قاعدة مؤقتة جوّه الشجرة (.testdata74) وبيتمسح بعد التشغيل.
// مفيش أي لمس لقاعدة التيست ولا البرود.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');

// ---------- قاعدة مؤقتة + بديل لحارس البيئة (زي test/money-gates) ----------
const DIR = path.join(ROOT, '.testdata74');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.OPS_DB = path.join(DIR, 'ops.db');
const egPath = require.resolve('../envguard');
require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) },
};

let PL = null;
try { PL = require('../devplan'); } catch (e) { console.log('✗ تحميل devplan.js فشل — ' + e.message); process.exit(1); }
const bad = (m) => { throw new Error(m); };

// ---------- ٧٤: النوع والشدة والمسؤول والحالة ----------
for (const k of ['عطل', 'خطر أمني', 'خطر بيانات', 'خطر مالي', 'خطر تشغيلي']) ok(PL.DEF_KIND.includes(k), 'نوع مخاطرة موجود: ' + k);
for (const s of ['بسيط', 'متوسط', 'عالي', 'حرج']) ok(PL.DEF_SEV.includes(s), 'درجة شدة موجودة: ' + s);
for (const s of ['مفتوح', 'تحت المعالجة', 'تم الحل (تحت الرفع)', 'تم الحل ورُفع', 'مغلق بدون حل']) ok(PL.DEF_STATUS.includes(s), 'حالة موجودة: ' + s);

const seeded = PL.defects();
ok(seeded.length >= 15, 'سجل المخاطر المعروفة متزرع', String(seeded.length));
ok(seeded.every((r) => r.kind && r.severity && r.status), 'كل صف ليه نوع وشدة وحالة');
ok(seeded.every((r) => PL.DEF_KIND.includes(r.kind)), 'أنواع الصفوف المزروعة كلها من القايمة المعتمدة (٥ أنواع، مفيش نوع شبح)');
PL.seedRisks();
ok(PL.defects().length === seeded.length, 'إعادة الزرع مبتكررش الصفوف');

// ---------- ١٦٣: الربط ببند الخطة ----------
const plans = PL.list();
ok(plans.length > 0, 'فيه بنود خطة نربط بيها', String(plans.length));
const plan = plans[0];
const created = PL.saveDefect({ title: 'عطل اختبار الحارس', severity: 'عالي', kind: 'خطر مالي', owner: 'مسؤول الاختبار', screen: 'شاشة الاختبار', plan_id: plan.id, details: 'تفصيل' }, 'tester', bad, true);
ok(created && created.id > 0 && created.status === 'مفتوح', 'تسجيل عطل جديد بحالة «مفتوح»');
const row = PL.defects().find((r) => r.id === created.id) || {};
ok(row.kind === 'خطر مالي' && row.severity === 'عالي' && row.owner === 'مسؤول الاختبار', 'النوع والشدة والمسؤول اتسجلوا زي ما دخلوا');
ok(row.plan_id === plan.id, 'العطل مربوط ببند الخطة');
ok(row.plan_title === plan.title, 'الربط بيرجع عنوان البند في نفس النداء (plan_title)', String(row.plan_title));
const unknown = PL.saveDefect({ title: 'نوع مش معروف', kind: 'كلام فاضي', severity: 'كلام فاضي' }, 'tester', bad, true);
const urow = PL.defects().find((r) => r.id === unknown.id) || {};
ok(urow.kind === 'عطل' && urow.severity === 'متوسط', 'النوع/الشدة الغلط بيرجعوا لقيمة آمنة مش بيتخزنوا زي ما هما');
let threwEmpty = false; try { PL.saveDefect({ title: '' }, 'tester', bad, true); } catch (e) { threwEmpty = true; }
ok(threwEmpty, 'عنوان فاضي مرفوض برسالة للمستخدم');

// ---------- الصلاحية وتتبع الحل ----------
ok(PL.saveDefect({ id: created.id, title: 'تعديل', status: 'تم الحل ورُفع' }, 'tester', bad, false) === 'forbid', 'غير المدير مش قادر يغيّر حالة عطل');
PL.saveDefect({ id: created.id, title: 'عطل اختبار الحارس', status: 'تم الحل ورُفع', resolution: 'اتصلح في الاختبار' }, 'tester', bad, true);
const done = PL.defects().find((r) => r.id === created.id) || {};
ok(done.status === 'تم الحل ورُفع' && !!done.resolved_at, 'الحالة اتغيرت واتسجل تاريخ الحل تلقائي');
ok(done.resolution === 'اتصلح في الاختبار', 'نص الحل محفوظ');
ok(PL.removeDefect(unknown.id) === 1, 'الحذف شغال');
ok(PL.removeDefect(created.id) === 1, 'حذف عطل الاختبار');

// ---------- الطريق الكامل: السيرفر والشاشة ----------
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/p\[1\] === 'defects'/.test(SRV), 'مسار devplan/defects موجود في السيرفر');
ok(/PL\.defects\(\), statuses: PL\.DEF_STATUS, severities: PL\.DEF_SEV, kinds: PL\.DEF_KIND/.test(SRV), 'النداء بيرجع الحالات والشدات والأنواع للشاشة');
ok(/devdefect_add/.test(SRV) && /devdefect_update/.test(SRV) && /devdefect_delete/.test(SRV), 'كل تغيير على السجل بيتسجل في التدقيق');
ok(/if \(!mgr\) throw forbid\(\); if \(!PL\.removeDefect/.test(SRV), 'الحذف للمدير بس');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/async function devDefects\(\)/.test(APP), 'شاشة سجل الأعطال موجودة في الواجهة');
for (const f of ['kind', 'owner', 'severity', 'screen', 'plan_id', 'status', 'resolution']) ok(APP.indexOf('devplan/defects') > 0 && new RegExp('\\b' + f + '\\b').test(APP), 'الشاشة بتتعامل مع الحقل: ' + f);
ok(APP.indexOf("'سجل الأعطال'") > 0, 'فيه مدخل واضح للشاشة باسم «سجل الأعطال»');
ok(APP.indexOf("'ربط ببند الخطة '") > 0, 'الشاشة فيها ربط ببند الخطة');

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fails ? '\nFAILED 74/163 — ' + fails + '/' + checks : '\nOK 74/163 — ' + checks + '/' + checks + ' فحص: سجل المخاطر بالأنواع والشدات والمسؤول والحالة، ومربوط ببنود الخطة، والصلاحية والتدقيق شغالين');
process.exit(fails ? 1 : 0);
