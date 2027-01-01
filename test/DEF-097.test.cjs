'use strict';
// DEF-097 — الصلاحية = دور + نطاق. النطاق المعلن على ملف الموظف لازم يقيّد الوصول،
// والموظف اللي نطاقه «مشاريع محددة» من غير صفوف ربط ما ياخدش وصول مفتوح (fail-closed).
const DIR = require('./_drill').mk('def097-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def097');
const SC = require('../scope');
const K = require('../compute');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  H.ins('parties', { code: 'CL-D97', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', sales_emp: 'EM-D97' });
  H.ins('projects', { code: 'PJ-A', name: 'مشروع أ', status: 'نشط' });
  H.ins('projects', { code: 'PJ-B', name: 'مشروع ب', status: 'نشط' });
  H.ins('offers', { code: 'OF-A', date: '2026-12-29', client: 'CL-D97', project: 'PJ-A', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-B', date: '2026-12-29', client: 'CL-D97', project: 'PJ-B', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'معتمد' });

  // موظف سيلز نطاقه «مشاريع محددة» ومن غير أي صف في project_members
  H.ins('employees', { code: 'EM-D97', name: 'موظف محدَّد', role: 'سيلز', scope: 'مشاريع محددة', status: 'نشط' });
  const uid = H.user('d97-limited', 'sales', { employee: 'EM-D97' });
  const u = H.D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const c = K.computeAll();
  const seeA = () => SC.see('offers', c.maps.off.get('OF-A'), u, c);
  const seeB = () => SC.see('offers', c.maps.off.get('OF-B'), u, c);

  ok(seeA() === false, '١) «مشاريع محددة» من غير ربط مشاريع ⇒ مش شايف أمر الشغل أ', seeA());
  ok(seeB() === false, '٢) ولا أمر الشغل ب', seeB());

  // ربط الموظف بمشروع أ بس
  H.ins('project_members', { project: 'PJ-A', username: 'd97-limited', member_name: 'موظف محدَّد', role: 'سيلز', perms: 'قراءة', active: 'نعم' });
  const c2 = K.computeAll();
  ok(SC.see('offers', c2.maps.off.get('OF-A'), u, c2) === true, '٣) بعد الربط بمشروع أ ⇒ شايف أ');
  ok(SC.see('offers', c2.maps.off.get('OF-B'), u, c2) === false, '٤) ولسه مش شايف ب');

  // نطاق «كل الأقسام» = من غير تقييد مشاريع (زي الأول)
  H.D.db.prepare("UPDATE employees SET scope='كل الأقسام' WHERE code='EM-D97'").run();
  H.D.db.prepare("DELETE FROM project_members WHERE username='d97-limited'").run();
  try { H.D.bump(); } catch (e) { }
  const c3 = K.computeAll();
  ok(SC.see('offers', c3.maps.off.get('OF-B'), u, c3) === true, '٥) «كل الأقسام» ⇒ من غير تقييد مشاريع (ما اتقفلش بالغلط)', SC.see('offers', c3.maps.off.get('OF-B'), u, c3));

  // موظف نطاقه «قسم واحد»: السلوك القديم (مفيش صفوف = من غير تقييد) ما اتغيرش
  H.D.db.prepare("UPDATE employees SET scope='قسم واحد' WHERE code='EM-D97'").run();
  try { H.D.bump(); } catch (e) { }
  const c4 = K.computeAll();
  ok(SC.see('offers', c4.maps.off.get('OF-A'), u, c4) === true, '٦) «قسم واحد» ما اتقفلش بالغلط');
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
