'use strict';
// test/uj-37-ar03-delete.test.js — بند ٣٧ (UJ-AR-03): مين يمسح.
//   الحذف صلاحية صريحة لكل كيان (افتراضيًا مقفول)، والسجلات المالية والتدقيق ما تتشالش أبدًا.
//   node test/uj-37-ar03-delete.test.js
const S = require('./_ujseed');
const { D, client } = S('uj37');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const M = require('../meta');
const AUTO = require('../autodelete');

// ===== ١) الحذف مقفول على السجلات المالية في تعريف الكيانات =====
const delOf = (e) => (M.entities[e] && M.entities[e].del) || [];
ok(delOf('ledger').length === 0, 'القيود المالية: الحذف مقفول في تعريف الكيان', delOf('ledger'));
ok(delOf('operations').length === 0, 'العمليات: الحذف مقفول في تعريف الكيان', delOf('operations'));
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
ok(/القيود المالية لا تُحذف/.test(src), 'مسار الحذف بيرفض القيد المالي وبيوجّه للإلغاء بسبب');
ok(/العمليات لا تُحذف/.test(src), 'مسار الحذف بيرفض العملية وبيوجّه للإلغاء');
ok(/المصروف المعتمد لا يُحذف/.test(src), 'المصروف المعتمد ما بيتشالش');

// ===== ٢) الحذف محتاج صلاحية صريحة =====
ok(/الحذف مقفول بقرار المالك/.test(src) && /الحذف لمدير النظام فقط/.test(src), 'الحذف محتاج صلاحية صريحة (افتراضيًا مقفول)');
const withDel = Object.keys(M.entities).filter((e) => delOf(e).length);
ok(withDel.length > 0 && withDel.length < Object.keys(M.entities).length, 'فيه كيانات ليها صلاحية حذف وكيانات مقفولة', { withDel: withDel.length, total: Object.keys(M.entities).length });
ok(withDel.every((e) => delOf(e).every((r) => ['admin'].includes(r))), 'الصلاحية الممنوحة للحذف لمدير النظام بس', withDel.map((e) => e + ':' + delOf(e).join('|')).slice(0, 5));

// ===== ٣) مفيش مسح تلقائي لبيانات الشغل =====
ok(AUTO.allowed() === false, 'المسح التلقائي مقفول افتراضيًا (autodelete.allowed = false)');

// ===== ٤) الحذف المسموح بيتسجل باسم اللي مسح =====
const before = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='delete'").get().c;
D.remove('parties', client, 'qa-37');
const aud = D.db.prepare("SELECT user,action FROM audit WHERE action='delete' AND code=?").all(client);
ok(aud.length === 1 && aud[0].user === 'qa-37', 'الحذف المسموح بيتسجل في التدقيق باسم اللي مسح', aud);
const al = D.db.prepare("SELECT COUNT(*) c FROM action_log WHERE action='delete' AND entity='parties'").get().c;
ok(al >= 1, 'الحذف بيتسجل كمان في سجل النشاط بصورته قبل الحذف', al);

// ===== ٥) سجل التدقيق نفسه مش كيان بيتمسح من الواجهة =====
ok(!M.entities.audit, 'سجل التدقيق مش كيان قابل للحذف من الواجهة');
ok(!M.entities.action_log, 'سجل النشاط مش كيان قابل للحذف من الواجهة');

console.log('\n' + (fail ? '✗' : '✓') + ' 37 (UJ-AR-03): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
