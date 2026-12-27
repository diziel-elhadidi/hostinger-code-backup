'use strict';
// ============================================================================
// UJ-MGR-8 — التفويض بقى بيشتغل فعلًا مش صف محفوظ
//   العيب: التفويض كان بيتحفظ ويتلغي وخلاص — المفوَّض ماكانش بياخد أي صلاحية،
//   فباب الموافقات كان بيقفله برسالة «الموافقات للإدارة ومديري الأقسام»،
//   والسجل اللي مديره كان ممكن يعتمده ماكانش بيظهر له.
//   القياس سلوكي: المفوَّض بيفتح قايمة الموافقات وبيشوف سجل مديره اللي جوه السقف
//   (بوسم delegated) وبس، ومش بيشوف اللي فوق السقف ولا اللي هو أنشأه بنفسه.
//   الإصلاح: 49ac1c9d · الأب: 49ac1c9d^
//   node test/uj-mgr-8-delegation.behavior.test.cjs
// ============================================================================

// فيكستشر: envguard بيرفض أي مكان كود بره domains/ — شجرة القياس بره، فبنسطّب الحارس
// بنفس الستَب اللي test/_ujops.js بيستخدمه (مفيش أي تغيير في كود الإنتاج).
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
      assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }),
      copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) { console.log('WARN envguard stub: ' + e.message); }
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } };
} catch (e) { }

process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('mgr8-');
const D = require('../db');
const K = require('../compute');
const AP = require('../approve');

// فيكستشر: جدول التفويضات في schema.sql الحالي؛ الكوميتات الأقدم ماعندهاش الجدول،
// فبنعمله في الدرّيل عشان السيناريو يشتغل على الجهتين (الفيكستشر مش موضوع البند).
try {
  D.db.exec("CREATE TABLE IF NOT EXISTS mgr_delegations (id INTEGER PRIMARY KEY AUTOINCREMENT, manager TEXT NOT NULL, manager_name TEXT, delegate TEXT NOT NULL, dept TEXT, from_date TEXT NOT NULL, to_date TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '', reason TEXT, created_by TEXT, created_at TEXT NOT NULL, revoked_at TEXT, revoked_by TEXT, max_amount REAL)");
} catch (e) { console.log('WARN mgr_delegations DDL: ' + e.message); }

let pass = 0, fail = 0;
const CODE = 'UJ-MGR-8';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};
const today = new Date().toISOString().slice(0, 10);
const fromD = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
const toD = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const uMgr = { id: 97101, username: 'mgr8m', name: 'مدير القسم', role: 'admin', active: 1 };
const uDel = { id: 97102, username: 'mgr8d', name: 'المفوَّض', role: 'sales', active: 1 };
let err = null, mine = null, mgrView = null;
try {
  D.db.prepare('INSERT OR REPLACE INTO users (id,username,name,role,active) VALUES (?,?,?,?,1)').run(uMgr.id, uMgr.username, uMgr.name, uMgr.role);
  D.db.prepare('INSERT OR REPLACE INTO users (id,username,name,role,active) VALUES (?,?,?,?,1)').run(uDel.id, uDel.username, uDel.name, uDel.role);
  D.db.prepare('INSERT INTO mgr_delegations (manager,manager_name,delegate,dept,from_date,to_date,scopes,reason,created_by,created_at,max_amount) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run('mgr8m', 'مدير القسم', 'mgr8d', 'sales', fromD, toD, 'approvals', 'تفويض اختبار', 'mgr8m', new Date().toISOString(), 5000);
  // سجلات معلّقة: واحد لموظف تاني جوه السقف، واحد فوق السقف، وواحد المفوَّض أنشأه بنفسه
  const R = (code, price, by) => ({ code, type: 'عميل', name: 'عميل ' + code, approval: AP.PENDING, created_by: by, client_price: price });
  const _R = {}; for (const e of AP.ENTS) _R[e] = [];
  _R.parties = [R('MGR8-1', 1000, 'someone-else'), R('MGR8-2', 9000, 'someone-else'), R('MGR8-3', 800, 'mgr8d')];
  K.computeAll = () => ({ today, R: _R, maps: {} });

  ok('المفوَّض عنده تفويض اعتمادات شغّال', (require('../mgrdesk').activeFor('mgr8d').scopes || []).includes('approvals'), require('../mgrdesk').activeFor('mgr8d'));
  ok('وسقفه ٥٠٠٠', (() => { const c = require('../mgrdesk').canApproveAmount(uDel, 1000); return c.ok === true && c.cap === 5000; })(), require('../mgrdesk').canApproveAmount(uDel, 1000));

  let threw = null;
  try { mine = AP.pending(uDel); } catch (e) { threw = (e && e.message) || String(e); }
  ok('المفوَّض بيفتح باب الموافقات (مش مرفوض)', !threw, threw);
  const arr = (x) => (Array.isArray(x) ? x : (x && x.records) || []);
  const rows = arr(mine);
  ok('وبيشوف سجل واحد بس (اللي جوه السقف)', rows.length === 1, rows.map((r) => r.code));
  ok('والسجل هو MGR8-1', rows[0] && rows[0].code === 'MGR8-1', rows[0] && rows[0].code);
  ok('ومعلَّم إنه تفويض من مديره', rows[0] && rows[0].delegated === true && rows[0].delegated_from === 'mgr8m', rows[0] && { delegated: rows[0].delegated, from: rows[0].delegated_from });

  mgrView = arr(AP.pending(uMgr));
  ok('المدير نفسه لسه شايف التلاتة', mgrView.length === 3, mgrView.map((r) => r.code));
  ok('ومش معلَّمين كتفويض عند المدير', mgrView.every((r) => r.delegated === false), mgrView.map((r) => r.delegated));
} catch (e) { err = e; ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
