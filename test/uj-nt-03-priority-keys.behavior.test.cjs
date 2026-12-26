'use strict';
// ============================================================================
// UJ-NT-03-F1 — كل إشعار له مفتاح أولوية، والمفتاح من مسار الرابط
//   العيب: الإشعار اللي نوعه/نوعه الفرعي مش مضبوط في الإعدادات كان بيرجع key=null
//   وvia=default — يعني أولوية «normal» دايمًا، وأي ضبط للمفتاح اللي جاي من
//   مسار الرابط (/staff/#/tasks → tasks) مش بيتقرا أصلًا.
//   القياس سلوكي: نفس الإشعار بنفس الإعداد بيطلع urgent على الإصلاح وnormal على الأب،
//   وعدّاد الإشعارات اللي بلا مفتاح بيرجع صفر بدل ما يختفي من التقرير.
//   الإصلاح: de2a1bf9 · الأب: de2a1bf9^
//   node test/uj-nt-03-priority-keys.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('nt03-');
const D = require('../db');
const N = require('../notify');
let pass = 0, fail = 0;
const CODE = 'UJ-NT-03-F1';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};
const POL = { priorities: { tasks: 'urgent', driver: 'low' } };
let r1 = null, r2 = null, r3 = null, scan = null, err = null;
try {
  // (١) إشعار مساره /staff/#/tasks — المفتاح من المسار، والأولوية من الإعداد
  r1 = N.resolvePriority({ title: 'مهمة جديدة', url: '/staff/#/tasks' }, POL);
  ok('المفتاح بيتقرا من مسار الرابط (tasks)', r1 && r1.key === 'tasks', r1);
  ok('وأولويته تبقى urgent حسب الإعداد', r1 && r1.priority === 'urgent', r1);
  // (٢) مسار من غير # — /driver/ → driver
  r2 = N.resolvePriority({ title: 'رحلة جديدة', url: '/driver/' }, POL);
  ok('المفتاح من أول جزء في المسار (driver)', r2 && r2.key === 'driver', r2);
  ok('وأولويته تبقى low حسب الإعداد', r2 && r2.priority === 'low', r2);
  // (٣) إشعار من غير أي إشارة — لازم يبقى له مفتاح احتياطي مش null
  r3 = N.resolvePriority({ title: 'إشعار عام' }, POL);
  ok('إشعار من غير مسار ليه مفتاح احتياطي (other)', r3 && r3.key === 'other', r3);

  // (٥) تقرير المفاتيح من إشعارات حقيقية: صفر إشعارات بلا مفتاح
  D.db.prepare("INSERT OR REPLACE INTO settings (k,v) VALUES ('notif_priority',?)").run(JSON.stringify({ tasks: 'urgent' }));
  const ins = D.db.prepare('INSERT INTO notifications (user_id,title,body,url,at,read_at) VALUES (?,?,?,?,?,NULL)');
  ins.run(97032, 'مهمة جديدة', 'نص', '/staff/#/tasks', new Date().toISOString());
  ins.run(97032, 'رحلة جديدة', 'نص', '/driver/', new Date().toISOString());
  scan = N.recentKeys(10);
  ok('التقرير شاف الإشعارين', scan && scan.scanned >= 2, scan && { scanned: scan.scanned });
  ok('عدد الإشعارات اللي بلا مفتاح = صفر', scan && scan.unkeyed === 0, scan && { unkeyed: scan.unkeyed });
  ok('المفتاح tasks ظهر في التقرير', !!(scan && (scan.keys || []).find((k) => k.key === 'tasks')), scan && (scan.keys || []).map((k) => k.key));
  const t = scan && (scan.keys || []).find((k) => k.key === 'tasks');
  ok('ومضبوط في الإعداد (configured)', !!(t && t.configured === true), t);
  ok('وعدّاده ١', !!(t && t.count === 1), t && { count: t.count });
} catch (e) { err = e; ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
