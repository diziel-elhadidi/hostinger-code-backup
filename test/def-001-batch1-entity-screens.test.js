'use strict';
// ============================================================================
// test/def-001-batch1-entity-screens.test.js — DEF-001 الدفعة الأولى (٣١ ديسمبر ٢٠٢٦)
//
// البند: كيانان مغذّيان لمسارات شغالة وبلا شاشة — project_members (بوابة العميل · compute)
//   وadvisor_deadlines (بوت المستشار). القاعدة اللي أمر بيها main: الشاشة تتقري من **نفس المصدر**
//   (meta + الشاشة العامة للكيانات) مش تعمل جدول أو مصدر بيانات موازي.
//
//   node test/def-001-batch1-entity-screens.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const M = require(path.join(ROOT, 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) الكيانان معرّفين في meta (المصدر الوحيد)
for (const k of ['project_members', 'advisor_deadlines']) {
  ok(!!(M.entities || {})[k], '١) الكيان ' + k + ' معرّف في meta');
  ok((((M.entities || {})[k] || {}).fields || []).length > 3, '١) الكيان ' + k + ' له حقول معرّفة', (((M.entities || {})[k] || {}).fields || []).length);
}

// ٢) في القائمة الجانبية (المجموعة الصح)
ok(/'projects', 'project_members'/.test(APP), '٢) project_members في مجموعة التشغيل جنب المشاريع');
ok(/'decisions', 'advisor_deadlines'/.test(APP), '٢) advisor_deadlines في مجموعة الإدارة');
ok(/NAV\.push\(\['project_members', 'أعضاء المشاريع'\], \['advisor_deadlines', 'مواعيد المستشار'\]\)/.test(APP), '٢) للاتنين لابل عربي في القائمة');

// ٣) الراوتر بيفتحهم بالشاشة العامة (نفس المصدر)
ok(/k === 'project_members' && S\.meta\.entities\.project_members\) await pageEntity\(main, 'project_members'\)/.test(APP), '٣) project_members على pageEntity');
ok(/k === 'advisor_deadlines' && S\.meta\.entities\.advisor_deadlines\) await pageEntity\(main, 'advisor_deadlines'\)/.test(APP), '٣) advisor_deadlines على pageEntity');

// ٤) مفيش مصدر موازي: الشاشة العامة بتقرا من meta
ok(/async function pageEntity\(main, key/.test(APP), '٤) pageEntity موجودة ومش مشروطة بمفتاح');
ok(/S\.meta\.entities\[entKey\]/.test(APP) || /S\.meta\.entities\[key\]/.test(APP), '٤) pageEntity بتقرا تعريف الكيان من meta');
ok(!/function pageProjectMembers|function pageAdvisorDeadlines/.test(APP), '٤) مفيش شاشة مكتوبة بالإيد بجدول موازي');

// ٥) الحقول اللي الشاشة بتعرضها هي نفسها حقول meta
const pmFields = ((M.entities.project_members || {}).fields || []).map((f) => f.k);
const adFields = ((M.entities.advisor_deadlines || {}).fields || []).map((f) => f.k);
ok(pmFields.indexOf('project') >= 0 && pmFields.indexOf('username') >= 0, '٥) حقول project_members (المشروع · الحساب العضو)', pmFields.slice(0, 6));
ok(adFields.indexOf('due_date') >= 0, '٥) advisor_deadlines فيه due_date (اللي البوت بيراقبه)', adFields.slice(0, 8));

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
