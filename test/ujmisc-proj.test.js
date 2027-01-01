'use strict';
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 54c3f64db) ──
//   اتغير إيه: تواريخ UJ-PROJ-07 بقت dayN(n) من يوم التشغيل بدل «١ → ٣١ ديسمبر ٢٠٢٦» ثابتة.
//   ليه: M-219: مش عيب كود — التفويض كان منتهي من ١ يناير فـ٣ فحوص حمر. لازم يعدّي النهاردة وأي يوم.
//   القياس المستقل: التيست القديم: النهاردة ٣٣/٣، وبساعة راجعة ٢٠ يوم ٣٦/٠. الجديد ٣٦/٠ بساعة مزاحة +٢٠٠ · −٤٠٠ · +١٥٠٠.
// test/ujmisc-proj.test.js — UJ-PROJ-07 (تفويض بالنيابة) + UJ-PROJ-05 (عزل بيانات المشاريع) + UJ-PROJ-06 (نقلات وفلوس المشروع).
//   node test/ujmisc-proj.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, l) => { try { fn(); ok(false, l, 'مافشلش'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-proj');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PA = require('../projaccess');
const PJ = require('../projagg');

const admin = { username: 'admin1', name: 'مدير', role: 'admin' };
const mgr = { username: 'pm1', name: 'مدير مشروع', role: 'operations' };

D.db.prepare('INSERT INTO users(username,name,role) VALUES(?,?,?)').run('pm1', 'مدير مشروع', 'operations');
D.db.prepare('INSERT INTO users(username,name,role) VALUES(?,?,?)').run('viewer1', 'متابع', 'operations');
D.db.prepare('INSERT INTO users(username,name,role) VALUES(?,?,?)').run('other1', 'حد تاني', 'operations');
D.db.prepare("INSERT INTO projects(code,name,client,manager,status) VALUES(?,?,?,?,?)").run('PJ-1', 'مشروع أ', 'CL-1', 'pm1', 'نشط');
D.db.prepare("INSERT INTO projects(code,name,client,manager,status) VALUES(?,?,?,?,?)").run('PJ-2', 'مشروع ب', 'CL-2', 'other1', 'نشط');

// ===== UJ-PROJ-07: التفويض =====
// M-219: كل التواريخ من يوم التشغيل (today + N) — مفيش تاريخ ثابت، فالتيست بيعدّي النهاردة وأي يوم.
// «النهاردة» من نفس مصدر الموديول (compute.todayISO) عشان مايختلفش عند نص الليل.
const T0 = require('../compute').todayISO();
const dayN = (n) => { const t = new Date(T0 + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
throws(() => PA.grant('PJ-9', { username: 'viewer1', scopes: ['trips'] }, admin), /غير موجود/, 'مشروع مش موجود → مرفوض');
throws(() => PA.grant('PJ-1', {}, admin), /اسم المستخدم/, 'من غير مستخدم → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'ghost', scopes: ['trips'] }, admin), /غير موجود/, 'مستخدم مش موجود → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: [] }, admin), /صلاحية واحدة/, 'من غير صلاحيات → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: ['bank'] }, admin), /صلاحية غير معروفة/, 'صلاحية غير معروفة → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: ['approve'] }, admin), /اعتماد مالي/, 'مفيش تفويض لاعتماد مالي → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'admin1', scopes: ['trips'] }, admin), /لنفسك/, 'التفويض لنفسك → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: ['trips'], from_date: dayN(19), to_date: dayN(0) }, admin), /قبل البداية/, 'نهاية قبل البداية → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: ['trips'], from_date: dayN(19), to_date: dayN(19 + 760) }, admin), /أقصى مدة/, 'مدة أطول من الحد → مرفوض');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: ['trips'] }, { username: 'other1', role: 'operations' }), /مدير المشروع/, 'مش مدير المشروع ولا إدارة → مرفوض');

const g = PA.grant('PJ-1', { username: 'viewer1', scopes: ['trips', 'money'], from_date: dayN(-1), to_date: dayN(30) }, admin);
ok(g.id > 0 && g.project === 'PJ-1' && g.username === 'viewer1', 'التفويض اتسجل');
ok(PA.can('PJ-1', 'viewer1', 'trips') === true && PA.can('PJ-1', 'viewer1', 'money') === true, 'المفوَّض عنده الصلاحيتين');
ok(PA.can('PJ-1', 'viewer1', 'tasks') === false, 'صلاحية مش مفوّضة = ممنوعة');
ok(PA.effective('PJ-1', 'viewer1').until === dayN(30), 'تاريخ الانتهاء ظاهر');
ok(PA.can('PJ-2', 'viewer1', 'trips') === false, 'التفويض على مشروع مايسريش على مشروع تاني (عزل)');
ok(PA.effective('PJ-1', 'viewer1', dayN(35)).active === false, 'بعد تاريخ النهاية التفويض بيسقط لوحده');
throws(() => PA.grant('PJ-1', { username: 'viewer1', scopes: ['tasks'], from_date: dayN(10), to_date: dayN(20) }, admin), /ساري/, 'تفويض ساري لنفس المستخدم مايتكررش');

const lst = PA.list('PJ-1');
ok(lst.length === 1 && lst[0].active === true && lst[0].scopes.length === 2 && lst[0].scope_labels.includes('النقلات'), 'قايمة التفويضات بعناوين عربية');
throws(() => PA.revoke('PJ-1', g.id, {}, admin), /سبب/, 'إلغاء من غير سبب → مرفوض');
const rv = PA.revoke('PJ-1', g.id, { reason: 'خلصت المتابعة' }, admin);
ok(rv.revoked_at && PA.list('PJ-1')[0].active === false, 'الإلغاء بيسقط التفويض فورًا');
ok(PA.can('PJ-1', 'viewer1', 'trips') === false, 'بعد الإلغاء مفيش صلاحية');

// الحارس
ok(PA.assertCan(admin, 'PJ-1', 'money') === true, 'الإدارة تعدي الحارس');
ok(PA.assertCan(mgr, 'PJ-1', 'trips') === true, 'مدير المشروع بيعدي الحارس');
throws(() => PA.assertCan(mgr, 'PJ-2', 'trips'), /صلاحية/, 'مدير مشروع تاني مايعديش على مشروع مش بتاعه');
throws(() => PA.assertCan({ username: 'other1', role: 'operations' }, 'PJ-1', 'trips'), /صلاحية/, 'مستخدم عادي مايعديش');

// ===== UJ-PROJ-05/06: العزل والنقلات والفلوس على المشروع =====
const c = {
  maps: { off: new Map([['OF-1', { code: 'OF-1', project: 'PJ-1' }], ['OF-2', { code: 'OF-2', project: 'PJ-2' }], ['OF-3', { code: 'OF-3', project: null }]]) },
  R: { operations: [
    { code: 'OP-1', offer: 'OF-1', status: 'تم التسليم', cinv: 1000 },
    { code: 'OP-2', offer: 'OF-2', status: 'تم التسليم', cinv: 5000 },
    { code: 'OP-3', offer: 'OF-1', status: 'ملغاة', cinv: 700 },
    { code: 'OP-4', offer: 'OF-3', status: 'في الطريق', cinv: 300 },
  ] },
};
const opsA = PJ.opsOf(c, 'PJ-1');
ok(opsA.length === 1 && opsA[0].code === 'OP-1', 'نقلات المشروع أ = نقلة واحدة بس (الملغاة والمشروع التاني برّه)', opsA.map((o) => o.code));
const opsB = PJ.opsOf(c, 'PJ-2');
ok(opsB.length === 1 && opsB[0].code === 'OP-2', 'نقلات المشروع ب منفصلة تمامًا');
const moneyA = PJ.moneyOf(c, { code: 'PJ-1', client: 'CL-1' }, opsA);
ok(moneyA.invoiced === 1000, 'فلوس المشروع أ = ١٠٠٠ (مش ٥٠٠٠ بتوع ب)', moneyA);
ok(PA.isolate(c.R.operations, new Set(['PJ-1']), 'project').length === 0, 'isolate بتفلتر أي قايمة بالمشاريع المسموحة (المفتاح مش موجود = مفيش تسريب)');
ok(PA.isolate([{ project: 'PJ-1' }, { project: 'PJ-2' }], new Set(['PJ-1'])).length === 1, 'isolate بترجّع المسموح بس');
ok(PA.clientProjects('CL-1').join() === 'PJ-1' && PA.clientProjects('CL-2').join() === 'PJ-2', 'مشاريع العميل محصورة على عميله');

// ===== المسارات =====
(async () => {
  let sent = null;
  const mk = (u, p, method, url, body) => ({ p, method: method || 'GET', u, url: { searchParams: new URLSearchParams(url || '') }, res: {}, send: (r, c2, b) => { sent = { c: c2, b }; }, readBody: async () => body || {} });
  await PA.route(mk(admin, ['projects', 'PJ-1', 'delegates']));
  ok(sent && sent.c === 200 && Array.isArray(sent.b.rows), 'GET /api/projects/PJ-1/delegates');
  sent = null;
  await PA.route(mk(admin, ['projects', 'PJ-1', 'delegates'], 'POST', '', { username: 'other1', scopes: ['tasks'] }));
  ok(sent && sent.b.id > 0 && sent.b.username === 'other1', 'POST تفويض جديد');
  sent = null;
  await PA.route(mk(admin, ['projects', 'PJ-1', 'access'], 'GET', 'user=other1'));
  ok(sent && sent.b.active === true && sent.b.scopes.includes('tasks'), 'GET access بيرجّع صلاحيات المستخدم');
  let blocked = false;
  try { await PA.route(mk({ username: 'x', role: 'portal' }, ['projects', 'PJ-1', 'delegates'], 'POST', '', { username: 'other1', scopes: ['trips'] })); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'حساب مش مدير ولا إدارة مايفوّضش → 403');
  ok(await PA.route({ p: ['tenders'], method: 'GET' }) === false, 'المسار مش بتاعي بيرجّع false');

  console.log('\n' + (fail ? '✗' : '✓') + ' proj: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
