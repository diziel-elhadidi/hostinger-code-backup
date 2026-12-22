'use strict';
// 2026-12-19 (قرار المستخدم): الأقسام الـ١٧ مصدر عدّ واحد — كل بلوك في شاشة المقر من tasks.dept، ومجموع البلوكات = عدد المهام.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const M = require('../meta');
const DEPTS = ((M.FIXED || {}).task_depts) || [];
ok(Array.isArray(DEPTS) && DEPTS.length === 17, 'قايمة الأقسام فيها 17 قسم (لقينا ' + DEPTS.length + ')');
ok(new Set(DEPTS).size === DEPTS.length, 'مفيش قسم مكرر في القايمة');
const fld = ((M.entities || {}).tasks || { fields: [] }).fields.find((f) => f.k === 'dept');
ok(!!fld && fld.opts === 'task_depts', 'حقل tasks.dept بياخد قايمة task_depts');
ok(!!fld && fld.req === true, 'حقل tasks.dept إجباري (req:true)');
const src = fs.readFileSync(path.join(__dirname, '..', 'aihq.js'), 'utf8');
ok(!/HQ_ROLE_DEPT\[/.test(src), 'مفيش عدّ من الدور (HQ_ROLE_DEPT) في aihq.js');
ok(/for \(const d of DEPT_LIST\) dc\[d\]/.test(src), 'deptStats بتتبني من DEPT_LIST (الـ١٧)');
ok(/dept: \(TASKS_DEPT && String\(t\.dept \|\| ''\)\.trim\(\)\) \? String\(t\.dept\)\.trim\(\) : ''/.test(src), 'قسم المهمة من العمود بس — مفيش استنتاج من الدور');
// إثبات الـaliases (٢٢ ديسمبر): الاسم القديم بيتحل، والاسم المخترع بيترفض
ok(M.taskDeptOf('الحسابات') === 'المالية والتحصيل', 'alias: الحسابات → المالية والتحصيل');
ok(M.taskDeptOf('المبيعات') === 'المبيعات والعملاء', 'alias: المبيعات → المبيعات والعملاء');
ok(M.taskDeptOf('المحتوى واللغة') === 'التسويق', 'alias: المحتوى واللغة → التسويق');
ok(M.taskDeptOf('الكود') === 'الكود', 'الاسم القانوني بيعدّي زي ما هو');
ok(M.taskDeptOf('قسم مخترع ٢٢ ديسمبر') === '', 'قيمة غريبة بتفشل (بترجع فاضي)');
ok(M.taskDeptOf('') === '', 'فراغ بيفشل');

// فحص بيانات لو فيه قاعدة في DATA_DIR
try {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(process.env.DATA_DIR || '.', 'app.db'), { readOnly: true });
  const has = db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name='tasks'").get().c;
  if (has) {
    const tot = db.prepare('SELECT COUNT(*) c FROM tasks').get().c;
    const empty = db.prepare("SELECT COUNT(*) c FROM tasks WHERE dept IS NULL OR TRIM(dept)=''").get().c;
    const rows = db.prepare('SELECT dept, COUNT(*) c FROM tasks GROUP BY dept').all();
    const sum = rows.reduce((a, r) => a + r.c, 0);
    ok(empty === 0, 'مفيش صف بلا قسم (لقينا ' + empty + ')');
    ok(sum === tot, 'مجموع البلوكات = عدد المهام (' + sum + ' = ' + tot + ')');
    // TEST-EDIT-CITES-DECISION: الـaliases اتضافت في 98f9eb2e (قرار main ٢٢ ديسمبر — aliases مش ترحيل)؛
    // والقايمة الـ١٧ نفسها من قرار المستخدم ١٩ ديسمبر ٢٠٢٦ (مكتوب في هيدر الملف).
    // 2026-12-22: التأكيد بقى يقيس الهدف مش الشكل — كل قسم في الداتا لازم يتحلّ لقسم من الـ١٧
    // (مباشرة أو بـalias في meta)، مش لازم يكون مكتوب حرفيًا.
    const unknown = rows.filter((r) => !M.taskDeptOf(r.dept)).map((r) => r.dept);
    ok(unknown.length === 0, 'كل قسم في الداتا بيتحلّ لقسم من الـ١٧ (مباشر أو alias)' + (unknown.length ? ' — تايه: ' + unknown.join(' · ') : ''));
  } else { console.log('— مفيش جدول tasks في قاعدة التدريب: فحص البيانات متخطّى'); }
  db.close();
} catch (e) { console.log('— فحص البيانات متخطّى (' + (e && e.message) + ')'); }
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
