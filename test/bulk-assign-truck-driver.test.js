'use strict';
// BULK-ASSIGN-TRUCK-DRIVER — الإسناد الجماعي لعربية/سواق + طباعة البوالص مرة واحدة.
//   البند: بدل ما تسند عربية/سواق نقلة نقلة، تختار كذا نقلة وتسندهم مرة واحدة، وتطبع بوالصهم مرة واحدة.
//   القرار الهندسي: **مفيش مسار حفظ جماعي في السيرفر** — الحفظ بيمشي على الـPUT الموجود
//   `operations/:code` بنفس بواباته (رخصة السواق/العربية، تعارض العربية، حالة النقلة). مسار
//   جماعي جديد = تكرار البوابات، وأول اختلاف بينهم بيسرّب إسناد مرفوض.
//   وكل صف بيفشل لوحده: سببه بيظهر ومابيوقفش باقي الصفوف.
//   node test/bulk-assign-truck-driver.test.js
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

// ١) الشاشة موجودة ومسجّلة
ok('١) صفحة الإسناد الجماعي موجودة', /async function pageBulkAssign\(main\)/.test(app));
ok('١) الراوت بيوصلها', /if \(k === 'bulkassign'\) \{ await pageBulkAssign\(main\); return; \}/.test(app));
// القايمة الجانبية بتتبني من NAV_GROUPS مش NAV — والفحص البصري أثبت إن المدخل في NAV لوحده مش بيظهر
ok('١) في NAV_GROUPS (اللي بيتبني منه القايمة)', /\['التشغيل', \[\s*'workorders',[^\]]*'bulkassign'/.test(app));
ok('١) في NAV كمان (مش بيضر)', /\['bulkassign', 'إسناد جماعي'\]/.test(app));
ok('١) ليها صلاحية محددة', /k === 'bulkassign' \? \['admin', 'executive', 'ops_mgr', 'operations'\]/.test(app));

// ٢) بتقرا النقلات الشغالة والعربيات والسواقين
ok('٢) بتقرا العمليات', /api\('operations'\)/.test(app) && /BULK_ACTIVE\.includes\(String\(o\.status\)\)/.test(app));
ok('٢) بتقرا العربيات', /api\('trucks'\)/.test(app));
ok('٢) بتقرا السواقين', /api\('drivers'\)/.test(app));
ok('٢) الحالات الشغالة معرّفة', /const BULK_ACTIVE = \['جاري التنفيذ', 'تم التحميل', 'في الطريق'\]/.test(app));

// ٣) الحفظ على نفس مسار الإسناد الموجود (مش مسار جديد)
ok('٣) الحفظ بـPUT على operations/:code', /api\('operations\/' \+ encodeURIComponent\(code\), \{ method: 'PUT', body \}\)/.test(app));
ok('٣) مفيش مسار جماعي جديد في السيرفر', !/bulk-?assign/i.test(srv), 'لقيت مسار جماعي في server.js');

// ٤) كل صف بيفشل لوحده والسبب بيظهر
ok('٤) فشل الصف بيتسجل بسببه', /res\.push\(\[code, 'فشل: ' \+ e\.message\]\)/.test(app));
ok('٤) النجاح بيتسجل', /res\.push\(\[code, 'تم'\]\)/.test(app));
ok('٤) الحلقة مابتقفش عند الفشل (مفيش break/return جوه الحلقة)', (() => {
  const i = app.indexOf('const runAssign = async (btn)');
  const body = app.slice(i, i + 1400);
  return !/\bbreak\b/.test(body) && !/catch \(e\) \{ res\.push[^\n]*\n\s*return;/.test(body);
})());
ok('٤) مفيش إسناد من غير اختيار', /اختار نقلة واحدة على الأقل/.test(app) && /اختار عربية أو سواق/.test(app));

// ٥) طباعة البوالص مرة واحدة: إصدار (لو مش موجودة) + طباعة
ok('٥) بيصدر البوليصة لو مش موجودة', /api\('bol\/issue', \{ method: 'POST', body: \{ op_code: code \} \}\)/.test(app));
ok('٥) بيدوّر على بوليصة موجودة كبديل', /api\('bol\?op=' \+ encodeURIComponent\(code\)\)/.test(app));
ok('٥) بيفتح الطباعة', /await bolPrintPreview\(no\)/.test(app));
ok('٥) نتيجة الطباعة لكل نقلة', /res\.push\(\[code, 'اتفتحت ' \+ no\]\)/.test(app));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
