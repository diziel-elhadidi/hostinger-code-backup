'use strict';
// test/ujmisc-i18n5.test.js — UJ-I18N-5: قيم قوايم meta المنسدلة بالإنجليزي.
//   node test/ujmisc-i18n5.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-i18n5');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const M = require('../meta');
const L = require('../i18nlists');

// ===== ١) كل قيم meta عندها ترجمة =====
const a = L.all({});
ok(a.missing.length === 0, 'مفيش قيمة واحدة من غير ترجمة إنجليزية (FIXED + DEFAULT_LISTS)', a.missing.slice(0, 8));
const totalVals = Object.keys(a.lists).reduce((s, k) => s + a.lists[k].length, 0);
ok(totalVals > 250, 'التغطية: ' + totalVals + ' قيمة في ' + Object.keys(a.lists).length + ' قايمة');

// ===== ٢) الكود ثابت إنجليزي والإنجليزي مفيهوش حروف عربي =====
const AR = /[\u0600-\u06FF]/;
let badCode = [], badEn = [];
for (const k of Object.keys(a.lists)) for (const it of a.lists[k]) {
  if (!/^[A-Z0-9_]+$/.test(String(it.code))) badCode.push(k + ':' + it.ar + '=' + it.code);
  if (AR.test(String(it.en))) badEn.push(k + ':' + it.ar + '=' + it.en);
}
ok(badCode.length === 0, 'كل كود إنجليزي ثابت (A-Z و _)', badCode.slice(0, 6));
ok(badEn.length === 0, 'مفيش حروف عربي في النص الإنجليزي', badEn.slice(0, 6));

// ===== ٣) كود واحد لكل معنى داخل نفس القايمة (المرادفات بتشترك في الكود بنفس الترجمة) =====
const dup = [];
for (const k of Object.keys(a.lists)) {
  const seen = new Map();
  for (const it of a.lists[k]) { if (seen.has(it.code) && seen.get(it.code) !== it.en) dup.push(k + ':' + it.code + ' = ' + seen.get(it.code) + ' / ' + it.en); seen.set(it.code, it.en); }
}
ok(dup.length === 0, 'الكود الواحد مايلبسش ترجمتين مختلفتين في نفس القايمة', dup.slice(0, 6));

// ===== ٤) قيم حرجة بعينها =====
ok(L.labelOf('op_status', 'ملغاة').en === 'Cancelled', 'op_status «ملغاة» = Cancelled');
ok(L.labelOf('incident_types', 'تلف بضاعة').en === 'Cargo damage', 'incident_types «تلف بضاعة» = Cargo damage');
ok(L.labelOf('tender_status', 'فايزة').en === 'Won', 'tender_status «فايزة» = Won');
ok(L.labelOf('expense_categories', 'صيانة').en === 'Maintenance', 'expense_categories «صيانة» = Maintenance');
ok(L.labelOf('roles', 'مراجع مستقل').en === 'Independent reviewer', 'roles «مراجع مستقل» = Independent reviewer');
ok(L.labelOf('truck_types', 'تريلا قلاب').en === 'Tipper trailer', 'قايمة من i18n.js بتتقرا منه (تريلا قلاب)');

// ===== ٥) قيمة المستخدم الجديدة من غير ترجمة تبان في missing =====
D.setSetting('lists', { op_status: ['جاري التنفيذ', 'حالة جديدة من العميل'] });
const b = L.all((D.getSettings() || {}).lists || {});
ok(b.missing.some((m) => m.value === 'حالة جديدة من العميل'), 'القيمة الجديدة اللي المستخدم ضافها بتظهر في «ناقص ترجمة»');
ok(b.lists.op_status.some((x) => x.ar === 'حالة جديدة من العميل'), 'القيمة الجديدة موجودة في القايمة (إضافة لا استبدال)');
D.setSetting('lists', {});

// ===== ٦) نفس شكل i18n.js: <list>_i18n =====
const f = L.i18nFor({});
ok(Array.isArray(f.op_status_i18n) && f.op_status_i18n[0].code && f.op_status_i18n[0].ar && f.op_status_i18n[0].en, 'i18nFor بيرجّع <list>_i18n بشكل {code, ar, en}');
ok(f.op_status_i18n.length === (M.FIXED.op_status || []).length, 'طول القايمة زي الأصل (مفيش حذف ولا تكرار)');

// ===== ٧) خريطة الواجهة: عربي → إنجليزي =====
const map = L.labelsMap('truck_status');
ok(map['متاحة'] === 'Available' && map['في صيانة'] === 'In maintenance', 'labelsMap بترجّع خريطة عربي→إنجليزي');
const ui = L.uiPairs();
ok(Object.keys(ui).length > 200, 'أزواج كتالوج الواجهة: ' + Object.keys(ui).length);
ok(!Object.values(ui).some((v) => AR.test(String(v))), 'مفيش إنجليزي فيه حروف عربي في كتالوج الواجهة');

// ===== ٨) المسار =====
(async () => {
  let sent = null;
  const ctx = (u, url) => ({ p: ['i18n', 'lists'], method: 'GET', u, url: { searchParams: url }, res: {}, send: (r, code, body) => { sent = { code, body }; }, forbid: (m) => { const e = new Error(m); e.status = 403; throw e; } });
  await L.route(ctx({ role: 'admin' }, { get: () => null }));
  ok(sent && sent.code === 200 && sent.body.count > 20 && Array.isArray(sent.body.missing), 'GET /api/i18n/lists بيرجّع كل القوايم + الناقص');
  sent = null;
  await L.route(ctx({ role: 'admin' }, { get: () => 'op_status' }));
  ok(sent && sent.body.list === 'op_status' && sent.body.values.length > 3 && sent.body.labels['ملغاة'] === 'Cancelled', 'GET /api/i18n/lists?list=op_status قايمة واحدة + خريطة');
  sent = null;
  await L.route(ctx({ role: 'admin' }, { get: () => 'nope_list' }));
  ok(sent && sent.code === 404, 'قايمة غير معروفة → 404');
  let blocked = false;
  try { await L.route(ctx(null, { get: () => null })); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'من غير تسجيل دخول → 403');
  ok(await L.route({ p: ['tenders'], method: 'GET' }) === false, 'المسار مش بتاعي بيرجّع false (مايخطفش مسارات تانية)');

  console.log('\n' + (fail ? '✗' : '✓') + ' i18n5: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
