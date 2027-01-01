'use strict';
// test/portal-projects-212.test.cjs — بند ٢١٢ (المشاريع) و٢٢٠ (العقود): مسارات البوابة للعميل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.P212_DIR || path.join(require('node:os').homedir(), '.dz-test-p212');   // db.js بيرفض /tmp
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
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
// أعمدة موجودة على الحي ومش في سكيما الكود
for (const c of ['client', 'details', 'due', 'status']) { try { db.exec('ALTER TABLE projects ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }

const mkClient = (name, phone) => {
  const code = D.insert('parties', { name, type: 'عميل مباشر', phone, approval: 'معتمد', is_test: 0 }, 'test');
  const h = D.hashPw('Pw123456!');
  const uid = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('u' + phone, name, 'portal', code, h.salt, h.hash).lastInsertRowid);
  return { code, uid };
};
const A = mkClient('عميل المشاريع', '01000000201');
const B = mkClient('عميل تاني', '01000000202');

D.insert('projects', { name: 'مشروع أسمنت', status: 'نشط', client: A.code, due: '2027-01-31', details: 'توريد شهري', is_test: 0 }, 'test');
D.insert('projects', { name: 'مشروع حديد', status: 'متوقف', client: A.code, due: '2027-03-01', details: '', is_test: 0 }, 'test');
D.insert('projects', { name: 'مشروع العميل التاني', status: 'نشط', client: B.code, due: '2027-02-01', details: '', is_test: 0 }, 'test');
// D.insert بيفلتر الحقول على تعريف الكيان، فبنربط العميل مباشرة زي ما هو مخزّن على الحي
const p1 = db.prepare("SELECT code FROM projects WHERE name='مشروع أسمنت'").get().code;
const p2 = db.prepare("SELECT code FROM projects WHERE name='مشروع حديد'").get().code;
const p3 = db.prepare("SELECT code FROM projects WHERE name LIKE '%العميل التاني%'").get().code;
db.prepare('UPDATE projects SET client=? WHERE code IN (?,?)').run(A.code, p1, p2);
db.prepare('UPDATE projects SET client=? WHERE code=?').run(B.code, p3);
db.prepare("INSERT INTO client_contracts(party_code,kind,status,created_at) VALUES(?,'open','بانتظار تسعير',?)").run(A.code, new Date().toISOString());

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
  let r = await call(A.uid, ['projects']);
  ok(r.code === 200 && Array.isArray(r.out.projects) && r.out.projects.length === 2, 'قايمة مشاريع العميل = ٢', JSON.stringify(r.out).slice(0, 160));
  ok(r.out.projects.every((x) => x.name !== 'مشروع العميل التاني'), 'مشاريع عميل تاني مش ظاهرة');
  ok(typeof r.out.can_create === 'boolean', 'الحقل can_create موجود');

  r = await call(A.uid, ['projects', p1]);
  ok(r.code === 200 && r.out.project && r.out.project.code === p1, 'مشروع واحد بيرجع بتفاصيله', JSON.stringify(r.out).slice(0, 160));
  ok(r.out.project.details === 'توريد شهري' && r.out.project.status === 'نشط', 'التفاصيل والحالة ظاهرة');
  ok(Array.isArray(r.out.operations) && typeof r.out.operations_count === 'number', 'النقلات المرتبطة موجودة كحقل');
  r = await call(B.uid, ['projects', p1]);
  ok(r.code === 404, 'مشروع عميل تاني → 404', String(r.code));

  r = await call(A.uid, ['contracts']);
  ok(r.code === 200 && Array.isArray(r.out.contracts) && r.out.contracts.length === 1, 'عقود العميل = ١', JSON.stringify(r.out).slice(0, 120));
  r = await call(B.uid, ['contracts']);
  ok(r.code === 200 && r.out.contracts.length === 0, 'عميل تاني مفيش عقوده');

  // الفلتر شغال: مشروع موسوم is_test=1 مش بيظهر لقراءة عادية (زي برود بالحرف)
D.insert('projects', { name: 'مشروع تيست', status: 'نشط', client: A.code, is_test: 1 }, 'test');
D.bump();
ok(db.prepare("SELECT COUNT(*) c FROM projects WHERE name='مشروع تيست'").get().c === 0, 'الفلتر شغال: مشروع is_test=1 مش بيظهر في القراءة العادية');
ok(D.withTest(() => db.prepare("SELECT COUNT(*) c FROM projects WHERE name='مشروع تيست'").get().c) === 1, 'والصف موجود فعلًا لما نتوسّع بالقراءة');
console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
