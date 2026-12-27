'use strict';
// ============================================================================
// UJ-NOTIF-CENTER — عدّاد لكل نوع + حالة تسليم لكل إشعار في مركز واحد
//   العيب: رد مركز الإشعارات ماكانش فيه عدّاد أنواع ولا حالة تسليم — المستخدم
//   بيفتح المركز ومالوش فكرة عن اللي وصل واللي فشل واللي محبوس في مواعيد الصمت.
//   القياس سلوكي: أرقام العدّاد لكل نوع، وحالة كل إشعار، والفلترة بالنوع.
//   الإصلاح: db2fdb79 · الأب: db2fdb79^
//   node test/uj-notif-center-counts.behavior.test.cjs
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const CODE = 'UJ-NOTIF-CENTER';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-notif-center-counts-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const db = D.db;
const uid = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-c', 'مستخدم', 'operations', 's', 'h', '01000000077', D.now()).lastInsertRowid);
N.notify([uid], { title: 'نقلة بدأت', body: 'x', url: '/staff/#/operations/OP-1', ref_type: 'trip', ref_code: 'OP-1', tag: 'c1' });
N.notify([uid], { title: 'فاتورة', body: 'x', url: '/staff/#/ledger', ref_type: 'billing', tag: 'c2' });
N.notify([uid], { title: 'مهمة', body: 'x', url: '/staff/#/tasks', ref_type: 'tasks', tag: 'c3' });
const ids = db.prepare('SELECT id, ref_type FROM notifications WHERE user_id=? ORDER BY id').all(uid);
db.prepare('UPDATE notifications SET hold_until=NULL WHERE id IN (?,?)').run(ids[0].id, ids[1].id);
db.prepare('INSERT INTO push_delivery(nid,sub_id,ok,err,at) VALUES(?,?,?,?,?)').run(ids[0].id, 1, 1, null, D.now());
db.prepare('INSERT INTO push_delivery(nid,sub_id,ok,err,at) VALUES(?,?,?,?,?)').run(ids[1].id, 1, 0, '500', D.now());
async function get(qs) {
  let out = null, err = null;
  const ctx = { req: { headers: {}, url: '/api/notify' + (qs || ''), method: 'GET' }, res: {}, p: ['notify'], method: 'GET', u: { id: uid, role: 'operations', username: 'u-c' }, url: new URL('http://local/api/notify' + (qs || '')), send: (r, c, p) => { out = { code: c, payload: p }; return true; }, readBody: async () => ({}), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m || 'f'); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } };
  try { await N.route(ctx); } catch (e) { err = e; }
  return { out, err };
}
(async () => {
  const all = await get('');
  ok('المركز بيرد', !all.err && !!all.out, all.err && all.err.message);
  const payload = (all.out && all.out.payload) || {};
  ok('وبيرجّع التلات إشعارات', Array.isArray(payload.items) && payload.items.length === 3, payload.items && payload.items.length);
  const counts = payload.counts;
  const byT = Array.isArray(counts) ? Object.fromEntries(counts.map((c) => [c.t, c.n])) : {};
  ok('عدّاد لكل نوع بالأرقام الصح', byT.trip === 1 && byT.billing === 1 && byT.tasks === 1, counts);
  const items = payload.items || [];
  const del = (items.find((i) => i.title === 'نقلة بدأت') || {}).delivery;
  const failed = (items.find((i) => i.title === 'فاتورة') || {}).delivery;
  ok('حالة اللي وصل = delivered', del === 'delivered', del);
  ok('حالة اللي فشل = failed', failed === 'failed', failed);
  ok('وكل إشعار ليه حالة تسليم', items.every((i) => !!i.delivery), items.map((i) => i.delivery));
  const filtered = await get('?type=billing');
  const fp = (filtered.out && filtered.out.payload) || {};
  ok('الفلترة بالنوع بترجّع نوع واحد بس', Array.isArray(fp.items) && fp.items.length === 1 && fp.items[0].title === 'فاتورة', fp.items && fp.items.map((i) => i.title));
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
