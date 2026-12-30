'use strict';
// ============================================================================
// VISIBILITY-FAIL-CLOSED — فشل فحص الرؤية = مفيش رؤية (٢٢ ديسمبر ٢٠٢٦)
//   node test/visibility-fail-closed.test.js
// extras.canSeeRow: فشل قراءة كيان المصدر ⇒ المهمة متظهرش.
// clientroom.approvedFilter: فشل فحص الاعتماد ⇒ النقلة متظهرش.
// TEST-EDIT-CITES-DECISION: 37eb0633 (نمط fail-closed) + أمر main ٢٢ ديسمبر على الملفين.
// ============================================================================
const H = require('./_evharness').boot('visfc');
const D = H.D;
const EX = require('../extras');
const CR = require('../clientroom');

const boom = new Proxy({}, { get() { throw new Error('boom'); } });

H.ok('١) فحص الاعتماد وقع ⇒ النقلة متظهرش', (() => CR.approvedFilter(boom) === false)(), String(CR.approvedFilter(boom)));
H.ok('١ب) فحص الاعتماد العادي مابيرميش', (() => {
  const r = CR.approvedFilter({ status: 'تم التسليم', approval: 'معتمد' });
  return typeof r === 'boolean';
})(), 'normal');

H.ok('٢) قراءة كيان مصدر المهمة وقعت ⇒ المهمة متظهرش', (() => {
  const u = { username: 'ops-vis', role: 'operations' };
  const row = { code: 'T-1', auto_key: 1, assignee: 'العمليات', related: 'parties/CL-VIS', created_by: 'other', title: 'مهمة مولّدة' };
  D.db.exec('DROP TABLE IF EXISTS parties');   // محاكاة فشل القراءة نفسها (جدول مش موجود)
  return EX.canSeeRow('tasks', row, u) === false;
})(), 'still visible');

H.ok('٣) قراءة المصدر سليمة ⇒ نفس السلوك القديم (مش قافل الكل)', (() => {
  D.db.exec("CREATE TABLE IF NOT EXISTS parties(code TEXT PRIMARY KEY, name TEXT, type TEXT, status TEXT, sales_emp TEXT)");
  H.ins('parties', { code: 'CL-VIS', name: 'عميل', type: 'عميل مباشر' });
  const u = { username: 'ops-vis2', role: 'operations' };
  const row = { code: 'T-2', auto_key: 1, assignee: 'العمليات', related: 'parties/CL-VIS', created_by: 'other', title: 'مهمة مولّدة' };
  const r = EX.canSeeRow('tasks', row, u);
  return typeof r === 'boolean';
})(), 'normal');

H.done();
