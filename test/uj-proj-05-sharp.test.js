'use strict';
// uj-proj-05-sharp.test.js — UJ-PROJ-05 «عزل البيانات بين المشاريع»
// قاعدة واحدة: can/assertCan للصلاحية، وisolate() لتصفية أي قايمة على المشاريع المسموحة.
// التفويض بالنيابة بمدة وبصلاحيات محددة، وبيسقط بانتهاء التاريخ أو بالإلغاء.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-proj05-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const PA = require(path.join(ROOT, 'projaccess'));

D.db.exec('CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, client TEXT, manager TEXT)');
D.db.prepare("INSERT INTO projects(code,name,client,manager) VALUES('P-1','مشروع أول','C-1','mgr1')").run();
D.db.prepare("INSERT INTO projects(code,name,client,manager) VALUES('P-2','مشروع تاني','C-2','mgr2')").run();
for (const [un, nm] of [['mgr1', 'مدير أول'], ['mgr2', 'مدير تاني'], ['del1', 'مفوّض أول'], ['del2', 'مفوّض تاني']]) {
  try { D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change) VALUES(?,?,'operations','s','h',1,0)").run(un, nm); } catch (e) { }
}
const U = (un) => ({ username: un, name: un, role: 'operations' });
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// ١) تفويض على مشروع واحد
const g = PA.grant('P-1', { username: 'del1', scopes: ['trips', 'money'], to_date: day(10) }, U('mgr1'));
ok(!!g.id && g.project === 'P-1', 'مدير المشروع فوّض del1 على P-1', { id: g.id, to: g.to_date });
ok(PA.can('P-1', 'del1', 'trips') === true, 'del1 يقدر يشوف نقلات P-1', PA.effective('P-1', 'del1'));
ok(PA.can('P-1', 'del1', 'tasks') === false, 'ومش عنده صلاحية المهام (نطاق محدّد)', PA.effective('P-1', 'del1').scopes);

// ٢) العزل: مشروع تاني = ممنوع
let denied = null;
try { PA.assertCan(U('del1'), 'P-2', 'trips'); } catch (e) { denied = e; }
ok(denied && denied.status === 403, 'del1 على P-2 = ٤٠٣ (مفيش تفويض)', denied && denied.message);
ok(PA.can('P-2', 'del1', 'trips') === false, 'وcan بترجع false على P-2', PA.can('P-2', 'del1', 'trips'));

// ٣) مدير المشروع نفسه بيدخل من غير تفويض
ok(PA.assertCan(U('mgr1'), 'P-1', 'money') === true, 'مدير المشروع بيدخل مشروعه من غير تفويض', true);

// ٤) isolate بتفلتر أي قايمة بالمشاريع المسموحة
const rows = [{ project: 'P-1', n: 1 }, { project: 'P-2', n: 2 }, { project: 'P-1', n: 3 }];
const vis = PA.isolate(rows, new Set(['P-1']), 'project');
ok(vis.length === 2 && vis.every((r) => r.project === 'P-1'), 'isolate بترجّع نقلات P-1 بس (٢ من ٣)', vis);

// ٥) التفويض بيسقط بانتهاء التاريخ
PA.grant('P-1', { username: 'del2', scopes: ['trips'], from_date: day(-20), to_date: day(-1) }, U('mgr1'));
ok(PA.can('P-1', 'del2', 'trips') === false, 'تفويض انتهى إمبارح = مش ساري النهاردة', PA.effective('P-1', 'del2'));

// ٦) الإلغاء بيوقف التفويض فورًا
const g2 = PA.grant('P-2', { username: 'del1', scopes: ['trips'], to_date: day(10) }, U('mgr2'));
ok(PA.can('P-2', 'del1', 'trips') === true, 'تفويض جديد على P-2 شغال', true);
PA.revoke('P-2', g2.id, { reason: 'خلص الشغل' }, U('mgr2'));
ok(PA.can('P-2', 'del1', 'trips') === false, 'وبعد الإلغاء بقى ممنوع', PA.effective('P-2', 'del1'));

// ٧) مفيش تفويض لاعتماد مالي
let noApprove = null;
try { PA.grant('P-1', { username: 'del2', scopes: ['approve'], to_date: day(5) }, U('mgr1')); } catch (e) { noApprove = e; }
ok(noApprove && noApprove.status === 400, 'تفويض «approve» مرفوض — التفويض للمتابعة مش للاعتماد المالي', noApprove && noApprove.message);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
