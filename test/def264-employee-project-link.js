'use strict';
// DEF-264 (UJ-PROJ-04) — «ربط الموظف بمشروع معين».
// إيه اللي بيحصل غلط لو الربط مش شغال: الموظف بيشوف مهام مشاريع مش بتاعته (أو مايشوفش حاجة أصلًا)،
// والمشروع بيبقى من غير مسؤول واضح.
// الكود موجود على برود: scope.projectScope بيقرا project_members، وprojtasks.projectSection بيعرض
// مهام المشروع في نطاق الموظف. التيست بيقفل السلوك ده على القاعدة.
const path = require('path'); const os = require('os');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def264-' + process.pid);
process.env.DZ_ENVGUARD_TEST_ALLOW = '1';
const ROOT = path.join(__dirname, '..');
require('./_evharness').boot({ file: 'def264' });
const D = require(path.join(ROOT, 'db'));
const SC = require(path.join(ROOT, 'scope'));

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };
const t = new Date().toISOString();

console.log('DEF-264 — ربط الموظف بمشروع');

const u = (username, employee) => ({ id: 9001, username, employee: employee || null, role: 'ops' });

// ١) عضو نشط في مشروع واحد ⇒ بيشوف مشروعه بس
D.insert('project_members', { project: 'PRJ-A', username: 'emp1', member_name: 'موظف ١', role: 'عضو', active: 'نعم' }, 'system');
const s1 = SC.projectScope(u('emp1'), { _projScope: new Map() });
ok('عضو مشروع: النطاق فيه مشروعه', s1 instanceof Set && s1.has('PRJ-A'), s1 && [...s1]);
ok('بيشوف مشروعه', SC.inProject(u('emp1'), { _projScope: new Map() }, 'PRJ-A') === true);
ok('مايشوفش مشروع تاني', SC.inProject(u('emp1'), { _projScope: new Map() }, 'PRJ-B') === false);

// ٢) صف ملغي (active='لا') ما بيفتحش نطاق
D.insert('project_members', { project: 'PRJ-C', username: 'emp2', member_name: 'موظف ٢', role: 'عضو', active: 'لا' }, 'system');
const s2 = SC.projectScope(u('emp2'), { _projScope: new Map() });
ok('صف ملغي مش بيفتح نطاق', s2 === null, s2 && [...s2]);

// ٣) «مشاريع محددة» من غير صفوف ربط ⇒ ولا مشروع (fail-closed)
D.db.prepare("INSERT OR REPLACE INTO employees(code,name,scope) VALUES(?,?,?)").run('EMP-S', 'موظف نطاق محدود', 'مشاريع محددة');
const u3 = u('emp3', 'EMP-S');
const s3 = SC.projectScope(u3, { _projScope: new Map() });
ok('مشاريع محددة بدون ربط ⇒ نطاق فاضي', s3 instanceof Set && s3.size === 0, s3 && [...s3]);
ok('ومايشوفش أي مشروع', SC.inProject(u3, { _projScope: new Map() }, 'PRJ-A') === false);

// ٤) موظف من غير تقييد ⇒ مفيش نطاق (زي الأول)
const s4 = SC.projectScope(u('emp4'), { _projScope: new Map() });
ok('من غير تقييد ⇒ نطاق null', s4 === null, s4);

// ٥) العضوية في مشروعين
D.insert('project_members', { project: 'PRJ-B', username: 'emp1', member_name: 'موظف ١', role: 'عضو', active: 'نعم' }, 'system');
const s5 = SC.projectScope(u('emp1'), { _projScope: new Map() });
ok('عضوية في مشروعين بتتجمع', s5 && s5.size === 2 && s5.has('PRJ-B'), s5 && [...s5]);

// ٦) كاش النطاق لكل مستخدم على حدة (مش مشترك بين الموظفين)
const c = { _projScope: new Map() };
const a = SC.projectScope(u('emp1'), c), b = SC.projectScope(u('emp4'), c);
ok('الكاش لكل مستخدم لوحده', a && a.size === 2 && b === null, { a: a && [...a], b });

// ٧) شاشة مهام المشروع بتستخدم النطاق
const PT = require('fs').readFileSync(path.join(ROOT, 'projtasks.js'), 'utf8');
ok('شاشة مهام المشروع بتحسب النطاق', /projectScope\(\{ username: u\.username \}, c\)/.test(PT));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
