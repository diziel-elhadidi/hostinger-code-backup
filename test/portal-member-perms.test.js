'use strict';
// test/portal-member-perms.test.js — صلاحيات الموظف على المشروع (trips/money/tasks/requests) مفروضة في السيرفر.
// in-process زي portal-projects-212: بينادي PT.route مباشرة، من غير سيرفر ولا سوكِت.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.MP_DIR || path.join(require('node:os').homedir(), '.dz-test-memberperms');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const PT = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const db = D.db;
for (const c of ['client', 'details', 'due', 'status', 'place', 'roles_required']) { try { db.exec('ALTER TABLE projects ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }

const clCode = D.insert('parties', { name: 'عميل الصلاحيات', type: 'عميل مباشر', phone: '01000000301', approval: 'معتمد', is_test: 0 }, 'test');
const cl = { code: (clCode && clCode.code) || clCode };
const h = D.hashPw('Pw123456!');
const mk = (un, perms) => Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change,perms) VALUES(?,?,?,?,?,?,1,0,?)')
  .run(un, un, 'portal', cl.code, h.salt, h.hash, JSON.stringify(perms)).lastInsertRowid);
const owner = mk('mp-owner', { member: false, owner: true, accounts: true });
const memberTrips = mk('mp-trips', { member: true });
const memberMoney = mk('mp-money', { member: true, accounts: true });   // حساب عنده صلاحية الفلوس، والمشروع بيسمح بـmoney
const memberNone = mk('mp-none', { member: true });
const _pj = D.insert('projects', { name: 'مشروع الصلاحيات', status: 'نشط', client: cl.code, place: 'طنطا', is_test: 0 }, 'test');
const pj = (_pj && _pj.code) || _pj;
db.prepare('UPDATE projects SET client=? WHERE code=?').run(cl.code, pj);
const pm = (un, perms) => db.prepare("INSERT INTO project_members(project,username,role,perms,active,created_at) VALUES(?,?,?,?, 'نعم', ?)").run(pj, un, 'حسابات', perms, D.now());

const call = async (uid, pp) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/portal/' + pp.join('/'), headers: {} }, res: {}, p: ['portal', ...pp], method: 'GET',
    u: db.prepare('SELECT * FROM users WHERE id=?').get(uid), send: (r, c, b) => { out = b; code = c; },
    readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await PT.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};

(async () => {
  pm('mp-trips', 'trips');
  pm('mp-money', 'money');
  pm('mp-none', '');

  const o = await call(owner, ['projects', pj]);
  ok(o.code === 200 && o.out.money !== null && o.out.tasks !== null, 'المفوَّض بيشوف الفلوس والمهام', { code: o.code, money: o.out.money });

  const t = await call(memberTrips, ['projects', pj]);
  ok(t.code === 200 && t.out.money === null, 'عضو بصلاحية trips بس: مفيش فلوس', { money: t.out.money });
  ok(t.out.tasks === null, 'عضو بصلاحية trips بس: مفيش مهام', { tasks: t.out.tasks });
  ok(Array.isArray(t.out.perms) && t.out.perms.includes('trips'), 'الصلاحيات بترجع في الرد', t.out.perms);

  const m = await call(memberMoney, ['projects', pj]);
  ok(m.code === 200 && m.out.money !== null, 'عضو بصلاحية money: الفلوس موجودة', { money: m.out.money });
  ok(Array.isArray(m.out.trips_list) && m.out.trips_list.length === 0, 'عضو بصلاحية money: مفيش نقلات', { trips: m.out.trips_list });
  ok(m.out.trips && m.out.trips.total === 0, 'عدّاد النقلات صفر لعضو من غير trips', m.out.trips);

  const n = await call(memberNone, ['projects', pj]);
  ok(n.code === 200 && n.out.money === null && Array.isArray(n.out.trips_list), 'perms فاضية = مفيش تقييد صلاحيات المشروع (والفلوس لسه مربوطة بصلاحية الحساب)', { money: n.out.money });

  // المشروع الداخلي: مايظهرش للعميل ولا في تفاصيله
  const pjInt = D.insert('projects', { name: 'مقر داخلي', status: 'نشط', client: cl.code, internal: 'نعم' }, 'test');
  const pjIntCode = (pjInt && pjInt.code) || pjInt;
  db.prepare("UPDATE projects SET client=?, internal='نعم' WHERE code=?").run(cl.code, pjIntCode);
  const li = await call(owner, ['projects']);
  ok(li.code === 200 && !(li.out.projects || []).some((x) => x.code === pjIntCode), 'المشروع الداخلي مش في قايمة العميل', (li.out.projects || []).map((x) => x.code));
  const di = await call(owner, ['projects', pjIntCode]);
  ok(di.code === 404, 'المشروع الداخلي = 404 على مسار العميل', di.code);

  const st = await call(memberTrips, ['statement']);
  ok(st.out === null || st.code === 403, 'عضو بصلاحية trips بس: مفيش كشف حساب', { code: st.code, out: st.out });

  // الفلتر شغال: طرف موسوم is_test=1 مش بيظهر في القراءة العادية
D.insert('parties', { code: 'CL-TESTONLY', name: 'طرف تيست', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 1 }, 'test');
D.bump();
ok(db.prepare("SELECT COUNT(*) c FROM parties WHERE code='CL-TESTONLY'").get().c === 0, 'الفلتر شغال: طرف is_test=1 مش بيظهر في القراءة العادية');
ok(D.withTest(() => db.prepare("SELECT COUNT(*) c FROM parties WHERE code='CL-TESTONLY'").get().c) === 1, 'والصف موجود فعلًا لما نتوسّع بالقراءة');
console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
