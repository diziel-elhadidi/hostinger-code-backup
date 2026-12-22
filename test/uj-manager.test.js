'use strict';
// ============================================================================
// UJ-MGR-1 · UJ-MGR-2 · UJ-MGR-6 · UJ-MGR-8 — شاشة المدير، تقاريره، متابعة فريقه، تفويض الغياب
//   node test/uj-manager.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujmgr');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require('../db');
// 2026-12-22: closeguard بيمنع إقفال بند من غير دليل في task_proofs (قرار محمد ١٩ ديسمبر) — الفيكستشر بيسجّل الدليل، فالجدول لازم يكون موجود بعشرة أعمدة زي برود.
try { D.db.exec("CREATE TABLE IF NOT EXISTS task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT NOT NULL, ref TEXT, note TEXT, \"by\" TEXT, at TEXT, screen_no TEXT, button_no TEXT)"); } catch (e) { console.error('task_proofs: ' + e.message); }
const MG = require('../mgrdesk');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const daysAhead = (n) => daysAgo(-n);

const h = D.hashPw('Pw123456!');
const mkUser = (un, role, emp) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,perms,employee) VALUES(?,?,?,?,?,1,0,'{}',?)").run(un, un, role, h.salt, h.hash, emp || null).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};

const EMP_MGR = D.insert('employees', { name: 'مدير المبيعات', role: 'سيلز', status: 'نشط' }, 'test');
const EMP_A = D.insert('employees', { name: 'سيلز أ', role: 'سيلز', status: 'نشط' }, 'test');
const EMP_B = D.insert('employees', { name: 'سيلز ب', role: 'سيلز', status: 'نشط' }, 'test');
const EMP_OPS = D.insert('employees', { name: 'أوبريشن', role: 'أوبريشن', status: 'نشط' }, 'test');

const uMgr = mkUser('mgr-sales', 'sales_mgr', EMP_MGR);
const uA = mkUser('sales-a', 'sales', EMP_A);
const uB = mkUser('sales-b', 'sales', EMP_B);
const uOps = mkUser('ops-1', 'operations', EMP_OPS);

// مهام: أ عنده مهمة متأخرة + مخلّصة، ب عنده مهمة مفتوحة
// 2026-12-22: closeguard (قرار محمد 2026-12-19) بوابة على مستوى القاعدة — مفيش إقفال بند من غير
// لقطة شاشة مربوطة بالبند (task_proofs kind=file وامتداد صورة). الفيكستشر كان بيحط «مكتملة» على
// طول فبقى محجوب بالـtrigger. الحل: دليل مصوّر أول، وبعده البند. مفيش try/catch بيخفي عيب:
// لو الدليل مااتسجلش، التيست يفشل بصوت عالي.
const _proof = (code) => D.db.prepare("INSERT INTO task_proofs(task_code,kind,ref,note,by,at,screen_no,button_no) VALUES(?,?,?,?,?,?,?,?)")
  .run(code, 'file', code + '.png', 'لقطة اختبار', 'test', new Date().toISOString(), '91', '1');
// 2026-12-22: المسار العام D.insert بيشيل verified_at من قايمة الحقول، وبوابة tasks_verify_required
// بترفض أي بند من غيره — فالفيكستشر بيدخل بنفس شكل مسار التطبيق (optask/tasksync): INSERT صريح.
let _mkN = 0;
const mkTask = (emp, title, status, due) => {
  const code = 'UJM-' + (++_mkN);
  const done = String(status || '').indexOf('مكتملة') >= 0;
  if (done) _proof(code);
  const now = new Date().toISOString();
  D.db.prepare("INSERT INTO tasks(code,title,assignee,status,due,dept,kind,created_at,updated_at,created_by,verified_at,verified_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(code, title, emp, done ? 'مكتملة' : status, due, 'sales', 'مخرج', now, now, 'test', now, 'test');
  return D.db.prepare('SELECT id FROM tasks WHERE code=?').get(code).id;
};
mkTask(EMP_A, 'متابعة عميل', 'جارية', daysAgo(3));
mkTask(EMP_A, 'عرض سعر', 'مكتملة', daysAgo(1));
mkTask(EMP_B, 'زيارة', 'جارية', daysAhead(2));

// نقلات مسندة لموظف الأوبريشن (لازم تتحسب على فريقه هو مش فريق المبيعات)
const CL = D.insert('parties', { name: 'عميل م', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000501', is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'م ج ر 4001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const DR = D.insert('drivers', { name: 'سواق م', phone: '01000000502', status: 'نشط', approval: 'معتمد', license_no: 'L-5', license_exp: '2030-01-01', national_id: '29001011235555', is_test: 0 }, 'test');
const OP = D.insert('operations', { client: CL, truck: TR, driver: DR, start_date: today, status: 'جاري التنفيذ', approval: 'معتمد' }, 'test');
try { D.db.prepare('UPDATE operations SET ops_emp=? WHERE code=?').run(EMP_OPS, OP); } catch (e) {}
// متابعة على مكتب السيلز أ
try { D.db.exec("CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, party TEXT, owner TEXT, next_step TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', created_at TEXT, updated_at TEXT)"); } catch (e) {}
try { D.db.prepare("INSERT INTO followups(title,owner,status,due_date,created_at) VALUES(?,?,'مفتوح',?,?)").run('متابعة عرض', 'sales-a', daysAgo(1), D.now()); } catch (e) {}

(async () => {
  // ---------- UJ-MGR-1 ----------
  await t('UJ-MGR-1 شاشة المدير: فريقه + مجاميعه + تفويضاته', () => {
    const s = MG.screen(uMgr);
    ok(s.manager.username === 'mgr-sales', 'المدير غلط');
    ok(s.manager.dept === 'sales', 'القسم غلط: ' + s.manager.dept);
    const names = s.team.map((m) => m.username).sort();
    ok(names.join(',') === 'sales-a,sales-b', 'الفريق غلط: ' + names.join(','));
    ok(!names.includes('ops-1'), 'موظف قسم تاني دخل في فريق المبيعات');
    ok(s.totals.members === 2, 'عدد الفريق: ' + s.totals.members);
    ok(s.totals.tasks_overdue === 1, 'المهام المتأخرة: ' + s.totals.tasks_overdue);
    ok(Array.isArray(s.delegations), 'التفويضات مش موجودة في الشاشة');
  });

  await t('UJ-MGR-1 شاشة المدير مقفولة على غير المدراء (403)', () => {
    let thrown = null; try { MG.screen(uA); } catch (e) { thrown = e; }
    ok(thrown && thrown.status === 403, 'موظف عادي فتح شاشة المدير');
  });

  await t('UJ-MGR-1 الراوت بيرد على /api/manager/screen', async () => {
    let out = null, code = 200;
    const ctx = { req: { url: '/api/manager/screen', headers: {} }, res: {}, url: new URL('http://x/api/manager/screen'), p: ['manager', 'screen'], method: 'GET', u: uMgr, send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
    try { await AA.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
    ok(code === 200 && out && out.manager && out.team, 'الراوت مش شغال: ' + code + ' ' + JSON.stringify(out).slice(0, 200));
  });

  // ---------- UJ-MGR-2 ----------
  await t('UJ-MGR-2 تقرير المدير: إنتاجية كل عضو + مجاميع الفترة', () => {
    const r = MG.reports(uMgr, { from: daysAgo(30), to: today });
    ok(r.rows.length === 2, 'صفوف التقرير: ' + r.rows.length);
    const a = r.rows.find((x) => x.username === 'sales-a');
    ok(a && a.tasks_done >= 1, 'مهام sales-a المخلّصة: ' + (a && a.tasks_done));
    ok(a && a.tasks_overdue === 1, 'متأخرات sales-a: ' + (a && a.tasks_overdue));
    ok(a && typeof a.productivity === 'number', 'نسبة الإنتاجية مش محسوبة');
    ok(r.totals.tasks_done >= 1, 'مجاميع التقرير ناقصة');
    ok(r.from === daysAgo(30) && r.to === today, 'الفترة غلط');
  });

  await t('UJ-MGR-2 التقارير مقفولة على غير المدراء', () => {
    let thrown = null; try { MG.reports(uA); } catch (e) { thrown = e; }
    ok(thrown && thrown.status === 403, 'موظف عادي فتح تقارير المدير');
  });

  // ---------- UJ-MGR-6 ----------
  await t('UJ-MGR-6 متابعة الفريق: اللي عليه متأخرات بيظهر في قايمة الانتباه', () => {
    const f = MG.followTeam(uMgr);
    ok(f.team.length === 2, 'الفريق ناقص');
    ok(f.attention.some((m) => m.username === 'sales-a'), 'صاحب المتأخرة مش في قايمة الانتباه');
    const a = f.team.find((m) => m.username === 'sales-a');
    ok(a.followups_open >= 1, 'متابعات sales-a مش محسوبة: ' + a.followups_open);
  });

  // ---------- UJ-MGR-8 ----------
  await t('UJ-MGR-8 تفويض وقت الغياب: بيتسجل وبيشتغل جوه المدة', () => {
    const r = MG.delegate({ u: uMgr, delegate: 'sales-a', from: daysAgo(1), to: daysAhead(5), scopes: ['reports', 'team'], reason: 'سفر' });
    ok(r.ok && r.id, 'التفويض ما اتسجلش');
    const act = MG.activeFor('sales-a');
    ok(act.scopes.includes('reports') && act.scopes.includes('team'), 'الصلاحيات المستعارة مش شغالة: ' + JSON.stringify(act));
    ok(act.manager === 'mgr-sales', 'المفوِّض غلط');
    ok(MG.can(uA, 'reports') === true, 'المفوَّض له مش قادر ياخد التقارير');
  });

  await t('UJ-MGR-8 التفويض بينتهي لوحده بعد المدة', () => {
    MG.delegate({ u: uMgr, delegate: 'sales-b', from: daysAgo(10), to: daysAgo(9), scopes: ['reports'] });
    const act = MG.activeFor('sales-b');
    ok(act.scopes.length === 0, 'تفويض منتهي لسه شغال: ' + JSON.stringify(act));
    ok(MG.can(uB, 'reports') === false, 'صلاحية منتهية لسه مفعّلة');
  });

  await t('UJ-MGR-8 التفويض لمحدش بره الفريق + نطاق مطلوب + سحب فوري', () => {
    let e1 = null; try { MG.delegate({ u: uMgr, delegate: 'ops-1', from: daysAgo(1), to: daysAhead(2), scopes: ['reports'] }); } catch (e) { e1 = e; }
    ok(e1 && e1.status === 400, 'التفويض لموظف من قسم تاني عدّى');
    let e2 = null; try { MG.delegate({ u: uMgr, delegate: 'sales-a', from: daysAgo(1), to: daysAhead(2), scopes: [] }); } catch (e) { e2 = e; }
    ok(e2 && e2.status === 400, 'تفويض من غير نطاق عدّى');
    const d = MG.delegate({ u: uMgr, delegate: 'sales-a', from: daysAgo(1), to: daysAhead(2), scopes: ['tasks'] });
    MG.revoke({ u: uMgr, id: d.id });
    ok(!MG.activeFor('sales-a').scopes.includes('tasks'), 'السحب مش فوري');
  });

  await t('UJ-MGR-8 الاعتمادات تتفوّض بس بسقف المدير نفسه', () => {
    const EMP_ACC = D.insert('employees', { name: 'مدير حسابات', role: 'محاسب', status: 'نشط' }, 'test');
    const uAccMgr = mkUser('acc-mgr', 'acc_mgr', EMP_ACC);
    mkUser('acc-1', 'accountant', D.insert('employees', { name: 'محاسب ١', role: 'محاسب', status: 'نشط' }, 'test'));
    const MT = require('../moneytiers');
    const cap = MT.capOf(require('../roles').view(uAccMgr));   // السقف على الدور المطبَّع زي ما النظام بيحسبه
    ok(cap != null && cap > 0, 'سقف مدير الحسابات مش مضبوط في النظام: ' + cap);
    let blocked = null; try { MG.delegate({ u: uMgr, delegate: 'sales-b', from: daysAgo(1), to: daysAhead(3), scopes: ['approvals'] }); } catch (e) { blocked = e; }
    ok(blocked && blocked.status === 400, 'مدير سقفه صفر قدر يفوّض اعتمادات');
    const d = MG.delegate({ u: uAccMgr, delegate: 'acc-1', from: daysAgo(1), to: daysAhead(3), scopes: ['approvals'], max_amount: 9e9 });
    const rec = MG.delegationsOf('acc-mgr').find((x) => x.id === d.id);
    ok(rec && rec.max_amount != null, 'السقف مش متسجل على التفويض');
    ok(cap == null || rec.max_amount <= cap, 'سقف التفويض أعلى من سقف المدير: ' + rec.max_amount + ' > ' + cap);
    const uDel = D.db.prepare("SELECT * FROM users WHERE username='acc-1'").get();
    const small = MG.canApproveAmount(uDel, 100);
    ok(small.ok === true, 'المفوَّض مش قادر يعتمد مبلغ صغير: ' + JSON.stringify(small));
    const huge = MG.canApproveAmount(uDel, (cap || 100000) + 1);
    ok(huge.ok === false, 'المفوَّض عدّى بمبلغ فوق السقف');
    const noDel = MG.canApproveAmount(uA, 100);
    ok(noDel.ok === false, 'عضو من غير تفويض اعتمادات قدر يعتمد');
  });

  await t('UJ-MGR-8 كل تفويض وسحب بيتسجل في سجل التدقيق', () => {
    const rows = D.db.prepare("SELECT action FROM audit WHERE action IN ('mgr_delegate','mgr_delegate_revoke')").all();
    ok(rows.length >= 2, 'سجل التدقيق مفيهوش التفويض: ' + rows.length);
  });

  await t('UJ-MGR-1 شاشة المدير ليها صفحة في الواجهة بتقرا الـAPI', () => {
    // ٢٠ ديسمبر ٢٠٢٦: صفحات الموظفين في private/ مش public/ — public/ بترجع 404 للمسجّلين
    const f = path.join(__dirname, '..', 'private', 'manager', 'index.html');
    ok(fs.existsSync(f), 'صفحة المدير مش موجودة في private/');
    const src = fs.readFileSync(f, 'utf8');
    ok(/manager\/screen/.test(src) && /manager\/delegations/.test(src) && /manager\/me/.test(src), 'الصفحة مش بتقرا مسارات المدير');
    // ولازم تكون مسجّلة في خريطة الملفات وفي PRIV_PAGES، وإلا المسار بيرجع 404
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/pth === '\/manager'/.test(srv), 'مسار /manager مش مسجّل في server.js');
    ok(/'\/manager\/index\.html'\s*:\s*1/.test(srv), '/manager/index.html مش في PRIV_PAGES');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
